"""Redis-backed fixed-window rate limiter with in-memory fallback for tests."""

import asyncio
import os
import time
from collections.abc import Callable, Coroutine

import structlog
from fastapi import Request
from redis.asyncio import Redis
from redis.exceptions import RedisError

from src.core.config import get_settings
from src.core.exceptions import RateLimitExceededError
from src.core.network import extract_client_ip

logger: structlog.stdlib.BoundLogger = structlog.get_logger(__name__)

_redis_client: Redis | None = None
_redis_loop: asyncio.AbstractEventLoop | None = None
_memory_counters: dict[tuple[str, str, int], int] = {}


def reset_in_memory_rate_limits() -> None:
    """Clear in-memory rate limit counters (used by test fixtures)."""
    _memory_counters.clear()


def _get_redis_client() -> Redis | None:
    """Lazily initialize the shared async Redis client outside test environments."""
    global _redis_client, _redis_loop
    settings = get_settings()
    if settings.environment == "test" or "PYTEST_CURRENT_TEST" in os.environ:
        return None
    current_loop = asyncio.get_running_loop()
    if _redis_client is not None and _redis_loop is not current_loop:
        _redis_client = None
        _redis_loop = None
    if _redis_client is None:
        _redis_client = Redis.from_url(settings.redis_url, decode_responses=True)
        _redis_loop = current_loop
    return _redis_client


async def shutdown_rate_limiter() -> None:
    """Close the shared Redis rate-limiter client on application shutdown."""
    global _redis_client, _redis_loop
    if _redis_client is not None:
        await _redis_client.aclose()
        _redis_client = None
        _redis_loop = None


async def _increment_window(
    *,
    scope: str,
    client_key: str,
    window_seconds: int,
) -> tuple[int, int]:
    """Increment the counter for the current fixed window and return (count, retry_after)."""
    now_epoch = int(time.time())
    bucket = now_epoch // window_seconds
    retry_after = max(1, (bucket + 1) * window_seconds - now_epoch)

    redis_client = _get_redis_client()
    if redis_client is not None:
        redis_key = f"rl:{scope}:{client_key}:{bucket}"
        try:
            count = int(await redis_client.incr(redis_key))
            if count == 1:
                await redis_client.expire(redis_key, window_seconds)
            return count, retry_after
        except (OSError, RedisError, RuntimeError) as exc:
            logger.warning("rate_limiter_redis_fallback", scope=scope, error=str(exc))

    mem_key = (scope, client_key, bucket)
    current = _memory_counters.get(mem_key, 0) + 1
    _memory_counters[mem_key] = current
    return current, retry_after


def create_rate_limiter(
    *,
    scope: str,
    max_requests: int,
    window_seconds: int,
) -> Callable[[Request], Coroutine[object, object, None]]:
    """Create a FastAPI dependency enforcing a fixed-window rate limit per client IP."""

    async def _rate_limit_dependency(request: Request) -> None:
        settings = get_settings()
        if not settings.enable_rate_limiting:
            return
        client_ip = extract_client_ip(request) or "unknown"
        count, retry_after = await _increment_window(
            scope=scope,
            client_key=client_ip,
            window_seconds=window_seconds,
        )
        if count > max_requests:
            raise RateLimitExceededError(
                detail=f"Rate limit exceeded for '{scope}'. Retry after {retry_after} seconds.",
                errors=[{"scope": scope, "retry_after_seconds": retry_after}],
            )

    return _rate_limit_dependency
