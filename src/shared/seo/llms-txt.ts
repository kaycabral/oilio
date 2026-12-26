import { OILIO_DESCRIPTION, PLAN_OFFERS, type FaqEntry } from './structured-data'

function brl(value: number): string {
  return value === 0 ? 'R$ 0' : `R$ ${value} por unidade/mês`
}

export function llmsTxt(siteUrl: URL, faq: readonly FaqEntry[]): string {
  const url = (path: string) => new URL(path, siteUrl).toString()
  return [
    '# Oilio',
    '',
    `> ${OILIO_DESCRIPTION}`,
    '',
    'O Oilio é feito no Brasil, em português, para barbearias, estética automotiva e outros negócios de serviço que atendem o mesmo cliente todo mês. Funciona no navegador e pode ser instalado no celular.',
    '',
    '## O que o Oilio faz',
    '',
    '- Agenda online com página pública de agendamento para cada unidade',
    '- Comanda, fechamento de venda e caixa',
    '- Planos de assinatura para clientes (receita recorrente)',
    '- Comissão por membro da equipe',
    '- Várias unidades e várias empresas num único login',
    '',
    '## Planos',
    '',
    ...PLAN_OFFERS.map(
      (offer) => `- ${offer.name}: ${brl(offer.monthlyPriceBrl)}. ${offer.description}`,
    ),
    '- No plano anual, 2 meses grátis.',
    '',
    '## Perguntas frequentes',
    '',
    ...faq.flatMap((entry) => [`### ${entry.question}`, '', entry.answer, '']),
    '## Páginas',
    '',
    `- [Início](${url('/')}): visão geral do produto`,
    `- [Preços](${url('/pricing')}): planos, comparativo e perguntas frequentes`,
    `- [Criar conta](${url('/signup/business')}): começar grátis`,
    `- [Privacidade](${url('/privacy')})`,
    `- [Termos de uso](${url('/terms')})`,
    '',
  ].join('\n')
}
