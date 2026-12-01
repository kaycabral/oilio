export type FakeCall = { readonly method: string; readonly args: readonly unknown[] }

export type FakeQuery = {
  readonly table: string
  readonly calls: FakeCall[]
}

type Rows = readonly Record<string, unknown>[]

type Response = { data: unknown; error: null; count: number }

const SINGLE = new Set(['maybeSingle', 'single'])

/**
 * @remarks A stand-in for the supabase-js client in unit tests: every builder
 * method is recorded on {@link FakeQuery} and the awaited query resolves to the
 * rows `source` returns for it (`maybeSingle`/`single` take the first one).
 */
export function fakeDb(source: (query: FakeQuery) => Rows | Promise<Rows>) {
  const queries: FakeQuery[] = []

  function builder(query: FakeQuery): object {
    let single = false
    const resolve = async (): Promise<Response> => {
      const rows = await source(query)
      return { data: single ? (rows[0] ?? null) : rows, error: null, count: rows.length }
    }
    const proxy: object = new Proxy(
      {},
      {
        get(_target, property) {
          if (property === 'then') {
            return (
              onFulfilled: (value: Response) => unknown,
              onRejected: (e: unknown) => unknown,
            ) => resolve().then(onFulfilled, onRejected)
          }
          return (...args: unknown[]) => {
            const method = String(property)
            query.calls.push({ method, args })
            if (SINGLE.has(method)) single = true
            return proxy
          }
        },
      },
    )
    return proxy
  }

  return {
    queries,
    from(table: string): object {
      const query: FakeQuery = { table, calls: [] }
      queries.push(query)
      return builder(query)
    },
  }
}

/** @remarks The arguments of every `method` call recorded on `query`. */
export function callsOf(query: FakeQuery | undefined, method: string): (readonly unknown[])[] {
  return (query?.calls ?? []).filter((c) => c.method === method).map((c) => c.args)
}
