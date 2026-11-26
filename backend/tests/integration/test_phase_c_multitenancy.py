"""Integration tests for Phase C multi-tenant guard, onboarding, team management, and quotas."""

from collections.abc import Iterator

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from src.core.dependencies import ACCESS_TOKEN_COOKIE_NAME, REFRESH_TOKEN_COOKIE_NAME
from src.core.rate_limit import reset_in_memory_rate_limits
from src.core.tenant_guard import clear_active_tenant_id, set_active_tenant_id
from src.modules.quotes.models import Customer
from src.modules.tenants.models import Organization


@pytest.fixture(autouse=True)
def _clean_context_and_limits() -> Iterator[None]:
    """Reset rate limiters and active tenant guard context around each test."""
    reset_in_memory_rate_limits()
    clear_active_tenant_id()
    yield
    clear_active_tenant_id()
    reset_in_memory_rate_limits()


async def test_defense_in_depth_tenant_guard_filters_unfiltered_orm_select(
    async_client: AsyncClient,
    session_maker: async_sessionmaker[AsyncSession],
) -> None:
    """Verify do_orm_execute guard restricts unfiltered select(Customer) to active_tenant_id."""
    reg_a = await async_client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "Alpha CFTV Ltda",
            "organization_slug": "alpha-cftv",
            "document_cnpj": "11.111.111/0001-11",
            "owner_full_name": "Alice Alpha",
            "owner_email": "alice@alpha.com.br",
            "owner_password": "StrongPassword@2026",
        },
    )
    assert reg_a.status_code == 201
    org_a_id = reg_a.json()["organization"]["id"]
    token_a = reg_a.json()["access_token"]

    async_client.cookies.clear()
    reg_b = await async_client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "Beta CFTV Ltda",
            "organization_slug": "beta-cftv",
            "document_cnpj": "22.222.222/0001-22",
            "owner_full_name": "Bob Beta",
            "owner_email": "bob@beta.com.br",
            "owner_password": "StrongPassword@2026",
        },
    )
    assert reg_b.status_code == 201
    token_b = reg_b.json()["access_token"]

    cust_a = await async_client.post(
        "/api/v1/customers",
        headers={"Authorization": f"Bearer {token_a}"},
        json={
            "name": "Cliente Exclusivo Alpha",
            "document_cpf_cnpj": "33.333.333/0001-33",
            "phone_whatsapp": "+55 11 91111-1111",
            "email": "cliente@alpha.com.br",
            "address_json": {"city": "São Paulo", "state": "SP"},
        },
    )
    assert cust_a.status_code == 201

    cust_b = await async_client.post(
        "/api/v1/customers",
        headers={"Authorization": f"Bearer {token_b}"},
        json={
            "name": "Cliente Exclusivo Beta",
            "document_cpf_cnpj": "44.444.444/0001-44",
            "phone_whatsapp": "+55 11 92222-2222",
            "email": "cliente@beta.com.br",
            "address_json": {"city": "Campinas", "state": "SP"},
        },
    )
    assert cust_b.status_code == 201

    async with session_maker() as raw_session:
        from uuid import UUID

        set_active_tenant_id(UUID(org_a_id))
        visible_customers = (await raw_session.scalars(select(Customer))).all()
        assert len(visible_customers) == 1
        assert visible_customers[0].name == "Cliente Exclusivo Alpha"


async def test_tenant_register_and_duplicate_slug_rejection(
    async_client: AsyncClient,
) -> None:
    """Verify POST /auth/register sets cookies, exposes quotas, and rejects duplicate slugs."""
    resp = await async_client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "Gamma Segurança",
            "organization_slug": "gamma-seg",
            "document_cnpj": "55.555.555/0001-55",
            "owner_full_name": "Carlos Gamma",
            "owner_email": "carlos@gamma.com.br",
            "owner_password": "StrongPassword@2026",
        },
    )
    assert resp.status_code == 201
    assert ACCESS_TOKEN_COOKIE_NAME in resp.cookies
    assert REFRESH_TOKEN_COOKIE_NAME in resp.cookies
    body = resp.json()
    assert body["organization"]["slug"] == "gamma-seg"
    assert body["organization"]["max_users"] == 10
    assert body["organization"]["max_storage_bytes"] == 524_288_000

    dup_resp = await async_client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "Outra Gamma",
            "organization_slug": "gamma-seg",
            "document_cnpj": "66.666.666/0001-66",
            "owner_full_name": "Outro Dono",
            "owner_email": "outro@gamma.com.br",
            "owner_password": "StrongPassword@2026",
        },
    )
    assert dup_resp.status_code == 422
    assert dup_resp.json()["errors"][0]["reason"] == "duplicate_organization_slug"


