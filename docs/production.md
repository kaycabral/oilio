# Produção

Runbook do ambiente de produção do oilio: o que roda onde, como mudança chega lá e o que fazer quando dá errado. Estado do ambiente e histórico: [ADR 0017](decisions/0017-oilio-em-producao.md); decisão da plataforma: [ADR 0020](decisions/0020-supabase-vercel.md).

## Topologia

| Peça                   | Onde                                                                        |
| ---------------------- | --------------------------------------------------------------------------- |
| App (Next.js)          | Vercel, projeto `oilio`, Root Directory = raiz, domínio `www.oilio.com.br`  |
| Funções (SSR, actions) | Vercel `gru1` (São Paulo), fixado em `vercel.json`                          |
| Postgres + Auth        | Supabase, projeto `oilio` (`sa-east-1`, São Paulo)                          |
| Login                  | Google + código por e-mail (OTP de 6 dígitos do Supabase Auth)              |
| Pagamentos             | Stripe Billing (assinatura lojista → oilio), webhook `/api/webhooks/stripe` |
| Crons                  | Vercel Cron (`vercel.json`), `Authorization: Bearer $CRON_SECRET`           |
| Migrations             | GitHub Actions, job `deploy` do `main.yml`                                  |

**Ninguém acessa o banco de produção da própria máquina.** Dev, seed e E2E rodam no stack Supabase local (`pnpm db:start`). O app não tem credencial de banco: usa a URL e a chave publicável (Data API sob RLS); só crons e o webhook do Stripe usam a chave secreta, em route handlers.

### Acesso ao banco

| Quem                                  | Como                                                | Limite                                                  |
| ------------------------------------- | --------------------------------------------------- | ------------------------------------------------------- |
| Migrations (CI)                       | `supabase db push`, role de login temporária do CLI | token de escopo só deste projeto                        |
| App (Vercel)                          | Data API como `anon` / `authenticated`              | RLS (`FORCE`) + grants explícitos (ADR 0022)            |
| Crons e webhook do Stripe (`/api/**`) | Data API com a chave secreta (`serviceDb()`)        | só route handlers; nunca em componente ou server action |

A **Data API precisa estar ligada** no projeto (Settings → API, schema `public` exposto).

### Identidade

`users.uid` é a identidade do app. Contas criadas no Supabase usam o próprio id do Auth como uid. Contas anteriores à migração (uid do Firebase) têm o uid antigo em `app_metadata.oilio_uid` — só o service role escreve ali, e o valor vem assinado no JWT (`private.current_uid()` no banco, `src/shared/auth/session-user.ts` no app).

## Fluxo de uma mudança

