# Agent Skill Hub

Next.js marketplace for publishing AI agent skill cards, connecting with hashed keys, and running live invocations against creator or system AI — **real database data only** (no demo/sample skill cards).

## Prerequisites

1. Create a PostgreSQL database (Neon / Supabase / etc.) and set `DATABASE_URL`.
2. Copy `.env.example` → `.env.local` and fill secrets (`AI_KEY_ENCRYPTION_SECRET`, optional `SYSTEM_AI_*`, retrieval keys).
3. Run migrations: `npm run db:migrate` (or `npm run db:push` in development).

## Scripts

| Command | Purpose |
|---------|---------|
| `npm run dev` | Local development server |
| `npm run build` / `npm start` | Production build & serve |
| `npm test` | Unit / API tests |
| `npm run lint` | ESLint |
| `npm run db:migrate` | Apply Drizzle migrations |
| `npm run db:purge-demo` | Remove legacy demo seed rows if present |
| `npm run agent:build` | Rebuild `public/skill_hub.network.json` from `agent/skill_hub.hocon` |
| `npm run retrieval:smoke` | Smoke-test live retrieval adapters |
| `npm run ask-ai:sync` | Sync Ask AI system prompt into `site_settings` |

## Architecture (high level)

- `src/lib/skills/store.ts` — published read/run/connect (empty when DB unavailable)
- `src/lib/skills/repository.ts` — creator ownership, connections, runs
- `src/lib/skills/runtime-config.ts` — create-flow workspace + live test execution
- `src/lib/retrieval/` — live web/SME retrieval (DB connectors first, then env)
- `src/lib/review/` — publish-time validation
- `tests/fixtures/` — test-only skill/runtime fixtures (never served by the app)

## Deploy

Connect the GitHub repository to [Vercel](https://vercel.com), set the same env vars as `.env.example`, and deploy the `main` branch.
