@AGENTS.md

# oilio

Plataforma B2B pra negócios de serviço recorrente: um app Next.js na raiz do repo (sem workspaces nem turbo), com Supabase (Postgres + Auth). Visão geral e scripts em @README.md; arquitetura em `ARCHITECTURE.md`; decisões em `docs/decisions/` (ADRs).

## Layout

| Caminho                                                  | Papel                                                                                  |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `src/app`, `src/features`, `src/components`, `src/hooks` | App Next.js (App Router, feature slices)                                               |
| `src/domain`, `src/shared`                               | Tipos e regras puras de domínio; infra do app (Data API em `@/shared/db`)              |
| `src/product`                                            | Base soberana de produtos (`@/product`): GTIN, schema, Port + adapter Data API, engine |
| `supabase/migrations/`, `supabase/tests/database/`       | Migrations SQL (Supabase CLI) e pgTAP do acesso e das funções                          |
| `scripts/`                                               | Env local, seed, runner E2E, sync do catálogo Stripe                                   |
| `tests/e2e/`, `tests/smoke/`                             | Playwright (E2E contra o stack local; smoke pós-deploy)                                |
| `supabase/`, `docker/`                                   | Config do stack Supabase local; `stripe-mock` do E2E (compose)                         |

## Regras invioláveis

1. **Next.js: leia a doc local antes de codar.** `node_modules/next/dist/docs/` é a fonte de verdade; o conhecimento de treino está defasado.
2. **pnpm apenas.** Nunca `npm`/`yarn`/`bun`. Um `package.json` só; `pnpm-workspace.yaml` guarda só settings do pnpm (quarentena `minimumReleaseAge`).
3. **Aliases.** `@/...` pra tudo em `src/` (`@/product`, `@/shared/...`, `@/domain`), `@cbrl/<pkg>` pros pacotes compartilhados do npm. Nunca `../../`.
4. **Codebase em inglês.** Identificadores, mensagens de erro, logs, nomes de eventos.
5. **Zero comentário no código** (ADR 0018): `cbrl/no-non-doc-comments` é `error` em `src/` e `tests/`.
6. **ESLint: nunca desabilitar.** Sem `eslint-disable*` e sem `eslint-suppressions.json` (o `lint` falha se o arquivo existir).
7. **Tipagem sem escape hatch.** Sem `any`, `as any`, `as unknown as X`, `@ts-ignore`.
8. **Sem merge sem evidência de execução real** (spec E2E, log de `pnpm test` cobrindo o caminho, ou smoke manual descrito no PR). Ver `TESTING.md`.

## Gates

```bash
pnpm format:check
pnpm lint                     # guards + next typegen + eslint
pnpm typecheck
pnpm test                     # vitest unit (node + jsdom), catraca de cobertura
pnpm build                    # next build (withSentryConfig)
pnpm exec supabase test db --workdir .  # pgTAP: RLS, grants e funções SQL (exige db:start)
pnpm test:money               # milhares de vendas geradas: app e banco batem no centavo (exige db:start)
pnpm test:e2e                 # Playwright contra o stack Supabase local (exige db:start)
```

## Não-óbvio

- **Linker isolado do pnpm** (sem `node-linker=hoisted`): toda dependência importada precisa estar declarada no `package.json`.
- **Deploy**: Vercel (`gru1`, Root Directory = raiz do repo, build `next build`, `vercel.json` na raiz) + Supabase (Postgres + Auth, `sa-east-1`). Migrations só pelo CI (job `Deploy (migrate database)`, `supabase db push` com token de escopo, sem senha) — ninguém migra prod da máquina local. Deploy do app só pelo GitHub Actions (`main.yml`: migrations → upload sem domínio → smoke → promote; integração Git da Vercel desligada); preview só com a label `preview` no PR. Runbook: [`docs/production.md`](docs/production.md).
- **Postgres**: dev/seed/E2E no stack Supabase local (`pnpm db:start` aplica `supabase/migrations`; `db:reset` recria; `db:types` regenera os tipos). O app fala com o Data API como `anon`/`authenticated`, então o RLS vale como em prod.
- **Pacotes compartilhados**: `@cbrl/supabase` (auth, clients tipados, erros por SQLSTATE), `@cbrl/next` (headers/CSP/health), `@cbrl/log` (logger + request context), `@cbrl/br`, `@cbrl/design`, `@cbrl/env`, `@cbrl/testing`, `@cbrl/eslint-config`, `@cbrl/tsconfig` vêm do npm (fonte: `kaycabral/toolkit`). O app estende esses pacotes (wrapper fino com o específico do oilio) e não copia o código deles.
- **Origem**: extraído do monorepo `cbrl` em 2026-11-17 com histórico (`git filter-repo`); achatado pra raiz em 2026-11 (`apps/web` → raiz, `packages/product` → `src/product`). Issues e Wiki seguem no GitLab por enquanto. CI no GitHub Actions (`.github/workflows/`, fluxo em `docs/production.md`).

