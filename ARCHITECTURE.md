# Architecture

## Stack

- **Repo**: um app Next.js na raiz (sem workspaces nem turbo); tooling compartilhado vem do npm (`@cbrl/*`).
- **Frontend**: Next.js 16 (App Router) + React 19 + Tailwind 4 + shadcn (Radix UI).
- **Auth**: Supabase Auth, só Google (OAuth PKCE via `@supabase/ssr`). O servidor confia só em `getClaims()` (JWT verificado); sessão renovada no `src/proxy.ts`.
- **DB**: Postgres no Supabase — tabelas de estado são a fonte de verdade ([ADR 0022](./docs/decisions/0022-sem-event-sourcing-data-api.md)); a base de produtos (`@/product`) mora no mesmo banco. O app não tem credencial de banco: fala com o Data API (`@/shared/db`) como `anon`/`authenticated`, e o isolamento por org vem do RLS a partir do JWT. Escrita atômica = função SQL (`rpc()`). Migrations SQL em `supabase/migrations/`.
- **Deploy**: Vercel (`gru1`) + Supabase (`sa-east-1`); migrations só pelo CI (GitHub Actions). Runbook: [`docs/production.md`](./docs/production.md); decisão: [ADR 0020](./docs/decisions/0020-supabase-vercel.md).
- **Testing**: Vitest (unit, co-located `*.test.tsx`) + pgTAP (`supabase/tests/database/`: RLS, grants e funções SQL) + Playwright (E2E em `tests/e2e/`, contra o stack Supabase local).
- **Node**: 26 LTS (see `.nvmrc`; `engines.node` is `26.x`).

## Layout

| Path                         | Purpose                                                                             |
| ---------------------------- | ----------------------------------------------------------------------------------- |
| `src/`                       | Next.js app: routes, UI, auth, domain kernel, acesso ao Data API (`@/shared/db`).   |
| `src/product/`               | Base soberana de produtos (`@/product`) — schema, Port + adapter e engine próprios. |
| `supabase/migrations/`       | Migrations SQL (Supabase CLI) de todas as tabelas, RLS e funções.                   |
| `supabase/tests/database/`   | pgTAP: RLS, grants e funções SQL.                                                   |
| `tests/e2e/`, `tests/smoke/` | Playwright: E2E contra o stack Supabase local; smoke pós-deploy.                    |

## Data flow

```
browser ──(OAuth PKCE, Google)──► Supabase Auth
                                         │
                                         ▼ (code)
/auth/callback ──exchange──► cookies de sessão (@supabase/ssr)
                                         │
src/proxy.ts ──refresh──► sessão renovada a cada request
                                         │
RSC / actions / route handlers ──getClaims()──► SessionUser ──► Data API como authenticated (RLS)

crons (Vercel Cron, Bearer $CRON_SECRET) / webhooks (Stripe) ──► Data API com a chave secreta (serviceDb)
```

## Aliases & folder pattern

See [`CLAUDE.md`](./CLAUDE.md) — canonical for the `@/*` alias, the layout table and the feature-slice rules.

## When to scale

- **Vercel Hobby → Pro**: Hobby só agenda cron diário; notificações horárias (hoje atrás de flag desligada) exigem Pro.
- **Supabase**: acompanhar conexões do transaction pooler (6543), tamanho do banco e backups (point-in-time depende do plano).
- **Separar um serviço** quando jobs em background precisarem de compute de longa duração (fora do limite de execução das funções da Vercel).
