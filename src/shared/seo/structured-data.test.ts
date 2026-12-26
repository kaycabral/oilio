import type { Address, UnitAgendaConfig } from '@/domain'
import { describe, expect, it } from 'vitest'
import {
  faqPageJsonLd,
  localBusinessJsonLd,
  organizationJsonLd,
  serializeJsonLd,
  softwareApplicationJsonLd,
} from './structured-data'

const site = new URL('https://oilio.example')

const ADDRESS: Address = {
  postalCode: '60000-000',
  state: 'CE',
  city: 'Fortaleza',
  neighborhood: 'Centro',
  street: 'Rua A',
  number: '10',
  complement: null,
}

const HOURS = {
  monday: { open: '09:00', close: '18:00' },
  tuesday: [
    { open: '09:00', close: '12:00' },
    { open: '14:00', close: '18:00' },
  ],
  wednesday: null,
  thursday: null,
  friday: null,
  saturday: null,
  sunday: null,
}

const AGENDA: UnitAgendaConfig = {
  mode: 'appointment',
  businessHours: HOURS,
  slotMinutes: 30,
  cancellationPolicy: { enabled: false, minNoticeMinutes: 120 },
  confirmationTemplates: { confirmation: 'c', reminder: 'r', cancellation: 'x' },
}

describe('structured data', () => {
  it('describes the organization and the app with BRL offers', () => {
    expect(organizationJsonLd(site)).toMatchObject({
      '@type': 'Organization',
      url: 'https://oilio.example',
    })
    const app = softwareApplicationJsonLd(site)
    expect(app).toMatchObject({
      '@type': 'SoftwareApplication',
      applicationCategory: 'BusinessApplication',
    })
    expect(JSON.stringify(app.offers)).toContain('"price":"149.00"')
  })

  it('maps FAQ entries to questions with accepted answers', () => {
    const faq = faqPageJsonLd([{ question: 'Q?', answer: 'A.' }])
    expect(faq.mainEntity).toEqual([
      { '@type': 'Question', name: 'Q?', acceptedAnswer: { '@type': 'Answer', text: 'A.' } },
    ])
  })

  it('builds a local business from the published unit data only', () => {
    const data = localBusinessJsonLd({
      orgName: 'Barbearia do Zé',
      unitName: 'Centro',
      description: null,
      pageUrl: new URL('/ze/centro', site),
      address: ADDRESS,
      agenda: AGENDA,
      services: ['Corte'],
    })
    expect(data.name).toBe('Barbearia do Zé — Centro')
    expect(data.address).toMatchObject({ streetAddress: 'Rua A, 10', addressLocality: 'Fortaleza' })
    expect(data.openingHoursSpecification).toHaveLength(3)
    expect(data.makesOffer).toHaveLength(1)
    expect(data).not.toHaveProperty('description')
    expect(data).not.toHaveProperty('telephone')
  })

  it('omits an incomplete address, offers and repeated names', () => {
    const data = localBusinessJsonLd({
      orgName: 'Zé',
      unitName: 'Zé',
      description: 'Cortes',
      pageUrl: new URL('/ze/ze', site),
      address: { ...ADDRESS, street: '' },
      agenda: { mode: 'always_open' },
      services: [],
    })
    expect(data.name).toBe('Zé')
    expect(data.description).toBe('Cortes')
    expect(data).not.toHaveProperty('address')
    expect(data).not.toHaveProperty('makesOffer')
    expect(data.openingHoursSpecification).toHaveLength(1)
  })

  it('escapes markup when serializing', () => {
    expect(serializeJsonLd({ name: '</script>' })).not.toContain('</script>')
  })
})
