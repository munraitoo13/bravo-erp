"""Pydantic v2 schemas for authentication, multi-tenancy, and 1-Click Recruiter Demo."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from src.core.security import UserRole


class OrganizationResponse(BaseModel):
    """Public metadata for an Organization."""

    model_config = ConfigDict(from_attributes=True, frozen=True, extra="forbid")

    id: UUID
    name: str
    slug: str
    document_cnpj: str
    is_demo: bool
    max_users: int
    max_storage_bytes: int
    created_at: datetime


class UserResponse(BaseModel):
    """Authenticated User profile response."""

    model_config = ConfigDict(from_attributes=True, frozen=True, extra="forbid")

    id: UUID
    organization_id: UUID
    email: str
    full_name: str
    role: UserRole
    is_active: bool
    created_at: datetime


class LoginRequest(BaseModel):
    """Standard email/password login payload."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    email: EmailStr
    password: str = Field(min_length=1, max_length=128)
    organization_slug: str | None = Field(default=None, max_length=80)


class RefreshTokenRequest(BaseModel):
    """Optional JSON body for refresh/logout when not using HttpOnly cookies."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    refresh_token: str | None = Field(default=None, min_length=16, max_length=256)


class TenantRegisterRequest(BaseModel):
    """Self-service onboarding payload creating a new Organization and its initial OWNER."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    organization_name: str = Field(min_length=2, max_length=160)
    organization_slug: str = Field(
        min_length=3,
        max_length=80,
        pattern=r"^[a-z0-9][a-z0-9-]{2,79}$",
    )
    document_cnpj: str = Field(min_length=11, max_length=18)
    owner_full_name: str = Field(min_length=2, max_length=160)
    owner_email: EmailStr
    owner_password: str = Field(min_length=10, max_length=128)


class TeamUserCreateRequest(BaseModel):
    """Payload for an OWNER to provision a new team member within their Organization."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    email: EmailStr
    full_name: str = Field(min_length=2, max_length=160)
    password: str = Field(min_length=10, max_length=128)
    role: Literal[UserRole.OWNER, UserRole.TECHNICIAN] = UserRole.TECHNICIAN


class TeamUserStatusUpdateRequest(BaseModel):
    """Payload to activate or deactivate a team member."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    is_active: bool


class ChangePasswordRequest(BaseModel):
    """Authenticated user password change payload."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=10, max_length=128)


class ForgotPasswordRequest(BaseModel):
    """Public password recovery request payload."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    email: EmailStr
    organization_slug: str | None = Field(default=None, max_length=80)


class ForgotPasswordResponse(BaseModel):
    """Non-leaking confirmation returned by POST /api/v1/auth/forgot-password."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    status: Literal["accepted"] = "accepted"
    message: str


class ResetPasswordRequest(BaseModel):
    """Public password reset payload consuming a single-use recovery token."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    token: str = Field(min_length=16, max_length=256)
    new_password: str = Field(min_length=10, max_length=128)


class AuthTokenResponse(BaseModel):
    """JWT access token and user/organization profile returned on login."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    access_token: str
    token_type: Literal["bearer"] = "bearer"  # noqa: S105
    persona: UserRole
    user: UserResponse
    organization: OrganizationResponse


class DemoLoginRequest(BaseModel):
    """1-Click Recruiter Demo persona selection payload."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    persona: UserRole


class DemoAuthResponse(BaseModel):
    """Response returned by POST /api/v1/auth/demo-login for any of the 3 demo personas."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    persona: UserRole
    access_token: str | None = None
    token_type: Literal["bearer"] = "bearer"  # noqa: S105
    user: UserResponse | None = None
    organization: OrganizationResponse
    demo_public_quote_token: UUID
    demo_active_work_order_id: UUID
    redirect_path: str


class DemoResetResponse(BaseModel):
    """Response returned by POST /api/v1/auth/demo-reset after restoring seed state."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    status: Literal["reset_completed"] = "reset_completed"
    organization_id: UUID
    catalog_items_restored: int
    quotes_restored: int
    demo_public_quote_token: UUID
    demo_active_work_order_id: UUID


class AuthMeResponse(BaseModel):
    """Response returned by GET /api/v1/auth/me."""

    model_config = ConfigDict(frozen=True, extra="forbid")

    user: UserResponse
    organization: OrganizationResponse
