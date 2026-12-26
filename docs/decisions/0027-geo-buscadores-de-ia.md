# ADR 0027 — GEO: páginas públicas citáveis por buscadores de IA

- **Status**: accepted
- **Date**: 2026-12-26
- **Deciders**: kaycabral
- **Refs**: #249

## Context

Assistentes como ChatGPT, Claude, Perplexity, Gemini e o AI Overview do Google respondem perguntas como "sistema para barbearia" citando páginas que conseguem ler e entender. GEO (Generative Engine Optimization) é preparar o site para virar essa fonte: conteúdo fácil de extrair, fatos claros (preço, limites) e dados estruturados. Há dois tipos de robô de IA: os de **busca/resposta** (leem a página na hora de responder e citam o link) e os de **treino** (coletam conteúdo para treinar modelos).

## Decision

1. **Só páginas públicas são citáveis**: landing, preços, privacidade, termos, `llms.txt` e as páginas de agendamento `/[slug]` e `/[slug]/[unitSlug]` de unidades publicadas e no ar. A área logada, convites, orçamentos (`/q/`), o fluxo de agendamento (`/book`, `/availability`) e as rotas de API ficam fora: `Disallow` no `robots.txt` e `noindex` no metadata.
2. **Robôs de busca/resposta** (`OAI-SearchBot`, `ChatGPT-User`, `Claude-SearchBot`, `Claude-User`, `PerplexityBot`, `Perplexity-User`) têm a mesma política dos buscadores comuns.
3. **Robôs de treino** (`GPTBot`, `ClaudeBot`, `Google-Extended`, `Applebot-Extended`, `CCBot`, `meta-externalagent`, `Bytespider`) leem só as páginas de marketing do Oilio. As páginas dos negócios clientes não são nossas para ceder a treino.
4. **Dados estruturados (JSON-LD)**: `Organization` e `SoftwareApplication` (com os planos) na landing e em preços, `FAQPage` em preços e `LocalBusiness` na página da unidade, só com o que o negócio já publicou (nome, endereço, horário e serviços), sem telefone nem dado de cliente.
5. **`sitemap.xml`** lista as páginas de marketing e as páginas públicas no ar, pelo mesmo critério da página (`isUnitPubliclyLive`). **`llms.txt`** resume o produto, os planos e o FAQ em markdown.
6. Helpers puros em `@/shared/seo`; se Fluxi, Imovil e Gabar repetirem o padrão, a política e os helpers vão para o `@cbrl/next`.

## Consequências

- Mudar preço ou FAQ exige atualizar `PLAN_OFFERS` junto com a tabela de preços (o FAQ já é a mesma fonte).
- Medição (referrer de assistentes, visitas de robôs, prompts mensais) e presença em outras fontes ficam fora do código.
