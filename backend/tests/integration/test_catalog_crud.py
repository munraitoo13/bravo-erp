"""Integration tests for Phase 11 catalog CRUD, reactivation, and starter catalog import."""

from httpx import AsyncClient


async def test_catalog_starter_import_and_crud_lifecycle(
    async_client: AsyncClient,
) -> None:
    """Verify starter catalog import (0 stock, idempotent), RBAC, and full CRUD lifecycle."""
    register_resp = await async_client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "Gamma CFTV Ltda",
            "organization_slug": "gamma-cftv",
            "document_cnpj": "11.222.333/0001-81",
            "owner_full_name": "Mariana Costa",
            "owner_email": "mariana@gammacftv.com.br",
            "owner_password": "StrongPassword!2026",
        },
    )
    assert register_resp.status_code == 201
    owner_token = register_resp.json()["access_token"]
    owner_headers = {"Authorization": f"Bearer {owner_token}"}

    # 1. Starter import on fresh tenant creates items with 0 stock and is_seed_protected=False
    import_resp = await async_client.post(
        "/api/v1/catalog/import-starter",
        headers=owner_headers,
    )
    assert import_resp.status_code == 200
    import_data = import_resp.json()
    assert import_data["imported_count"] == import_data["total_definitions"]
    assert import_data["imported_count"] > 10
    assert import_data["skipped_count"] == 0

    list_resp = await async_client.get("/api/v1/catalog", headers=owner_headers)
    assert list_resp.status_code == 200
    items = list_resp.json()
    assert len(items) == import_data["total_definitions"]
    assert all(item["stock_quantity"] == 0 for item in items)
    assert all(item["is_seed_protected"] is False for item in items)
    assert all(item["is_active"] is True for item in items)

    # 2. Second import call is idempotent
    import_again_resp = await async_client.post(
        "/api/v1/catalog/import-starter",
        headers=owner_headers,
    )
    assert import_again_resp.status_code == 200
    again_data = import_again_resp.json()
    assert again_data["imported_count"] == 0
    assert again_data["skipped_count"] == import_data["total_definitions"]

    # 3. Create custom item, update it, soft-delete, and reactivate
    create_resp = await async_client.post(
        "/api/v1/catalog",
        headers=owner_headers,
        json={
            "sku": "CUSTOM-CAM-01",
            "name_pt_br": "Câmera Bullet Customizada 4MP",
            "category": "CAMERA_ANALOG",
            "brand": "Intelbras",
            "cost_price_cents": 15000,
            "sale_price_cents": 24900,
            "stock_quantity": 12,
            "specs": {
                "resolution": "4MP",
                "max_fps": 30,
                "ir_range_meters": 30,
                "ir_current_draw_ma": 450,
                "nominal_voltage_vdc": 12.0,
                "min_operating_voltage_vdc": 10.8,
                "form_factor": "BULLET",
                "requires_serial_number": True,
                "distributor_warranty_months": 12,
            },
            "is_active": True,
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    item_id = created["id"]
    assert created["sku"] == "CUSTOM-CAM-01"
    assert created["stock_quantity"] == 12

    patch_resp = await async_client.patch(
        f"/api/v1/catalog/{item_id}",
        headers=owner_headers,
        json={
            "sale_price_cents": 26900,
            "stock_quantity": 18,
        },
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["sale_price_cents"] == 26900
    assert patch_resp.json()["stock_quantity"] == 18

    delete_resp = await async_client.delete(
        f"/api/v1/catalog/{item_id}",
        headers=owner_headers,
    )
    assert delete_resp.status_code == 204

    reactivate_resp = await async_client.patch(
        f"/api/v1/catalog/{item_id}",
        headers=owner_headers,
        json={"is_active": True},
    )
    assert reactivate_resp.status_code == 200
    assert reactivate_resp.json()["is_active"] is True

    # 4. TECHNICIAN cannot import starter catalog
    tech_create_resp = await async_client.post(
        "/api/v1/tenants/users",
        headers=owner_headers,
        json={
            "full_name": "Lucas Técnico",
            "email": "lucas@gammacftv.com.br",
            "password": "TechPassword!2026",
            "role": "TECHNICIAN",
        },
    )
    assert tech_create_resp.status_code == 201

    tech_login_resp = await async_client.post(
        "/api/v1/auth/login",
        json={
            "email": "lucas@gammacftv.com.br",
            "password": "TechPassword!2026",
            "organization_slug": "gamma-cftv",
        },
    )
    assert tech_login_resp.status_code == 200
    tech_headers = {"Authorization": f"Bearer {tech_login_resp.json()['access_token']}"}

    forbidden_resp = await async_client.post(
        "/api/v1/catalog/import-starter",
        headers=tech_headers,
    )
    assert forbidden_resp.status_code == 403
