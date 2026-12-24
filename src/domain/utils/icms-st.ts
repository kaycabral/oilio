export type StRule = {
  uf: string
  segment: string
  cest: string
  ncmPrefixes: readonly string[]
  description: string
  validFrom: string
  validTo: string | null
}

export type IcmsClassificationStatus = 'st' | 'normal' | 'review'

export type IcmsClassification = {
  cfop: string | null
  csosn: string | null
  cest: string | null
  status: IcmsClassificationStatus
  candidates: readonly StRule[]
  reason: string
}

export type IcmsClassificationInput = {
  uf: string
  regime: 'simples'
  operation: 'internal-sale'
  ncm: string | null
  cest: string | null
  description: string
  rules: readonly StRule[]
  on: string
  segments?: readonly string[]
}

export const RETAIL_CONSTRUCTION_SEGMENTS = ['05', '08', '09', '10', '12', '16', '24'] as const

export const CHANNEL_SEGMENTS = ['28'] as const

const STOPWORDS = new Set([
  'para',
  'uso',
  'com',
  'sem',
  'dos',
  'das',
  'que',
  'nao',
  'outr',
  'outro',
  'outra',
  'outros',
  'outras',
  'mesmo',
  'mesma',
  'seus',
  'suas',
  'sua',
  'seu',
  'tipo',
  'tipos',
  'inclusive',
  'incluidas',
  'incluidos',
  'semelhantes',
  'afins',
  'artefatos',
  'artigos',
  'partes',
  'acessorios',
  'construcao',
  'construcoes',
  'proprias',
  'proprios',
  'exemplo',
  'qualquer',
  'materia',
  'materias',
  'itens',
  'classificados',
  'classificado',
  'classificadas',
  'descritos',
  'descritas',
  'cest',
  'posicao',
  'subposicao',
  'codigo',
])

const SYNONYMS: Readonly<Record<string, string>> = {
  esmal: 'tinta',
  rejun: 'argam',
  reaju: 'argam',
  latex: 'tinta',
  acril: 'tinta',
  selad: 'tinta',
  prime: 'tinta',
  verni: 'tinta',
  conex: 'tubos',
  joelh: 'tubos',
  cotov: 'tubos',
  luvas: 'tubos',
  luva: 'tubos',
}

const CATCH_ALL_FOR_USE = /^\s*outr[oa]s?\b.*\bpara uso na constru/i

function key(token: string): string {
  const head = token.slice(0, 5)
  return SYNONYMS[head] ?? head
}

function tokens(text: string): Set<string> {
  const words = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3 && /[a-z]/.test(word) && !STOPWORDS.has(word))
  return new Set(words.map(key))
}

function splitExcept(description: string): { scope: string; excluded: string } {
  const clauses = description.match(/\bexceto\b[^;]*/gi) ?? []
  return {
    scope: clauses.reduce((rest, clause) => rest.replace(clause, ' '), description),
    excluded: clauses.join(' '),
  }
}

function overlap(item: Set<string>, text: string): number {
  let count = 0
  for (const token of tokens(text)) if (item.has(token)) count += 1
  return count
}

function longestPrefix(rule: StRule, ncm: string): number {
  return Math.max(
    ...rule.ncmPrefixes.filter((prefix) => ncm.startsWith(prefix)).map((p) => p.length),
  )
}

function isNarrow(rule: StRule): boolean {
  return (
    CATCH_ALL_FOR_USE.test(rule.description) ||
    tokens(splitExcept(rule.description).scope).size <= 2
  )
}

function digits(value: string | null): string {
  return (value ?? '').replace(/\D/g, '')
}

function inForce(rule: StRule, uf: string, on: string): boolean {
  return rule.uf === uf && rule.validFrom <= on && (rule.validTo === null || rule.validTo >= on)
}

function st(rule: StRule, candidates: readonly StRule[], reason: string): IcmsClassification {
  return { cfop: '5405', csosn: '500', cest: rule.cest, status: 'st', candidates, reason }
}

