import { PostgrestError, type PostgrestSingleResponse } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'

import { readAllPages } from '@/shared/db/query'

function ok<T>(data: T[]): PostgrestSingleResponse<T[]> {
  return { data, error: null, count: null, status: 200, statusText: 'OK', success: true }
}

describe('readAllPages', () => {
  it('reads past the row cap until a short page', async () => {
    const all = Array.from({ length: 2501 }, (_, i) => i)
    const calls: [number, number][] = []
    const rows = await readAllPages((from, to) => {
      calls.push([from, to])
      return Promise.resolve(ok(all.slice(from, to + 1)))
    })
    expect(rows).toEqual(all)
    expect(calls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ])
  })

  it('asks for one more page when the last one is exactly full', async () => {
    const all = [1, 2, 3, 4]
    let calls = 0
    const rows = await readAllPages((from, to) => {
      calls += 1
      return Promise.resolve(ok(all.slice(from, to + 1)))
    }, 2)
    expect(rows).toEqual(all)
    expect(calls).toBe(3)
  })

  it('throws the Data API error', async () => {
    const error = new PostgrestError({ message: 'boom', details: '', hint: '', code: '42501' })
    await expect(
      readAllPages<number>(() =>
        Promise.resolve({
          data: null,
          error,
          count: null,
          status: 403,
          statusText: 'Forbidden',
          success: false,
        }),
      ),
    ).rejects.toBe(error)
  })
})
