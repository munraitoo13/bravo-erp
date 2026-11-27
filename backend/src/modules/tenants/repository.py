"""SQLAlchemy 2.0 async repository for Organization and User lookups."""

from collections.abc import Sequence
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from src.modules.tenants.models import Organization, PasswordResetToken, RefreshToken, User


class TenantRepository:
    """Data access layer for Organization and User entities."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get_organization_by_id(self, organization_id: UUID) -> Organization | None:
        """Retrieve an Organization by primary key."""
        stmt = select(Organization).where(Organization.id == organization_id)
        return await self._session.scalar(stmt)

    async def get_organization_by_slug(self, slug: str) -> Organization | None:
        """Retrieve an Organization by unique slug."""
        stmt = select(Organization).where(Organization.slug == slug)
        return await self._session.scalar(stmt)

    async def get_user_by_id(
        self,
        organization_id: UUID,
        user_id: UUID,
    ) -> User | None:
        """Retrieve a User scoped to a specific organization_id."""
        stmt = select(User).where(
            User.organization_id == organization_id,
            User.id == user_id,
        )
        return await self._session.scalar(stmt)

    async def get_users_by_email(
        self,
        email: str,
        *,
        organization_slug: str | None = None,
    ) -> list[tuple[User, Organization]]:
        """Retrieve matching (User, Organization) pairs by email and optional organization slug."""
        stmt = (
            select(User, Organization)
            .join(Organization, User.organization_id == Organization.id)
            .where(User.email == email.lower().strip())
        )
        if organization_slug is not None:
            stmt = stmt.where(Organization.slug == organization_slug.strip())
        else:
            stmt = stmt.limit(2)

        rows = (await self._session.execute(stmt)).all()
        return [(row[0], row[1]) for row in rows]

    async def get_user_by_email(
        self,
        email: str,
        *,
        organization_slug: str | None = None,
    ) -> tuple[User, Organization] | None:
        """Retrieve a single User and Organization by email (and optional org slug)."""
        matches = await self.get_users_by_email(email, organization_slug=organization_slug)
        return matches[0] if matches else None

    async def get_user_by_org_and_email(
        self,
        organization_id: UUID,
        email: str,
    ) -> User | None:
        """Retrieve a User within a specific organization by email."""
        stmt = select(User).where(
            User.organization_id == organization_id,
            User.email == email.lower().strip(),
        )
        return await self._session.scalar(stmt)

    async def add_organization(self, organization: Organization) -> Organization:
        """Add an Organization to the session and flush without committing."""
        self._session.add(organization)
        await self._session.flush()
        return organization

    async def add_user(self, user: User) -> User:
        """Add a User to the session and flush without committing."""
        self._session.add(user)
        await self._session.flush()
        return user

    async def list_users(
        self,
        organization_id: UUID,
        *,
        limit: int | None = None,
        cursor: UUID | None = None,
    ) -> Sequence[User]:
        """List users belonging to the given organization_id."""
        stmt = select(User).where(User.organization_id == organization_id)
        if cursor is not None:
            stmt = stmt.where(User.id > cursor)
        stmt = stmt.order_by(User.id.asc())
        if limit is not None:
            stmt = stmt.limit(limit + 1)
        result = await self._session.scalars(stmt)
        return result.all()

    async def count_active_users(self, organization_id: UUID) -> int:
        """Count active users in the given organization_id."""
        stmt = select(func.count(User.id)).where(
            User.organization_id == organization_id,
            User.is_active.is_(True),
        )
        count = await self._session.scalar(stmt)
        return int(count or 0)

    async def add_refresh_token(self, token: RefreshToken) -> RefreshToken:
        """Persist a new RefreshToken row and flush without committing."""
        self._session.add(token)
        await self._session.flush()
        return token

    async def get_refresh_token_by_hash(self, token_hash: str) -> RefreshToken | None:
        """Retrieve a RefreshToken row by its SHA-256 token_hash."""
        stmt = select(RefreshToken).where(RefreshToken.token_hash == token_hash)
        return await self._session.scalar(stmt)

    async def revoke_all_user_refresh_tokens(self, user_id: UUID) -> None:
        """Revoke all active refresh tokens belonging to a user."""
        stmt = (
            update(RefreshToken)
            .where(
                RefreshToken.user_id == user_id,
                RefreshToken.revoked_at.is_(None),
            )
            .values(revoked_at=datetime.now(UTC))
        )
        await self._session.execute(stmt)

    async def add_password_reset_token(
        self,
        token: PasswordResetToken,
    ) -> PasswordResetToken:
        """Persist a new PasswordResetToken row and flush without committing."""
        self._session.add(token)
        await self._session.flush()
        return token

    async def get_password_reset_token_by_hash(
        self,
        token_hash: str,
    ) -> PasswordResetToken | None:
        """Retrieve a PasswordResetToken row by its SHA-256 token_hash."""
        stmt = select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash)
        return await self._session.scalar(stmt)

    async def invalidate_unused_password_reset_tokens(
        self,
        user_id: UUID,
        *,
        used_at: datetime,
    ) -> None:
        """Mark any prior unused password reset tokens for the user as used."""
        stmt = (
            update(PasswordResetToken)
            .where(
                PasswordResetToken.user_id == user_id,
                PasswordResetToken.used_at.is_(None),
            )
            .values(used_at=used_at)
        )
        await self._session.execute(stmt)
