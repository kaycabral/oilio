# ADR 0024 — Catálogo e planos pertencem a uma única unidade

- **Status**: accepted
- **Date**: 2026-12-11
- **Deciders**: kaycabral
- **Refs**: #159, supersede a parte N:N de `catalog_items` e `subscription_plans` do D3 da [0013](0013-relacionalizacao-pos-migracao.md)

## Context

O D3 da ADR 0013 modelou "serviços da unidade X" e "planos válidos na unidade X" como relações N:N: `catalog_items.unit_ids` + `catalog_item_units`, exceções por unidade em `catalog_items.unit_overrides` (preço, duração, comissão) e `subscription_plans.unit_allowlist` + `plan_unit_allowlist`. Na prática, cada unidade é uma loja própria: preço, duração, estoque e planos mudam por unidade, e o item compartilhado obrigava toda tela a resolver a exceção da unidade ativa, a decidir qual unidade mostra o estoque e a esconder o que não era daquela unidade. Itens de uma unidade vazavam para outra em listas, buscas e seletores.

## Decision

1. **Todo item do catálogo e todo plano têm exatamente uma unidade**: `catalog_items.unit_id` e `subscription_plans.unit_id`, `NOT NULL`, com FK composta para `units (org_id, id)`. A unidade nunca muda (trigger recusa com `22023`).
2. **Somem** `unit_ids`, `unit_overrides`, `catalog_item_units`, `unit_allowlist` e `plan_unit_allowlist`. O preço, a duração e a comissão do item são os da sua unidade.
3. **Estoque** só na própria unidade: `unit_stock` é `{}` ou `{ [unit_id]: qtd }` (CHECK `catalog_items_unit_stock_own_unit`).
4. **O app sempre filtra pela unidade ativa**: catálogo, planos, seletores de agenda/comanda/assinatura, busca e página pública mostram só os itens e planos da unidade. Item e plano novos nascem na unidade ativa.
5. **Assinatura** vale na unidade da assinatura (`subscriptions.unit_id`, igual à do plano); o snapshot do plano não carrega mais lista de unidades.
6. **Mesmo serviço em duas unidades = dois itens**, um por unidade. Profissional que atende em várias unidades é vinculado aos itens de cada uma (`member_operations.unit_ids` continua N:N: atuação não é catálogo).

A migration `20261222130000_single_unit_catalog.sql` divide o que era compartilhado em uma cópia por unidade (com o preço e a duração daquela unidade) e reaponta agendamentos, comandas, profissionais, planos, assinaturas e importações para a cópia da sua unidade.

## Consequences

- **+** Unidades separadas de verdade, na tela e no dado; nenhuma resolução de exceção por unidade.
- **+** Integridade no banco: FK, imutabilidade da unidade e estoque restrito, provados no pgTAP (`single_unit_catalog.test.sql`).
- **−** Quem vende o mesmo serviço em várias unidades cadastra (ou importa) um item por unidade; relatórios por "serviço" somam pelo nome quando quiserem o total da rede.
- **−** Plano aberto a todas as unidades virou uma cópia por unidade ativa; a cota Free pode estourar após a migração e cai no fluxo normal de upgrade.
