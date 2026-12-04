import { TIERS as BILLING_TIERS, type Tier as BillingTier } from '@/domain/billing/tiers'
import { Badge, Button, Card, Typography, cn } from '@cbrl/design'
import { isSupabaseConfigured } from '@cbrl/supabase'
import { Check, Clock } from 'lucide-react'
import { PricingAudienceTabs } from './PricingAudienceTabs'
import { PricingCycleToggle, type BillingCycle } from './PricingCycleToggle'

type TierPrice = {
  priceLabel: string
  priceSuffix?: string
  priceNote?: string
}

type Tier = {
  tier?: BillingTier
  name: string
  pricing: Record<BillingCycle, TierPrice>
  description: string
  cta: string
  highlighted?: boolean
  features: readonly string[]
  comingSoon?: readonly string[]
  contactHref?: string
}

const FREE_PRICE: TierPrice = {
  priceLabel: 'R$ 0',
  priceSuffix: '/mês',
  priceNote: 'Grátis para sempre, 1 unidade.',
}

const CONTACT_PRICE: TierPrice = { priceLabel: 'Sob medida' }

const SALES_WHATSAPP = '5592984896424'

const BUSINESS_TIERS: readonly Tier[] = [
  {
    tier: 'free',
    name: 'Grátis',
    pricing: { monthly: FREE_PRICE, annual: FREE_PRICE },
    description: 'Para começar a organizar a agenda do seu negócio.',
    cta: 'Começar grátis',
    features: [
      'Agenda, bloqueios e atendimentos',
      'Comanda e fechamento de venda',
      'Caixa e cadastros (clientes, serviços, equipe)',
      'Página do negócio com agendamento e auto atendimento',
      '1 unidade e equipe de até 2 (você + 1)',
      'Até 100 clientes, 20 serviços e produtos e 5 categorias',
      '1 plano de assinatura com até 5 assinantes',
    ],
    comingSoon: ['Marketplace de fornecedores'],
  },
  {
    tier: 'advanced',
    name: 'Pro',
    pricing: {
      monthly: {
        priceLabel: 'R$ 149',
        priceSuffix: '/mês por unidade',
        priceNote: 'Preço cheio por unidade',
      },
      annual: {
        priceLabel: 'R$ 124',
        priceSuffix: '/mês por unidade',
        priceNote: 'Cobrado anualmente · preço cheio por unidade',
      },
    },
    description: 'Para quem quer transformar clientes em receita recorrente.',
    cta: 'Assinar o Pro',
    highlighted: true,
    features: [
      'Tudo do Grátis, e mais:',
      'Planos e assinaturas ilimitados',
      'Comissão por membro da equipe e repasse',
      'Copiloto: meta mensal de lucro',
      'Relatórios de vendas e comissões',
      'Equipe, clientes, catálogo e categorias ilimitados',
      'Suporte prioritário',
    ],
    comingSoon: [
      'Cobrança recorrente automática',
      'Clube de vantagens com parceiros',
      'Emissão de nota fiscal',
      'Loja online na página do negócio',
      'Pesquisa de satisfação (NPS)',
      'Integração com o Google Meu Negócio',
    ],
  },
  {
    name: 'Max',
    pricing: {
      monthly: {
        priceLabel: 'R$ 249',
        priceSuffix: '/mês por unidade',
        priceNote: 'Preço cheio por unidade',
      },
      annual: {
        priceLabel: 'R$ 207',
        priceSuffix: '/mês por unidade',
        priceNote: 'Cobrado anualmente · preço cheio por unidade',
      },
    },
    description: 'Para quem quer IA atendendo, vendendo e cuidando do caixa no automático.',
    cta: 'Assinar o Max',
    features: ['Tudo do Pro, e mais:', 'Atendimento com prioridade máxima'],
    comingSoon: [
      'IA que atende e agenda pelo WhatsApp, Telegram e chat',
      'Sugestões de venda durante o atendimento',
      'Conta do banco conectada (open finance)',
      'Divisão automática do pagamento',
      'Conciliação de caixa e recebimentos',
    ],
  },
] as const

const SCALE_TIERS: readonly Tier[] = [
  {
    name: 'Escala',
    pricing: {
      monthly: {
        priceLabel: 'R$ 299',
        priceSuffix: '/mês por unidade',
        priceNote: 'A partir de 3 unidades · preço cheio por unidade',
      },
      annual: {
        priceLabel: 'R$ 249',
        priceSuffix: '/mês por unidade',
        priceNote: 'Cobrado anualmente · a partir de 3 unidades',
      },
    },
    description: 'Para redes e franquias com várias unidades sob a mesma gestão.',
    cta: 'Falar com a gente',
    highlighted: true,
    contactHref: `https://wa.me/${SALES_WHATSAPP}`,
    features: [
      'Tudo do Max, e mais:',
      'Unidades ilimitadas na mesma conta',
      'Gestão central de equipe, serviços e preços',
      'Implantação e treinamento da equipe',
    ],
    comingSoon: ['Relatórios consolidados de várias unidades', 'Permissões por unidade e gerente'],
  },
  {
    name: 'Sob medida',
    pricing: { monthly: CONTACT_PRICE, annual: CONTACT_PRICE },
    description: 'Muitas unidades ou precisa de algo específico? Montamos com você.',
    cta: 'Falar com a gente',
    contactHref: `https://wa.me/${SALES_WHATSAPP}`,
    features: [
      'Tudo do Escala, e mais:',
      'Gerente de conta dedicado',
      'Integrações e relatórios sob medida',
      'Condições comerciais negociadas',
    ],
  },
] as const

