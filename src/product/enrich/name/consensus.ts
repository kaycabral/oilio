import type { Consensus, Observation } from '../types'
import {
  STOPWORDS,
  displayBrand,
  displayWord,
  extractMeasures,
  fold,
  isSpanish,
  stripAds,
  voteKey,
  words,
} from './normalize'

interface Voter {
  readonly weight: number
  readonly words: readonly string[]
  readonly keys: ReadonlySet<string>
  readonly measures: readonly string[]
}

const SCORE_PER_SOURCE = 20
const MAX_SCORED_SOURCES = 3

interface Ballot {
  readonly value: string
  readonly weight: number
}

function majority(ballots: readonly Ballot[], keyOf: (value: string) => string): string | null {
  const tally = new Map<string, { value: string; count: number; weight: number }>()
  for (const ballot of ballots) {
    const key = keyOf(ballot.value)
    const entry = tally.get(key)
    if (entry === undefined)
      tally.set(key, { value: ballot.value, count: 1, weight: ballot.weight })
    else {
      entry.count += 1
      entry.weight = Math.max(entry.weight, ballot.weight)
    }
  }
  let best: { value: string; count: number; weight: number } | null = null
  for (const entry of tally.values()) {
    if (
      best === null ||
      entry.count > best.count ||
      (entry.count === best.count && entry.weight > best.weight)
    ) {
      best = entry
    }
  }
  return best?.value ?? null
}

function ballots(
  found: readonly Observation[],
  weights: ReadonlyMap<string, number>,
  pick: (observation: Observation) => string | null,
): Ballot[] {
  return found.flatMap((observation) => {
    const value = pick(observation)
    return value ? [{ value, weight: weights.get(observation.source) ?? 1 }] : []
  })
}

type Named = Observation & { readonly name: string }

function isNamed(observation: Observation): observation is Named {
  return observation.found && observation.name !== null && observation.name !== ''
}

const MIN_BRAND_PREFIX = 4

function isBrandWord(key: string, brandKeys: ReadonlySet<string>): boolean {
  return [...brandKeys].some(
    (brandKey) => brandKey === key || (key.length >= MIN_BRAND_PREFIX && brandKey.startsWith(key)),
  )
}

function toVoter(observation: Named, weight: number, brandKeys: ReadonlySet<string>): Voter {
  const { measures, rest } = extractMeasures(stripAds(observation.name))
  const kept = words(rest).filter((word) => !isBrandWord(voteKey(word), brandKeys))
  return {
    weight,
    words: kept,
    keys: new Set(kept.filter((word) => !STOPWORDS.has(fold(word))).map(voteKey)),
    measures,
  }
}

function trimStopwords(list: readonly string[]): string[] {
  const result: string[] = []
  for (const word of list) {
    const stop = STOPWORDS.has(fold(word))
    const previous = result.at(-1)
    if (stop && (previous === undefined || STOPWORDS.has(fold(previous)))) continue
    result.push(word)
  }
  let end = result.length
  while (end > 0 && STOPWORDS.has(fold(String(result[end - 1])))) end -= 1
  return result.slice(0, end)
}

function countVotes(voters: readonly Voter[]): Map<string, number> {
  const votes = new Map<string, number>()
  for (const voter of voters) {
    for (const key of voter.keys) votes.set(key, (votes.get(key) ?? 0) + 1)
  }
  return votes
}

function agreedMeasures(voters: readonly Voter[], base: Voter): string[] {
  const needed = Math.ceil(voters.length / 2)
  const ordered = [...base.measures, ...voters.flatMap((voter) => voter.measures)]
  const unique = [...new Set(ordered)]
  return unique.filter(
    (measure) => voters.filter((voter) => voter.measures.includes(measure)).length >= needed,
  )
}

function leftoversOf(voters: readonly Voter[], votes: ReadonlyMap<string, number>): string[] {
  if (voters.length < 2) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const voter of voters) {
    for (const word of voter.words) {
      const key = voteKey(word)
      if (STOPWORDS.has(fold(word)) || votes.get(key) !== 1 || seen.has(key)) continue
      seen.add(key)
      result.push(fold(word))
    }
  }
  return result
}

function scoreOf(
  found: number,
  brand: string | null,
  measures: number,
  ncm: string | null,
): number {
  return (
    Math.min(found, MAX_SCORED_SOURCES) * SCORE_PER_SOURCE +
    (brand === null ? 0 : 15) +
    (measures === 0 ? 0 : 10) +
    (ncm === null ? 0 : 15)
  )
}

/**
 * @remarks Deterministic name consensus over what the sources said: the heaviest
 * Portuguese name is the base, words only it has are dropped once three or more
 * sources agree, measures and brand come by majority, laid out as
 * `type + traits + measures + brand`. Words a single source used are returned as
 * leftovers so the rules can be improved and the base re-run.
 */
export function buildConsensus(
  observations: readonly Observation[],
  weights: ReadonlyMap<string, number>,
): Consensus | null {
  const found = observations.filter(isNamed)
  if (found.length === 0) return null
  const chosenBrand = majority(
    ballots(found, weights, (observation) => observation.brand),
    fold,
  )
  const brand = chosenBrand === null ? null : displayBrand(chosenBrand)
  const brandKeys = new Set(words(brand ?? '').map(voteKey))
  const named = found.filter((observation) => !isSpanish(observation.name))
  const voters = (named.length > 0 ? named : found)
    .map((observation) => toVoter(observation, weights.get(observation.source) ?? 1, brandKeys))
    .filter((voter) => voter.words.length > 0)
  const ncm = majority(
    ballots(found, weights, (observation) => observation.ncm),
    (value) => value,
  )
  const category = found.find((observation) => observation.category)?.category ?? null
  const photoUrl = found.find((observation) => observation.photoUrl)?.photoUrl ?? null
  const base = voters.reduce<Voter | null>(
    (best, voter) => (best === null || voter.weight > best.weight ? voter : best),
    null,
  )
  if (base === null) return null
  const votes = countVotes(voters)
  const kept = base.words.filter(
    (word) =>
      STOPWORDS.has(fold(word)) ||
      voters.length < 3 ||
      voters.filter((voter) => voter.keys.has(voteKey(word))).length > 1,
  )
  const measures = agreedMeasures(voters, base)
  const parts = [
    ...trimStopwords(kept).map((word, index) => displayWord(word, index === 0)),
    ...measures,
    ...(brand === null ? [] : [brand]),
  ]
  return {
    name: parts.join(' '),
    brand,
    ncm,
    category,
    photoUrl,
    score: scoreOf(found.length, brand, measures.length, ncm),
    leftovers: leftoversOf(voters, votes),
  }
}
