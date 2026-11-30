export function pickRememberedUnit(
  units: readonly { id: string }[],
  candidates: readonly (string | null)[],
): string | null {
  for (const candidate of candidates) {
    if (candidate && units.some((u) => u.id === candidate)) return candidate
  }
  return null
}
