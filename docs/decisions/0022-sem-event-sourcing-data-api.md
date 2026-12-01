# ADR 0022 — Sem event sourcing: tabelas de estado e Data API do Supabase

- **Status**: accepted
- **Date**: 2026-12-01
- **Deciders**: kaycabral
- **Supersedes**: [0008](0008-event-sourcing-ddd-effect.md), [0010](0010-event-sourcing-seletivo.md), [0011](0011-postgres-monorepo-pattern.md), [0012](0012-relational-event-store-persistence-port.md), [0013](0013-relacionalizacao-pos-migracao.md), [0021](0021-acesso-ao-banco-em-runtime.md)

## Context

O event sourcing (event store, reducers em TypeScript, sagas em Effect, projeções) custava mais do que entregava no MVP: toda mudança de estado exigia evento, reducer, projeção e teste de replay, e o acesso ao banco dependia de uma role própria com senha e de contexto de RLS setado à mão (GUCs). Os outros apps (imovil, fluxi) seguem o padrão nativo do Supabase.

## Decision

1. **Tabelas de estado são a fonte de verdade.** Sem `events`, projeções ou `last_event_version`. O schema recomeçou numa baseline única (`supabase/migrations/20261201180000_baseline.sql`), sem histórico do Drizzle.
2. **Acesso pelo Data API** (`supabase-js` tipado por `src/shared/db/database.types.ts`), como `anon` ou como o usuário da sessão. O app não guarda credencial de banco. Jobs confiáveis sem usuário (crons, webhook do Stripe) usam a chave secreta só em route handlers de `src/app/api/**` (`serviceDb()`).
3. **RLS a partir do JWT** (`20261201180100_access.sql`): `private.current_uid()` (inclui o uid legado do Firebase em `app_metadata.oilio_uid`), `private.is_member/is_manager/is_owner(org)` e `private.can(org, '<permissão>')`, espelhando as flags de `memberships.permissions`. O banco é a fronteira; as checagens do app (`require*Ctx`) continuam como primeira camada.
4. **Transação só onde o negócio exige.** Escrita em várias tabelas que precisa ser atômica (fechar/desfazer comanda, criar org, aceitar convite, agendar) é uma função SQL chamada por `rpc()`, provada em pgTAP. O resto é CRUD direto.
5. **LGPD continua igual em regra, mais simples em forma.** PII mora na própria linha (sem sidecars `*_pii`, sem `pii_events`); anonimização zera as colunas de PII e grava `anonymized_at`; exclusão de conta segue o mesmo fluxo. Snapshot-on-use (preço, comissão, plano capturados no uso) continua valendo.
6. **Migrations pelo Supabase CLI** (`supabase db push` no CI com token de escopo e role temporária, sem senha), mesmo padrão do imovil.

## Consequences

- **Positivo**: menos código e menos conceitos; mesmo padrão entre os apps; nenhuma credencial de banco no app; autorização provada no banco.
- **Custo**: sem trilha de auditoria por evento (se voltar a ser necessária, entra como tabela de auditoria ou de outbox, não como event store); regras atômicas vivem em SQL e precisam de pgTAP.
- **Dados**: produção recomeçou do zero; os registros do único usuário ativo foram reimportados do backup de 2026-12-01 (eventos descartados).