const TIERS: readonly Tier[] = [...BUSINESS_TIERS, ...SCALE_TIERS]

export const CHARGEABLE_TIER_SLUGS: readonly BillingTier[] = TIERS.flatMap((t) =>
  t.tier ? [t.tier] : [],
)

export function tiersMatchDomain(): boolean {
  const fromUi = [...CHARGEABLE_TIER_SLUGS].sort()
  const fromDomain = [...BILLING_TIERS].sort()
  return fromUi.length === fromDomain.length && fromUi.every((slug, i) => slug === fromDomain[i])
}

const CYCLES: readonly BillingCycle[] = ['monthly', 'annual']

const CYCLE_VISIBILITY: Record<BillingCycle, string> = {
  monthly: 'group-data-[cycle=annual]/pricing:hidden',
  annual: 'group-data-[cycle=monthly]/pricing:hidden',
}

const CYCLE_LABEL: Record<BillingCycle, string> = {
  monthly: 'Preço mensal',
  annual: 'Preço anual',
}

function TierPriceBlock({ cycle, price }: { cycle: BillingCycle; price: TierPrice }) {
  return (
    <div
      role="group"
      aria-label={CYCLE_LABEL[cycle]}
      className={cn('flex flex-col gap-3', CYCLE_VISIBILITY[cycle])}
    >
      <div className="flex flex-wrap items-baseline gap-x-1">
        <Typography as="span" variant="h1" className="text-4xl">
          {price.priceLabel}
        </Typography>
        {price.priceSuffix && (
          <Typography as="span" variant="muted" className="text-sm">
            {price.priceSuffix}
          </Typography>
        )}
      </div>
      {price.priceNote && (
        <Typography as="span" variant="muted" className="text-xs text-pretty">
          {price.priceNote}
        </Typography>
      )}
    </div>
  )
}

function ctaHref(tier?: BillingTier): string {
  if (!tier || tier === 'free') return '/signup/business'
  return `/signup/business?intent=${tier}`
}

export function PricingTiers() {
  return (
    <PricingCycleToggle>
      <PricingAudienceTabs
        business={<TierGrid tiers={BUSINESS_TIERS} label="Planos" className="lg:grid-cols-3" />}
        scale={
          <TierGrid tiers={SCALE_TIERS} label="Planos para redes" className="mx-auto max-w-4xl" />
        }
      />
    </PricingCycleToggle>
  )
}

function TierGrid({
  tiers,
  label,
  className,
}: {
  tiers: readonly Tier[]
  label: string
  className?: string
}) {
  const authEnabled = isSupabaseConfigured()

  return (
    <>
      <div
        role="list"
        aria-label={label}
        className={cn('grid gap-6 md:grid-cols-2 md:grid-rows-[auto_auto_auto_1fr]', className)}
      >
        {tiers.map((tier) => {
          return (
            <Card
              key={tier.name}
              role="listitem"
              className={cn(
                'gap-0 py-0 md:row-span-4 md:grid md:grid-rows-subgrid',
                tier.highlighted && 'border-foreground/30 ring-foreground/10 shadow-md ring-1',
              )}
            >
              <div className="flex flex-col gap-3 px-6 pt-6">
                <div className="flex h-6 items-center gap-2">
                  <Typography variant="large">{tier.name}</Typography>
                  {tier.highlighted && <Badge>Recomendado</Badge>}
                </div>
                {CYCLES.map((cycle) => (
                  <TierPriceBlock key={cycle} cycle={cycle} price={tier.pricing[cycle]} />
                ))}
              </div>

              <div className="px-6 pt-3">
                <Typography variant="muted" className="text-sm text-balance">
                  {tier.description}
                </Typography>
              </div>

              <div className="px-6 pt-4">
                {tier.contactHref ? (
                  <Button asChild variant="outline" className="w-full">
                    <a href={tier.contactHref} target="_blank" rel="noreferrer">
                      {tier.cta}
                    </a>
                  </Button>
                ) : (
                  authEnabled && (
                    <Button
                      asChild
                      variant={tier.highlighted ? 'default' : 'outline'}
                      className="w-full"
                    >
                      <a href={ctaHref(tier.tier ?? 'advanced')}>{tier.cta}</a>
                    </Button>
                  )
                )}
              </div>

              <div className="flex flex-col gap-3 px-6 pt-6 pb-6">
                <ul className="flex flex-col gap-3 border-t pt-6">
                  {tier.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2 text-sm">
                      <Check
                        aria-hidden
                        className="text-foreground/70 mt-0.5 size-4 shrink-0"
                        strokeWidth={2.5}
                      />
                      <span className="text-muted-foreground">{feature}</span>
                    </li>
                  ))}
                </ul>

                {tier.comingSoon && (
                  <ul className="flex flex-col gap-3">
                    {tier.comingSoon.map((feature) => (
                      <li
                        key={feature}
                        className="text-muted-foreground/70 flex items-start gap-2 text-sm"
                      >
                        <Clock aria-hidden className="mt-0.5 size-4 shrink-0" />
                        <span>
                          {feature}
                          <span className="text-muted-foreground/50 ml-1.5 text-xs">Em breve</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Card>
          )
        })}
      </div>
    </>
  )
}
