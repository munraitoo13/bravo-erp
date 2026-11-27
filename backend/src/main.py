"""FastAPI application factory and healthcheck endpoints for bravo-erp."""

from collections.abc import AsyncGenerator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Literal

import structlog
from fastapi import APIRouter, FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, ConfigDict
from redis.asyncio import Redis
from sqlalchemy import text
from starlette.middleware.base import BaseHTTPMiddleware

from src.core.broker import broker
from src.core.config import get_settings
from src.core.database import get_db_session
from src.core.exceptions import (
    PROBLEM_JSON_MEDIA_TYPE,
    ProblemDetails,
    ResourceNotFoundError,
    register_exception_handlers,
)
from src.core.logging import CorrelationIdMiddleware, configure_logging, get_correlation_id
from src.core.rate_limit import shutdown_rate_limiter
from src.core.storage import get_storage_client
from src.modules.catalog.router import router as catalog_router
from src.modules.quotes.router import router as quotes_router
from src.modules.sizing.router import router as sizing_router
from src.modules.tenants.router import router as auth_router
from src.modules.tenants.router import tenants_router
from src.modules.work_orders.router import router as work_orders_router

logger: structlog.stdlib.BoundLogger = structlog.get_logger(__name__)


class HealthCheckResponse(BaseModel):
    """Typed response contract for /api/v1/health."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    status: Literal["ok"]
    service: str
    version: str
    environment: str
    correlation_id: str


class ReadinessCheckResponse(BaseModel):
    """Typed response contract for /api/v1/health/ready."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    status: Literal["ok"]
    checks: dict[str, str]
    correlation_id: str


class SystemConfigResponse(BaseModel):
    """Public runtime configuration contract for frontend environment gating."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    environment: Literal["development", "test", "production"]
    demo_mode_enabled: bool
    app_version: str


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Attach standard HTTP security headers to every API response."""

    async def dispatch(
        self,
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        """Execute downstream handler and inject security headers."""
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        if get_settings().environment == "production":
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        return response


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncGenerator[None, None]:
    """Manage FastAPI startup and shutdown lifecycle (Taskiq broker, S3 client & logging)."""
    settings = get_settings()
    configure_logging(json_logs=settings.environment != "development")
    storage_client = get_storage_client()
    if settings.environment != "test":
        await storage_client.startup()
    if not broker.is_worker_process and settings.environment != "test":
        await broker.startup()
    logger.info("application_started", app_name=settings.app_name, env=settings.environment)
    yield
    if not broker.is_worker_process and settings.environment != "test":
        await broker.shutdown()
    if settings.environment != "test":
        await storage_client.shutdown()
    await shutdown_rate_limiter()
    logger.info("application_stopped", app_name=settings.app_name)


def create_app() -> FastAPI:
    """Construct and configure the FastAPI application instance."""
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        lifespan=lifespan,
        docs_url=f"{settings.api_v1_prefix}/docs" if settings.api_docs_enabled else None,
        openapi_url=f"{settings.api_v1_prefix}/openapi.json" if settings.api_docs_enabled else None,
    )

    app.add_middleware(SecurityHeadersMiddleware)
    app.add_middleware(CorrelationIdMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Correlation-ID", "Accept"],
        expose_headers=["X-Correlation-ID", "X-Next-Cursor", "X-Has-More"],
    )

    register_exception_handlers(app)

    router = APIRouter(prefix=settings.api_v1_prefix, tags=["system"])

    @router.get("/system/config", response_model=SystemConfigResponse)
    async def get_system_config() -> SystemConfigResponse:
        """Return runtime environment flags for frontend demo/prod gating."""
        current_settings = get_settings()
        return SystemConfigResponse(
            environment=current_settings.environment,
            demo_mode_enabled=current_settings.demo_mode_enabled,
            app_version=current_settings.app_version,
        )

    @router.get("/health", response_model=HealthCheckResponse)
    @router.get("/health/live", response_model=HealthCheckResponse)
    async def health_check() -> HealthCheckResponse:
        """Return service liveness status and echo active correlation_id."""
        return HealthCheckResponse(
            status="ok",
            service=settings.app_name,
            version=settings.app_version,
            environment=settings.environment,
            correlation_id=get_correlation_id(),
        )

    @router.get("/health/ready", response_model=ReadinessCheckResponse)
    async def readiness_check(
        request: Request,
    ) -> ReadinessCheckResponse | JSONResponse:
        """Verify PostgreSQL and Redis connectivity for orchestrator readiness probes."""
        checks: dict[str, str] = {}
        failures: list[dict[str, str | int | float | bool | None]] = []

        session_dep = app.dependency_overrides.get(get_db_session, get_db_session)
        try:
            async for db_sess in session_dep():
                await db_sess.execute(text("SELECT 1"))
                break
            checks["postgres"] = "ok"
        except Exception as exc:
            checks["postgres"] = "error"
            failures.append({"service": "postgres", "error": str(exc)})

        if settings.environment == "test":
            checks["redis"] = "skipped"
        else:
            redis_client = Redis.from_url(settings.redis_url, decode_responses=True)
            try:
                await redis_client.ping()
                checks["redis"] = "ok"
            except Exception as exc:
                checks["redis"] = "error"
                failures.append({"service": "redis", "error": str(exc)})
            finally:
                await redis_client.aclose()

        correlation_id = get_correlation_id()
        if failures:
            problem = ProblemDetails(
                type="https://bravo-erp.dev/errors/service-unavailable",
                title="Service Readiness Check Failed",
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="One or more required backing services are unavailable.",
                instance=request.url.path,
                correlation_id=correlation_id,
                errors=failures,
            )
            return JSONResponse(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                content=problem.model_dump(exclude_none=True),
                media_type=PROBLEM_JSON_MEDIA_TYPE,
            )

        return ReadinessCheckResponse(
            status="ok",
            checks=checks,
            correlation_id=correlation_id,
        )

    if settings.environment != "production":

        @router.get("/health/error-probe", response_model=HealthCheckResponse)
        async def error_probe() -> HealthCheckResponse:
            """Diagnostic probe endpoint raising a typed DomainError to verify RFC 7807 format."""
            raise ResourceNotFoundError(
                detail="Diagnostic resource 'dvr_mhdx_probe' was not found in this tenant.",
                errors=[{"resource": "dvr_mhdx_probe", "reason": "probe_verification"}],
            )

    app.include_router(router)
    app.include_router(auth_router, prefix=settings.api_v1_prefix)
    app.include_router(tenants_router, prefix=settings.api_v1_prefix)
    app.include_router(catalog_router, prefix=settings.api_v1_prefix)
    app.include_router(sizing_router, prefix=settings.api_v1_prefix)
    app.include_router(quotes_router, prefix=settings.api_v1_prefix)
    app.include_router(work_orders_router, prefix=settings.api_v1_prefix)
    return app


app = create_app()
