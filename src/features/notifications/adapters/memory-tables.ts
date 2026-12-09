import { callsOf, fakeDb, type FakeQuery } from '@/shared/db/test/fake-db'

type Row = Record<string, unknown>

function callMatches(row: Row, method: string, args: readonly unknown[]): boolean {
  const [column, a, b] = args
  if (typeof column !== 'string') return true
  const value = row[column]
  if (method === 'eq' || method === 'is') return value === a
  if (method === 'in') return Array.isArray(a) && a.includes(value)
  if (method === 'not' && a === 'is') return value !== b
  return true
}

function matches(row: Row, query: FakeQuery): boolean {
  return query.calls.every((call) => callMatches(row, call.method, call.args))
}

/** @remarks
 * In-memory tables behind {@link fakeDb} for tests of code that takes a
 * client: `insert` appends rows; `upsert` with `ignoreDuplicates` appends the
 * rows whose `onConflict` columns are new and returns them; reads honour
 * `eq`/`in`/`is`/`not is` filters and `limit`.
 */
export function memoryTables(tables: Record<string, Row[]>) {
  const db = fakeDb((query) => {
    const rows = (tables[query.table] ??= [])
    const [insert] = callsOf(query, 'insert')
    if (insert) {
      const [inserted] = insert
      rows.push(...(Array.isArray(inserted) ? inserted : [inserted]).filter(isRow))
      return []
    }
    const [upsert] = callsOf(query, 'upsert')
    if (upsert) {
      const [upserted, options] = upsert
      const keys = conflictColumns(options)
      const fresh = (Array.isArray(upserted) ? upserted : [upserted])
        .filter(isRow)
        .filter((row) => !rows.some((r) => keys.every((k) => r[k] === row[k])))
      rows.push(...fresh)
      return fresh
    }
    const found = rows.filter((r) => matches(r, query))
    const [limit] = callsOf(query, 'limit')[0] ?? []
    return typeof limit === 'number' ? found.slice(0, limit) : found
  })
  return { db, tables }
}

function isRow(value: unknown): value is Row {
  return typeof value === 'object' && value !== null
}

function conflictColumns(options: unknown): string[] {
  if (!isRow(options) || typeof options.onConflict !== 'string') return []
  return options.onConflict.split(',')
}
