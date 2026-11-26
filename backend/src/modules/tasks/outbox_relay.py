"""Transactional Outbox relay worker using SELECT ... FOR UPDATE SKIP LOCKED."""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from uuid import UUID

import structlog
from sqlalchemy import CursorResult, delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.broker import broker
from src.core.config import get_settings
from src.core.database import async_session_factory
from src.core.exceptions import DomainError
from src.core.storage import StorageClient
from src.modules.quotes.models import OutboxEvent, OutboxStatus
from src.modules.tasks.pdf_generator import generate_and_store_quote_pdf

logger: structlog.stdlib.BoundLogger = structlog.get_logger(__name__)

MAX_OUTBOX_RETRIES = 5

_PDF_TRIGGER_EVENTS: frozenset[str] = frozenset(
    {
        "QuoteSentEvent",
        "QuoteApprovedEvent",
        "WorkOrderCompletedEvent",
    }
)


@dataclass(frozen=True)
class OutboxRelaySummary:
    """Summary of a single outbox polling batch execution."""

    polled_count: int
    processed_count: int
    failed_count: int
    processed_event_ids: tuple[UUID, ...]


async def _dispatch_outbox_event(
    session: AsyncSession,
    event: OutboxEvent,
    *,
    storage_client: StorageClient | None = None,
) -> None:
    """Execute the domain side effect corresponding to event.event_type."""
    if event.event_type in _PDF_TRIGGER_EVENTS:
        raw_quote_id = event.payload.get("quote_id")
        if not isinstance(raw_quote_id, str) or not raw_quote_id:
            raise DomainError(
                detail=f"OutboxEvent '{event.id}' missing 'quote_id' in payload.",
            )
        await generate_and_store_quote_pdf(
            session,
            UUID(raw_quote_id),
            storage_client=storage_client,
        )
        return

    if event.event_type == "WarrantyExpiringAlertEvent":
        logger.info(
            "warranty_expiring_alert_processed",
            outbox_event_id=str(event.id),
            organization_id=str(event.organization_id),
            work_order_id=str(event.payload.get("work_order_id", "")),
            warranty_expires_at=str(event.payload.get("warranty_expires_at", "")),
        )
        return

    logger.warning(
        "unrecognized_outbox_event_type",
        outbox_event_id=str(event.id),
        event_type=event.event_type,
    )


