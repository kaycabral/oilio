# Dados fiscais que mudam com a legislação

Inventário, coleta automática e alerta de revisão dos dados de referência fiscal (#527). Migration: `supabase/migrations/20270131100000_fiscal_reference_data.sql`.

## Onde fica

| Tabela                                  | Papel                                                                                                                                                                                                  |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `fiscal_reference_datasets`             | Inventário: fonte oficial, formato, frequência, dono, `automated`/`monitored`, `last_verified_on`, `review_interval`, `next_review_on` (calculada), `overdue_since` e o estado da última sincronização |
| `fiscal_reference_events`               | Log: cada sincronização (`applied`, `unchanged`, `held`, `failed`), cada atraso (`overdue`) e cada revisão humana (`verified`)                                                                         |
| `fiscal_ncm_codes`                      | Tabela NCM vigente (8 dígitos), com vigência e ato; código extinto fica com `valid_to` e `removed_at`, nunca é apagado                                                                                 |
| `fiscal_ncm_changes`                    | Diferença por código a cada sincronização (`added`, `removed`, `changed`, `restored`)                                                                                                                  |
| `fiscal_difal_rates`, `fiscal_st_rules` | Dados monitorados já versionados por vigência (#450, #525)                                                                                                                                             |

Só o `service_role` lê o inventário e o log (Supabase Studio). A tabela NCM é pública para leitura.

## Automático: tabela NCM

- `pg_cron` `fiscal-reference-sync` (09:00 UTC) chama a Edge Function `fiscal-sync` via `pg_net` (URL em `oilio_functions_url`, a mesma das outras filas).
- A função baixa o JSON "Vigente em" do Portal Único Siscomex, fica só com os códigos de 8 dígitos e chama `sync_fiscal_ncm` (só `service_role`), que aplica tudo numa transação e registra a diferença.
- Feed igual ao anterior (mesmo hash) não muda nada. Feed com menos de 5.000 códigos, ou que removeria mais de 2% dos códigos ativos, fica `held` (não aplica) e precisa de revisão humana.
- Chamadas com menos de 1 hora de intervalo são recusadas (429): a função é pública, mas só baixa dado público e é idempotente.
- O detalhe do evento `applied` traz `catalogItemsOnRemovedCodes`: itens de catálogo ativos com NCM extinto.

## Monitorado: sem fonte legível por máquina

- `pg_cron` `fiscal-reference-check` (09:30 UTC) marca `overdue_since` em todo dataset com `next_review_on` vencida (ou nunca verificado) e registra um evento `overdue` uma vez por atraso.
- O NCM também cai aqui se a sincronização parar: `review_interval` de 3 dias.
- Para ver o que está atrasado: `select key, name, last_verified_on, next_review_on, overdue_since from fiscal_reference_datasets where overdue_since is not null;`
- Depois de conferir a fonte (e, se mudou, aplicar a migration com a nova vigência), registrar a revisão:

  ```sql
  select private.mark_fiscal_dataset_verified('difal_rates', current_date, 'Conferidas as 27 UFs; SE segue 19%.');
  ```

## Fora deste corte

- Coletor de Notas Técnicas do Portal NF-e (só HTML, sem feed): monitorado por revisão mensal.
- Abrir issue no GitHub ao atrasar (exige token): hoje o sinal fica no inventário e no log.
- Validade do CSC: a SEFAZ não informa; a do certificado A1 já gera lembrete (`certificate-expiry-reminders`).
- Usar `fiscal_ncm_codes` para validar o NCM no cadastro e listar itens afetados por empresa.
