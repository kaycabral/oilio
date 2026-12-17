# ADR 0025 — Caixa offline: service worker network-first e fila de vendas no aparelho

- **Status**: accepted
- **Date**: 2026-12-12
- **Deciders**: kaycabral
- **Refs**: #255

## Context

Toda tela do Oilio é renderizada no servidor e toda escrita é server action: sem rede, nada abre. Com clientes de varejo (material de construção, mini mercado) além das barbearias, a queda de energia ou internet para o caixa, que é o prejuízo direto. O caixa (`/pos`) já carrega no aparelho o catálogo inteiro da unidade e guarda o carrinho no `localStorage`, então só faltam abrir a página e registrar a venda sem rede.

## Decision

1. **Service worker próprio e mínimo** (`public/sw.js`, sem lib): _network-first_ só para a navegação de `/pos` e _cache-first_ para `/_next/static` (imutável). Online, a resposta é sempre a do servidor; o cache só responde quando a rede falha. Só entra no cache uma resposta 200, HTML, sem redirecionamento (um redirect para o login nunca é guardado). As demais rotas, as server actions e o Data API passam direto.
2. **Fila de vendas por unidade no `localStorage`** (`features/pos/core/offline-sales.ts`): cada venda leva um `clientRef` (UUID gerado no aparelho), os itens com o preço exibido, a forma de pagamento e a hora da venda. Não há dado pessoal na fila. O envio acontece ao reconectar, a cada 30 s e ao abrir o caixa.
3. **Idempotência no servidor**: `orders.client_ref` com índice único parcial por org (ignorando vendas canceladas) e `orders.offline_sold_at`. `completePosSale` devolve a venda já registrada quando o `clientRef` se repete, inclusive em corrida (`23505` → cancela a tentativa nova e devolve a existente). O caixa online também manda `clientRef`, então a resposta perdida no meio do envio não duplica.
4. **As regras do servidor valem no envio**: `canCharge`, RLS, o menor entre preço exibido e atual, baixa de estoque no `close_order` (estoque negativo não bloqueia; a venda já aconteceu no balcão).
5. **Nada é descartado em silêncio**: venda recusada fica na fila com o motivo, com "Tentar de novo" e "Descartar" (com confirmação).
6. **Kill switch**: `NEXT_PUBLIC_OFFLINE=off` faz o app desregistrar o service worker e apagar os caches `oilio-*` no próximo acesso.
7. **Logout** apaga o cache de páginas. A fila de vendas fica (sem dado pessoal), para não perder venda.
8. **Desfazer venda guardada**: some da tela na hora, mas fica na fila como "desfazer pendente" até o servidor confirmar (`void_pos_sale`). Se o servidor nunca viu a venda, nada a fazer; se viu (resposta perdida no envio), ela é desfeita pelo mesmo motor do desfazer normal (`private.undo_closed_order`: estoque, caixa, comissões e assinatura numa transação) e cancelada. O `clientRef`, que só o aparelho que vendeu conhece, é a prova de autoria: não exige gerente nem janela de 5 minutos.
9. **Nenhuma venda é desfeita com nota viva** (pendente, em contingência ou autorizada), nem no caixa nem no desfazer do gerente: `invoice_issued`. A nota é cancelada antes, pelo fluxo fiscal. Como `nfce_reserve` e o desfazer travam a mesma venda (`FOR UPDATE`), a ordem é sempre uma ou outra, nunca as duas.
10. **Venda offline grava o que aconteceu no balcão**: produto desativado entra e o preço é o cobrado (`soldOffline`), em vez de o menor entre exibido e atual.
11. **NFC-e**: a venda offline é registrada ao reconectar e a nota sai pelo fluxo normal, com a contingência de servidor (SEFAZ fora) quando preciso. Contingência offline no aparelho exigiria o certificado A1 no navegador: rejeitada.

12. **Agenda só leitura sem rede (#171)**: online, `/agenda` grava no `localStorage` um retrato mínimo da unidade ativa (hoje e os 2 dias seguintes: primeiro nome do cliente, serviço, horário em UTC, profissional e status; sem telefone, CPF nem id de cliente), que expira em 3 dias e é apagado no logout e na troca de empresa. O service worker guarda uma casca sem dado pessoal (`/agenda/offline`, cache `oilio-shells-v1`) e a serve quando a navegação de `/agenda` falha; a casca lê o retrato, mostra "Sem internet: mostrando a agenda salva às HH:MM" no fuso da unidade e não tem ação de escrita. Online, `/agenda` passa direto pela rede.

## Alternativas

- **Serwist / next-pwa**: geram precache de todas as rotas e acoplam o build; um SW de ~80 linhas com escopo explícito é mais fácil de auditar e de desligar.
- **IndexedDB (Dexie)**: a fila é pequena (dezenas de vendas) e o `localStorage` já guarda o carrinho; troca quando a fila precisar de mais volume.
- **Offline-first completo (agenda, cadastros)**: parado (#171, #256) até termos os conflitos de agenda resolvidos com os clientes.

## Consequences

- **+** O caixa abre e vende sem rede em qualquer aparelho que já tenha aberto o `/pos` online; online, nada muda.
- **+** Reenvio idempotente provado no E2E (`tests/e2e/pos/offline-sale.spec.ts`) e a unicidade no pgTAP (`order_client_ref.test.sql`).
- **−** Offline, catálogo e preço são os da última abertura do caixa naquele aparelho.
- **−** A venda offline entra nos relatórios na hora do envio; `offline_sold_at` guarda a hora real para quando os relatórios e a nota precisarem dela.
- **−** iOS pode apagar o armazenamento do site após dias sem uso; a orientação é usar o aparelho do caixa com o app instalado.
