# ADR 0023 — Ids em `text`, datas tipadas e autorização sem `memberships.role`

- **Status**: accepted
- **Date**: 2026-12-05
- **Deciders**: kaycabral
- **Refs**: #206, [0022](0022-sem-event-sourcing-data-api.md)

## Context

Consultas em prod (Os Magalhães, 05/12) esbarraram em três pontos de modelagem: ids em `text` que parecem uuid, datas em `text` em `appointments`, e `memberships.role` lido como "cargo" quando é um tipo derivado das permissões. Levantamento em prod no mesmo dia:

- Todas as colunas de id do schema `public` são `text`; nenhuma é `uuid`. Os ids de entidade (orgs, units, customers, appointments, catálogo…) são todos uuid em formato. `users.uid` mistura uuid (contas novas) e uids do Firebase (10 de 22 contas).
- O único cruzamento `text` × `uuid` é `users.uid` ↔ `auth.users.id`, e ele é inerente: conta migrada carrega o uid legado em `app_metadata.oilio_uid`.
- `appointments.created_at/updated_at` e `users.birth_date` eram as únicas datas em `text`; todos os valores convertem.
- `role = 'owner'` batia 100% com `orgs.owner_user_id`.

## Decision

1. **Ids continuam `text`, por decisão.** O schema é uniforme, e o `uid` do Firebase obriga `text` em `users.uid` e em toda coluna que o referencia. Converter só os ids de entidade para `uuid` mudaria cerca de 66 colunas, a assinatura de todas as RPCs (`p_org_id text`…) e as fixtures de teste (ids legíveis como `org-m`), sem ganho mensurável na nossa escala. Id novo continua nascendo de `gen_random_uuid()::text` / `crypto.randomUUID()`.
2. **Integridade vem de FK, não de tipo.** Toda referência a usuário ou org tem FK (`20261209100000_schema_hygiene.sql`); as que ficam sem FK são intencionais: eventos de funil (append-only, sobrevivem à entidade), ids do Stripe, `series_id` e referências a itens dentro de JSON.
3. **Datas são `timestamptz` (instante) ou `date` (dia civil).** Nada de data em `text`.
4. **Tabelas no plural** (`product` → `products`).
5. **O banco não decide nada por `memberships.role`** (`20261209110000_authz_without_role.sql`). Dono = `orgs.owner_user_id` (`private.owner_uid`, `private.is_owner`); o resto = flags de `memberships.permissions` (`private.can`). `role` virou rótulo 100% derivado: o trigger grava `owner` só para o dono da org e recusa `owner` para qualquer outro usuário, e o resto sai de `private.role_kind(permissions)`.

## Consequences

- **Positivo**: quem consulta o banco (gente ou agente) não cai em data como texto nem em "cargo" que não é cargo; ninguém, nem um gerente, consegue gravar `role = 'owner'` para se promover.
- **Custo**: joins com `auth.users` seguem exigindo `::text`, e isso é aceito.
- **Pendente (fase 2)**: o app ainda lê `memberships.role`, `invites.role` e `member_funnel_events.role` (tipo `Role`). Removê-las ou renomeá-las para `access_kind` exige refatorar o app inteiro e fica para um PR próprio.
- **Fase 2 (parcial)**: convite revogado ou expirado mantém o WhatsApp e o nome como histórico (o trigger `invites_erase_closed_pii` da `20270125100000_invite_pii_on_close.sql` saiu na `20270201100000_keep_invite_history.sql`); a PII do convite só é zerada na anonimização da org. A leitura diária de `orgs` já pagina. Renomear/remover `role` exige expand/contract em dois deploys (as migrations rodam antes do app ser promovido, então um rename direto derruba o app em produção nessa janela) e segue pendente.
- **Não feito, registrado**: `orgs` tem `org_id` (PK, alvo das FKs) e `id` (cópia sem unicidade); unificar é cosmético e mexe em todas as FKs. O `ON DELETE` das FKs para `orgs` é misto (`CASCADE` × sem ação); como org nunca é apagada (só anonimizada), isso não tem efeito hoje.
