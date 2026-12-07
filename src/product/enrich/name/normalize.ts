export const STOPWORDS: ReadonlySet<string> = new Set([
  'a',
  'o',
  'e',
  'de',
  'da',
  'do',
  'das',
  'dos',
  'em',
  'na',
  'no',
  'para',
  'com',
  'sem',
  'por',
])

const AD_PHRASES: readonly RegExp[] = [
  /seguran[cç]a e qualidade na sua obra/gi,
  /pre[cç]o exclusivo online/gi,
  /frete gr[aá]tis/gi,
  /\bpromo[cç][aã]o\b/gi,
  /\boferta\b/gi,
  /\blan[cç]amento\b/gi,
]

const SPANISH_MARKERS: ReadonlySet<string> = new Set([
  'blanco',
  'negro',
  'flexible',
  'llave',
  'grifo',
  'manguera',
  'cerradura',
  'gris',
  'rojo',
  'amarillo',
  'con',
])

const SPELLING: Readonly<Record<string, string>> = {
  sifao: 'Sifão',
  valvula: 'Válvula',
  retencao: 'Retenção',
  plastico: 'Plástico',
  aco: 'Aço',
  latex: 'Látex',
  ceramica: 'Cerâmica',
  ceramicas: 'Cerâmicas',
  conexao: 'Conexão',
  agua: 'Água',
  eletrico: 'Elétrico',
  eletrica: 'Elétrica',
  metalico: 'Metálico',
  aluminio: 'Alumínio',
  acrilica: 'Acrílica',
  camurca: 'Camurça',
  univ: 'Universal',
  simp: 'Simples',
  exten: 'Extensível',
}

const MEASURE =
  /(\d+(?:[.,]\d+)?(?:\s?x\s?\d+(?:[.,]\d+)?)*)\s?(mm|cm|kg|ml|litros?|lts?|l|g|m|")(?![a-zà-ú])/gi

const UNIT_ALIASES: Readonly<Record<string, string>> = {
  litro: 'L',
  litros: 'L',
  lt: 'L',
  lts: 'L',
  l: 'L',
}

export function fold(word: string): string {
  return word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

export function voteKey(word: string): string {
  let key = fold(word)
  if (key.length > 3 && key.endsWith('s')) key = key.slice(0, -1)
  if (key.length > 4 && /[aoe]$/.test(key)) key = key.slice(0, -1)
  return key
}

export function stripAds(name: string): string {
  return AD_PHRASES.reduce((text, phrase) => text.replace(phrase, ' '), name)
}

export function extractMeasures(name: string): {
  readonly measures: string[]
  readonly rest: string
} {
  const measures: string[] = []
  const rest = name.replace(MEASURE, (_match, amount: string, unit: string) => {
    const lowered = unit.toLowerCase()
    const normalizedUnit = UNIT_ALIASES[lowered] ?? lowered
    measures.push(`${amount.replace(/\s/g, '').toLowerCase()}${normalizedUnit}`)
    return ' '
  })
  return { measures, rest }
}

export function words(text: string): string[] {
  return text
    .split(/\s+/)
    .map((word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter((word) => word !== '')
}

export function isSpanish(name: string): boolean {
  return words(name).some((word) => SPANISH_MARKERS.has(fold(word)))
}

function isShouting(word: string): boolean {
  return word.length > 1 && word === word.toUpperCase() && /\p{Lu}/u.test(word)
}

export function displayWord(word: string, first: boolean): string {
  const folded = fold(word)
  if (!first && STOPWORDS.has(folded)) return folded
  const spelled = SPELLING[folded]
  if (spelled !== undefined) return spelled
  if (isShouting(word) && !/[aeiouà-ú]/i.test(word)) return word
  const base = isShouting(word) ? word.toLowerCase() : word
  return base.charAt(0).toUpperCase() + base.slice(1)
}

export function displayBrand(brand: string): string {
  return words(brand)
    .map((word) => displayWord(word, true))
    .join(' ')
}
