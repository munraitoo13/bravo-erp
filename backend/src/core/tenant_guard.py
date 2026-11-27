"""Defense-in-depth SQLAlchemy 2.0 ORM tenant isolation guard."""

from contextvars import ContextVar
from functools import lru_cache
from uuid import UUID

from sqlalchemy import event
from sqlalchemy.orm import ORMExecuteState, Session, with_loader_criteria

_active_tenant_id: ContextVar[UUID | None] = ContextVar("active_tenant_id", default=None)


def set_active_tenant_id(organization_id: UUID | None) -> None:
    """Bind the active tenant organization_id to the current async execution context."""
    _active_tenant_id.set(organization_id)


def get_active_tenant_id() -> UUID | None:
    """Return the active tenant organization_id from the current async context, if any."""
    return _active_tenant_id.get()


def clear_active_tenant_id() -> None:
    """Clear the active tenant organization_id from the current async context."""
    _active_tenant_id.set(None)


@lru_cache(maxsize=1)
def _get_tenant_scoped_models() -> tuple[type[object], ...]:
    """Lazily load all tenant-scoped ORM models to avoid circular import cycles."""
    from src.modules.catalog.models import CatalogItem
    from src.modules.quotes.models import AuditLog, Customer, OutboxEvent, Quote
    from src.modules.tenants.models import PasswordResetToken, RefreshToken, User
    from src.modules.work_orders.models import InstalledSerial, WorkOrder

    return (
        CatalogItem,
        Customer,
        Quote,
        WorkOrder,
        InstalledSerial,
        AuditLog,
        OutboxEvent,
        User,
        RefreshToken,
        PasswordResetToken,
    )


@event.listens_for(Session, "do_orm_execute")
def enforce_tenant_loader_criteria(execute_state: ORMExecuteState) -> None:
    """Automatically inject organization_id filtering on ORM SELECTs when a tenant is active."""
    if not execute_state.is_select:
        return
    if execute_state.is_column_load or execute_state.is_relationship_load:
        return
    if execute_state.execution_options.get("bypass_tenant_guard", False):
        return

    tenant_id = _active_tenant_id.get()
    if tenant_id is None:
        return

    options = [
        with_loader_criteria(
            model_cls,
            lambda cls: cls.organization_id == tenant_id,
            include_aliases=True,
        )
        for model_cls in _get_tenant_scoped_models()
    ]
    execute_state.statement = execute_state.statement.options(*options)
