// Guard: updated_at comes from the database clock (#386). The touch_updated_at
// trigger stamps every UPDATE, so an app write that sets it in `.update({...})`
// is dead code that suggests the app owns the version. This fails `lint` when
// one reappears. Inserts and upserts still send it (several columns have no
// default); RPC patches are overridden by the trigger.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const UPDATE_WITH_STAMP = /\.update\(\s*\{(?:[^{}]|\{[^{}]*\})*?\bupdated_at\b/s

function* files(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) yield* files(path)
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) yield path
  }
}

const offenders = [...files('src')].filter((path) =>
  UPDATE_WITH_STAMP.test(readFileSync(path, 'utf8')),
)
if (offenders.length > 0) {
  console.error('updated_at is stamped by the database; remove it from these .update() calls:')
  for (const path of offenders) console.error(`  ${path}`)
  process.exit(1)
}
