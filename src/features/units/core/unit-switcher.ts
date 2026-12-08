/** @remarks Above this many units the account menu shows only the recent ones plus "Ver todas". */
export const UNIT_MENU_INLINE_LIMIT = 5

export const RECENT_UNITS_LIMIT = 3

type NamedUnit = { id: string; name: string }

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
}

export function byUnitName<T extends NamedUnit>(a: T, b: T): number {
  return a.name.localeCompare(b.name, 'pt-BR')
}

/**
 * @remarks The quick list of the account menu, kept per device: `shown` is the
 * order the rows are drawn in, `used` the ids from the most recently used.
 */
export type RecentUnits = { shown: readonly string[]; used: readonly string[] }

export const NO_RECENT_UNITS: RecentUnits = { shown: [], used: [] }

/**
 * @remarks Puts `unitId` in the quick list without moving the rows already
 * there: a shown unit keeps its place; a hidden one takes the end, pushing out
 * the least recently used row.
 */
function place(shown: readonly string[], used: readonly string[], unitId: string): string[] {
  if (shown.includes(unitId)) return [...shown]
  if (shown.length < RECENT_UNITS_LIMIT) return [...shown, unitId]
  const rank = (id: string) => {
    const at = used.indexOf(id)
    return at === -1 ? Number.POSITIVE_INFINITY : at
  }
  const evicted = shown.reduce((worst, id) => (rank(id) >= rank(worst) ? id : worst))
  return [...shown.filter((id) => id !== evicted), unitId]
}

/**
 * @remarks The rows of the quick list: the remembered ones still in the org,
 * topped up alphabetically to `RECENT_UNITS_LIMIT`, with the active unit always
 * among them.
 */
export function recentUnits<T extends NamedUnit>(
  units: readonly T[],
  recent: RecentUnits,
  activeUnitId: string | null,
): T[] {
  const byId = new Map(units.map((u) => [u.id, u]))
  const kept = recent.shown.filter((id) => byId.has(id))
  const rest = units
    .filter((u) => !kept.includes(u.id))
    .sort(byUnitName)
    .map((u) => u.id)
  let ids = [...kept, ...rest].slice(0, RECENT_UNITS_LIMIT)
  if (activeUnitId !== null && byId.has(activeUnitId)) ids = place(ids, recent.used, activeUnitId)
  return ids.flatMap((id) => {
    const unit = byId.get(id)
    return unit ? [unit] : []
  })
}

/** @remarks The quick list after switching to `unitId` (see `place`). */
export function rememberUnit(
  recent: RecentUnits,
  units: readonly NamedUnit[],
  activeUnitId: string | null,
  unitId: string,
): RecentUnits {
  const shown = recentUnits(units, recent, activeUnitId).map((u) => u.id)
  const before = [...new Set([...(activeUnitId === null ? [] : [activeUnitId]), ...recent.used])]
  const used = [unitId, ...before.filter((id) => id !== unitId)].slice(0, units.length)
  return { shown: place(shown, before, unitId), used }
}

/** @remarks Accent- and case-insensitive match on the name, alphabetical. */
export function searchUnits<T extends NamedUnit>(units: readonly T[], query: string): T[] {
  const needle = normalize(query)
  return units.filter((u) => normalize(u.name).includes(needle)).sort(byUnitName)
}
