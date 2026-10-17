# ProductDesignOS

ProductDesignOS (Dooniq) is an inspiration-to-marketplace product for discovering, remixing, and commissioning designs across digital and physical categories.

See [docs/00-overview.md](docs/00-overview.md) for the product direction and [docs/16-launch-checklist.md](docs/16-launch-checklist.md) for remaining launch work.

## Monorepo & Services

- Monorepo with npm workspaces
- `apps/web`: Dooniq product frontend (Next.js, TypeScript, Tailwind CSS). It currently host-routes the ProductDesignOS company site at `productdesignos.com`; it becomes `apps/company` only when the company site needs an independent release cycle.
- `apps/company` (planned): ProductDesignOS company frontend for brand, team, partnerships, and deals.
- `services/core-api`: the Rust/Axum product API. Owns catalog, auth, AI jobs, social/boards, and commerce.
- `services/core-api/migrations`: PostgreSQL schema and seed migrations used by Docker Compose.
- `packages/ui`: shared tokens and primitives
- `infra`: Docker Compose and app Dockerfiles

The deployed product backend is a single Rust service. The frontend split is deferred while both domains share a deployment and data model.

## Run Locally

Start the complete local stack (web, Rust API, Postgres, Redis):

```bash
docker compose -f infra/docker-compose.yml up --build
```

The web app runs on `http://localhost:3000`; the Rust core API health endpoint is `http://localhost:4100/health`. For frontend-only iteration, run `npm install` then `npm run dev`; the web app expects the API at `/core-api` by default.

## Environment

Create `.env.local` in `apps/web` when using a remote API:

```bash
NEXT_PUBLIC_CORE_API_URL=https://your-core-api-host
NEXT_PUBLIC_ANALYTICS_ENABLED=false
```

For self-hosted production settings, copy `infra/prod/.env.example` to `.env` in `infra/prod` and set domains, database password, JWT secret, and optional AI provider credentials.

`AI_PROVIDER=stub` works without API credentials. Set `AI_PROVIDER=openai` and `OPENAI_API_KEY` in `infra/prod/.env` to enable real image generation.

## Scripts

```bash
npm run dev
npm run build
npm run lint
npm run test
npm run typecheck
```

## Seed Content

Seed categories and launch designs live in `services/core-api/migrations`; the web mock catalog is only an offline fallback.

## Docker

```bash
docker compose -f infra/docker-compose.yml up --build
```

To build, start, and smoke-test the full local stack in one command:

```bash
bash scripts/test-stack.sh
# or, from Git Bash/WSL:
npm run test:docker
```

It checks the Dooniq frontend (`3000`) and Rust core API (`4100`); Postgres and Redis are Compose dependencies.

## Production Deploy

For a Linux home server, use the production profile in `infra/prod`.

```bash
cd infra/prod
cp .env.example .env
docker compose --env-file .env up -d --build
```

Point your domain DNS `A` record to the home server public IP, forward ports `80` and `443`, then add the GitHub Actions secrets listed in `infra/prod/README.md`.

## Notes

The MVP uses PostgreSQL for product data and credits. Before public launch, configure a real AI key, durable image storage, paid checkout, production-grade session handling, and real social/contact details.
