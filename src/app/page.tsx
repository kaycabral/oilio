import { Hero } from '@/components/Hero'
import { JsonLd } from '@/components/JsonLd'
import { ClosingCta } from '@/components/landing/ClosingCta'
import { Features } from '@/components/landing/Features'
import { HowItWorks } from '@/components/landing/HowItWorks'
import { MultiBusiness } from '@/components/landing/MultiBusiness'
import { Verticals } from '@/components/landing/Verticals'
import { MarketingShell } from '@/components/marketing/MarketingShell'
import { metadataBase } from '@/shared/metadata-base'
import { organizationJsonLd, softwareApplicationJsonLd } from '@/shared/seo/structured-data'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Oilio — sistema para barbearia e negócios de serviço recorrente',
  description:
    'Agenda online, comanda, caixa, planos de assinatura e comissão da equipe num só lugar. Comece grátis.',
  alternates: { canonical: '/' },
}

export default function HomePage() {
  const site = metadataBase()
  return (
    <MarketingShell>
      <JsonLd data={organizationJsonLd(site)} />
      <JsonLd data={softwareApplicationJsonLd(site)} />
      <Hero />
      <Features />
      <Verticals />
      <MultiBusiness />
      <HowItWorks />
      <ClosingCta />
    </MarketingShell>
  )
}
