# ADR 0026 — Regra de domínio vive no banco; a UI só antecipa o erro

- **Status**: accepted
- **Date**: 2026-12-24
- **Deciders**: kaycabral
- **Refs**: #475

## Context

O app fala com o Data API como `authenticated`, e o RLS deixa o membro com permissão gravar direto nas tabelas (`catalog_items`, por exemplo). Além do formulário, os dados entram por scanner, importação, RPCs em lote e o serviço de enriquecimento. Uma regra que só existe na server action pode ser contornada por qualquer um desses caminhos, e a nota fiscal recusada pela SEFAZ aparece só no balcão.

## Decision

1. **O banco é o guarda.** Toda regra de domínio sobre o que pode ser gravado (formato, coerência entre campos, obrigatoriedade condicional) é um `CHECK`, um trigger ou a validação de uma função SQL. Vale para qualquer caminho de escrita, inclusive `service_role`.
2. **A UI só antecipa.** A mesma regra tem uma função pura no app (`@/domain/utils` ou `core` da fatia) que devolve a mensagem em pt-BR antes do envio. Ela não é fonte de verdade: se divergir, o banco recusa e o usuário vê a mensagem genérica do `classifyError`.
3. **Uma regra, um lugar de cada lado.** A função pura e o SQL citam um ao outro no `@remarks`/comentário da migration e são provados juntos: unit test na função, pgTAP no banco.
4. **Escrita direta continua liberada** quando a tabela tem as regras no banco. Tabela cuja escrita precisa de regra que não cabe em `CHECK`/trigger (numeração, segredo, efeito em outras tabelas) fica sem `INSERT/UPDATE` para `authenticated` e só muda por RPC (ex.: `unit_nfce_settings` via `save_unit_nfce_settings`).
5. **Regra nova sobre dado existente**: antes de criar, consultar produção (leitura). Se houver linha que viola, a constraint entra `NOT VALID` e as linhas são reportadas, em vez de quebrar o deploy.
6. **Regra que depende do estado só vale na escrita do campo.** O NCM obrigatório (quando a org emite NFC-e/NF-e) é checado no insert e quando o `ncm`/`gtin14` é gravado, não em toda atualização da linha, para que a baixa de estoque de um produto antigo continue funcionando.

## Consequências

- Regras fiscais do catálogo hoje no banco: formatos (NCM, CEST, origem, unidade tributável), NCM obrigatório quando a org emite nota de produto. Desde o #580 o catálogo não guarda CFOP, CST/CSOSN, PIS/COFINS nem DIFAL: a emissão calcula a tributação pela regra (regime, UF e lista de ST pelo CEST), um trigger descarta esses códigos se alguém tentar gravá-los e o `CHECK` de formato barra o que sobrar. Por isso saíram também as regras "CEST obrigatório em ICMS-ST" e "CFOP 5405 só com código ST": sem código gravado, a ST vem do próprio CEST. O regime normal (Presumido/Real) fica na unidade (`units.normal_regime`), e não mais na configuração da NFC-e.
- Importação e scanner passam a receber a recusa do banco quando ferem a regra; a UI deles deve antecipar o erro como o formulário faz.