async def process_pending_outbox_events(
    session: AsyncSession,
    *,
    batch_size: int = 25,
    storage_client: StorageClient | None = None,
    now: datetime | None = None,
) -> OutboxRelaySummary:
    """Poll PENDING outbox_events with SELECT ... FOR UPDATE SKIP LOCKED and process them."""
    effective_now = now or datetime.now(UTC)

    # 1. Recover stale PROCESSING events whose claim lock is older than 5 minutes
    stale_threshold = effective_now - timedelta(minutes=5)
    stale_stmt = (
        select(OutboxEvent)
        .where(
            OutboxEvent.status == OutboxStatus.PROCESSING,
            func.coalesce(OutboxEvent.locked_at, OutboxEvent.created_at) <= stale_threshold,
        )
        .with_for_update(skip_locked=True)
        .execution_options(populate_existing=True)
    )
    stale_events = (await session.scalars(stale_stmt)).all()
    for stale in stale_events:
        stale.status = OutboxStatus.PENDING
        stale.locked_at = None
        stale.next_retry_at = effective_now
        logger.warning(
            "recovered_stale_outbox_event",
            outbox_event_id=str(stale.id),
            event_type=stale.event_type,
        )
    if stale_events:
        await session.commit()

    # 2. Atomically claim PENDING events and release row locks before CPU/S3 work
    stmt = (
        select(OutboxEvent)
        .where(
            OutboxEvent.status == OutboxStatus.PENDING,
            OutboxEvent.next_retry_at <= effective_now,
        )
        .order_by(OutboxEvent.created_at.asc())
        .limit(batch_size)
        .with_for_update(skip_locked=True)
        .execution_options(populate_existing=True)
    )
    events = (await session.scalars(stmt)).all()
    claimed_ids: list[UUID] = []
    for claimed in events:
        claimed.status = OutboxStatus.PROCESSING
        claimed.locked_at = effective_now
        claimed_ids.append(claimed.id)

    if claimed_ids:
        await session.commit()

    processed_ids: list[UUID] = []
    failed_count = 0

    # 3. Process and commit each claimed event in its own isolated transaction
    for event_id in claimed_ids:
        event = await session.get(OutboxEvent, event_id)
        if event is None:  # pragma: no cover
            continue

        corr_id = event.payload.get("correlation_id")
        if isinstance(corr_id, str) and corr_id:
            structlog.contextvars.bind_contextvars(correlation_id=corr_id)

        try:
            await _dispatch_outbox_event(
                session,
                event,
                storage_client=storage_client,
            )
            event.status = OutboxStatus.PROCESSED
            event.processed_at = datetime.now(UTC)
            event.locked_at = None
            await session.commit()
            processed_ids.append(event_id)
            logger.info(
                "outbox_event_processed",
                outbox_event_id=str(event.id),
                event_type=event.event_type,
                organization_id=str(event.organization_id),
            )
        except Exception as exc:
            await session.rollback()
            failed_event = await session.get(OutboxEvent, event_id)
            if failed_event is not None:
                failed_count += 1
                failed_event.retry_count += 1
                failed_event.locked_at = None
                if failed_event.retry_count >= MAX_OUTBOX_RETRIES:
                    failed_event.status = OutboxStatus.FAILED
                else:
                    failed_event.status = OutboxStatus.PENDING
                    backoff_seconds = 2**failed_event.retry_count
                    failed_event.next_retry_at = effective_now + timedelta(seconds=backoff_seconds)
                await session.commit()
                logger.error(
                    "outbox_event_processing_failed",
                    outbox_event_id=str(failed_event.id),
                    event_type=failed_event.event_type,
                    retry_count=failed_event.retry_count,
                    new_status=failed_event.status.value,
                    error=str(exc),
                )
        finally:
            structlog.contextvars.unbind_contextvars("correlation_id")

    return OutboxRelaySummary(
        polled_count=len(claimed_ids),
        processed_count=len(processed_ids),
        failed_count=failed_count,
        processed_event_ids=tuple(processed_ids),
    )


async def purge_processed_outbox_events(
    session: AsyncSession,
    *,
    retention_days: int | None = None,
    now: datetime | None = None,
) -> int:
    """Delete PROCESSED outbox_events older than the configured retention period."""
    effective_now = now or datetime.now(UTC)
    effective_days = (
        retention_days
        if retention_days is not None
        else get_settings().outbox_processed_retention_days
    )
    cutoff = effective_now - timedelta(days=effective_days)
    stmt = delete(OutboxEvent).where(
        OutboxEvent.status == OutboxStatus.PROCESSED,
        func.coalesce(OutboxEvent.processed_at, OutboxEvent.created_at) <= cutoff,
    )
    result = await session.execute(stmt)
    await session.commit()
    deleted_count = int(result.rowcount or 0) if isinstance(result, CursorResult) else 0
    if deleted_count > 0:
        logger.info(
            "outbox_processed_events_purged",
            deleted_count=deleted_count,
            retention_days=effective_days,
        )
    return deleted_count


@broker.task(
    task_name="tasks.poll_outbox_events",
    schedule=[{"cron": "* * * * *"}],
)
async def poll_outbox_events_task() -> dict[str, int]:
    """Scheduled Taskiq task that polls and processes pending transactional outbox events."""
    async with async_session_factory() as session:
        summary = await process_pending_outbox_events(session)
        return {
            "polled_count": summary.polled_count,
            "processed_count": summary.processed_count,
            "failed_count": summary.failed_count,
        }


@broker.task(
    task_name="tasks.purge_processed_outbox_events",
    schedule=[{"cron": "0 3 * * *"}],
)
async def purge_processed_outbox_events_task() -> dict[str, int]:
    """Daily Taskiq cron job that prunes old PROCESSED outbox_events rows."""
    async with async_session_factory() as session:
        deleted_count = await purge_processed_outbox_events(session)
        return {"deleted_count": deleted_count}
