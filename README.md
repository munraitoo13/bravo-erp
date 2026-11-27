<div align="center">

# Bravo ERP

**ERP técnico e comercial multi-tenant para empresas de segurança eletrônica e CFTV**

[![Python 3.12+](https://img.shields.io/badge/Python-3.12%2B-3776AB?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Async-009688?style=flat-square&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![Next.js](https://img.shields.io/badge/Next.js-16-000000?style=flat-square&logo=next.js&logoColor=white)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-f59e0b?style=flat-square)](https://opensource.org/licenses/MIT)

</div>

---

## Visão Geral

O **Bravo ERP** substitui planilhas manuais por uma plataforma integrada para operações de CFTV (analógico **Intelbras Multi-HD MHDX** e IP **NVD / PoE**): dimensionamento automático de engenharia, gestão de catálogo e estoque, propostas comerciais com aprovação pública, ordens de serviço em campo e rastreio de garantias.

---

## Principais Recursos

- **Motor de Dimensionamento CFTV:** calcula armazenamento (WD Purple com margem de 15%), alocação híbrida de canais BNC/IP, fontes 12V / switches PoE, queda de tensão em cabo e lista de materiais (BOM).
- **Catálogo & Estoque Seguro:** criação/edição com especificações técnicas por categoria, importação de catálogo base e reserva atômica via `SELECT ... FOR UPDATE` sem *deadlocks*.
- **Propostas & Verificação Criptográfica:** portal público sem login (`/p/[token]`), geração assíncrona de PDF (WeasyPrint), QR Code e verificação pública por hash `SHA-256`.
- **Ordens de Serviço & Cofre de Seriais:** checklist de campo, upload de fotos no MinIO/S3, registro de números de série e radar preventivo de garantia (11 meses).
- **Multi-Tenancy & Segurança:** isolamento por organização (`organization_id` + *guard* SQLAlchemy), redação de custos/margens por perfil (`OWNER` vs `TECHNICIAN`), cookies `HttpOnly` com rotação de *refresh token*, rate limiting e recuperação de senha via SMTP.

---

## Arquitetura

```mermaid
flowchart LR
    UI["Next.js 16 (Frontend)"] --> API["FastAPI (Monólito Modular)"]
    API --> PG[("PostgreSQL 17")]
    API --> RD[("Redis 7")]
    API --> S3[("MinIO / S3")]
    PG -. "Outbox (SKIP LOCKED)" .-> WK["Taskiq Worker & Scheduler"]
    RD --> WK
    WK --> S3
    WK --> SMTP["SMTP / Mailpit (dev)"]
```

- **Módulos (`backend/src/modules/`):** `tenants`, `catalog`, `sizing`, `quotes`, `work_orders` e `tasks`.
- **Padrões:** valores monetários em centavos inteiros (`_cents`), IDs em `UUIDv7`, erros em RFC 7807 (`application/problem+json`) e logs estruturados (`structlog` + `X-Correlation-ID`).

---

## Stack

| Camada | Tecnologias |
| :--- | :--- |
| **Backend** | Python 3.12+, FastAPI, SQLAlchemy 2.0 (`AsyncSession`), Pydantic v2, Alembic |
| **Dados & Fila** | PostgreSQL 17, Redis 7, Taskiq, MinIO (`aioboto3`) |
| **Documentos & E-mail** | WeasyPrint, Jinja2, `qrcode`, SMTP padrão (`Mailpit` em `dev`) |
| **Frontend** | Next.js 16 (App Router), React 19, TypeScript strict, Tailwind CSS v4, `shadcn/ui`, TanStack Query v5, React Hook Form + Zod |
| **Qualidade** | Ruff, Mypy (`--strict`), Pytest + Testcontainers, ESLint |

---

## Como Rodar

### Desenvolvimento (`dev`)

Inclui hot-reload, migrations + seed automáticos das contas de teste e Mailpit:

```bash
cp .env.example .env
docker compose -f docker-compose.dev.yml up --build --watch
```

> **Dica:** para rodar o frontend direto no host (build/HMR mais rápido) mantendo a infraestrutura no Docker, suba os demais serviços no Docker e rode `pnpm -C frontend dev`.

### Produção (`prod`)

Sem contas ou interface de demonstração, com Redis autenticado e imagens multi-stage:

```bash
cp .env.prod.example .env.prod
# Preencha segredos fortes, URLs reais e COOKIE_SECURE (true em HTTPS; false apenas em HTTP local)
docker compose -f docker-compose.prod.yml --env-file .env.prod up --build -d
```

### Serviços Locais (`dev`)

| Serviço | URL | Observação |
| :--- | :--- | :--- |
| **Frontend** | `http://localhost:3000` | Interface web |
| **API Docs (Swagger)** | `http://localhost:8000/api/v1/docs` | Desativado em `prod` |
| **Healthcheck** | `http://localhost:8000/api/v1/health/ready` | Valida Postgres e Redis |
| **Mailpit (E-mails)** | `http://localhost:8025` | Caixa de entrada local (`dev`) |
| **MinIO Console** | `http://localhost:9001` | Credenciais em `.env.example` |

---

## Quality Gate

```bash
uv run --project backend ruff check backend/src backend/tests
uv run --project backend ruff format --check backend/src backend/tests
uv run --project backend mypy --config-file backend/pyproject.toml backend/src backend/tests --strict
uv run --project backend pytest backend/tests -v
pnpm -C frontend exec tsc --noEmit && pnpm -C frontend lint && pnpm -C frontend build
```

---

## Documentação

- [`SPEC.md`](./SPEC.md) — Schema do banco (ERD), fórmulas de dimensionamento, máquinas de estado e contratos da API.
- [`DECISIONS.md`](./DECISIONS.md) — Architecture Decision Records (ADRs 001–007).
- [`PLAN.md`](./PLAN.md) — Roadmap e histórico de execução por fase.

---

## Licença

MIT License.
