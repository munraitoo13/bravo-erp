# `AGENTS.md` — Repository Guidelines for `bravo-erp`

> Operational rules for any contributor or AI session working in this repository.

## 1. Project Identity & Language Rules

`bravo-erp` is a multi-tenant B2B technical ERP for electronic security and CCTV (CFTV) operations (FastAPI + SQLAlchemy 2.0 async backend, Taskiq + Redis workers, PostgreSQL 17, MinIO/S3, WeasyPrint, Next.js 16 App Router + TypeScript frontend).

- **English (Mandatory):** All source code, identifiers, database tables/columns, API routes, JSON keys, code comments, docstrings, commit messages, and root docs (`AGENTS.md`, `SPEC.md`, `DECISIONS.md`, `PLAN.md`).
- **Portuguese (`pt-BR`):** Restricted to user-facing frontend UI copy, notifications, transactional emails, PDF templates, `README.md`, and catalog seed data.

---

## 2. Spec & Plan Sync

- Read `PLAN.md`, `SPEC.md`, and `DECISIONS.md` before modifying domain logic, schemas, or API contracts.
- When requirements, database models, state machines, or architecture change, update `SPEC.md`, `DECISIONS.md` (ADRs), and `PLAN.md` **first**, then implement the code.
- Keep `PLAN.md` checkboxes and handoff notes synchronized after completing each phase.

---

## 3. CLI-First & Dependency Management

- **Always use official CLIs** instead of hand-writing config or lockfiles (`uv.lock`, `pnpm-lock.yaml`):
  - Backend deps: `uv add --project backend <pkg>` (or `--dev`)
  - Migrations: `docker compose -f docker-compose.dev.yml exec backend uv run alembic revision --autogenerate -m "<msg>"` and `upgrade head`
  - Frontend deps: `pnpm --dir frontend add <pkg>` (or `-D`)
  - UI primitives: `pnpm --dir frontend dlx shadcn@latest add <component> -y`
- Target **latest official stable (GA)** releases only (no `alpha`, `beta`, `rc`, or `canary`).

---

## 4. Code Quality & Architecture Standards

- **Backend (Python 3.12+ / FastAPI):**
  - Modern typing (`list[str]`, `str | None`, `type Alias = ...`); zero `Any` and zero `# type: ignore` (`mypy --strict`).
  - Thin routers (`router.py` only parses/validates, injects `CurrentTenantContext` + `AsyncSession`, and delegates to `service.py`).
  - 100% SQLAlchemy 2.0 (`Mapped[T]`, `mapped_column`, `select(...)`, explicit `lazy="raise"` or `lazy="selectin"`). Repositories flush only; services own `commit()`.
  - Raise typed `DomainError` subclasses (`application/problem+json` RFC 7807) — never `HTTPException` in domain/service/repository layers.
  - Use `structlog` with `X-Correlation-ID` propagation; never use `print()`.
  - Keep monetary values in integer centavos (`_cents`) and enforce role-segregated Pydantic v2 schemas (`cost_price_cents` / `margin_percent` stripped for `TECHNICIAN` and `PUBLIC_CLIENT`).
- **Frontend (Next.js App Router / TypeScript):**
  - `strict: true` and `noUncheckedIndexedAccess: true`; zero `any`.
  - Use TanStack Query v5 (`useQuery`, `useInfiniteQuery`, `useMutation`) via `frontend/src/lib/api-client.ts`, plus React Hook Form + Zod for forms.
  - Never expose demo UI or auto-login when `demo_mode_enabled` is `false` (`/api/v1/system/config`).

---

## 5. Git & Secrets Hygiene

- Never commit `.env`, `.env.prod`, API keys, passwords, tokens, or certificates. Only sanitized `.env.example` / `.env.prod.example` templates belong in Git.
- Use clean, atomic **Conventional Commits** (`feat(...)`, `fix(...)`, `docs(...)`, `chore(...)`).
- Never run `git push`, `git reset --hard`, or destructive remote/database actions without explicit user confirmation.

---

## 6. Definition of Done (Quality Gate)

Before marking any task or phase complete, run the relevant checks after the final edit and confirm all exit `0`:

```bash
# Backend
uv run --project backend ruff check backend/src backend/tests
uv run --project backend ruff format --check backend/src backend/tests
uv run --project backend mypy --config-file backend/pyproject.toml backend/src backend/tests --strict
uv run --project backend pytest backend/tests -v

# Frontend
pnpm -C frontend exec tsc --noEmit
pnpm -C frontend lint
pnpm -C frontend build

# Docker Compose
docker compose -f docker-compose.dev.yml config --quiet
docker compose -f docker-compose.prod.yml --env-file .env.prod.example config --quiet
```

After UI changes, provide the local preview command (`docker compose -f docker-compose.dev.yml up --build --watch` or `pnpm -C frontend dev`) and target URL.
