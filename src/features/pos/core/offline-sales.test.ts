import { describe, expect, it } from 'vitest'
import {
  discard,
  enqueue,
  newOfflineSale,
  offlineSalesKey,
  outcomeOf,
  parseQueue,
  rejected,
  retry,
  serializeQueue,
  settle,
  toSend,
  voidSale,
  waiting,
} from './offline-sales'

const sale = (clientRef: string) =>
  newOfflineSale({
    clientRef,
    lines: [{ productId: 'p1', quantity: 2, displayedPriceCents: 150 }],
    paymentMethod: 'cash',
    soldAt: new Date('2026-12-12T13:00:00.000Z'),
    totalCents: 300,
  })

describe('offline sales queue', () => {
  it('keys the queue by unit', () => {
    expect(offlineSalesKey('u1')).toBe('oilio:pos:offline-sales:u1')
  })

  it('keeps the customer of the sale and the CPF typed for the note', () => {
    const withCustomer = newOfflineSale({
      clientRef: 'ref-00009',
      lines: [{ productId: 'p1', quantity: 1, displayedPriceCents: 150 }],
      paymentMethod: 'pix',
      customerId: 'c1',
      buyerTaxId: '52998224725',
      soldAt: new Date('2026-12-12T13:00:00.000Z'),
      totalCents: 150,
    })
    expect(withCustomer.customerId).toBe('c1')
    const [stored] = parseQueue(serializeQueue([withCustomer]))
    expect(stored?.customerId).toBe('c1')
    expect(stored?.buyerTaxId).toBe('52998224725')
    expect(sale('ref-00010')).not.toHaveProperty('customerId')
    expect(sale('ref-00010')).not.toHaveProperty('buyerTaxId')
  })

  it('round-trips through storage', () => {
    const queue = enqueue([], sale('ref-00001'))
    expect(parseQueue(serializeQueue(queue))).toEqual(queue)
  })

  it('reads nothing from missing, broken or foreign storage', () => {
    expect(parseQueue(null)).toEqual([])
    expect(parseQueue('{not json')).toEqual([])
    expect(parseQueue('{"a":1}')).toEqual([])
  })

  it('drops only the malformed entries', () => {
    const raw = JSON.stringify([sale('ref-00001'), { clientRef: 'x' }])
    expect(parseQueue(raw).map((s) => s.clientRef)).toEqual(['ref-00001'])
  })

  it('never queues the same sale twice', () => {
    const queue = enqueue(enqueue([], sale('ref-00001')), sale('ref-00001'))
    expect(queue).toHaveLength(1)
  })

  it('removes a sale once it is sent', () => {
    const queue = enqueue([sale('ref-00001')], sale('ref-00002'))
    expect(
      settle(queue, 'ref-00001', { kind: 'sent', voidDone: false }).map((s) => s.clientRef),
    ).toEqual(['ref-00002'])
  })

  it('keeps a sale waiting while the server is unreachable', () => {
    const queue = [sale('ref-00001')]
    expect(settle(queue, 'ref-00001', { kind: 'unreachable' })).toEqual(queue)
  })

  it('keeps a refused sale with its reason until someone acts', () => {
    const queue = settle([sale('ref-00001')], 'ref-00001', {
      kind: 'rejected',
      reason: 'Sem permissão',
    })
    expect(waiting(queue)).toEqual([])
    expect(rejected(queue)[0]?.rejection).toBe('Sem permissão')
    expect(waiting(retry(queue, 'ref-00001'))).toHaveLength(1)
    expect(discard(queue, 'ref-00001')).toEqual([])
  })

  it('maps a server answer to an outcome', () => {
    expect(outcomeOf({ ok: true })).toEqual({ kind: 'sent', voidDone: false })
    expect(outcomeOf({ ok: false, error: 'busy', retry: true })).toEqual({ kind: 'unreachable' })
    expect(outcomeOf({ ok: false, error: 'Venda inválida' })).toEqual({
      kind: 'rejected',
      reason: 'Venda inválida',
    })
  })
})

describe('undoing a sale kept offline', () => {
  it('hides the sale at once but keeps it until the server confirms', () => {
    const queue = voidSale([sale('ref-00001')], 'ref-00001')
    expect(waiting(queue)).toEqual([])
    expect(toSend(queue)).toHaveLength(1)
    expect(settle(queue, 'ref-00001', { kind: 'sent', voidDone: true })).toEqual([])
  })

  it('keeps the undo when the sale itself went through meanwhile', () => {
    const queue = voidSale([sale('ref-00001')], 'ref-00001')
    expect(settle(queue, 'ref-00001', { kind: 'sent', voidDone: false })).toEqual(queue)
  })

  it('reads sales kept before undo existed', () => {
    const { voided: _voided, ...legacy } = sale('ref-00001')
    expect(parseQueue(JSON.stringify([legacy]))[0]?.voided).toBe(false)
  })
})
