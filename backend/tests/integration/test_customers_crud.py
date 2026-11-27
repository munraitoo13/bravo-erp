"""Integration tests for Phase 12 customer detail, update, RBAC, and tenant isolation."""

from httpx import AsyncClient


async def test_customer_detail_update_rbac_and_tenant_isolation(
    async_client: AsyncClient,
) -> None:
    """Verify GET/PATCH /customers/{id}, OWNER-only update RBAC, and cross-tenant 404."""
    reg_a = await async_client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "Delta Segurança Ltda",
            "organization_slug": "delta-seguranca",
            "document_cnpj": "22.333.444/0001-55",
            "owner_full_name": "Ana Lima",
            "owner_email": "ana@deltaseg.com.br",
            "owner_password": "StrongPassword!2026",
        },
    )
    assert reg_a.status_code == 201
    owner_a_headers = {"Authorization": f"Bearer {reg_a.json()['access_token']}"}

    create_resp = await async_client.post(
        "/api/v1/customers",
        headers=owner_a_headers,
        json={
            "name": "Condomínio Solar",
            "document_cpf_cnpj": "33.444.555/0001-66",
            "phone_whatsapp": "(11) 98888-7777",
            "email": "sindico@solar.com.br",
            "address_json": {"city": "São Paulo", "state": "SP"},
        },
    )
    assert create_resp.status_code == 201
    customer_id = create_resp.json()["id"]

    get_resp = await async_client.get(
        f"/api/v1/customers/{customer_id}",
        headers=owner_a_headers,
    )
    assert get_resp.status_code == 200
    assert get_resp.json()["name"] == "Condomínio Solar"

    patch_resp = await async_client.patch(
        f"/api/v1/customers/{customer_id}",
        headers=owner_a_headers,
        json={
            "name": "Condomínio Solar II",
            "address_json": {"street": "Av. Paulista", "number": "1000", "city": "São Paulo"},
        },
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["name"] == "Condomínio Solar II"
    assert patch_resp.json()["address_json"]["street"] == "Av. Paulista"

    # TECHNICIAN in org A can read but cannot update
    tech_create = await async_client.post(
        "/api/v1/tenants/users",
        headers=owner_a_headers,
        json={
            "full_name": "João Técnico",
            "email": "joao@deltaseg.com.br",
            "password": "TechPassword!2026",
            "role": "TECHNICIAN",
        },
    )
    assert tech_create.status_code == 201
    tech_login = await async_client.post(
        "/api/v1/auth/login",
        json={
            "email": "joao@deltaseg.com.br",
            "password": "TechPassword!2026",
            "organization_slug": "delta-seguranca",
        },
    )
    tech_headers = {"Authorization": f"Bearer {tech_login.json()['access_token']}"}

    assert (
        await async_client.get(f"/api/v1/customers/{customer_id}", headers=tech_headers)
    ).status_code == 200
    assert (
        await async_client.patch(
            f"/api/v1/customers/{customer_id}",
            headers=tech_headers,
            json={"name": "Blocked"},
        )
    ).status_code == 403

    # Cross-tenant owner B gets 404
    reg_b = await async_client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "Epsilon CFTV Ltda",
            "organization_slug": "epsilon-cftv",
            "document_cnpj": "44.555.666/0001-77",
            "owner_full_name": "Bruno Rocha",
            "owner_email": "bruno@epsilon.com.br",
            "owner_password": "StrongPassword!2026",
        },
    )
    assert reg_b.status_code == 201
    owner_b_headers = {"Authorization": f"Bearer {reg_b.json()['access_token']}"}

    assert (
        await async_client.get(f"/api/v1/customers/{customer_id}", headers=owner_b_headers)
    ).status_code == 404
    assert (
        await async_client.patch(
            f"/api/v1/customers/{customer_id}",
            headers=owner_b_headers,
            json={"name": "Cross Tenant"},
        )
    ).status_code == 404
