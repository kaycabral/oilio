export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
}

export function searchWords(query: string): string[] {
  return normalizeSearch(query).split(/\s+/).filter(Boolean)
}

/** @remarks True when every word of the query appears (accent- and case-insensitive) in one of the fields; a digits-only word also matches the fields' digits, so "9999" finds "(11) 99999-0000" and a barcode typed without separators. An empty query matches everything. */
export function matchesSearch(
  words: readonly string[],
  fields: readonly (string | null | undefined)[],
): boolean {
  if (words.length === 0) return true
  const haystack = normalizeSearch(fields.filter(Boolean).join(' '))
  const digits = haystack.replace(/\D/g, '')
  return words.every((w) => {
    if (haystack.includes(w)) return true
    const wordDigits = w.replace(/\D/g, '')
    return wordDigits.length > 0 && wordDigits === w && digits.includes(wordDigits)
  })
}
