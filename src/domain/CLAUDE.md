# src/domain — Domain kernel

O anel mais interno do app: types/schemas do modelo, value objects e regras puras. Consumido por `features/*` e `shared/*`; é a fonte da verdade do modelo.

## Regras (enforçadas por lint — `@cbrl/eslint-config` layering)

- **100% puro.** Sem React/Next, sem I/O (DB, auth, `server-only`), sem `@/shared/*`, sem `@/features/*`, sem `@/app/*`. Dependência só desce até aqui. A parede de layering quebra o build se violar.
- **Sem I/O.** Acesso a dado vive em `shared/db` ou em `features/*/adapters`. O domínio só calcula/decide/projeta.
- **Mutation-tested.** É onde a mutation testing paga (lógica pura, sem emulador) — ver `stryker.conf.json` (mira `src/domain/**`).

## ⚠️ Mudança de tipo → atualizar schema Postgres

Se um tipo aqui mapeia uma tabela do Postgres, qualquer mudança (campo, nullability, enum) **exige uma migration em `supabase/migrations/`, regenerar `src/shared/db/database.types.ts` (`pnpm db:types`) e ajustar o mapper em `src/shared/db/mappers/` na mesma PR** — e a policy RLS se a coluna entra no escopo de org. As constraints (CHECK/FK/NOT NULL) são a fonte de integridade no banco.

## Invariante de campo obrigatório → vive no núcleo, não na casca (#1283)

Um campo **obrigatório de negócio** não pode aceitar o zero-value (`''`, número fora de range, `[]`) só porque o schema zod cru permite. A invariante mora no **núcleo** (schema do domínio + CHECK no banco), não só no `parse*Form` do feature — senão todo write que pula o form (seed, import, função SQL) injeta zero-value como dado real. Onde o dado entra sem tipo (JSONB, input externo), o schema do domínio decoda (`.parse`/`.safeParse`) e o CHECK no banco recusa o write: as duas bordas falham rápido.

**Cadeia canônica** (tipo → domínio → CHECK → seed → teste), por classe de invariante:

- **String obrigatória** (id/label/nome): `z.string()` → `NonEmptyString` (em `@/domain/value-objects`) + `check('<t>_<c>_nonempty', char_length(btrim(col)) > 0)` na coluna escalar. Campo em JSONB livre: defesa só no domínio (sem CHECK viável). Campo em JSONB com discriminante: CHECK condicional (template `catalog_items_kind_shape`).
- **Valor monetário / contador** (`*Cents`, quantidades): `z.number()` → `MoneySchema` (int + nonNegative + brand `Money`) ou `NonNegativeInt` (`z.number().int().min(0)`), espelhando o `check(>= 0 / > 0)` que o banco já tem.
- **Zero-value legítimo no estado inicial** (caso `Address`): o tipo base aceita o zero-value (`EMPTY_ADDRESS`); a invariante vive num schema refinado (`CompleteAddress`) e no predicado `is<X>Complete`, usados onde "completo" é exigido.

**Não brandar por constraint.** `NonEmptyString` NÃO é branded: "não-vazio" é constraint, não semântica — o decode + CHECK já fecham a borda. Brand só para value object com semântica própria (`Money` = centavos não-negativos; `OrgId` = identidade). E **id de referência com FK** já é barrado contra `''` pelo banco (FK só aceita valor existente) — não adicionar CHECK nonempty redundante; a defesa nova só vale para ids/snapshots **sem FK** (uids globais).

## Promover pra package

Hoje é pasta do app (consumidor único = a web). Se um 2º consumidor nascer (`worker`/`api`/functions) que precise do kernel, extrair pra um pacote publicado é mecânico — só então o pacote se paga.
