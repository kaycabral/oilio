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

/** @remarks The id just used goes first; the list keeps at most `RECENT_UNITS_LIMIT` ids. */
export function pushRecentUnit(recentIds: readonly string[], unitId: string): string[] {
  return [unitId, ...recentIds.filter((id) => id !== unitId)].slice(0, RECENT_UNITS_LIMIT)
}

/**
 * @remarks The active unit first, then the recently used ones still in the
 * org, topped up alphabetically so the menu always shows `RECENT_UNITS_LIMIT`.
 */
export function recentUnits<T extends NamedUnit>(
  units: readonly T[],
  recentIds: readonly string[],
  activeUnitId: string | null,
): T[] {
  const byId = new Map(units.map((u) => [u.id, u]))
  const ordered = [activeUnitId, ...recentIds].flatMap((id) => {
    const unit = id === null ? undefined : byId.get(id)
    return unit ? [unit] : []
  })
  const picked = [...new Map(ordered.map((u) => [u.id, u])).values()]
  const rest = units.filter((u) => !picked.includes(u)).sort(byUnitName)
  return [...picked, ...rest].slice(0, RECENT_UNITS_LIMIT)
}

/** @remarks Accent- and case-insensitive match on the name, alphabetical. */
export function searchUnits<T extends NamedUnit>(units: readonly T[], query: string): T[] {
  const needle = normalize(query)
  return units.filter((u) => normalize(u.name).includes(needle)).sort(byUnitName)
}
