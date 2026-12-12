// Guard: updated_at comes only from the database clock (#386). The
// touch_updated_at trigger stamps every INSERT and UPDATE, and every column has
// a default, so the app never writes it. This fails `lint` when a write sets it
// again. Reading it (row.updated_at, select lists, `updated_at: string` types)
// is fine; generated database types and tests are skipped.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const WRITES_UPDATED_AT = /\bupdated_at\s*:(?!\s*string\b)/

function* files(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) yield* files(path)
    else if (
      /\.(ts|tsx)$/.test(entry.name) &&
      !/\.test\.tsx?$/.test(entry.name) &&
      entry.name !== 'database.types.ts'
    )
      yield path
  }
}

const offenders = [...files('src')].filter((path) =>
  readFileSync(path, 'utf8')
    .split('\n')
    .some((line) => WRITES_UPDATED_AT.test(line)),
)
if (offenders.length > 0) {
  console.error('updated_at is stamped by the database; stop writing it in:')
  for (const path of offenders) console.error(`  ${path}`)
  process.exit(1)
}