async def test_multi_org_email_login_disambiguation(
    async_client: AsyncClient,
) -> None:
    """Verify login without organization_slug fails when email exists in multiple tenants."""
    shared_email = "gestor@shared-integrator.com.br"
    for slug in ("integradora-um", "integradora-dois"):
        async_client.cookies.clear()
        reg = await async_client.post(
            "/api/v1/auth/register",
            json={
                "organization_name": f"Empresa {slug}",
                "organization_slug": slug,
                "document_cnpj": "77.777.777/0001-77",
                "owner_full_name": "Gestor Compartilhado",
                "owner_email": shared_email,
                "owner_password": "StrongPassword@2026",
            },
        )
        assert reg.status_code == 201

    async_client.cookies.clear()
    ambiguous = await async_client.post(
        "/api/v1/auth/login",
        json={"email": shared_email, "password": "StrongPassword@2026"},
    )
    assert ambiguous.status_code == 422
    assert ambiguous.json()["errors"][0]["reason"] == "ambiguous_organization_email"

    disambiguated = await async_client.post(
        "/api/v1/auth/login",
        json={
            "email": shared_email,
            "password": "StrongPassword@2026",
            "organization_slug": "integradora-dois",
        },
    )
    assert disambiguated.status_code == 200
    assert disambiguated.json()["organization"]["slug"] == "integradora-dois"


async def test_team_management_quota_deactivation_and_password_change(
    async_client: AsyncClient,
    session_maker: async_sessionmaker[AsyncSession],
) -> None:
    """Verify team CRUD, max_users quota, deactivation token revocation, and password change."""
    reg = await async_client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "Delta Operações",
            "organization_slug": "delta-ops",
            "document_cnpj": "88.888.888/0001-88",
            "owner_full_name": "Dono Delta",
            "owner_email": "dono@delta.com.br",
            "owner_password": "OldPassword@2026",
        },
    )
    assert reg.status_code == 201
    owner_id = reg.json()["user"]["id"]
    org_id = reg.json()["organization"]["id"]
    owner_headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    old_owner_refresh = reg.cookies.get(REFRESH_TOKEN_COOKIE_NAME)
    assert old_owner_refresh is not None

    # Set max_users=2 for this organization to test quota enforcement
    async with session_maker() as db_sess:
        from uuid import UUID

        org = await db_sess.get(Organization, UUID(org_id))
        assert org is not None
        org.max_users = 2
        await db_sess.commit()

    # Create 1 technician (active count becomes 2 -> hits max_users=2)
    tech_resp = await async_client.post(
        "/api/v1/tenants/users",
        headers=owner_headers,
        json={
            "email": "tecnico1@delta.com.br",
            "full_name": "Técnico Um",
            "password": "TechPassword@2026",
            "role": "TECHNICIAN",
        },
    )
    assert tech_resp.status_code == 201
    tech_id = tech_resp.json()["id"]

    # Exceeding max_users is rejected
    over_quota = await async_client.post(
        "/api/v1/tenants/users",
        headers=owner_headers,
        json={
            "email": "tecnico2@delta.com.br",
            "full_name": "Técnico Dois",
            "password": "TechPassword@2026",
            "role": "TECHNICIAN",
        },
    )
    assert over_quota.status_code == 422
    assert over_quota.json()["errors"][0]["reason"] == "tenant_user_quota_exceeded"

    # List team users with pagination headers
    list_resp = await async_client.get("/api/v1/tenants/users?limit=1", headers=owner_headers)
    assert list_resp.status_code == 200
    assert list_resp.headers.get("X-Has-More") == "true"
    assert len(list_resp.json()) == 1

    # Self-deactivation blocked
    self_deact = await async_client.patch(
        f"/api/v1/tenants/users/{owner_id}/status",
        headers=owner_headers,
        json={"is_active": False},
    )
    assert self_deact.status_code == 422
    assert self_deact.json()["errors"][0]["reason"] == "cannot_deactivate_self"

    # Login as technician to obtain refresh token, then deactivate technician as owner
    async_client.cookies.clear()
    tech_login = await async_client.post(
        "/api/v1/auth/login",
        json={
            "email": "tecnico1@delta.com.br",
            "password": "TechPassword@2026",
            "organization_slug": "delta-ops",
        },
    )
    assert tech_login.status_code == 200
    tech_refresh = tech_login.cookies.get(REFRESH_TOKEN_COOKIE_NAME)
    assert tech_refresh is not None

    deact = await async_client.patch(
        f"/api/v1/tenants/users/{tech_id}/status",
        headers=owner_headers,
        json={"is_active": False},
    )
    assert deact.status_code == 200
    assert deact.json()["is_active"] is False

    # Technician's refresh token was immediately revoked
    async_client.cookies.clear()
    tech_refresh_attempt = await async_client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": tech_refresh},
    )
    assert tech_refresh_attempt.status_code == 401

    # Owner changes password -> old refresh token revoked, new password works
    pwd_resp = await async_client.post(
        "/api/v1/auth/change-password",
        headers=owner_headers,
        json={
            "current_password": "OldPassword@2026",
            "new_password": "NewPassword@2026",
        },
    )
    assert pwd_resp.status_code == 204

    async_client.cookies.clear()
    old_refresh_attempt = await async_client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": old_owner_refresh},
    )
    assert old_refresh_attempt.status_code == 401

    new_login = await async_client.post(
        "/api/v1/auth/login",
        json={
            "email": "dono@delta.com.br",
            "password": "NewPassword@2026",
            "organization_slug": "delta-ops",
        },
    )
    assert new_login.status_code == 200
