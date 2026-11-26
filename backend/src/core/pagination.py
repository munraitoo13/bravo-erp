"""Shared cursor pagination helpers and HTTP header utilities."""

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from uuid import UUID

from fastapi import Response


@dataclass(frozen=True)
class CursorPage[T]:
    """Paginated slice of items with opaque UUIDv7 cursor metadata."""

    items: list[T]
    next_cursor: UUID | None
    has_more: bool


def slice_cursor_page[T](
    rows: Sequence[T],
    *,
    limit: int | None,
    id_getter: Callable[[T], UUID],
) -> tuple[list[T], UUID | None, bool]:
    """Slice a limit+1 repository result into (items, next_cursor, has_more)."""
    if limit is None:
        return list(rows), None, False

    has_more = len(rows) > limit
    items = list(rows[:limit])
    next_cursor = id_getter(items[-1]) if has_more and items else None
    return items, next_cursor, has_more


def apply_cursor_headers(
    response: Response,
    *,
    next_cursor: UUID | None,
    has_more: bool,
) -> None:
    """Attach X-Has-More and X-Next-Cursor pagination headers to a FastAPI response."""
    response.headers["X-Has-More"] = "true" if has_more else "false"
    if next_cursor is not None:
        response.headers["X-Next-Cursor"] = str(next_cursor)
