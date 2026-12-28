# Oilio

Plataforma **B2B cross-category** pra negócios de serviço recorrente, com **assinatura como capacidade nativa e mais profunda** e **funil Tier 3 → Tier 2 → Tier 1 como produto** — sem excluir quem opera em Tier 2 (recorrência informal) ou Tier 3 (avulso). Multi-tenant, multi-vertical cruzando categorias estruturalmente diferentes (**Barbearia + Estética Automotiva** ativos hoje; arquitetura pronta pra pet, fitness, autocenter). Codinome `scheduling`; nome final do produto será definido antes do lançamento.

## Documentação

A [Wiki do projeto](https://github.com/cbrl-dev/cbrl/wiki) é a **fonte canônica** de decisões estratégicas, visão de produto, roadmap, análise competitiva e dores dos clientes-âncora.

Docs técnicos locais:

- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — stack real (Next.js 16 + Supabase/Postgres na Vercel), layout, fluxo de dados.
- [`docs/decisions/`](./docs/decisions/) — ADRs específicos do scheduling.
- [`TESTING.md`](./TESTING.md) — filosofia de testes canônica.
- [`PATTERNS.md`](./PATTERNS.md) — padrões de código canônicos.

## Pré-requisitos

- **Node** na versão do `.nvmrc` (26 LTS) e **pnpm** na versão do `packageManager` (o Node 26 não traz Corepack: instale o pnpm à parte). Depois: `pnpm install` na raiz.
- **Docker** — o stack Supabase local (Postgres + Auth) e o `stripe-mock` do E2E rodam em containers.
- **Supabase CLI** (`supabase`) no `PATH` — usado pelo `db:start`/`db:stop`.

## Scripts

Todos rodam da raiz do repositório.

```bash
# Stack Supabase local (Docker): API 55321, Postgres 55322, Studio 55323.
# Config em supabase/config.toml. Aplica as migrations; o app fala com o
# Data API como anon/authenticated, então o RLS vale em dev como em prod.
pnpm db:start

# Grava URL/chaves do stack local no .env.local (cria a partir do
# .env.example se faltar; preserva as outras linhas).
pnpm db:env

# Recria o banco local e reaplica as migrations.
pnpm db:reset

# Regenera os tipos do banco (src/shared/db/database.types.ts).
pnpm db:types

# Derruba o stack.
pnpm db:stop
```

```bash
# Next.js dev server (porta 3005) — com o stack local no ar
pnpm dev
```

```bash
# Edge Functions locais (NFC-e). Roda com NFCE_SEFAZ_MODE=fake
# (supabase/functions/local.env): a SEFAZ é simulada em memória e o
# certificado é gerado na hora, então emitir e cancelar funcionam sem
# certificado nem CSC reais. A função recusa esse modo em produção.
# Com NFCE_SEFAZ_FAKE_OUTAGE=true a autorização falha de propósito, para
# testar a contingência offline e a fila de reenvio.
pnpm functions:serve
```

```bash
# Build de produção
pnpm build
```

```bash
# Typecheck
pnpm typecheck
```

```bash
# Vitest (unit)
pnpm test
```

```bash
# pgTAP: RLS, grants e funções SQL contra o stack local (exige db:start)
pnpm exec supabase test db --workdir .
```

```bash
# Milhares de vendas geradas: o app e o banco precisam bater no centavo
# (exige db:start). --seed e --sales mudam os casos.
pnpm test:money
```

**O `test:e2e` exige o stack local no ar** (`db:start`). O runner (`scripts/e2e.ts`) sobe um `stripe-mock` efêmero (Docker; o billing fala com ele no lugar do Stripe), builda e sobe o Next em modo produção apontado pro Data API do stack local (o RLS vale como em prod) e roda o Playwright. O login nos specs passa pela rota de teste `/api/e2e-signin`, que só existe com `ENABLE_TEST_AUTH=true` — setado apenas pelo `webServer` do Playwright.

```bash
# Playwright (E2E) — chromium é o único projeto ativo.
pnpm test:e2e
pnpm test:e2e:critical   # só @critical (subset local; o CI roda a suíte completa)
```

**Dados de teste prontos pra desenvolvimento manual.** Em vez de recriar
tenant, serviços e agendamentos na mão toda vez, rode o seed: cria a
**Barbearia do Zé** (2 unidades, 4 serviços, 3 profissionais, 4 clientes,
agendamentos de ontem/hoje/amanhã, 1 plano + assinatura) e as demais orgs de
exemplo. É idempotente e os agendamentos são recalculados relativos a _hoje_ a
cada execução.

```bash
# Pré-requisito: stack local no ar (db:start) e .env.local gerado (db:env).
pnpm db:seed
```

Pra entrar: as personas semeadas (ex.: **Zé Owner**, `dev@cbrl.local`) têm
identidade no Auth local com senha `oilio-local-dev`. Login por email/senha só
existe no stack local — produção é só Google. A tela `/login` só oferece Google;
pra entrar como persona, ponha `ENABLE_TEST_AUTH=true` no `.env.local`
(nunca em Vercel) e, com o app aberto em `http://localhost:3005`, rode no console
do browser:

```js
await fetch('/api/e2e-signin', {
  method: 'POST',
  body: JSON.stringify({ email: 'dev@cbrl.local', password: 'oilio-local-dev' }),
})
```

e recarregue a página. Pra testar o cadastro do zero, é
só criar uma conta nova normalmente — o seed é aditivo e não toca em contas que
não criou.

Produção (Vercel + Supabase, migrations só pelo CI): ver [`docs/production.md`](./docs/production.md).

## Origem e pendências

Extraído do monorepo `cbrl` em 2026-11-17 com histórico (`git filter-repo`): `apps/oilio/web` → `apps/web`, `apps/oilio/docs` → `docs`, `packages/product` mantido; em 2026-11 o repo foi achatado (`apps/web` → raiz, `packages/product` → `src/product`, sem workspaces nem turbo). As cópias vendorizadas (`@oilio/{tsconfig,eslint-config,env,testing,design}`) foram substituídas pelos pacotes publicados no npm `@cbrl/{tsconfig,eslint-config,prettier-config,commitlint-config,env,testing,design}` (fonte: `kaycabral/toolkit`). Depois, as cópias de auth Supabase, headers/CSP, logger e utilitários BR também foram trocadas por `@cbrl/{supabase,next,log,br}`. Em 2026-12 o event sourcing saiu e o acesso ao banco passou a ser só pelo Data API ([ADR 0022](./docs/decisions/0022-sem-event-sourcing-data-api.md)).

Em 2026-11-18 a produção saiu de GCP/Firebase pra Supabase + Vercel ([ADR 0020](./docs/decisions/0020-supabase-vercel.md)), e o CI/CD foi portado pro GitHub Actions (`.github/workflows/`): um pipeline reutilizável (`checks.yml`) chamado por PR, `main` e nightly, com `Deploy (migrate database)` e o smoke pós-deploy (`smoke.yml`, `Smoke (production)`) como gates do deploy da Vercel. Fluxo em [`docs/production.md`](./docs/production.md#fluxo-de-uma-mudança).

**Pendências:**

- Gates de qualidade ainda fora do CI: knip, depcruise, type-coverage, mutation (Stryker) — os scripts existem (`pnpm knip`, `pnpm type-coverage`, `pnpm mutation`), mas não bloqueiam PR.
- Issues e a Wiki (briefs, PRDs) continuam no GitLab por enquanto.

## License

Proprietary. © 2026 cbrl-dev. All rights reserved. Ver [`LICENSE`](./LICENSE).