1. PR → `pull-request.yml` roda o pipeline (`checks.yml`), tudo em paralelo: static (format, lint, typecheck); unit; banco (migrations do zero no stack local, migrations da `main` imutáveis, migration nova com timestamp maior que a última da `main`, tipos gerados sem drift, pgTAP de RLS e funções); **suíte E2E completa** em 4 shards no stack Supabase local; dependency review. O ruleset da `main` exige o check agregador `CI passed` e a branch atualizada antes do merge.
2. Merge na `main` → `main.yml`: o job `provenance` confirma pela API que a árvore do commit é idêntica à do head de um PR com `CI passed` verde (é o que o ruleset garante). Confirmado, não re-roda nada; não confirmado (push direto via bypass, PR desatualizado), roda o pipeline completo antes. Então `Deploy (migrate database)` aplica as migrations pendentes (`supabase db push`, sem senha de banco; no-op quando não há). Commit não provado → `Deploy (migrate database)` **falha** em vez de ser pulado (um job pulado deixaria o deploy seguir).
3. `Upload app` (só depois das migrations): `vercel build` no runner do GitHub e `vercel deploy --prebuilt --prod --skip-domain`, que sobe o artefato pronto **sem** mover o domínio (workflow `vercel-deploy.yml` do toolkit). Então `Smoke (production)` testa esse deploy pela URL própria e, só se passar, `Promote` (`vercel promote`, instantâneo) move o domínio. A integração Git da Vercel está desligada (`vercel.json` → `git.deploymentEnabled: false`): esse é o único caminho pra produção, e a ordem dos jobs é a trava (sem Deployment Checks).
4. **Preview** é sob demanda: `preview.yml` só deploya PR com a label `preview` (cada push depois disso redeploya; tirar a label para). Dependabot e forks nunca. A URL vem num comentário do PR. O motivo é o limite diário de deployments do plano Hobby, que os previews automáticos estouravam.
5. Toda noite `nightly.yml` roda o pipeline completo na `main` sem mudança (pega teste dependente de data, flake e drift de dependência). `scorecard.yml` mede a postura de supply chain (OpenSSF) toda semana.
6. Dependências: o Dependabot só propõe versões com 3+ dias de publicadas (`cooldown`; o pnpm aplica a mesma quarentena via `minimumReleaseAge`). Os grupos `minor-and-patch` (npm, sem as críticas) e `actions` são mergeados sozinhos por `dependabot-auto-merge.yml` quando o PR fica verde, que em seguida dispara o `main.yml` (merge feito com `GITHUB_TOKEN` não dispara `push`). Ficam para revisão humana: o grupo `critical` (`next`, `stripe`, `@supabase/*`, `supabase`, `@sentry/*`: o que o CI não prova por inteiro), `@cbrl/*`, majors e updates de segurança.

## Smoke de produção

`smoke.yml` confere o deploy real (envs da Vercel, Supabase de produção, runtime) **antes** da promoção, contra a URL do próprio deploy (`oilio-<id>-cbrl-dev.vercel.app`), não contra o domínio.

