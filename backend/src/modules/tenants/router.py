"""Thin FastAPI router for authentication and 1-Click Recruiter Demo (/api/v1/auth)."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Body, Depends, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.config import get_settings
from src.core.database import get_db_session
from src.core.dependencies import (
    ACCESS_TOKEN_COOKIE_NAME,
    REFRESH_TOKEN_COOKIE_NAME,
    CurrentTenantContext,
    require_role,
)
from src.core.pagination import apply_cursor_headers
from src.core.rate_limit import create_rate_limiter
from src.core.security import UserRole
from src.modules.tenants.schemas import (
    AuthMeResponse,
    AuthTokenResponse,
    ChangePasswordRequest,
    DemoAuthResponse,
    DemoLoginRequest,
    DemoResetResponse,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    RefreshTokenRequest,
    ResetPasswordRequest,
    TeamUserCreateRequest,
    TeamUserStatusUpdateRequest,
    TenantRegisterRequest,
    UserResponse,
)
from src.modules.tenants.service import TenantAuthService

router = APIRouter(prefix="/auth", tags=["auth"])
tenants_router = APIRouter(prefix="/tenants", tags=["tenants"])

_login_rate_limit = create_rate_limiter(scope="auth_login", max_requests=10, window_seconds=60)
_refresh_rate_limit = create_rate_limiter(scope="auth_refresh", max_requests=30, window_seconds=60)
_register_rate_limit = create_rate_limiter(scope="auth_register", max_requests=5, window_seconds=60)
_forgot_password_rate_limit = create_rate_limiter(
    scope="auth_forgot_password", max_requests=5, window_seconds=60
)
_reset_password_rate_limit = create_rate_limiter(
    scope="auth_reset_password", max_requests=10, window_seconds=60
)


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


@router.post(
    "/register",
    response_model=AuthTokenResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(_register_rate_limit)],
)
async def register_tenant(
    payload: TenantRegisterRequest,
    response: Response,
    service: Annotated[TenantAuthService, Depends(get_tenant_auth_service)],
) -> AuthTokenResponse:
    """Self-service onboarding creating a new Organization and initial OWNER."""
    auth_response, raw_refresh = await service.register_tenant(payload)
    _set_auth_cookies(
        response,
        access_token=auth_response.access_token,
        refresh_token=raw_refresh,
    )
    return auth_response


@router.post("/change-password", status_code=status.HTTP_204_NO_CONTENT)
async def change_password(
    payload: ChangePasswordRequest,
    response: Response,
    ctx: Annotated[
        CurrentTenantContext,
        Depends(require_role(UserRole.OWNER, UserRole.TECHNICIAN)),
    ],
    service: Annotated[TenantAuthService, Depends(get_tenant_auth_service)],
) -> Response:
    """Change current user password, revoking old refresh tokens and rotating cookies."""
    access_token, raw_refresh = await service.change_password(ctx, payload)
    _set_auth_cookies(
        response,
        access_token=access_token,
        refresh_token=raw_refresh,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/forgot-password",
    response_model=ForgotPasswordResponse,
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(_forgot_password_rate_limit)],
)
async def forgot_password(
    payload: ForgotPasswordRequest,
    service: Annotated[TenantAuthService, Depends(get_tenant_auth_service)],
) -> ForgotPasswordResponse:
    """Request a single-use password reset email without leaking account existence."""
    return await service.request_password_reset(payload)


@router.post(
    "/reset-password",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(_reset_password_rate_limit)],
)
async def reset_password(
    payload: ResetPasswordRequest,
    service: Annotated[TenantAuthService, Depends(get_tenant_auth_service)],
) -> Response:
    """Consume a valid single-use reset token and update the user's password."""
    await service.reset_password(payload)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@tenants_router.get("/users", response_model=list[UserResponse])
async def list_team_users(
    response: Response,
    ctx: Annotated[CurrentTenantContext, Depends(require_role(UserRole.OWNER))],
    service: Annotated[TenantAuthService, Depends(get_tenant_auth_service)],
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
    cursor: Annotated[UUID | None, Query()] = None,
) -> list[UserResponse]:
    """List users in the current tenant organization (OWNER only)."""
    page = await service.list_team_users(ctx, limit=limit, cursor=cursor)
    apply_cursor_headers(response, next_cursor=page.next_cursor, has_more=page.has_more)
    return page.items


@tenants_router.post(
    "/users",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_team_user(
    payload: TeamUserCreateRequest,
    ctx: Annotated[CurrentTenantContext, Depends(require_role(UserRole.OWNER))],
    service: Annotated[TenantAuthService, Depends(get_tenant_auth_service)],
) -> UserResponse:
    """Provision a new team user within the current tenant organization (OWNER only)."""
    return await service.create_team_user(ctx, payload)


@tenants_router.patch("/users/{user_id}/status", response_model=UserResponse)
async def update_team_user_status(
    user_id: UUID,
    payload: TeamUserStatusUpdateRequest,
    ctx: Annotated[CurrentTenantContext, Depends(require_role(UserRole.OWNER))],
    service: Annotated[TenantAuthService, Depends(get_tenant_auth_service)],
) -> UserResponse:
    """Activate or deactivate a team user within the tenant (OWNER only)."""
    return await service.update_team_user_status(ctx, user_id, payload)
