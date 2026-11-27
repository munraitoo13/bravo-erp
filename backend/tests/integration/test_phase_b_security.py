"""Integration tests for Phase B security hardening, cookies, refresh rotation, and probes."""

from collections.abc import Iterator

import pytest
from httpx import AsyncClient
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from src.core.config import Settings
from src.core.dependencies import ACCESS_TOKEN_COOKIE_NAME, REFRESH_TOKEN_COOKIE_NAME
from src.core.rate_limit import reset_in_memory_rate_limits
from src.seed.demo_seeder import (
    DEMO_ACTIVE_WORK_ORDER_ID,
    DEMO_DEFAULT_PASSWORD,
    DEMO_OWNER_EMAIL,
    seed_demo_tenant,
)

_DEMO_ORG_SLUG = "bravo-seguranca-demo"


@pytest.fixture(autouse=True)
def _clean_rate_limits() -> Iterator[None]:
    """Reset in-memory rate limit counters before and after each test."""
    reset_in_memory_rate_limits()
    yield
    reset_in_memory_rate_limits()


def test_production_settings_validator_rejects_dev_defaults() -> None:
    """Verify production environment rejects default dev secrets and disables demo/docs."""
    with pytest.raises(ValidationError):
        Settings(environment="production")

    prod_settings = Settings(
        environment="production",
        jwt_secret_key="x" * 40,
        postgres_password="strong_prod_pg_password_2026",
        minio_root_password="strong_prod_minio_password_2026",
    )
    assert prod_settings.demo_mode_enabled is False
    assert prod_settings.api_docs_enabled is False
    assert prod_settings.use_secure_cookies is True


async def test_demo_endpoints_return_404_when_disabled(
    async_client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify demo-login and demo-reset return 404 when enable_demo_mode=False."""
    disabled_settings = Settings(environment="test", enable_demo_mode=False)
    monkeypatch.setattr("src.modules.tenants.service.get_settings", lambda: disabled_settings)

    login_resp = await async_client.post("/api/v1/auth/demo-login", json={"persona": "OWNER"})
    assert login_resp.status_code == 404

    reset_resp = await async_client.post("/api/v1/auth/demo-reset")
    assert reset_resp.status_code == 404


async def test_system_config_reflects_runtime_demo_mode(
    async_client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify GET /api/v1/system/config exposes runtime demo_mode_enabled and environment."""
    dev_settings = Settings(environment="development", enable_demo_mode=True)
    monkeypatch.setattr("src.main.get_settings", lambda: dev_settings)

    dev_resp = await async_client.get("/api/v1/system/config")
    assert dev_resp.status_code == 200
    assert dev_resp.json()["environment"] == "development"
    assert dev_resp.json()["demo_mode_enabled"] is True

    prod_settings = Settings(
        environment="production",
        jwt_secret_key="x" * 40,
        postgres_password="strong_prod_pg_password_2026",
        minio_root_password="strong_prod_minio_password_2026",
    )
    monkeypatch.setattr("src.main.get_settings", lambda: prod_settings)

    prod_resp = await async_client.get("/api/v1/system/config")
    assert prod_resp.status_code == 200
    assert prod_resp.json()["environment"] == "production"
    assert prod_resp.json()["demo_mode_enabled"] is False


async def test_cookie_auth_refresh_rotation_reuse_detection_and_logout(
    async_client: AsyncClient,
    session_maker: async_sessionmaker[AsyncSession],
) -> None:
    """Verify HttpOnly cookie login, /auth/me, refresh rotation, reuse revocation, and logout."""
    async with session_maker() as seed_session:
        await seed_demo_tenant(seed_session, force_reset=True)
        await seed_session.commit()

    login_resp = await async_client.post(
        "/api/v1/auth/login",
        json={
            "email": DEMO_OWNER_EMAIL,
            "password": DEMO_DEFAULT_PASSWORD,
            "organization_slug": _DEMO_ORG_SLUG,
        },
    )
    assert login_resp.status_code == 200
    assert ACCESS_TOKEN_COOKIE_NAME in login_resp.cookies
    old_refresh = login_resp.cookies.get(REFRESH_TOKEN_COOKIE_NAME)
    assert old_refresh is not None

    # Authenticated /auth/me via HttpOnly cookie (no Authorization header)
    me_resp = await async_client.get("/api/v1/auth/me")
    assert me_resp.status_code == 200
    assert me_resp.json()["user"]["email"] == DEMO_OWNER_EMAIL

    # Rotate refresh token
    refresh_resp = await async_client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": old_refresh},
    )
    assert refresh_resp.status_code == 200
    new_refresh = refresh_resp.cookies.get(REFRESH_TOKEN_COOKIE_NAME)
    assert new_refresh is not None
    assert new_refresh != old_refresh

    # Replay of old refresh token triggers reuse detection and revokes family
    async_client.cookies.clear()
    replay_resp = await async_client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": old_refresh},
    )
    assert replay_resp.status_code == 401

    async_client.cookies.clear()
    revoked_new_resp = await async_client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": new_refresh},
    )
    assert revoked_new_resp.status_code == 401

    # Login again and logout cleanly
    login_again = await async_client.post(
        "/api/v1/auth/login",
        json={
            "email": DEMO_OWNER_EMAIL,
            "password": DEMO_DEFAULT_PASSWORD,
            "organization_slug": _DEMO_ORG_SLUG,
        },
    )
    assert login_again.status_code == 200
    fresh_refresh = login_again.cookies.get(REFRESH_TOKEN_COOKIE_NAME)
    assert fresh_refresh is not None

    logout_resp = await async_client.post(
        "/api/v1/auth/logout",
        json={"refresh_token": fresh_refresh},
    )
    assert logout_resp.status_code == 204

    async_client.cookies.clear()
    after_logout_refresh = await async_client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": fresh_refresh},
    )
    assert after_logout_refresh.status_code == 401


