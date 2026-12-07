import { describe, expect, it } from 'vitest'
import { missing } from './html'
import { nextStep, processEnrichmentQueue, type EnrichmentQueueStore } from './process'
import type { Consensus, ObservationSource } from './types'

const NOW = new Date('2026-12-07T12:00:00Z')

const consensus: Consensus = {
  name: 'Sifão',
  brand: null,
  ncm: null,
  category: null,
  photoUrl: null,
  score: 20,
  leftovers: [],
}

function named(id: string, name: string | null): ObservationSource {
  return {
    id,
    weight: 1,
    observe: () =>
      Promise.resolve(name === null ? missing(id) : { ...missing(id), found: true, name }),
  }
}

const down: ObservationSource = {
  id: 'down',
  weight: 1,
  observe: () => Promise.reject(new Error()),
}

function memoryStore(
  queue: { gtin14: string; attempts: number }[],
  names: Record<string, { score: number; source: string }> = {},
) {
  const log: string[] = []
  const store: EnrichmentQueueStore = {
    due: (_now, limit, gtin14) =>
      Promise.resolve(
        queue.filter((row) => gtin14 === undefined || row.gtin14 === gtin14).slice(0, limit),
      ),
    saveObservations: (gtin14, observations) => {
      log.push(`save ${gtin14} ${observations.length}`)
      return Promise.resolve()
    },
    currentName: (gtin14) => Promise.resolve(names[gtin14] ?? null),
    applyConsensus: (gtin14, next) => {
      log.push(`rename ${gtin14} ${next.name}`)
      return Promise.resolve()
    },
    finish: (gtin14) => {
      log.push(`finish ${gtin14}`)
      return Promise.resolve()
    },
    retryLater: (gtin14, attempts, at) => {
      log.push(`retry ${gtin14} ${attempts} ${at.toISOString()}`)
      return Promise.resolve()
    },
  }
  return { store, log }
}

describe('nextStep', () => {
  it('finishes a settled lookup', () => {
    expect(nextStep(0, { observations: [], unavailable: [], consensus }, NOW)).toEqual({
      kind: 'finish',
    })
  })

  it('retries on a growing delay, then gives up', () => {
    const notFound = { observations: [], unavailable: [], consensus: null }
    expect(nextStep(0, notFound, NOW)).toEqual({
      kind: 'retry',
      attempts: 1,
      at: new Date('2026-12-07T13:00:00Z'),
    })
    expect(nextStep(1, { ...notFound, consensus, unavailable: ['x'] }, NOW)).toMatchObject({
      at: new Date('2026-12-08T12:00:00Z'),
    })
    expect(nextStep(3, notFound, NOW)).toEqual({ kind: 'finish' })
  })
})

describe('processEnrichmentQueue', () => {
  it('saves observations, renames when better and settles the queue', async () => {
    const { store, log } = memoryStore(
      [
        { gtin14: '07890000000001', attempts: 0 },
        { gtin14: '07890000000002', attempts: 0 },
      ],
      { '07890000000002': { score: 99, source: 'external' } },
    )
    const report = await processEnrichmentQueue(store, () => Promise.resolve(null), {
      limit: 10,
      deadline: Number.MAX_SAFE_INTEGER,
      clock: () => NOW.getTime(),
      sources: [named('a', 'Sifão')],
    })
    expect(report).toEqual({
      processed: 2,
      renamed: [{ gtin14: '07890000000001', name: 'Sifão' }],
    })
    expect(log).toEqual([
      'save 07890000000001 1',
      'rename 07890000000001 Sifão',
      'finish 07890000000001',
      'save 07890000000002 1',
      'finish 07890000000002',
    ])
  })

  it('retries a GTIN nobody found or a source could not answer', async () => {
    const { store, log } = memoryStore([{ gtin14: '07890000000003', attempts: 0 }])
    await processEnrichmentQueue(store, () => Promise.resolve(null), {
      limit: 1,
      deadline: Number.MAX_SAFE_INTEGER,
      gtin14: '07890000000003',
      clock: () => NOW.getTime(),
      sources: [named('a', null), down],
    })
    expect(log).toEqual([
      'save 07890000000003 1',
      'retry 07890000000003 1 2026-12-07T13:00:00.000Z',
    ])
  })

  it('asks the default sources when none are given', async () => {
    const { store, log } = memoryStore([{ gtin14: '07890000000005', attempts: 3 }])
    await processEnrichmentQueue(store, () => Promise.resolve(null), {
      limit: 1,
      deadline: Number.MAX_SAFE_INTEGER,
    })
    expect(log).toEqual(['save 07890000000005 7', 'finish 07890000000005'])
  })

  it('stops at the deadline', async () => {
    const { store, log } = memoryStore([{ gtin14: '07890000000004', attempts: 0 }])
    const report = await processEnrichmentQueue(store, () => Promise.resolve(null), {
      limit: 5,
      deadline: 0,
    })
    expect(report).toEqual({ processed: 0, renamed: [] })
    expect(log).toEqual([])
  })
})
