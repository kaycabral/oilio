import {
  dayHoursToRanges,
  isAddressComplete,
  unitBusinessHours,
  type Address,
  type BusinessHours,
  type UnitAgendaConfig,
} from '@/domain'
import { TIER_MONTHLY_PRICE_BRL } from '@/domain/billing/prices'

export type JsonLdValue =
  string | number | boolean | null | JsonLdValue[] | { [key: string]: JsonLdValue }
export type JsonLdObject = { [key: string]: JsonLdValue }

export const OILIO_DESCRIPTION =
  'Sistema de gestão para negócios de serviço recorrente, como barbearias e estética automotiva: agenda online, comanda, caixa, planos de assinatura e comissão da equipe.'

export type PlanOffer = { name: string; monthlyPriceBrl: number; description: string }

export const PLAN_OFFERS: readonly PlanOffer[] = [
  {
    name: 'Grátis',
    monthlyPriceBrl: TIER_MONTHLY_PRICE_BRL.free.monthly,
    description: 'Agenda, comanda e caixa para 1 unidade.',
  },
  {
    name: 'Pro',
    monthlyPriceBrl: TIER_MONTHLY_PRICE_BRL.pro.monthly,
    description: 'Planos de assinatura, comissões e relatórios, por unidade.',
  },
  {
    name: 'Max',
    monthlyPriceBrl: TIER_MONTHLY_PRICE_BRL.max.monthly,
    description: 'Tudo do Pro com prioridade máxima, por unidade.',
  },
]

export function organizationJsonLd(siteUrl: URL): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': new URL('/#organization', siteUrl).toString(),
    name: 'Oilio',
    url: siteUrl.origin,
    logo: new URL('/icon.svg', siteUrl).toString(),
    description: OILIO_DESCRIPTION,
    areaServed: 'BR',
  }
}

export function softwareApplicationJsonLd(siteUrl: URL): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Oilio',
    url: siteUrl.origin,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web, Android, iOS',
    inLanguage: 'pt-BR',
    description: OILIO_DESCRIPTION,
    publisher: { '@id': new URL('/#organization', siteUrl).toString() },
    offers: PLAN_OFFERS.map((offer) => ({
      '@type': 'Offer',
      name: offer.name,
      description: offer.description,
      price: offer.monthlyPriceBrl.toFixed(2),
      priceCurrency: 'BRL',
      url: new URL('/pricing', siteUrl).toString(),
    })),
  }
}

export type FaqEntry = { question: string; answer: string }

export function faqPageJsonLd(entries: readonly FaqEntry[]): JsonLdObject {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: entries.map((entry) => ({
      '@type': 'Question',
      name: entry.question,
      acceptedAnswer: { '@type': 'Answer', text: entry.answer },
    })),
  }
}

const SCHEMA_DAYS: readonly [keyof BusinessHours, string][] = [
  ['monday', 'Monday'],
  ['tuesday', 'Tuesday'],
  ['wednesday', 'Wednesday'],
  ['thursday', 'Thursday'],
  ['friday', 'Friday'],
  ['saturday', 'Saturday'],
  ['sunday', 'Sunday'],
]

function openingHours(agenda: UnitAgendaConfig): JsonLdValue[] {
  const hours = unitBusinessHours(agenda)
  if (hours === null) {
    return [
      {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: SCHEMA_DAYS.map(([, day]) => day),
        opens: '00:00',
        closes: '23:59',
      },
    ]
  }
  return SCHEMA_DAYS.flatMap(([key, day]) =>
    dayHoursToRanges(hours[key]).map((range) => ({
      '@type': 'OpeningHoursSpecification',
      dayOfWeek: day,
      opens: range.open,
      closes: range.close,
    })),
  )
}

function postalAddress(address: Address): JsonLdObject {
  const street = [address.street, address.number]
    .filter((part) => part !== null && part.trim().length > 0)
    .join(', ')
  return {
    '@type': 'PostalAddress',
    streetAddress: street,
    addressLocality: address.city,
    addressRegion: address.state,
    postalCode: address.postalCode,
    addressCountry: 'BR',
  }
}

export type LocalBusinessInput = {
  orgName: string
  unitName: string
  description: string | null
  pageUrl: URL
  address: Address
  agenda: UnitAgendaConfig
  services: readonly string[]
}

export function localBusinessJsonLd(input: LocalBusinessInput): JsonLdObject {
  const name =
    input.unitName === input.orgName ? input.orgName : `${input.orgName} — ${input.unitName}`
  const data: JsonLdObject = {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name,
    url: input.pageUrl.toString(),
    openingHoursSpecification: openingHours(input.agenda),
  }
  if (input.description) data.description = input.description
  if (isAddressComplete(input.address)) data.address = postalAddress(input.address)
  if (input.services.length > 0) {
    data.makesOffer = input.services.map((service) => ({
      '@type': 'Offer',
      itemOffered: { '@type': 'Service', name: service },
    }))
  }
  return data
}

export function serializeJsonLd(data: JsonLdObject): string {
  return JSON.stringify(data).replace(/</g, '\\u003c')
}