- **Gatilho**: job `Smoke (production)` do `main.yml` (chama o `smoke.yml` via `workflow_call`), depois das migrations e do upload sem domínio; nunca testa código novo contra schema antigo.
- **O que confere** (`tests/smoke/`, preset `defineSmokeConfig`/`smokeSuite` do `@cbrl/testing`): `/api/health` 200 com `status: ok`, `database: ok` (round-trip no Data API) e o `commit` do deploy; `/` e `/login` renderizam com CSP report-only + `Reporting-Endpoints`, HSTS, `nosniff` e `X-Frame-Options`; o botão "Continuar com Google" do `/login` leva ao `authorize` do projeto Supabase de produção, que redireciona pro Google com o `redirect_uri` do callback do Supabase. A navegação pro Google é abortada: o OAuth nunca é completado (o Supabase só registra um `flow_state` PKCE que ele mesmo expira).
- **Resultado**: verde → o job `Promote` move o domínio; vermelho → nada é promovido.
- **Deployment Protection**: a URL do deploy fica atrás da Vercel Authentication. O job passa o secret `VERCEL_AUTOMATION_BYPASS_SECRET` (Protection Bypass for Automation) só no primeiro request; a Vercel responde com um cookie do host do deploy, então o secret não vai pro Supabase nem pro Google. Sem o secret, o job falha dizendo isso.
- **Rodar à mão**: Actions → Smoke → _Run workflow_ com a URL do deploy (ou `https://www.oilio.com.br`) e o SHA completo que ele deve reportar. Execução manual nunca promove nada.
- **Falhou?** O deploy não é promovido; o domínio segue no deploy anterior e nenhum usuário vê a versão nova. Abrir o run do `Main`, ver o teste vermelho e o trace (artifact `smoke-traces`). Causas típicas: env faltando/errada na Vercel (Production), Supabase fora ou com provider/redirect mal configurado, migration que quebrou o health, header de segurança removido. Corrigir com PR (ou ajustar a env e rodar o workflow `Main` de novo). Promover à mão (`vercel promote <url>`) só com o motivo entendido.
- Stripe ainda não entra (Stripe live pendente, issue #2).

## Regras de migration

- **SQL versionado em `supabase/migrations/`**: `pnpm exec supabase migration new <nome>` (ou `supabase db diff -f <nome>` a partir do banco local), depois `pnpm db:types` e commitar `src/shared/db/database.types.ts` (o CI barra tipo desatualizado). Tabela nova: RLS (`FORCE`), grants explícitos e casos no pgTAP. O `service_role` não recebe privilégio default em `public` (nem no projeto hospedado, nem no stack local desde `20270101500000`): o que Edge Function, webhook ou cron leem como `service_role` precisa de `GRANT` na migration, e o pgTAP `service_role_grants` barra tabela nova sem grant.
- **Imutáveis depois do merge.** Errou? Nova migration corrigindo (fix forward). O CI bloqueia edição/rename/remoção.
- **Sempre depois da última da `main`.** Prod aplica em ordem de arquivo (`db push` sem `--include-all`), então o CI (`scripts/check-migration-order.sh`) recusa migration nova com timestamp menor ou igual à mais nova da `main`. Como o ruleset exige a branch atualizada, o check roda contra a `main` do momento do merge. Falhou? Renomear com `supabase migration new` (timestamp novo).
- **Expand → contract.** Durante o deploy, a versão anterior do app roda contra o schema novo:
  - adicionar coluna: nullable ou com default;
  - renomear/remover coluna ou tabela: (1) PR que adiciona o novo e para de usar o antigo, (2) PR seguinte remove o antigo;
  - `NOT NULL` em coluna existente: backfill numa migration, constraint em outra.
- **Nunca `supabase db push` da própria máquina** em prod. O histórico fica em `supabase_migrations.schema_migrations`.

## Edge Functions

As funções de `supabase/functions/` (`nfce`, `nfse`, `lookup`, `lead-qr`) são publicadas pelo `main.yml` (job `Deploy (Edge Functions)`, workflow `supabase-functions-deploy.yml` do toolkit):

- rodam **depois** das migrations, porque uma função pode chamar RPC que só existe no schema novo;
- só sobem as funções cujas entradas mudaram desde o push anterior (grafo de módulos do `deno info`, a pasta da função e `supabase/config.toml`); um `workflow_dispatch` publica todas;
- `verify_jwt` vem do `supabase/config.toml` e é obrigatório para cada função (todas `false`: as autenticadas validam o usuário por conta própria e a `lead-qr` é pública);
- o `Promote` espera o deploy das funções: se ele falhar, o app anterior segue nos domínios.

O PR prova as funções no job `Edge Functions (Deno)` do `checks.yml` (`deno check`, `deno lint`, `deno test`). `data-import` e `enrich-products` vêm dos serviços privados e não são publicadas por este repo.

### Enriquecimento de produtos (`enrich-products`)

O banco desperta a função privada sozinho (`private.wake_product_enrichment`, `pg_net`): logo depois de um GTIN novo entrar na fila (`request_product_enrichment`) e pelo `pg_cron` `product-enrichment-wake` a cada 5 minutos, só quando há item vencido na fila (fila parada = zero chamadas). O nome que a base passa a ter troca os nomes provisórios do bipe por trigger em `products`; nome digitado pela org nunca muda. Nada disso passa pela Vercel.

A URL vem do mesmo `oilio_functions_url` dos imports; o token fica no Vault como `oilio_enrich_token`, gravado pelo job `Deploy (migrate database)` a partir do secret `OILIO_ENRICH_TOKEN` do environment `production` (o mesmo valor do secret `OILIO_ENRICH_TOKEN` da função). Sem o secret, o passo só avisa e o despertar fica parado (a fila espera, nada se perde). Passo único do dono, e a cada rotação do token:

```bash
gh secret set OILIO_ENRICH_TOKEN --env production   # cola o token, sem eco
```

e rodar o `main.yml` (push na `main` ou `workflow_dispatch`).

### QR de leads do cupom (`lead-qr`)

O QR do DANFE aponta para `oilio.com.br/n/<slug>?d=<id da nota>` (QRs antigos, sem `d`, seguem valendo), que redireciona (307, `next.config.ts`, a query segue junto) para a função pública `lead-qr`. Ela registra o scan pela RPC `record_lead_qr_scan` (só `service_role`) em `public.lead_qr_scans`: org, unidade e nota emissoras (a nota só conta se for da org do slug), `source`/`medium`/`campaign` (padrão `nfce`/`qr`/`danfe`; `utm_*` na URL sobrescrevem se forem curtos e simples), classe do aparelho e horário. Nada do consumidor: nem IP nem User-Agent. Apagar a org apaga os scans dela. Depois responde 302 para o WhatsApp da cbrl com a mensagem já preenchida com o nome da loja. Sem o secret, cai no site com as UTMs.

```bash
supabase secrets set --project-ref <ref> LEAD_WHATSAPP_NUMBER=5592984896424
```

`LEAD_SITE_URL` (opcional, padrão `https://oilio.com.br`) muda o destino do fallback. Local: `supabase/functions/local.env`.

Rollback de função: reverter o commit por PR; o `main.yml` publica de novo a versão anterior.

### Ambiente fiscal (homologação × produção)

O ambiente da SEFAZ/Sefin é do **deploy**, não da unidade, e só vale quando **dois controles independentes concordam**:

1. **Banco**: `private.fiscal_config.environment` (linha única, padrão `homologation`). Nenhum papel do app escreve nela; um trigger fixa o ambiente em toda linha de `unit_nfce_settings`, `unit_nfe_settings` e `unit_nfse_settings`, e cada nota guarda o ambiente em que foi emitida (cancelamento e eventos seguem a nota). Cada troca registra `updated_at` e `updated_by`.
2. **Deploy das funções**: secret `FISCAL_ENVIRONMENT` do projeto Supabase. Ausente ou diferente de `production` vale `homologation`.

Se os dois divergem, `nfce`/`nfse` recusam falar com a SEFAZ/Sefin (`fiscal_environment_mismatch`, falha fechada). O modo fake (`NFCE_SEFAZ_MODE`/`NFSE_SEFIN_MODE=fake`) é recusado em produção.

- **Local/CI**: nada a fazer (`homologation` nos dois; `supabase/functions/local.env`).
- **Projeto de produção** (uma vez por projeto, incluindo um projeto recriado):

  ```bash
  supabase secrets set --project-ref <ref> FISCAL_ENVIRONMENT=production
  ```

  ```sql
  UPDATE private.fiscal_config SET environment = 'production';
  ```

- **Conferir**: `SELECT environment, updated_at, updated_by FROM private.fiscal_config;` e Supabase → Edge Functions → Secrets.

### Fiscal relay (Cloud Run)

Os endpoints do Ambiente Nacional (`NFeDistribuicaoDFe`, `RecepcaoEvento` AN, SVC-AN) e a Sefin Nacional da NFS-e pedem o certificado do cliente por **renegociação TLS** depois da requisição HTTP. O rustls das Edge Functions não renegocia e a conexão cai (`connection reset by peer`). O `services/fiscal-relay` é um proxy Node (OpenSSL) sem estado: a função manda `POST /forward` com URL, corpo e o certificado A1 (PEM) da unidade; o relay abre o HTTPS com o certificado, confia na raiz ICP-Brasil v10, renegocia e devolve `{ status, headers, bodyBase64 }`.

- **Trava**: bearer `RELAY_TOKEN` (comparação em tempo constante), lista fixa de hosts em `src/relay.ts` (`ALLOWED_HOSTS`), só `GET`/`POST`, corpo ≤ 5 MB, resposta ≤ 20 MB, timeout ≤ 110 s. Não persiste nada; o log tem só host, status, duração e classe do erro (nunca corpo, certificado ou chave).
- **Quem usa**: `nfce` (DF-e de entrada: distribuição, manifestação e `consChNFe`; eventos e autorização em SVC-AN) e `nfse` (Sefin e ADN), só quando os secrets `FISCAL_RELAY_URL` e `FISCAL_RELAY_TOKEN` existem no projeto Supabase. Sem eles, tudo segue direto. A emissão NFC-e na SEFAZ da UF continua direta.
- **Deploy**: `.github/workflows/fiscal-relay.yml` (push em `main` que toca `services/fiscal-relay/**`, ou manual), via Workload Identity Federation, no projeto GCP `cbrl-fiscal-relay`, região `southamerica-east1`. Fica inerte enquanto a variável `GCP_WORKLOAD_IDENTITY_PROVIDER` não existir.
- **Custo quase zero**: imagem construída no GitHub Actions (`docker buildx`) e enviada para `southamerica-east1-docker.pkg.dev/cbrl-fiscal-relay/fiscal-relay/relay`; sem Cloud Build e nunca `gcloud run deploy --source` (cria buckets). O Artifact Registry guarda só as 2 versões mais novas (e apaga o que passar de 3 dias); o workflow apaga revisões do Cloud Run além das 2 últimas; logs retidos 3 dias.
- **Cloud Run**: serviço `fiscal-relay`, cobrança por requisição (CPU só durante a requisição, sem CPU boost), concorrência 40, mín. 0 / máx. 2 instâncias, 256 MiB, 1 vCPU, timeout 120 s, ingress `all`, invocação pública no IAM (a autenticação é o token da aplicação), `RELAY_TOKEN` do Secret Manager (`relay-token`).
- **Testes**: `pnpm test` (projeto `fiscal-relay` do Vitest) prova token, allowlist e limite de corpo, e sobe um servidor TLS 1.2 que só pede o certificado por renegociação depois da requisição; `pnpm typecheck` cobre `services/fiscal-relay`.

Configuração única (dono do projeto GCP, com billing ativo; não rodar do CI):

```bash
PROJECT_ID=cbrl-fiscal-relay
REGION=southamerica-east1
REPO=kaycabral/oilio
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')

gcloud services enable run.googleapis.com artifactregistry.googleapis.com \
  secretmanager.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
  --project="$PROJECT_ID"

gcloud iam service-accounts create fiscal-relay-deploy --project="$PROJECT_ID" \
  --display-name="Fiscal relay deploy (GitHub Actions)"
gcloud iam service-accounts create fiscal-relay-runtime --project="$PROJECT_ID" \
  --display-name="Fiscal relay runtime (Cloud Run)"
DEPLOY_SA=fiscal-relay-deploy@$PROJECT_ID.iam.gserviceaccount.com
RUNTIME_SA=fiscal-relay-runtime@$PROJECT_ID.iam.gserviceaccount.com

for role in roles/run.admin roles/artifactregistry.writer; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" \
    --member="serviceAccount:$DEPLOY_SA" --role="$role" --condition=None
done
gcloud iam service-accounts add-iam-policy-binding "$RUNTIME_SA" --project="$PROJECT_ID" \
  --member="serviceAccount:$DEPLOY_SA" --role=roles/iam.serviceAccountUser

openssl rand -base64 48 | tr -d '\n' | gcloud secrets create relay-token \
  --project="$PROJECT_ID" --replication-policy=user-managed --locations="$REGION" --data-file=-
for sa in "$RUNTIME_SA" "$DEPLOY_SA"; do
  gcloud secrets add-iam-policy-binding relay-token --project="$PROJECT_ID" \
    --member="serviceAccount:$sa" --role=roles/secretmanager.secretAccessor
done

gcloud iam workload-identity-pools create github --project="$PROJECT_ID" \
  --location=global --display-name="GitHub Actions"
gcloud iam workload-identity-pools providers create-oidc oilio --project="$PROJECT_ID" \
  --location=global --workload-identity-pool=github --display-name="kaycabral/oilio" \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
  --attribute-condition="assertion.repository == '$REPO' && assertion.ref == 'refs/heads/main'"
gcloud iam service-accounts add-iam-policy-binding "$DEPLOY_SA" --project="$PROJECT_ID" \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/attribute.repository/$REPO"

echo "GCP_WORKLOAD_IDENTITY_PROVIDER=projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/providers/oilio"
echo "GCP_DEPLOY_SERVICE_ACCOUNT=$DEPLOY_SA"
echo "GCP_RUNTIME_SERVICE_ACCOUNT=$RUNTIME_SA"
```

Já existem (não recriar): repositório Docker `fiscal-relay` no Artifact Registry com a política de limpeza, retenção de 3 dias no bucket `_Default` de logs, Cloud Build desligado e o alerta de orçamento.

Opcional: não guardar os logs de requisição do `/health`:

```bash
gcloud logging sinks update _Default --project=cbrl-fiscal-relay \
  --add-exclusion=name=health,filter='resource.type="cloud_run_revision" AND httpRequest.requestUrl:"/health"'
```

A org `cbrl.dev` aplica _Domain restricted sharing_ (`iam.allowedPolicyMemberDomains`), que bloqueia `allUsers`: por isso o deploy usa `--no-invoker-iam-check` (sem checagem IAM no Cloud Run; a autenticação é o token do relay), sem mexer na policy da org.

Depois do primeiro deploy (Actions → Fiscal relay → Run workflow):

```bash
URL=$(gcloud run services describe fiscal-relay --project=cbrl-fiscal-relay \
  --region=southamerica-east1 --format='value(status.url)')
TOKEN=$(gcloud secrets versions access latest --secret=relay-token --project=cbrl-fiscal-relay)
supabase secrets set --project-ref <ref> FISCAL_RELAY_URL="$URL" FISCAL_RELAY_TOKEN="$TOKEN"
```

Trocar o token (um secret só, sem histórico):

```bash
openssl rand -base64 48 | tr -d '\n' | gcloud secrets versions add relay-token \
  --project=cbrl-fiscal-relay --data-file=-
# Actions → Fiscal relay → Run workflow (nova revisão lê a versão latest)
supabase secrets set --project-ref <ref> FISCAL_RELAY_TOKEN="$(gcloud secrets versions access latest \
  --secret=relay-token --project=cbrl-fiscal-relay)"
for v in $(gcloud secrets versions list relay-token --project=cbrl-fiscal-relay \
  --filter='state!=DESTROYED' --sort-by=~createTime --format='value(name)' | tail -n +2); do
  gcloud secrets versions destroy "$v" --secret=relay-token --project=cbrl-fiscal-relay --quiet
done
```

Desligar o relay: `supabase secrets unset FISCAL_RELAY_URL FISCAL_RELAY_TOKEN`.

## Rollback

- **App**: Vercel → Deployments → deploy anterior → _Instant Rollback_. Seguro por causa do expand → contract.
- **Schema**: não há down migration. Corrige com migration nova via PR. Em incidente com perda de dado: Supabase → Database → Backups (point-in-time depende do plano).
- **Caixa offline (service worker, ADR 0025)**: o SW é _network-first_ e só responde do cache quando a rede falha, então um rollback do app não fica preso nele. Para desligar de vez: env `NEXT_PUBLIC_OFFLINE=off` na Vercel (Production) e novo deploy; no próximo acesso cada aparelho desregistra o SW e apaga os caches `oilio-*`.
- **Migration falhou no CI**: o `db push` aplica cada pendente na sua transação; a que falhou não deixa nada pela metade. Nada é deployado; o app anterior segue no ar. Corrigir com PR e mergear.

## Configuração (uma vez)

### Supabase

- Projeto `oilio`, região `sa-east-1`.
- Settings → API: **Data API ligada**, schema `public` exposto (o acesso é decidido por RLS e grants explícitos).
- Auth:
  - Site URL: `https://www.oilio.com.br`.
  - Redirect URLs: `https://www.oilio.com.br/**`, `https://oilio.com.br/**` e o padrão dos previews da Vercel (`https://oilio-*-cbrl-dev.vercel.app/**`).
  - Providers: Google ligado; Email ligado só para código (OTP 6 dígitos, expira em 600 s; templates _Magic Link_ e _Confirm signup_ = `supabase/templates/email-otp.html`, sem link); senha não é usada; sign-up anônimo desligado.
  - Google Cloud (OAuth client _Web_ de produção): origin `https://www.oilio.com.br`; redirect URI `https://<ref>.supabase.co/auth/v1/callback`.

### GitHub

- Environment `production`, restrito à branch `main`.
- Secret de repositório `VERCEL_AUTOMATION_BYPASS_SECRET`: um secret de Protection Bypass for Automation criado na Vercel só pro smoke (label `GitHub Actions smoke`). Fica no repositório, não no environment `production`, porque o `workflow_dispatch` manual roda de qualquer branch; ele só dá leitura aos deploys protegidos.
- Variável do repo `SUPABASE_PROJECT_REF` (`dpjnbomhozrldkbvwzvo`) e secret do environment `SUPABASE_ACCESS_TOKEN`: token com escopo só neste projeto — Database (leitura e escrita); Project settings, Database config e **Connection pooling** (só leitura; sem esta o CLI não acha rota IPv4). Sem senha de banco: o CLI cria uma role temporária a cada run.
- Environment `fiscal-relay`, restrito à branch `main`, e variáveis do repo `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_DEPLOY_SERVICE_ACCOUNT` e `GCP_RUNTIME_SERVICE_ACCOUNT` (saída da configuração do [fiscal relay](#fiscal-relay-cloud-run)); sem chave JSON.
- Secret do environment `production` `OILIO_ENRICH_TOKEN`: token do despertar do enriquecimento, que o deploy grava no Vault (ver Edge Functions acima).

### Vercel

Envs de Production (todas server-only, exceto `NEXT_PUBLIC_*`):

| Env                                                                | Valor                                                                                      |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | projeto Supabase                                                                           |
| `NEXT_PUBLIC_SITE_URL`                                             | `https://www.oilio.com.br`                                                                 |
| `SUPABASE_SECRET_KEY`                                              | secret key do Supabase: só crons, webhook do Stripe e exclusão de conta (`src/app/api/**`) |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_*`     | Stripe live ([stripe-setup.md](stripe-setup.md))                                           |
| `CRON_SECRET`                                                      | aleatório (≥ 32 bytes); a Vercel manda no header dos crons                                 |

- **Nunca** `ENABLE_TEST_AUTH` em Production/Preview.
- Previews não recebem as envs de banco/Stripe de produção.
- Deploy pelo GitHub Actions: environments `production` (só `main`) e `preview`, cada um com o secret `VERCEL_TOKEN` (token da conta com escopo no time; rotação em todos os apps de uma vez com `scripts/set-vercel-token.sh` do toolkit); variáveis do repo `VERCEL_ORG_ID` e `VERCEL_PROJECT_ID`. Sem Deployment Checks na Vercel.
- Deploy manual de emergência (mesmo fluxo, de uma máquina logada): `vercel pull --environment=production && vercel build --prod && vercel deploy --prebuilt --prod`. Ou rode o workflow `Main` manualmente.
- Deployment Protection: Vercel Authentication em todos os deploys exceto os domínios de produção (`www.oilio.com.br` é público; as URLs `*.vercel.app`, inclusive a do deploy de produção antes da promoção, não). Protection Bypass for Automation: um secret pro smoke (ver GitHub acima).
