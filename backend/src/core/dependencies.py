"""FastAPI dependency injection for multi-tenancy (CurrentTenantContext) and RBAC enforcement."""

from collections.abc import Callable, Coroutine
from typing import Annotated
from uuid import UUID

import structlog
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict

from src.core.exceptions import AuthenticationFailedError, RolePermissionDeniedError
from src.core.security import UserRole, decode_access_token
from src.core.tenant_guard import set_active_tenant_id

_bearer_scheme = HTTPBearer(auto_error=False)


class CurrentTenantContext(BaseModel):
    """Immutable tenant and actor context injected into every authenticated service call."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    organization_id: UUID
    user_id: UUID
    role: UserRole
    email: str
    full_name: str
    is_demo: bool = False


ACCESS_TOKEN_COOKIE_NAME = "bravo_access_token"  # noqa: S105
REFRESH_TOKEN_COOKIE_NAME = "bravo_refresh_token"  # noqa: S105


async def get_current_tenant_context(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer_scheme)],
) -> CurrentTenantContext:
    """Extract Bearer JWT or HttpOnly cookie and return CurrentTenantContext."""
    raw_token: str | None = None
    if credentials is not None and credentials.scheme.lower() == "bearer":
        raw_token = credentials.credentials
    else:
        cookie_token = request.cookies.get(ACCESS_TOKEN_COOKIE_NAME)
        if cookie_token:
            raw_token = cookie_token

    if not raw_token:
        raise AuthenticationFailedError(
            detail="Missing or invalid Authorization Bearer token header or session cookie."
        )

    token_payload = decode_access_token(raw_token)
    ctx = CurrentTenantContext(
        organization_id=token_payload.organization_id,
        user_id=token_payload.sub,
        role=token_payload.role,
        email=token_payload.email,
        full_name=token_payload.full_name,
        is_demo=token_payload.is_demo,
    )
    set_active_tenant_id(ctx.organization_id)
    structlog.contextvars.bind_contextvars(
        organization_id=str(ctx.organization_id),
        user_id=str(ctx.user_id),
        role=ctx.role.value,
    )
    return ctx


def require_role(
    *allowed_roles: UserRole,
) -> Callable[[CurrentTenantContext], Coroutine[object, object, CurrentTenantContext]]:
    """Create a FastAPI dependency that restricts endpoint access to specific RBAC roles."""

    async def _role_checker(
        ctx: Annotated[CurrentTenantContext, Depends(get_current_tenant_context)],
    ) -> CurrentTenantContext:
        if ctx.role not in allowed_roles:
            allowed_str = ", ".join(r.value for r in allowed_roles)
            raise RolePermissionDeniedError(
                detail=f"Role '{ctx.role.value}' is not authorized. Allowed roles: {allowed_str}.",
                errors=[{"current_role": ctx.role.value, "allowed_roles": allowed_str}],
            )
        return ctx

    return _role_checker
