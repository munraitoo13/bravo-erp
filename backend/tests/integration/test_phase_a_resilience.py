"""Integration tests for Phase A concurrency, outbox resilience, retention, and pagination."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from src.core.storage import StorageClient
from src.modules.quotes.models import OutboxEvent, OutboxStatus
from src.modules.tasks.outbox_relay import (
    process_pending_outbox_events,
    purge_processed_outbox_events,
)
from src.seed.demo_seeder import (
    DEMO_SENT_QUOTE_ID,
    seed_demo_tenant,
)


class _FlakyStorageClient(StorageClient):
    """Storage double that succeeds on first upload and fails on subsequent uploads."""

    def __init__(self, *, fail_after_uploads: int) -> None:
        super().__init__()
        self._fail_after_uploads = fail_after_uploads
        self.upload_calls = 0
        self.objects: dict[str, tuple[bytes, str]] = {}

    async def upload_bytes(
        self,
        *,
        object_key: str,
        data: bytes,
        content_type: str,
    ) -> str:
        """Upload bytes until fail_after_uploads is reached, then raise RuntimeError."""
        self.upload_calls += 1
        if self.upload_calls > self._fail_after_uploads:
            raise RuntimeError("Simulated transient S3 outage")
        self.objects[object_key] = (data, content_type)
        return object_key


class _MemoryStorageClient(StorageClient):
    """In-memory storage double for deterministic outbox relay tests."""

    def __init__(self) -> None:
        super().__init__()
        self.objects: dict[str, tuple[bytes, str]] = {}

    async def upload_bytes(
        self,
        *,
        object_key: str,
        data: bytes,
        content_type: str,
    ) -> str:
        """Store uploaded bytes in memory."""
        self.objects[object_key] = (data, content_type)
        return object_key


async def test_outbox_relay_per_event_commit_isolation(
    session_maker: async_sessionmaker[AsyncSession],
) -> None:
    """Verify event 1 commits PROCESSED even when event 2 fails S3 upload in the same batch."""
    flaky_storage = _FlakyStorageClient(fail_after_uploads=1)
    base_time = datetime.now(UTC)

    async with session_maker() as session:
        summary_seed = await seed_demo_tenant(session, force_reset=True)
        evt1 = OutboxEvent(
            organization_id=summary_seed.organization_id,
            event_type="QuoteSentEvent",
            status=OutboxStatus.PENDING,
            next_retry_at=base_time - timedelta(seconds=10),
            payload={
                "quote_id": str(DEMO_SENT_QUOTE_ID),
                "correlation_id": "req_phase_a_iso_1",
            },
        )
        evt2 = OutboxEvent(
            organization_id=summary_seed.organization_id,
            event_type="QuoteSentEvent",
            status=OutboxStatus.PENDING,
            next_retry_at=base_time - timedelta(seconds=5),
            payload={
                "quote_id": str(DEMO_SENT_QUOTE_ID),
                "correlation_id": "req_phase_a_iso_2",
            },
        )
        session.add_all([evt1, evt2])
        await session.commit()
        evt1_id = evt1.id
        evt2_id = evt2.id

    async with session_maker() as relay_session:
        summary = await process_pending_outbox_events(
            relay_session,
            storage_client=flaky_storage,
            now=base_time,
        )
        assert summary.processed_count == 1
        assert summary.failed_count == 1
        assert summary.processed_event_ids == (evt1_id,)

    async with session_maker() as verify_session:
        reloaded_1 = await verify_session.get(OutboxEvent, evt1_id)
        reloaded_2 = await verify_session.get(OutboxEvent, evt2_id)
        assert reloaded_1 is not None
        assert reloaded_1.status == OutboxStatus.PROCESSED
        assert reloaded_1.processed_at is not None
        assert reloaded_1.locked_at is None

        assert reloaded_2 is not None
        assert reloaded_2.status == OutboxStatus.PENDING
        assert reloaded_2.retry_count == 1
        assert reloaded_2.locked_at is None
        assert reloaded_2.next_retry_at > base_time


async def test_outbox_relay_stale_recovery_uses_locked_at(
    session_maker: async_sessionmaker[AsyncSession],
) -> None:
    """Verify stale PROCESSING recovery checks locked_at rather than created_at."""
    storage = _MemoryStorageClient()
    now = datetime.now(UTC)

    async with session_maker() as session:
        summary_seed = await seed_demo_tenant(session, force_reset=True)
        fresh_claim = OutboxEvent(
            organization_id=summary_seed.organization_id,
            event_type="WarrantyExpiringAlertEvent",
            status=OutboxStatus.PROCESSING,
            created_at=now - timedelta(hours=3),
            locked_at=now - timedelta(minutes=1),
            payload={"work_order_id": "fresh-claim"},
        )
        stale_claim = OutboxEvent(
            organization_id=summary_seed.organization_id,
            event_type="WarrantyExpiringAlertEvent",
            status=OutboxStatus.PROCESSING,
            created_at=now - timedelta(hours=3),
            locked_at=now - timedelta(minutes=10),
            payload={"work_order_id": "stale-claim"},
        )
        session.add_all([fresh_claim, stale_claim])
        await session.commit()
        fresh_id = fresh_claim.id
        stale_id = stale_claim.id

    async with session_maker() as relay_session:
        summary = await process_pending_outbox_events(
            relay_session,
            storage_client=storage,
            now=now,
        )
        assert stale_id in summary.processed_event_ids
        assert fresh_id not in summary.processed_event_ids

    async with session_maker() as verify_session:
        reloaded_fresh = await verify_session.get(OutboxEvent, fresh_id)
        reloaded_stale = await verify_session.get(OutboxEvent, stale_id)
        assert reloaded_fresh is not None
        assert reloaded_fresh.status == OutboxStatus.PROCESSING
        assert reloaded_fresh.locked_at is not None

        assert reloaded_stale is not None
        assert reloaded_stale.status == OutboxStatus.PROCESSED
        assert reloaded_stale.locked_at is None
        assert reloaded_stale.processed_at is not None


async def test_purge_processed_outbox_events_respects_retention(
    session_maker: async_sessionmaker[AsyncSession],
) -> None:
    """Verify retention purge deletes expired PROCESSED events but keeps recent/PENDING ones."""
    now = datetime.now(UTC)

    async with session_maker() as session:
        summary_seed = await seed_demo_tenant(session, force_reset=True)
        expired_processed = OutboxEvent(
            organization_id=summary_seed.organization_id,
            event_type="WarrantyExpiringAlertEvent",
            status=OutboxStatus.PROCESSED,
            created_at=now - timedelta(days=20),
            processed_at=now - timedelta(days=20),
            payload={"case": "expired"},
        )
        recent_processed = OutboxEvent(
            organization_id=summary_seed.organization_id,
            event_type="WarrantyExpiringAlertEvent",
            status=OutboxStatus.PROCESSED,
            created_at=now - timedelta(days=3),
            processed_at=now - timedelta(days=3),
            payload={"case": "recent"},
        )
        old_pending = OutboxEvent(
            organization_id=summary_seed.organization_id,
            event_type="WarrantyExpiringAlertEvent",
            status=OutboxStatus.PENDING,
            created_at=now - timedelta(days=20),
            payload={"case": "pending"},
        )
        session.add_all([expired_processed, recent_processed, old_pending])
        await session.commit()
        expired_id = expired_processed.id
        recent_id = recent_processed.id
        pending_id = old_pending.id

    async with session_maker() as purge_session:
        deleted = await purge_processed_outbox_events(
            purge_session,
            retention_days=14,
            now=now,
        )
        assert deleted == 1

    async with session_maker() as verify_session:
        remaining_ids = set(
            (
                await verify_session.scalars(
                    select(OutboxEvent.id).where(
                        OutboxEvent.id.in_([expired_id, recent_id, pending_id])
                    )
                )
            ).all()
        )
        assert remaining_ids == {recent_id, pending_id}


async def test_cursor_pagination_across_list_endpoints(
    async_client: AsyncClient,
    session_maker: async_sessionmaker[AsyncSession],
) -> None:
    """Verify cursor pagination headers and non-overlapping slices on all 4 list endpoints."""
    async with session_maker() as seed_session:
        await seed_demo_tenant(seed_session, force_reset=True)
        await seed_session.commit()

    login_resp = await async_client.post("/api/v1/auth/demo-login", json={"persona": "OWNER"})
    assert login_resp.status_code == 200
    headers = {"Authorization": f"Bearer {login_resp.json()['access_token']}"}

    # Ensure at least 2 customers exist for /customers pagination
    create_cust = await async_client.post(
        "/api/v1/customers",
        headers=headers,
        json={
            "name": "Condomínio Horizonte Sul",
            "document_cpf_cnpj": "44.555.666/0001-77",
            "phone_whatsapp": "+55 11 98888-7777",
            "email": "contato@horizontesul.com.br",
            "address_json": {"city": "São Paulo", "state": "SP"},
        },
    )
    assert create_cust.status_code == 201

    endpoints: list[tuple[str, int]] = [
        ("/api/v1/catalog", 2),
        ("/api/v1/customers", 1),
        ("/api/v1/quotes", 1),
        ("/api/v1/work-orders", 1),
    ]

    for path, page_size in endpoints:
        page1 = await async_client.get(f"{path}?limit={page_size}", headers=headers)
        assert page1.status_code == 200
        assert page1.headers.get("X-Has-More") == "true"
        next_cursor = page1.headers.get("X-Next-Cursor")
        assert next_cursor is not None
        UUID(next_cursor)
        body1 = page1.json()
        assert len(body1) == page_size

        page2 = await async_client.get(
            f"{path}?limit={page_size}&cursor={next_cursor}",
            headers=headers,
        )
        assert page2.status_code == 200
        body2 = page2.json()
        assert len(body2) >= 1
        ids1 = {item["id"] for item in body1}
        ids2 = {item["id"] for item in body2}
        assert ids1.isdisjoint(ids2)
