import type { Observation } from './types'

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
}

export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (match, code: string) => {
    if (code.startsWith('#x') || code.startsWith('#X')) {
      return String.fromCodePoint(Number.parseInt(code.slice(2), 16))
    }
    if (code.startsWith('#')) return String.fromCodePoint(Number.parseInt(code.slice(1), 10))
    return NAMED_ENTITIES[code.toLowerCase()] ?? match
  })
}

export function cleanText(raw: string): string | null {
  const text = decodeEntities(raw.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
  return text === '' ? null : text
}

export function firstMatch(html: string, pattern: RegExp): string | null {
  const captured = pattern.exec(html)?.[1]
  return captured === undefined ? null : cleanText(captured)
}

export function onlyNcm(raw: string | null): string | null {
  const digits = raw?.replace(/\D/g, '') ?? ''
  return digits.length === 8 ? digits : null
}

export function missing(source: string): Observation {
  return {
    source,
    found: false,
    name: null,
    brand: null,
    category: null,
    ncm: null,
    photoUrl: null,
    url: null,
  }
}

export function toEan(gtin14: string): string {
  return gtin14.startsWith('0') ? gtin14.slice(1) : gtin14
}
