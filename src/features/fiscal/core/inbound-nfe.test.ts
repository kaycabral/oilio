import { describe, expect, it } from 'vitest'
import {
  formatWait,
  inboundErrorMessage,
  inboundStatus,
  syncSummary,
  syncWaitMs,
  type InboundDocument,
} from './inbound-nfe'

const KEY = '13261211444777000161550010000010001112223334'

function doc(patch: Partial<InboundDocument> = {}): InboundDocument {
  return {
    id: 'd1',
    accessKey: KEY,
    kind: 'summary',
    issuerCnpj: '11444777000161',
    issuerName: 'Fornecedor',
    issuedAt: '2026-12-15T13:30:00Z',
    totalCents: 100,
    situation: 'authorized',
    manifestStatus: 'none',
    manifestRegisteredAt: null,
    manifestMessage: null,
    items: [],
    ...patch,
  }
}

describe('inboundStatus', () => {
  it('labels each state', () => {
    expect(inboundStatus(doc()).label).toBe('Resumo')
    expect(inboundStatus(doc({ manifestStatus: 'pending' })).tone).toBe('pending')
    expect(inboundStatus(doc({ manifestStatus: 'registered' })).label).toBe(
      'Ciência registrada · aguardando XML',
    )
    expect(inboundStatus(doc({ manifestStatus: 'rejected' })).tone).toBe('danger')
    expect(inboundStatus(doc({ kind: 'full' })).label).toBe('XML completo')
    expect(inboundStatus(doc({ situation: 'cancelled' })).label).toBe('Cancelada')
    expect(inboundStatus(doc({ situation: 'denied' })).label).toBe('Denegada')
  })
})

describe('sync wait', () => {
  const now = new Date('2026-12-22T12:00:00Z')
  it('counts down to next_allowed_at', () => {
    expect(syncWaitMs(null, now)).toBe(0)
    const state = {
      nextAllowedAt: '2026-12-22T12:45:00Z',
      lastSyncedAt: null,
      lastCode: null,
      lastMessage: null,
      running: false,
    }
    expect(syncWaitMs(state, now)).toBe(45 * 60_000)
    expect(syncWaitMs({ ...state, nextAllowedAt: '2026-12-22T11:00:00Z' }, now)).toBe(0)
    expect(syncWaitMs({ ...state, nextAllowedAt: null }, now)).toBe(0)
  })
  it('formats the wait', () => {
    expect(formatWait(30_000)).toBe('menos de 1 min')
    expect(formatWait(45 * 60_000)).toBe('45 min')
    expect(formatWait(60 * 60_000)).toBe('1 h')
    expect(formatWait(75 * 60_000)).toBe('1 h 15 min')
  })
})

describe('messages', () => {
  it('maps errors', () => {
    expect(inboundErrorMessage('not_allowed')).toBe('Só o dono ou um gerente pode fazer isso.')
    expect(inboundErrorMessage(undefined)).toBe('Não foi possível concluir. Tente de novo.')
    expect(inboundErrorMessage('weird')).toBe('Não foi possível concluir. Tente de novo.')
  })
  it('summarizes a sync', () => {
    expect(syncSummary(0)).toBe('Nenhuma nota nova.')
    expect(syncSummary(1)).toBe('1 documento recebido.')
    expect(syncSummary(3)).toBe('3 documentos recebidos.')
  })
})
