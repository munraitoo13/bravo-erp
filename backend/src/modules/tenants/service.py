"""Authentication, tenant resolution, and 1-Click Recruiter Demo orchestration service."""

import secrets
from datetime import UTC, datetime, timedelta
from uuid import UUID

import structlog
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.config import get_settings
from src.core.dependencies import CurrentTenantContext
from src.core.email import EmailSender, build_password_reset_email, get_email_sender
from src.core.exceptions import (
    AuthenticationFailedError,
    DomainValidationError,
    ResourceNotFoundError,
)
from src.core.pagination import CursorPage, slice_cursor_page
from src.core.security import (
    UserRole,
    create_access_token,
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    verify_password,
)
from src.modules.tenants.models import Organization, PasswordResetToken, RefreshToken, User
from src.modules.tenants.repository import TenantRepository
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
    OrganizationResponse,
    ResetPasswordRequest,
    TeamUserCreateRequest,
    TeamUserStatusUpdateRequest,
    TenantRegisterRequest,
    UserResponse,
)
from src.seed.demo_seeder import (
    DEMO_OWNER_EMAIL,
    DEMO_TECH_EMAIL,
    seed_demo_tenant,
)

logger: structlog.stdlib.BoundLogger = structlog.get_logger(__name__)


class TenantAuthService:
    """Application service handling user authentication and 1-Click Recruiter Demo flows."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session
        self._repo = TenantRepository(session)

    async def _issue_refresh_token(self, *, user_id: UUID, organization_id: UUID) -> str:
        """Create and flush a new revocable RefreshToken row, returning the raw secret."""
        settings = get_settings()
        raw_token, token_hash = generate_refresh_token()
        expires_at = datetime.now(UTC) + timedelta(days=settings.jwt_refresh_token_expire_days)
        await self._repo.add_refresh_token(
            RefreshToken(
                organization_id=organization_id,
                user_id=user_id,
                token_hash=token_hash,
                expires_at=expires_at,
            )
        )
        return raw_token

    async def login(self, payload: LoginRequest) -> tuple[AuthTokenResponse, str]:
        """Authenticate user by email/password using Argon2id and issue JWT + refresh token."""
        matches = await self._repo.get_users_by_email(
            payload.email,
            organization_slug=payload.organization_slug,
        )
        if not matches:
            raise AuthenticationFailedError(detail="Invalid email or password.")
        if payload.organization_slug is None and len(matches) > 1:
            raise DomainValidationError(
                detail=(
                    "Multiple organizations match this email. Please specify 'organization_slug'."
                ),
                errors=[
                    {
                        "field": "organization_slug",
                        "reason": "ambiguous_organization_email",
                    }
                ],
            )

        user, organization = matches[0]
        if not user.is_active or not verify_password(payload.password, user.password_hash):
            raise AuthenticationFailedError(detail="Invalid email or password.")

        token = create_access_token(
            user_id=user.id,
            organization_id=organization.id,
            role=user.role,
            email=user.email,
            full_name=user.full_name,
            is_demo=organization.is_demo,
        )
        raw_refresh = await self._issue_refresh_token(
            user_id=user.id,
            organization_id=organization.id,
        )
        await self._session.commit()
        logger.info(
            "user_logged_in",
            user_id=str(user.id),
            organization_id=str(organization.id),
            role=user.role.value,
        )
        return (
            AuthTokenResponse(
                access_token=token,
                persona=user.role,
                user=UserResponse.model_validate(user),
                organization=OrganizationResponse.model_validate(organization),
            ),
            raw_refresh,
        )

    async def demo_login(
        self,
        payload: DemoLoginRequest,
    ) -> tuple[DemoAuthResponse, str | None]:
        """Execute 1-Click Recruiter Demo Login for OWNER, TECHNICIAN, or PUBLIC_CLIENT persona."""
        if not get_settings().demo_mode_enabled:
            raise ResourceNotFoundError(detail="Demo mode is disabled in this environment.")

        summary = await seed_demo_tenant(self._session, force_reset=False)
        await self._session.commit()

        organization = await self._repo.get_organization_by_id(summary.organization_id)
        if organization is None:
            raise ResourceNotFoundError(detail="Demo Tenant organization could not be initialized.")

        if payload.persona == UserRole.PUBLIC_CLIENT:
            public_token = summary.sent_quote_public_token
            logger.info(
                "demo_login_public_client",
                organization_id=str(organization.id),
                public_token=str(public_token),
            )
            return (
                DemoAuthResponse(
                    persona=UserRole.PUBLIC_CLIENT,
                    access_token=None,
                    user=None,
                    organization=OrganizationResponse.model_validate(organization),
                    demo_public_quote_token=public_token,
                    demo_active_work_order_id=summary.active_work_order_id,
                    redirect_path=f"/public/quotes/{public_token}",
                ),
                None,
            )

        target_email = DEMO_OWNER_EMAIL if payload.persona == UserRole.OWNER else DEMO_TECH_EMAIL
        lookup = await self._repo.get_user_by_email(
            target_email,
            organization_slug=organization.slug,
        )
        if lookup is None:
            raise ResourceNotFoundError(detail=f"Demo user '{target_email}' was not found.")

        user, _ = lookup
        token = create_access_token(
            user_id=user.id,
            organization_id=organization.id,
            role=user.role,
            email=user.email,
            full_name=user.full_name,
            is_demo=True,
        )
        raw_refresh = await self._issue_refresh_token(
            user_id=user.id,
            organization_id=organization.id,
        )
        await self._session.commit()
        redirect_path = "/dashboard" if user.role == UserRole.OWNER else "/work-orders"
        logger.info(
            "demo_login_authenticated",
            persona=user.role.value,
            user_id=str(user.id),
            organization_id=str(organization.id),
        )
        return (
            DemoAuthResponse(
                persona=user.role,
                access_token=token,
                user=UserResponse.model_validate(user),
                organization=OrganizationResponse.model_validate(organization),
                demo_public_quote_token=summary.sent_quote_public_token,
                demo_active_work_order_id=summary.active_work_order_id,
                redirect_path=redirect_path,
            ),
            raw_refresh,
        )

    async def demo_reset(self) -> DemoResetResponse:
        """Restore Demo Tenant catalog inventory, quotes, and work orders to clean seed state."""
        if not get_settings().demo_mode_enabled:
            raise ResourceNotFoundError(detail="Demo mode is disabled in this environment.")

        summary = await seed_demo_tenant(self._session, force_reset=True)
        await self._session.commit()
        logger.info(
            "demo_tenant_reset_completed",
            organization_id=str(summary.organization_id),
        )
        return DemoResetResponse(
            organization_id=summary.organization_id,
            catalog_items_restored=summary.catalog_items_count,
            quotes_restored=summary.quotes_count,
            demo_public_quote_token=summary.sent_quote_public_token,
            demo_active_work_order_id=summary.active_work_order_id,
        )

    async def refresh_session(self, raw_refresh_token: str | None) -> tuple[AuthTokenResponse, str]:
        """Rotate a valid refresh token and issue a fresh JWT access token."""
        if not raw_refresh_token:
            raise AuthenticationFailedError(detail="Missing refresh token.")

        now = datetime.now(UTC)
        token_row = await self._repo.get_refresh_token_by_hash(
            hash_refresh_token(raw_refresh_token)
        )
        if token_row is None:
            raise AuthenticationFailedError(detail="Invalid refresh token.")

        if token_row.revoked_at is not None:
            await self._repo.revoke_all_user_refresh_tokens(token_row.user_id)
            await self._session.commit()
            raise AuthenticationFailedError(detail="Refresh token has been revoked.")

        if token_row.expires_at <= now:
            token_row.revoked_at = now
            await self._session.commit()
            raise AuthenticationFailedError(detail="Refresh token has expired.")

        user = await self._repo.get_user_by_id(token_row.organization_id, token_row.user_id)
        organization = await self._repo.get_organization_by_id(token_row.organization_id)
        if user is None or organization is None or not user.is_active:
            await self._repo.revoke_all_user_refresh_tokens(token_row.user_id)
            await self._session.commit()
            raise AuthenticationFailedError(detail="Authenticated user is inactive or unavailable.")

        token_row.revoked_at = now
        new_raw_refresh = await self._issue_refresh_token(
            user_id=user.id,
            organization_id=organization.id,
        )
        access_token = create_access_token(
            user_id=user.id,
            organization_id=organization.id,
            role=user.role,
            email=user.email,
            full_name=user.full_name,
            is_demo=organization.is_demo,
        )
        await self._session.commit()
        return (
            AuthTokenResponse(
                access_token=access_token,
                persona=user.role,
                user=UserResponse.model_validate(user),
                organization=OrganizationResponse.model_validate(organization),
            ),
            new_raw_refresh,
        )

    async def logout(self, raw_refresh_token: str | None) -> None:
        """Revoke the presented refresh token if active."""
        if not raw_refresh_token:
            return
        token_row = await self._repo.get_refresh_token_by_hash(
            hash_refresh_token(raw_refresh_token)
        )
        if token_row is not None and token_row.revoked_at is None:
            token_row.revoked_at = datetime.now(UTC)
            await self._session.commit()

    async def get_me(self, ctx: CurrentTenantContext) -> AuthMeResponse:
        """Retrieve current authenticated User and Organization metadata."""
        user = await self._repo.get_user_by_id(ctx.organization_id, ctx.user_id)
        organization = await self._repo.get_organization_by_id(ctx.organization_id)
        if user is None or organization is None:
            raise ResourceNotFoundError(
                detail="Authenticated user or organization no longer exists."
            )
        return AuthMeResponse(
            user=UserResponse.model_validate(user),
            organization=OrganizationResponse.model_validate(organization),
        )

    async def register_tenant(
        self,
        payload: TenantRegisterRequest,
    ) -> tuple[AuthTokenResponse, str]:
        """Create a new multi-tenant Organization and its initial OWNER account."""
        normalized_slug = payload.organization_slug.strip().lower()
        existing_org = await self._repo.get_organization_by_slug(normalized_slug)
        if existing_org is not None:
            raise DomainValidationError(
                detail=f"Organization slug '{normalized_slug}' is already registered.",
                errors=[{"field": "organization_slug", "reason": "duplicate_organization_slug"}],
            )

        organization = Organization(
            name=payload.organization_name.strip(),
            slug=normalized_slug,
            document_cnpj=payload.document_cnpj.strip(),
            is_demo=False,
        )
        await self._repo.add_organization(organization)

        owner = User(
            organization_id=organization.id,
            email=payload.owner_email.lower().strip(),
            password_hash=hash_password(payload.owner_password),
            full_name=payload.owner_full_name.strip(),
            role=UserRole.OWNER,
            is_active=True,
        )
        await self._repo.add_user(owner)

        access_token = create_access_token(
            user_id=owner.id,
            organization_id=organization.id,
            role=owner.role,
            email=owner.email,
            full_name=owner.full_name,
            is_demo=False,
        )
        raw_refresh = await self._issue_refresh_token(
            user_id=owner.id,
            organization_id=organization.id,
        )
        await self._session.commit()
        await self._session.refresh(organization)
        await self._session.refresh(owner)

        logger.info(
            "tenant_registered",
            organization_id=str(organization.id),
            organization_slug=organization.slug,
            owner_user_id=str(owner.id),
        )
        return (
            AuthTokenResponse(
                access_token=access_token,
                persona=owner.role,
                user=UserResponse.model_validate(owner),
                organization=OrganizationResponse.model_validate(organization),
            ),
            raw_refresh,
        )

    async def list_team_users(
        self,
        ctx: CurrentTenantContext,
        *,
        limit: int = 100,
        cursor: UUID | None = None,
    ) -> CursorPage[UserResponse]:
        """List users in the current tenant organization (OWNER only)."""
        rows = await self._repo.list_users(ctx.organization_id, limit=limit, cursor=cursor)
        sliced, next_cursor, has_more = slice_cursor_page(
            rows,
            limit=limit,
            id_getter=lambda u: u.id,
        )
        return CursorPage(
            items=[UserResponse.model_validate(u) for u in sliced],
            next_cursor=next_cursor,
            has_more=has_more,
        )

    async def create_team_user(
        self,
        ctx: CurrentTenantContext,
        payload: TeamUserCreateRequest,
    ) -> UserResponse:
        """Provision a new OWNER or TECHNICIAN user within the tenant, enforcing max_users."""
        organization = await self._repo.get_organization_by_id(ctx.organization_id)
        if organization is None:
            raise ResourceNotFoundError(detail="Organization was not found.")

        normalized_email = payload.email.lower().strip()
        existing = await self._repo.get_user_by_org_and_email(
            ctx.organization_id,
            normalized_email,
        )
        if existing is not None:
            raise DomainValidationError(
                detail=f"User '{normalized_email}' already exists in this organization.",
                errors=[{"field": "email", "reason": "duplicate_user_email"}],
            )

        active_count = await self._repo.count_active_users(ctx.organization_id)
        if active_count >= organization.max_users:
            raise DomainValidationError(
                detail=(
                    f"Organization has reached its active user quota "
                    f"({organization.max_users} users)."
                ),
                errors=[{"reason": "tenant_user_quota_exceeded"}],
            )

        user = User(
            organization_id=ctx.organization_id,
            email=normalized_email,
            password_hash=hash_password(payload.password),
            full_name=payload.full_name.strip(),
            role=payload.role,
            is_active=True,
        )
        await self._repo.add_user(user)
        await self._session.commit()
        await self._session.refresh(user)
        logger.info(
            "team_user_created",
            organization_id=str(ctx.organization_id),
            created_user_id=str(user.id),
            role=user.role.value,
        )
        return UserResponse.model_validate(user)

    async def update_team_user_status(
        self,
        ctx: CurrentTenantContext,
        user_id: UUID,
        payload: TeamUserStatusUpdateRequest,
    ) -> UserResponse:
        """Activate or deactivate a team user, revoking active refresh tokens on deactivation."""
        if user_id == ctx.user_id and not payload.is_active:
            raise DomainValidationError(
                detail="Owners cannot deactivate their own account.",
                errors=[{"field": "is_active", "reason": "cannot_deactivate_self"}],
            )

        user = await self._repo.get_user_by_id(ctx.organization_id, user_id)
        if user is None:
            raise ResourceNotFoundError(
                detail=f"User '{user_id}' was not found in this organization.",
                errors=[{"user_id": str(user_id)}],
            )

        if not user.is_active and payload.is_active:
            organization = await self._repo.get_organization_by_id(ctx.organization_id)
            if organization is not None:
                active_count = await self._repo.count_active_users(ctx.organization_id)
                if active_count >= organization.max_users:
                    raise DomainValidationError(
                        detail=(
                            f"Organization has reached its active user quota "
                            f"({organization.max_users} users)."
                        ),
                        errors=[{"reason": "tenant_user_quota_exceeded"}],
                    )

        user.is_active = payload.is_active
        if not payload.is_active:
            await self._repo.revoke_all_user_refresh_tokens(user.id)

        await self._session.commit()
        await self._session.refresh(user)
        logger.info(
            "team_user_status_updated",
            organization_id=str(ctx.organization_id),
            target_user_id=str(user.id),
            is_active=user.is_active,
        )
        return UserResponse.model_validate(user)

    async def change_password(
        self,
        ctx: CurrentTenantContext,
        payload: ChangePasswordRequest,
    ) -> tuple[str, str]:
        """Verify current password, update hash, revoke old refresh tokens, and issue new ones."""
        user = await self._repo.get_user_by_id(ctx.organization_id, ctx.user_id)
        organization = await self._repo.get_organization_by_id(ctx.organization_id)
        if user is None or organization is None:
            raise ResourceNotFoundError(detail="Authenticated user was not found.")

        if not verify_password(payload.current_password, user.password_hash):
            raise AuthenticationFailedError(detail="Current password is incorrect.")

        user.password_hash = hash_password(payload.new_password)
        await self._repo.revoke_all_user_refresh_tokens(user.id)

        access_token = create_access_token(
            user_id=user.id,
            organization_id=organization.id,
            role=user.role,
            email=user.email,
            full_name=user.full_name,
            is_demo=organization.is_demo,
        )
        raw_refresh = await self._issue_refresh_token(
            user_id=user.id,
            organization_id=organization.id,
        )
        await self._session.commit()
        logger.info(
            "user_password_changed",
            organization_id=str(ctx.organization_id),
            user_id=str(ctx.user_id),
        )
        return access_token, raw_refresh

    async def request_password_reset(
        self,
        payload: ForgotPasswordRequest,
        *,
        email_sender: EmailSender | None = None,
    ) -> ForgotPasswordResponse:
        """Issue a single-use password reset token and dispatch email without leaking existence."""
        generic_message = (
            "Se o e-mail estiver cadastrado, enviaremos as instruções de redefinição em instantes."
        )
        normalized_slug = payload.organization_slug.strip() if payload.organization_slug else None
        matches = await self._repo.get_users_by_email(
            str(payload.email),
            organization_slug=normalized_slug or None,
        )
        active_matches = [(u, org) for (u, org) in matches if u.is_active]

        if len(active_matches) != 1:
            logger.info(
                "password_reset_skipped_no_unique_match",
                match_count=len(active_matches),
                has_org_slug=bool(normalized_slug),
            )
            return ForgotPasswordResponse(message=generic_message)

        user, organization = active_matches[0]
        settings = get_settings()
        now = datetime.now(UTC)
        raw_token = secrets.token_urlsafe(32)
        token_hash = hash_refresh_token(raw_token)
        expires_at = now + timedelta(minutes=settings.password_reset_token_expire_minutes)

        await self._repo.invalidate_unused_password_reset_tokens(user.id, used_at=now)
        await self._repo.add_password_reset_token(
            PasswordResetToken(
                organization_id=organization.id,
                user_id=user.id,
                token_hash=token_hash,
                expires_at=expires_at,
            )
        )
        await self._session.commit()

        reset_url = f"{settings.public_app_url.rstrip('/')}/reset-password/{raw_token}"
        sender = email_sender or get_email_sender()
        try:
            await sender.send_email(
                build_password_reset_email(
                    to_email=user.email,
                    full_name=user.full_name,
                    organization_name=organization.name,
                    reset_url=reset_url,
                    expire_minutes=settings.password_reset_token_expire_minutes,
                )
            )
        except Exception as exc:
            logger.error(
                "password_reset_email_failed",
                user_id=str(user.id),
                organization_id=str(organization.id),
                error=str(exc),
            )

        return ForgotPasswordResponse(message=generic_message)

    async def reset_password(self, payload: ResetPasswordRequest) -> None:
        """Consume a valid single-use reset token, update password, and revoke refresh tokens."""
        now = datetime.now(UTC)
        token_row = await self._repo.get_password_reset_token_by_hash(
            hash_refresh_token(payload.token)
        )
        if token_row is None or token_row.used_at is not None or token_row.expires_at <= now:
            raise DomainValidationError(
                detail="Link de redefinição inválido ou expirado.",
                errors=[{"reason": "invalid_or_expired_reset_token"}],
            )

        user = await self._repo.get_user_by_id(token_row.organization_id, token_row.user_id)
        if user is None or not user.is_active:
            raise DomainValidationError(
                detail="Link de redefinição inválido ou expirado.",
                errors=[{"reason": "invalid_or_expired_reset_token"}],
            )

        user.password_hash = hash_password(payload.new_password)
        token_row.used_at = now
        await self._repo.revoke_all_user_refresh_tokens(user.id)
        await self._session.commit()
        logger.info(
            "password_reset_completed",
            user_id=str(user.id),
            organization_id=str(token_row.organization_id),
        )
