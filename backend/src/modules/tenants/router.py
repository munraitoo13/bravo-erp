"""Thin FastAPI router for authentication and 1-Click Recruiter Demo (/api/v1/auth)."""

from typing import Annotated

from fastapi import APIRouter, Body, Depends, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.config import get_settings
from src.core.database import get_db_session
from src.core.dependencies import (
    ACCESS_TOKEN_COOKIE_NAME,
    REFRESH_TOKEN_COOKIE_NAME,
    CurrentTenantContext,
    require_role,
)
from src.core.rate_limit import create_rate_limiter
from src.core.security import UserRole
from src.modules.tenants.schemas import (
    AuthMeResponse,
    AuthTokenResponse,
    DemoAuthResponse,
    DemoLoginRequest,
    DemoResetResponse,
    LoginRequest,
    RefreshTokenRequest,
)
from src.modules.tenants.service import TenantAuthService

router = APIRouter(prefix="/auth", tags=["auth"])

_login_rate_limit = create_rate_limiter(scope="auth_login", max_requests=10, window_seconds=60)
_refresh_rate_limit = create_rate_limiter(scope="auth_refresh", max_requests=30, window_seconds=60)


def _set_auth_cookies(
    response: Response,
    *,
    access_token: str,
    refresh_token: str,
) -> None:
    """Set HttpOnly access and refresh cookies on the HTTP response."""
    settings = get_settings()
    response.set_cookie(
        key=ACCESS_TOKEN_COOKIE_NAME,
        value=access_token,
        max_age=settings.jwt_access_token_expire_minutes * 60,
        httponly=True,
        secure=settings.use_secure_cookies,
        samesite=settings.cookie_samesite,
        path="/",
    )
    response.set_cookie(
        key=REFRESH_TOKEN_COOKIE_NAME,
        value=refresh_token,
        max_age=settings.jwt_refresh_token_expire_days * 86400,
        httponly=True,
        secure=settings.use_secure_cookies,
        samesite=settings.cookie_samesite,
        path=f"{settings.api_v1_prefix}/auth",
    )


def _clear_auth_cookies(response: Response) -> None:
    """Clear HttpOnly access and refresh cookies on logout."""
    settings = get_settings()
    response.delete_cookie(key=ACCESS_TOKEN_COOKIE_NAME, path="/")
    response.delete_cookie(key=REFRESH_TOKEN_COOKIE_NAME, path=f"{settings.api_v1_prefix}/auth")


def get_tenant_auth_service(
    session: Annotated[AsyncSession, Depends(get_db_session)],
) -> TenantAuthService:
    """Provide scoped TenantAuthService instance."""
    return TenantAuthService(session)


@router.post(
    "/login",
    response_model=AuthTokenResponse,
    dependencies=[Depends(_login_rate_limit)],
)
async def login(
    payload: LoginRequest,
    response: Response,
    service: Annotated[TenantAuthService, Depends(get_tenant_auth_service)],
) -> AuthTokenResponse:
    """Authenticate user via email/password and set HttpOnly session cookies + JWT."""
    auth_response, raw_refresh = await service.login(payload)
    _set_auth_cookies(
        response,
        access_token=auth_response.access_token,
        refresh_token=raw_refresh,
    )
    return auth_response


@router.post("/demo-login", response_model=DemoAuthResponse)
async def demo_login(
    payload: DemoLoginRequest,
    response: Response,
    service: Annotated[TenantAuthService, Depends(get_tenant_auth_service)],
) -> DemoAuthResponse:
    """1-Click Recruiter Demo login for OWNER, TECHNICIAN, or PUBLIC_CLIENT persona."""
    demo_response, raw_refresh = await service.demo_login(payload)
    if demo_response.access_token is not None and raw_refresh is not None:
        _set_auth_cookies(
            response,
            access_token=demo_response.access_token,
            refresh_token=raw_refresh,
        )
    return demo_response


@router.post(
    "/refresh",
    response_model=AuthTokenResponse,
    dependencies=[Depends(_refresh_rate_limit)],
)
async def refresh_session(
    request: Request,
    response: Response,
    service: Annotated[TenantAuthService, Depends(get_tenant_auth_service)],
    payload: Annotated[RefreshTokenRequest | None, Body()] = None,
) -> AuthTokenResponse:
    """Rotate refresh token cookie (or body token) and issue fresh access + refresh tokens."""
    raw_refresh = request.cookies.get(REFRESH_TOKEN_COOKIE_NAME) or (
        payload.refresh_token if payload is not None else None
    )
    auth_response, new_raw_refresh = await service.refresh_session(raw_refresh)
    _set_auth_cookies(
        response,
        access_token=auth_response.access_token,
        refresh_token=new_raw_refresh,
    )
    return auth_response


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(
    request: Request,
    response: Response,
    service: Annotated[TenantAuthService, Depends(get_tenant_auth_service)],
    payload: Annotated[RefreshTokenRequest | None, Body()] = None,
) -> Response:
    """Revoke refresh token and clear session cookies."""
    raw_refresh = request.cookies.get(REFRESH_TOKEN_COOKIE_NAME) or (
        payload.refresh_token if payload is not None else None
    )
    await service.logout(raw_refresh)
    _clear_auth_cookies(response)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/demo-reset", response_model=DemoResetResponse)
async def demo_reset(
    service: Annotated[TenantAuthService, Depends(get_tenant_auth_service)],
) -> DemoResetResponse:
    """Restore Demo Tenant inventory, quotes, and work orders to initial seed state."""
    return await service.demo_reset()


@router.get("/me", response_model=AuthMeResponse)
async def get_me(
    ctx: Annotated[
        CurrentTenantContext,
        Depends(require_role(UserRole.OWNER, UserRole.TECHNICIAN)),
    ],
    service: Annotated[TenantAuthService, Depends(get_tenant_auth_service)],
) -> AuthMeResponse:
    """Return current authenticated user and organization metadata."""
    return await service.get_me(ctx)
