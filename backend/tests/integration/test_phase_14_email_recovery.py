"""Integration tests for Phase 14 SMTP email dispatch and password recovery."""

from collections.abc import Iterator

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from src.core.email import EmailMessagePayload
from src.core.rate_limit import reset_in_memory_rate_limits
from src.modules.tasks.outbox_relay import process_pending_outbox_events


@pytest.fixture(autouse=True)
def _clean_rate_limits() -> Iterator[None]:
    """Reset in-memory rate limit counters before and after each test."""
    reset_in_memory_rate_limits()
    yield
    reset_in_memory_rate_limits()


async def test_forgot_and_reset_password_flow_and_non_leaking_responses(
    async_client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify forgot-password, reset-password, token single-use, and multi-org disambiguation."""
    sent_emails: list[EmailMessagePayload] = []

    async def _fake_send_email(_self: object, payload: EmailMessagePayload) -> bool:
        sent_emails.append(payload)
        return True

    monkeypatch.setattr("src.core.email.EmailSender.send_email", _fake_send_email)

    # 1. Unknown email returns 202 without leaking existence
    unknown_resp = await async_client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "naoexiste@exemplo.com.br"},
    )
    assert unknown_resp.status_code == 202
    assert len(sent_emails) == 0

    # 2. Register Org 1 & Org 2 with the same owner email
    reg1 = await async_client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "Zeta Segurança",
            "organization_slug": "zeta-seg",
            "document_cnpj": "55.666.777/0001-88",
            "owner_full_name": "Lucas Mendes",
            "owner_email": "lucas.multi@exemplo.com.br",
            "owner_password": "OldPassword!2026",
        },
    )
    assert reg1.status_code == 201
    old_refresh = reg1.cookies.get("bravo_refresh_token")

    reg2 = await async_client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "Omega Segurança",
            "organization_slug": "omega-seg",
            "document_cnpj": "66.777.888/0001-99",
            "owner_full_name": "Lucas Mendes",
            "owner_email": "lucas.multi@exemplo.com.br",
            "owner_password": "OtherPassword!2026",
        },
    )
    assert reg2.status_code == 201

    # 3. Duplicate email without organization_slug returns 202 without sending email
    ambiguous_resp = await async_client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "lucas.multi@exemplo.com.br"},
    )
    assert ambiguous_resp.status_code == 202
    assert len(sent_emails) == 0

    # 4. With organization_slug, email is dispatched with reset token URL
    targeted_resp = await async_client.post(
        "/api/v1/auth/forgot-password",
        json={
            "email": "lucas.multi@exemplo.com.br",
            "organization_slug": "zeta-seg",
        },
    )
    assert targeted_resp.status_code == 202
    assert len(sent_emails) == 1
    assert "/reset-password/" in sent_emails[0].text_body

    raw_token = sent_emails[0].text_body.split("/reset-password/")[1].splitlines()[0].strip()

    # 5. Reset password succeeds (204) and revokes previous refresh tokens
    reset_resp = await async_client.post(
        "/api/v1/auth/reset-password",
        json={"token": raw_token, "new_password": "NewStrongPassword!2026"},
    )
    assert reset_resp.status_code == 204

    # Reusing the same token fails with 422
    reuse_resp = await async_client.post(
        "/api/v1/auth/reset-password",
        json={"token": raw_token, "new_password": "AnotherPassword!2026"},
    )
    assert reuse_resp.status_code == 422

    # Old refresh token was revoked
    if old_refresh is not None:
        async_client.cookies.clear()
        refresh_resp = await async_client.post(
            "/api/v1/auth/refresh",
            json={"refresh_token": old_refresh},
        )
        assert refresh_resp.status_code == 401

    # Login with new password works
    login_resp = await async_client.post(
        "/api/v1/auth/login",
        json={
            "email": "lucas.multi@exemplo.com.br",
            "password": "NewStrongPassword!2026",
            "organization_slug": "zeta-seg",
        },
    )
    assert login_resp.status_code == 200


async def test_outbox_relay_dispatches_quote_sent_email(
    async_client: AsyncClient,
    session_maker: async_sessionmaker[AsyncSession],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify QuoteSentEvent triggers proposal email dispatch alongside PDF generation."""
    sent_emails: list[EmailMessagePayload] = []

    async def _fake_send_email(_self: object, payload: EmailMessagePayload) -> bool:
        sent_emails.append(payload)
        return True

    async def _fake_generate_pdf(
        _session: AsyncSession,
        _quote_id: object,
        *,
        storage_client: object = None,
    ) -> str:
        return "proposals/fake/quote.pdf"

    monkeypatch.setattr("src.core.email.EmailSender.send_email", _fake_send_email)
    monkeypatch.setattr(
        "src.modules.tasks.outbox_relay.generate_and_store_quote_pdf",
        _fake_generate_pdf,
    )

    reg = await async_client.post(
        "/api/v1/auth/register",
        json={
            "organization_name": "Sigma CFTV",
            "organization_slug": "sigma-cftv",
            "document_cnpj": "77.888.999/0001-11",
            "owner_full_name": "Pedro Alves",
            "owner_email": "pedro@sigmacftv.com.br",
            "owner_password": "StrongPassword!2026",
        },
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    import_resp = await async_client.post("/api/v1/catalog/import-starter", headers=headers)
    assert import_resp.status_code == 200
    catalog_resp = await async_client.get("/api/v1/catalog", headers=headers)
    first_item = catalog_resp.json()[0]

    cust_resp = await async_client.post(
        "/api/v1/customers",
        headers=headers,
        json={
            "name": "Cliente Proposta Email",
            "document_cpf_cnpj": "88.999.000/0001-22",
            "phone_whatsapp": "(11) 97777-6666",
            "email": "cliente.proposta@exemplo.com.br",
            "address_json": {},
        },
    )
    assert cust_resp.status_code == 201

    quote_resp = await async_client.post(
        "/api/v1/quotes",
        headers=headers,
        json={
            "customer_id": cust_resp.json()["id"],
            "valid_days": 15,
            "items": [{"catalog_item_id": first_item["id"], "quantity": 1}],
        },
    )
    assert quote_resp.status_code == 201
    quote_id = quote_resp.json()["id"]

    send_resp = await async_client.post(f"/api/v1/quotes/{quote_id}/send", headers=headers)
    assert send_resp.status_code == 200

    async with session_maker() as worker_session:
        summary = await process_pending_outbox_events(worker_session)
    assert summary.processed_count >= 1
    assert any(e.to_email == "cliente.proposta@exemplo.com.br" for e in sent_emails)
