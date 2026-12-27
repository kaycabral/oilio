# Perfil da Empresa no Google (#267, fase 2)

O Oilio é a fonte de verdade do perfil de cada unidade no Google. O gerente conecta o Perfil da Empresa em Configurações → Unidade → _Perfil no Google_ e, a partir daí, o Oilio empurra para o Google (Business Information API, `locations.patch`):

- **Horário normal** (`regularHours`): o horário da unidade; `always_open` vira 00:00–24:00 todos os dias.
- **Horários especiais** (`specialHours`): bloqueios avulsos da unidade (sem profissional) nos próximos 365 dias. Dia todo bloqueado = fechado; bloqueio parcial = o que sobra do horário normal.
- **Telefone** (WhatsApp da unidade, E.164), **site** e **descrição** (editados na própria seção).
- **Botão "Agendar"** (Place Actions API, `APPOINTMENT`): a página pública da unidade (`/<org>/<unidade>`), só enquanto o agendamento online está publicado.

O que for editado direto no Google é sobrescrito na próxima sincronização: a cada mudança no Oilio (trigger no banco → `pg_net` → Edge Function `google-business`), a cada 10 minutos para tentar de novo o que falhou e uma vez por dia para todas as unidades conectadas.

## Como funciona

| Peça                                                             | Papel                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `supabase/migrations/20270204100000_google_business_profile.sql` | Tabela `unit_google_business` (RLS: só quem gerencia a equipe e acessa a unidade), RPCs de conectar/escolher/desconectar, fila e crons.                                                                                                                                 |
| `private.google_business_tokens` + Vault                         | O refresh token fica no Vault; o app nunca o lê. Desconectar (ou apagar a unidade/org) revoga o token no Google e apaga o segredo (LGPD).                                                                                                                               |
| `supabase/functions/google-business`                             | `GET /status`: diz ao app se o app do Google está configurado. `GET /start?state=…`: redireciona à tela de consentimento do Google. `GET /callback`: troca o código OAuth, lista os perfis da conta. `POST` (token de despacho): envia as unidades pendentes ao Google. |
| `src/features/units/…/google-business`                           | Seção da unidade: conectar, escolher o perfil, site/descrição, desconectar.                                                                                                                                                                                             |

**Trava de configuração**: a configuração mora só nos segredos da Edge Function; a Vercel não tem variável desta integração. O app pergunta à função (`GET /status`) e, sem `GOOGLE_BUSINESS_CLIENT_ID`/`GOOGLE_BUSINESS_CLIENT_SECRET` (ou com a função fora do ar), a seção não aparece. Conectar: o app emite o `state` de uso único pela RPC e manda o navegador para `GET /start`, que monta a URL do Google (`business.manage`, `access_type=offline`, `prompt=consent`). Sem os segredos, `/start` e o callback voltam sem conectar e a sincronização responde `503 not_configured` (a fila espera).

## Passo a passo manual (uma vez)

1. **Projeto no Google Cloud**: <https://console.cloud.google.com/projectcreate> (ex.: `oilio-business-profile`), com a conta da cbrl.
2. **Pedir acesso às APIs do Perfil da Empresa** (sem isso a cota é 0 e toda chamada falha com 403/429): formulário <https://developers.google.com/my-business/content/prereqs#request-access>, com o número do projeto do passo 1. A aprovação leva dias e o Google exige um perfil verificado ativo há mais de 60 dias.
3. **Ativar as APIs** no projeto (APIs e serviços → Biblioteca):
   - My Business Account Management API (`mybusinessaccountmanagement.googleapis.com`)
   - My Business Business Information API (`mybusinessbusinessinformation.googleapis.com`)
   - My Business Place Actions API (`mybusinessplaceactions.googleapis.com`)
   - (fase 3, avaliações) Google My Business API (`mybusiness.googleapis.com`)
4. **Tela de consentimento OAuth** (Google Auth Platform → Branding/Audience): tipo **Externo**, nome "Oilio", e-mail de suporte, domínio `oilio.com.br`, links de privacidade (`https://www.oilio.com.br/privacy`) e termos (`https://www.oilio.com.br/terms`). Escopo: `https://www.googleapis.com/auth/business.manage` (sensível: publicar o app exige a verificação do Google; até lá só os usuários de teste cadastrados conseguem conectar).
5. **Cliente OAuth** (Clients → Create client → _Web application_). URI de redirecionamento autorizado:
   - Produção: `https://<SUPABASE_PROJECT_REF>.supabase.co/functions/v1/google-business/callback`
   - Local (opcional): `http://127.0.0.1:55321/functions/v1/google-business/callback`
6. **Segredos da Edge Function** (Supabase → Edge Functions → Secrets, ou `supabase secrets set --project-ref <ref> ...`):
   - `GOOGLE_BUSINESS_CLIENT_ID` = client id do passo 5
   - `GOOGLE_BUSINESS_CLIENT_SECRET` = client secret do passo 5
   - `OILIO_SITE_URL` = `https://www.oilio.com.br` (opcional; é o padrão)
   - `GOOGLE_BUSINESS_REDIRECT_URI` (opcional; padrão `<SUPABASE_URL>/functions/v1/google-business/callback`)

Depois disso a seção "Perfil no Google" aparece para quem gerencia a equipe. A URL das funções e o token de despacho no Vault já são setados pelo CI (`main.yml`), como nas outras filas.