async def test_photo_upload_rejects_spoofed_magic_bytes(
    async_client: AsyncClient,
    session_maker: async_sessionmaker[AsyncSession],
) -> None:
    """Verify photo upload rejects non-image bytes masquerading as image/jpeg."""
    async with session_maker() as seed_session:
        await seed_demo_tenant(seed_session, force_reset=True)
        await seed_session.commit()

    tech_login = await async_client.post(
        "/api/v1/auth/demo-login",
        json={"persona": "TECHNICIAN"},
    )
    assert tech_login.status_code == 200
    tech_token = tech_login.json()["access_token"]

    spoofed_resp = await async_client.post(
        f"/api/v1/work-orders/{DEMO_ACTIVE_WORK_ORDER_ID}/photos",
        headers={"Authorization": f"Bearer {tech_token}"},
        files={"file": ("evil.jpg", b"<html><script>alert(1)</script></html>", "image/jpeg")},
    )
    assert spoofed_resp.status_code == 422
    assert spoofed_resp.json()["errors"][0]["reason"] == "invalid_image_signature"


async def test_correlation_id_sanitization_and_security_headers(
    async_client: AsyncClient,
) -> None:
    """Verify invalid X-Correlation-ID is replaced and security headers are present."""
    resp = await async_client.get(
        "/api/v1/health/live",
        headers={"X-Correlation-ID": "bad header with spaces!@#"},
    )
    assert resp.status_code == 200
    echoed = resp.headers.get("X-Correlation-ID", "")
    assert echoed.startswith("req_")
    assert resp.headers.get("X-Content-Type-Options") == "nosniff"
    assert resp.headers.get("X-Frame-Options") == "DENY"
    assert resp.headers.get("Referrer-Policy") == "strict-origin-when-cross-origin"


async def test_rate_limiter_returns_429_problem_json(
    async_client: AsyncClient,
) -> None:
    """Verify /auth/login enforces fixed-window rate limit with RFC 7807 429."""
    for _ in range(10):
        resp = await async_client.post(
            "/api/v1/auth/login",
            json={"email": "nobody@example.com", "password": "wrong"},
        )
        assert resp.status_code == 401

    blocked = await async_client.post(
        "/api/v1/auth/login",
        json={"email": "nobody@example.com", "password": "wrong"},
    )
    assert blocked.status_code == 429
    assert blocked.headers["content-type"].startswith("application/problem+json")
    assert blocked.json()["status"] == 429


async def test_health_live_and_ready_endpoints(
    async_client: AsyncClient,
) -> None:
    """Verify /health/live and /health/ready return 200 OK."""
    live = await async_client.get("/api/v1/health/live")
    assert live.status_code == 200
    assert live.json()["status"] == "ok"

    ready = await async_client.get("/api/v1/health/ready")
    assert ready.status_code == 200
    assert ready.json()["status"] == "ok"
    assert ready.json()["checks"]["postgres"] == "ok"