## Base de produtos (`src/product`)

Bounded context da base soberana de `Product` (cross-org, identificada por GTIN; brief 0049). Não importa nada do multi-tenant do app.

1. **Sem `orgId`, jamais.** A base é cross-org; o invariante zero-cross-org do ADR 0004 não se aplica (a constraint torna impossível vazar org pra base).
2. **`Product` ≠ `CatalogItem`.** Aqui só o intrínseco ao produto (descrição/foto/marca/medidas/NCM/CEST/uTrib); preço/estoque/fiscal do vendedor ficam no `CatalogItem`.
3. **`gtin` ≠ `sku`.** `gtin` é a chave canônica validada (GTIN-14); `sku` é identificador interno livre do `CatalogItem`.
4. **Escrita só do `service_role`** (enriquecimento) ou de função `SECURITY DEFINER`: o usuário logado só lê a base (#242).
5. **Constraints são do banco** (UNIQUE no GTIN-14, NOT NULL, enum), provadas no pgTAP contra o Postgres do stack local. 1 GTIN = 1 produto.
6. **Migrations** junto com as do app, em `supabase/migrations/`.
7. **Testes**: unit (`src/product/**/*.test.ts`, floor 100% de cobertura no `vitest.config.ts`); constraints provadas no pgTAP.
8. **Enriquecimento** roda num serviço privado (fora deste repo). Aqui só: a fila `product_enrichment_queue` (RPC `request_product_enrichment`, exige `canManageCatalog`), o despertar no banco (`private.wake_product_enrichment` via `pg_net`: na hora do pedido e por `pg_cron` a cada 5 min, só com item vencido na fila; token `oilio_enrich_token` no Vault, setado pelo CI) e a troca dos nomes provisórios do bipe (trigger em `products`). Não documentar fontes nem regras do enriquecimento neste repo.

## Importação de outros sistemas (`src/features/data-import`)

Leitura, login e mapeamento das fontes rodam num serviço privado (fora deste repo), como o enriquecimento. Aqui só: a tabela `data_imports` e as RPCs `start_customer_import`/`apply_customer_import`, `start_catalog_import`/`apply_catalog_import` e `discard_data_import` (só o dono; o catálogo entra na unidade ativa, com a escolha por item feita na revisão), a fila pgmq `data_imports` com as RPCs `import_job_*` (só `service_role`), o despertar via `pg_net` + `pg_cron` (token no Vault, URL setada pelo CI), o login por `DATA_IMPORT_URL`/`DATA_IMPORT_TOKEN` e a UI de revisão. A sessão da fonte fica no Vault só enquanto lê; a senha nunca chega ao banco. Não documentar endpoints, headers nem regras das fontes neste repo.

## Arquitetura — feature slices

Código de feature vive em `src/features/<slice>/{core,adapters,ui}` (dependência só desce: `ui→adapters→core`; rota em `app/` é casca-fina). core é puro (sem React/I/O), unit-testável; adapters fazem I/O; ui é componente humilde. Convenção canônica + vocabulário de sufixo + enforcement em [`PATTERNS.md` § Feature slices](PATTERNS.md#feature-slices-functional-core--imperative-shell). Parede de lint: `@cbrl/eslint-config/configs/layering.mjs` (violar = pipeline vermelho). Migração em burndown — `agenda` é a fatia de referência.

## Auth

Supabase Auth, só Google (OAuth PKCE; ADR [`0020`](docs/decisions/0020-supabase-vercel.md)). Clients, refresh de sessão, rotas e hook de login vêm do `@cbrl/supabase`; o específico do oilio vive em `@/shared/auth/`: `getSessionUser` (`session.ts`) confia só em `getClaims()` (JWT verificado) e devolve um `SessionUser` (`session-user.ts`, que mapeia o `SessionUser` do pacote: `uid`, `authUserId`, `email`, `displayName`, `picture`, `emailVerified`). `uid` é a identidade do app: conta nova usa o id do Supabase; conta migrada do Firebase carrega o uid legado em `app_metadata.oilio_uid` (só service role escreve). Callback OAuth em `src/app/auth/callback/route.ts` (`authCallbackRoute` + `upsertUser` no `onSession`); refresh de sessão em `src/proxy.ts` (`refreshSession`: "logado" só pelas claims verificadas, nunca pelo nome do cookie); gate de config em `isSupabaseConfigured` (`@cbrl/supabase`). Não existe `/api/session`. `/api/e2e-signin` (email/senha, `testSignInRoute`) é só de teste: 404 sem `ENABLE_TEST_AUTH=true` (que só o Playwright seta) e sempre 404 com `VERCEL_ENV=production`. Acesso a dados: ver § Dados.

## Multi-org — invariantes

Toda rota autenticada vive sob `(app)/` e o layout resolve o org via `getActiveOrgContext(uid)`, redirecionando pra `/onboarding` se o usuário ainda não tem org. **Não há gate global de onboarding** (brief 0008): o app é operável desde o signup; o setup acontece just-in-time pelos empty-states acionáveis (#987), e a completude só é exigida ao **publicar o self-booking** (`selfBookingPublished`, #988). O contexto é injetado client-side via `<OrgProvider>` — consuma com `useOrg()`.

**Invariantes não-negociáveis** (ver ADR [`docs/decisions/0004-multi-org-model.md`](docs/decisions/0004-multi-org-model.md) pra contexto e alternativas).

O **princípio** de isolamento é estável desde o V0; a **implementação** hoje é RLS no Postgres do Supabase ([ADR 0022](docs/decisions/0022-sem-event-sourcing-data-api.md)). Os dois separados abaixo.

_Princípio (estável):_

- **Sem cross-org query.** Nenhum read/write de produto cruza orgs. Toda query é escopada à org do contexto ativo; code review pode rejeitar PR que vaze escopo como violação de ADR.
- **Server actions usam `requireOrgCtx`/`requireManagerCtx`/`requireOwnerCtx`** antes de qualquer write — a autorização da aplicação é camada própria, não se confia só no isolamento do banco.
- **Troca de org ativo**: hoje só via o `currentOrgId` do usuário (sem UI no V0).
- **Dashboard cross-org fica fora do V0.** Owner com 2 orgs alterna; não há agregado.

_Implementação:_

- **Isolamento por RLS a partir do JWT** (ADR [`0022`](docs/decisions/0022-sem-event-sourcing-data-api.md)): cada tabela com `org_id` tem policies sobre `private.is_member(org_id)` / `private.can(org_id, '<permissão>')`; ninguém seta contexto à mão. A recusa cross-org e por papel vem do banco, provada em `supabase/tests/database/`.
- **Memberships / users**: `memberships` resolve o vínculo e as permissões; `users` é global, visível ao próprio usuário e a quem divide uma org com ele; o `currentOrgId` do usuário escolhe a org ativa.

## Dados

Tabelas de estado são a fonte de verdade — sem event sourcing (ADR [`0022`](docs/decisions/0022-sem-event-sourcing-data-api.md)).

- **Acesso**: `@/shared/db` — `sessionDb()` (usuário da sessão) e `anonDb()` (páginas públicas, depois de `connection()`), tipados por `database.types.ts` (`pnpm db:types`); `mappers/<tabela>.ts` convertem linha ↔ domínio; `must()` lança o erro do PostgREST e `@/shared/errors/classify` traduz o SQLSTATE em mensagem segura (ADR [`0015`](docs/decisions/0015-canonical-error-contract.md)). `serviceDb()` (chave secreta) só em `src/app/api/**` (cron, webhook).
- **Escrita atômica = função SQL** (`rpc()`), nunca várias chamadas encadeadas: fechar/desfazer comanda, criar org, aceitar convite, agendar. Cada função tem pgTAP. Venda fechada e caixa (`cash_movements`) só mudam por essas funções; o membro só escreve direto na venda aberta, nas colunas com grant.
- **Dinheiro**: centavos inteiros. O total da linha é calculado uma vez, ao escrever a linha (`withLineTotal`), e fica em `items[].totalCents`; quem lê uma venda gravada nunca recalcula. O banco recusa linha, subtotal, desconto, total ou pagamentos que não batem, e `close_order` recusa cobrar um total diferente do que a tela mostrou (`p_expected_total_cents`). Mudou a conta de um lado, muda dos dois: `pnpm test:money` compara.
- **Migrations**: SQL em `supabase/migrations/` (`supabase migration new`), `pnpm db:types` e commitar o tipo gerado; tabela/coluna nova = RLS + grant explícito (inclusive `service_role`: o projeto hospedado não dá privilégio default a ele, e o stack local agora também não) + caso no pgTAP. `GRANT SELECT, INSERT, UPDATE, DELETE ... TO service_role` em toda tabela nova; o pgTAP `service_role_grants` barra quem esquecer.
- **LGPD**: PII mora na própria linha; anonimizar = zerar as colunas de PII + `anonymized_at`. PII nunca em log nem em evento de analytics.
- **snapshot-on-use** continua: termos de uma definição (preço, comissão, plano) são capturados no registro transacional (`OrderItem.unitPriceCents`, `Appointment.*Snapshot`); editar a definição nunca retroage.
- **Efeitos de fechamento de comanda = fonte pura única (#B4)**: estoque, cota do plano, comissão e receita são decididos por funções puras em `@/domain/utils/order`, derivadas só dos itens; close e undo usam as mesmas funções (travado por `order-closure-invariants.test.ts`).

## RBAC

Papéis: `owner`, `manager`, `professional`, `receptionist`.

- **Cargos por org** (`org_roles`, Configurações → Cargos e permissões): 3 padrão editáveis (Gerente/Recepção/Profissional) + cargos criados. `memberships.role_id` aponta o cargo; `memberships.permissions` é cache sincronizado por trigger (o `private.can` não muda) e `memberships.access_kind` (tipo `AccessKind`) é o tipo de acesso derivado das flags (`canManageOperators` → manager, senão `canHaveAgenda` → member_operator, senão receptionist; `owner` só para `orgs.owner_user_id`). O banco não autoriza por `access_kind`: dono vem de `orgs.owner_user_id`, o resto das permissões ([ADR 0023](docs/decisions/0023-ids-texto-e-autorizacao-sem-role.md)). Escrita só pelas RPCs `create/update/duplicate/restore/delete_org_role` e `assign_member_role`.
- Gerente = dono, exceto excluir conta/empresa; ninguém além do dono mexe na membership do dono.

- `canManageOrg(role)` / `canInviteMembers(role)` em `@/domain/types/enums`.
- `assertRole(membership, ...allowed)` / `assertCanManage(membership)` em `@/shared/org/membership.ts` lançam `AuthzError` quando role insuficiente.

## Agenda — timezone

**Storage sempre UTC, display sempre em org timezone.** Helpers canônicos em `@/domain/utils/timezone`. **Nunca use `getUTCHours()`/`getHours()` direto em código de agenda/comanda** — sempre passe pela conversão.

Detalhes (helpers, invariants, limitações) em [`docs/timezone.md`](docs/timezone.md).

## Invite flow

Canal normalizado para **WhatsApp** (brief 0084) — o convite de membro concede papel (privilégio), então o **token assinado permanece** a trava (ao contrário do convite de cliente, público não-assinado).

1. Owner/manager cria invite via `/(app)/team` → informa só o **WhatsApp**; a server action gera token random e persiste o invite (hash sha256 + role + `expiresAt = now + 48h`) escopado por `org_id`; o **WhatsApp** (PII) fica na própria linha do convite e é zerado na anonimização (§ Dados — LGPD). Entrega via `wa.me` (reusa `@/features/team/core/member-invite`).
2. Link: `/invites/{orgId}/{inviteId}?token={raw}`.
3. Aceitar valida hash + expiry (+ `emailVerified` da conta Google, higiene) e cria Membership server-side. **Sem match por email/telefone** — identidade é **first-accept-wins**: o primeiro Google que aceita com token válido fica amarrado (`acceptedByUid` write-once, 1-uso), garantido pela CHECK `invites_acceptance_consistency`. O WhatsApp é canal de entrega, não chave de aceite.
4. Telemetria de funil PII-zero (`member_invite_issued`/`_opened`/`_accepted`, tabela `member_funnel_events`).

## Forms + Server Actions

Toda mutation server-side **deve** ser disparada por `<form action={serverAction}>` com `<button type="submit">`. Pattern canônico + anti-patterns banidos em [`PATTERNS.md` § Forms + Server Actions](PATTERNS.md#forms--server-actions-progressive-enhancement). Refs: incidente #763, refactor #936.

## Testes

Convenções universais em [`TESTING.md`](TESTING.md). Especificidades do scheduling (Playwright layout, stack Supabase local, isolation, integração Postgres) em [`docs/e2e-conventions.md`](docs/e2e-conventions.md). Como rodar (e o que cada script sobe sozinho) em [`README.md` raiz § Scripts](README.md#scripts).

**Invariantes de dados são provadas contra Postgres real, não mockadas** — testes de RLS/constraint/funções SQL são pgTAP (`supabase/tests/database/`) contra o stack Supabase local (e no CI), nunca contra um banco mockado. O isolamento cross-org e os CHECK/FK/UNIQUE são recusados pelo **banco**, e o teste prova isso de verdade.