function review(candidates: readonly StRule[], reason: string): IcmsClassification {
  return { cfop: null, csosn: null, cest: null, status: 'review', candidates, reason }
}

function pickByDescription(
  description: string,
  ncm: string,
  pool: readonly StRule[],
): { rule: StRule; evidence: boolean } | 'ambiguous' | 'excluded' {
  const item = tokens(description)
  const scored = pool.map((rule) => {
    const { scope, excluded } = splitExcept(rule.description)
    return { rule, score: overlap(item, scope), excluded: overlap(item, excluded) > 0 }
  })
  const allowed = scored.filter((entry) => !entry.excluded)
  if (allowed.length === 0) return 'excluded'
  const best = Math.max(...allowed.map((entry) => entry.score))
  const top = allowed.filter((entry) => entry.score === best)
  if (top.length === 1 && top[0]) return { rule: top[0].rule, evidence: best > 0 }
  if (best === 0) return 'ambiguous'
  const depth = Math.max(...top.map((entry) => longestPrefix(entry.rule, ncm)))
  const deepest = top.filter((entry) => longestPrefix(entry.rule, ncm) === depth)
  return deepest.length === 1 && deepest[0]
    ? { rule: deepest[0].rule, evidence: true }
    : 'ambiguous'
}

/**
 * @remarks Internal sale by a Simples Nacional store: an item is ICMS-ST only when
 * its NCM (and description) is on the state's list; then CFOP 5405 + CSOSN 500 with
 * the CEST of the matched entry (SEFAZ rejects 500 without CEST). Off the list it is
 * CFOP 5102 + CSOSN 102 and keeps any CEST it has. Doubtful matches go to review.
 */
export function classifyIcms(input: IcmsClassificationInput): IcmsClassification {
  const ncm = digits(input.ncm)
  const cest = digits(input.cest) || null
  if (ncm.length !== 8) return review([], 'Informe o NCM com 8 dígitos para classificar o ICMS.')
  const segments = input.segments ?? RETAIL_CONSTRUCTION_SEGMENTS
  const channel: readonly string[] = CHANNEL_SEGMENTS
  const candidates = input.rules.filter(
    (rule) =>
      inForce(rule, input.uf, input.on) &&
      !channel.includes(rule.segment) &&
      rule.ncmPrefixes.some((prefix) => ncm.startsWith(prefix)),
  )
  if (candidates.length === 0) {
    return {
      cfop: '5102',
      csosn: '102',
      cest,
      status: 'normal',
      candidates,
      reason: `O NCM não está na lista de substituição tributária de ${input.uf}.`,
    }
  }
  const inContext = candidates.filter((rule) => segments.includes(rule.segment))
  const byCest = (inContext.length > 0 ? inContext : candidates).find((rule) => rule.cest === cest)
  if (byCest) return st(byCest, candidates, `NCM e CEST constam da lista de ${input.uf}.`)
  if (inContext.length === 0) {
    const listed = candidates.map((rule) => rule.cest).join(', ')
    return review(
      candidates,
      `O NCM só aparece em segmentos fora da atividade (CEST ${listed}). Confirme se o produto é desse tipo.`,
    )
  }
  const picked = pickByDescription(input.description, ncm, inContext)
  if (picked === 'excluded') {
    return review(
      candidates,
      'A descrição do produto cai numa exceção da lista. Confirme a tributação.',
    )
  }
  if (picked === 'ambiguous') {
    const listed = inContext.map((rule) => rule.cest).join(', ')
    return review(
      candidates,
      `Mais de um CEST possível para este NCM (${listed}). Escolha o certo.`,
    )
  }
  if (!picked.evidence && isNarrow(picked.rule)) {
    return review(
      candidates,
      `O NCM está na lista só para "${picked.rule.description}". Confirme se o produto é desse tipo.`,
    )
  }
  return st(picked.rule, candidates, `Consta da lista de ${input.uf}: ${picked.rule.description}`)
}
