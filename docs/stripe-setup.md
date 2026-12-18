# Configuração do Stripe — Assinatura Oilio

Este guia descreve como provisionar os Products/Prices do Stripe que sustentam a
**Assinatura Oilio** (cobrança SaaS lojista → Oilio) e como conectar as chaves ao
app. A modelagem de produto é canônica na Wiki em `Produto/PRD-Monetizacao-SaaS`;
aqui mora só o passo-a-passo operacional.

## Modelo de cobrança

A cobrança é **por unidade, preço cheio**: cada unidade ativa do Negócio paga o
preço do plano, sem desconto por unidade extra. O Stripe calcula o total a partir
do `quantity` (= número de unidades ativas); o app nunca soma preço manualmente.

| Plano | Ciclo  | Por unidade               | Env var                    |
| ----- | ------ | ------------------------- | -------------------------- |
| Pro   | mensal | R$ 149/mês                | `STRIPE_PRICE_PRO_MONTHLY` |
| Pro   | anual  | R$ 1.490/ano (R$ 124/mês) | `STRIPE_PRICE_PRO_ANNUAL`  |

O anual é "2 meses grátis" (mensal × 10).

- **Grátis** não tem Price nem objeto no Stripe (1 unidade, sem checkout).
- **Max** existe no domínio, mas aparece em `/pricing` como "Em breve" e ainda não
  tem Price.
- **Escala** está fora da página por enquanto.

## Criar os Products e Prices

O caminho canônico é o `scripts/sync-stripe-catalog.ts` (dry-run por padrão,
`--apply` para escrever). Pela CLI, o equivalente manual do Pro mensal:

```sh
stripe prices create \
  --product prod_XXXX \
  --currency brl \
  --unit-amount 14900 \
  --recurring.interval month \
  -d "metadata[managed_by]=oilio-sync" \
  -d "metadata[tier]=pro" \
  -d "metadata[cycle]=monthly"
```

Para o anual, use `--recurring.interval year`, `--unit-amount 149000` e
`metadata[cycle]=annual`. A metadata é o que o sync usa para reconhecer o Price.

## Conectar ao app

As chaves e price ids são lidos por `@cbrl/env` (`requireEnv`, fail-fast — sem
fallback literal). Preencha no `.env.local` (test mode) e, em produção, no secret
manager do ambiente:

```sh
STRIPE_SECRET_KEY=rk_test_...          # prefira uma restricted API key (rk_) à secret (sk_)
STRIPE_WEBHOOK_SECRET=whsec_...        # ver "Webhook local" abaixo
STRIPE_PRICE_PRO_MONTHLY=price_...
STRIPE_PRICE_PRO_ANNUAL=price_...
```

> Não tem conta? `stripe sandbox create` gera chaves de teste funcionais sem
> cadastro. Use sempre a última versão da API/SDK.
>
> A versão da API é fixada **num único lugar**: a constante `STRIPE_API_VERSION`
> em `src/shared/billing/stripe-api-version.ts`. Client do app, scripts
> (`sync-stripe-catalog`, seed) e testes importam dela. A constante é tipada
> contra o SDK (`satisfies Stripe.LatestApiVersion`): ao subir o pacote `stripe`
> para uma versão que pina outra API, o typecheck falha só nessa linha — trocar
> o literal ali é a mudança revisada de upgrade (leia o changelog da API entre
> as duas versões antes).
>
> Os eventos do webhook chegam na versão de API do **endpoint** cadastrado no
> Stripe, não na do SDK. A cada troca de `STRIPE_API_VERSION`, crie/atualize o
> endpoint de webhook de produção (e o de teste) para a mesma versão (#2).

## Webhook local

O webhook (`/api/webhooks/stripe`, brief 0074) reconcilia o estado da assinatura.
Em desenvolvimento, encaminhe os eventos para a porta 3005 do dev server:

```sh
stripe listen --forward-to localhost:3005/api/webhooks/stripe
```

O comando imprime um `whsec_...` — copie para `STRIPE_WEBHOOK_SECRET` no
`.env.local`. Para disparar eventos de teste:

```sh
stripe trigger checkout.session.completed
stripe trigger customer.subscription.updated
```

## Testes automatizados

O E2E não fala com o Stripe de verdade: roda contra o `stripe-mock` oficial,
que valida os requests contra o OpenAPI do Stripe e devolve fixtures. Detalhes
em [`docs/e2e-conventions.md`](e2e-conventions.md) § Setup. A env
`STRIPE_API_BASE` é exclusiva do E2E — não configure em nenhum ambiente real.

## Smoke do fluxo completo

1. Suba o dev server na 3005 e o `stripe listen` (acima).
2. Em um Negócio Free, abra **Plano e cobrança** (Configurações → Cobrança, `#settings/billing`) e assine o
   Pro. No checkout, use o cartão de teste `4242 4242 4242 4242`.
3. Confirme que o webhook ativou a assinatura: o painel passa a mostrar Pro,
   ciclo e próxima cobrança, e as features gated (comissões, copiloto,
   relatórios, limites do Grátis) destravam.
4. Crie uma 2ª unidade e confirme que o `quantity` da subscription sobe (cobrança
   proporcional no meio do ciclo, `proration_behavior: create_prorations`).
5. Cancele pelo portal e confirme que o acesso permanece até o fim do ciclo
   (`cancel_at_period_end`).
