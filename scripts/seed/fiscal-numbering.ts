// The pilot units (real CNPJs) emit against the real SEFAZ / Sefin homologation,
// which remembers every number already used. The reset empties the local tables,
// so the next numbers are read before it and handed back to the pilot seeds:
// a reseed never reissues a number SEFAZ already has (cStat 539 / 206).

import { seedDb } from './db'

const TABLES = ['unit_nfce_settings', 'unit_nfe_settings', 'unit_nfse_settings'] as const
type FiscalTable = (typeof TABLES)[number]

const saved = new Map<string, number>()

export async function rememberFiscalNumbering(unitIds: readonly string[]): Promise<void> {
  for (const table of TABLES) {
    const { data, error } = await seedDb()
      .from(table)
      .select('unit_id, next_number')
      .in('unit_id', [...unitIds])
    if (error) throw error
    for (const row of data) saved.set(`${table}:${row.unit_id}`, row.next_number)
  }
}

export function nextFiscalNumber(table: FiscalTable, unitId: string, fallback: number): number {
  return Math.max(saved.get(`${table}:${unitId}`) ?? fallback, fallback)
}
