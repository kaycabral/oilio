import type { AgendaBlock } from '@/domain/types/agenda-block'
import type { CatalogProductItem, CatalogServiceItem } from '@/domain/types/catalog-item'
import type { Category } from '@/domain/types/category'
import type { Notification } from '@/domain/types/notification'
import type { Tables } from '@/shared/db/database.types'
import { agendaBlockFromRow, agendaBlockToRow } from '@/shared/db/mappers/agenda-block'
import {
  catalogItemFromRow,
  catalogItemToRow,
  catalogItemUnitRows,
} from '@/shared/db/mappers/catalog-item'
import { categoryFromRow, categoryToRow } from '@/shared/db/mappers/category'
import { notificationFromRow, notificationToRow } from '@/shared/db/mappers/notification'
import { describe, expect, it } from 'vitest'

const AT = '2026-06-01T00:00:00.000Z'

describe('category mapper', () => {
  const category: Category = {
    id: 'cat-1',
    orgId: 'org-1',
    name: 'Cabelo',
    icon: 'scissors',
    color: '#abc',
    active: true,
    archivedAt: null,
    createdAt: AT,
    updatedAt: AT,
  }

  it('round-trips', () => {
    expect(
      categoryFromRow({ archived_at: null, color: null, icon: null, ...categoryToRow(category) }),
    ).toEqual(category)
  })
})

describe('catalog item mapper', () => {
  const service: CatalogServiceItem = {
    id: 'svc-1',
    orgId: 'org-1',
    kind: 'service',
    name: 'Corte',
    categoryId: 'cat-1',
    priceCents: 5000,
    commission: { kind: 'percentage', value: 50 },
    unitIds: ['u1'],
    unitOverrides: null,
    publicVisible: true,
    priceVisibility: 'visible',
    active: true,
    durationMinutes: 30,
    requiredResources: [],
    archivedAt: null,
    createdAt: AT,
    updatedAt: AT,
  }
  const product: CatalogProductItem = {
    id: 'prd-1',
    orgId: 'org-1',
    kind: 'product',
    name: 'Pomada',
    categoryId: null,
    priceCents: 3000,
    commission: null,
    unitIds: ['u1', 'u2'],
    unitOverrides: null,
    publicVisible: false,
    priceVisibility: 'visible',
    active: true,
    sku: 'POM-001',
    unitStock: { u1: 10 },
    measureUnit: 'un',
    gtin14: null,
    archivedAt: null,
    createdAt: AT,
    updatedAt: AT,
  }

  function row(item: CatalogServiceItem | CatalogProductItem): Tables<'catalog_items'> {
    return {
      archived_at: null,
      category_id: null,
      commission: null,
      duration_minutes: null,
      gtin14: null,
      reconciliation_last_attempt: null,
      reconciliation_pending: null,
      required_resources: null,
      sku: null,
      stock: null,
      unit_stock: {},
      measure_unit: 'un',
      unit_overrides: null,
      ...catalogItemToRow(item),
      ncm: null,
      cest: null,
      fiscal: null,
    }
  }

  it('round-trips a service and blanks the product columns', () => {
    expect(catalogItemToRow(service).sku).toBeNull()
    expect(catalogItemFromRow(row(service))).toEqual(service)
  })

  it('round-trips a product and blanks the service columns', () => {
    expect(catalogItemToRow(product).duration_minutes).toBeNull()
    expect(catalogItemFromRow(row(product))).toEqual(product)
  })

  it('builds one join row per unit', () => {
    expect(catalogItemUnitRows(product).map((r) => r.unit_id)).toEqual(['u1', 'u2'])
  })
})

describe('agenda block mapper', () => {
  const recurring: AgendaBlock = {
    id: 'blk-1',
    orgId: 'org-1',
    unitId: 'unit-1',
    memberOperationId: 'pro-1',
    reason: 'Almoço',
    kind: 'recurring',
    weekday: 'monday',
    open: '12:00',
    close: '13:00',
    startAt: null,
    endAt: null,
    createdAt: AT,
    updatedAt: AT,
  }
  const oneOff: AgendaBlock = {
    id: 'blk-2',
    orgId: 'org-1',
    unitId: 'unit-1',
    memberOperationId: null,
    reason: 'Feriado',
    kind: 'one_off',
    weekday: null,
    open: null,
    close: null,
    startAt: '2026-06-20T14:00:00.000Z',
    endAt: '2026-06-20T18:00:00.000Z',
    createdAt: AT,
    updatedAt: AT,
  }

  it.each([recurring, oneOff])('round-trips a $kind block through the jsonb body', (block) => {
    const row: Tables<'agenda_blocks'> = {
      member_id: null,
      member_operation_id: null,
      ...agendaBlockToRow(block),
    }
    expect(agendaBlockFromRow(row)).toEqual(block)
  })
})

describe('notification mapper', () => {
  const base: Notification = {
    id: 'ntf-1',
    orgId: 'org-1',
    unitId: 'unit-1',
    type: 'birthday',
    customerId: 'cust-1',
    appointmentId: null,
    subscriptionId: null,
    payload: { servico: 'Corte' },
    source: 'cron',
    eventKey: 'birthday-cust-1-2026-06',
    createdAt: AT,
    readAt: null,
    dispatchedAt: null,
    dispatchedChannel: null,
    dispatchedBody: null,
    validUntil: null,
    snoozedUntil: null,
  }

  function row(n: Notification): Tables<'notifications'> {
    return {
      appointment_id: null,
      created_at: null,
      customer_id: null,
      dispatch: null,
      dispatched_at: null,
      read_at: null,
      snoozed_until: null,
      subscription_id: null,
      updated_at: null,
      valid_until: null,
      ...notificationToRow(n),
    }
  }

  it('round-trips an undispatched notification with a null dispatch column', () => {
    expect(notificationToRow(base).dispatch).toBeNull()
    expect(notificationFromRow(row(base))).toEqual(base)
  })

  it('packs and unpacks the dispatch channel/body', () => {
    const dispatched: Notification = {
      ...base,
      dispatchedAt: AT,
      dispatchedChannel: 'whatsapp',
      dispatchedBody: 'Feliz aniversário',
    }
    expect(notificationFromRow(row(dispatched))).toEqual(dispatched)
  })
})
