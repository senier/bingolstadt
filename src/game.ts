/** Pure game rules: no DOM, no network. */
export type Phase = 'lobby' | 'play' | 'review' | 'score'

export type Capture = {
  id: string
  by: string
  name: string
  prompt: number
  /** Seconds since the round started. */
  at: number
}

export type Ruling = {removed: boolean; extra: boolean}
export type Total = {name: string; points: number}

/** Shared room state. Only the host writes it. */
export type Game = {
  /** Counts the host's changes, so an old copy never wins over a newer one. */
  rev: number
  host: string
  phase: Phase
  round: number
  prompts: string[]
  minutes: number
  /** Epoch milliseconds on the host's clock. */
  endsAt: number
  /** Earlier end, set while everyone has found everything. Host's clock, like `endsAt`. */
  wrapUp?: number | null
  /** Searching for places by name is switched off. */
  noSearch?: boolean
  captures: Capture[]
  index: number
  rulings: Record<string, Ruling>
  totals: Record<string, Total>
}

export type Vote = 'keep' | 'remove'
/** A player's own captures in the current round, keyed by prompt index. */
export type Finds = {round: number; items: Record<string, {id: string; at: number}>}
export type Votes = {round: number; items: Record<string, Vote>}

export const newGame = (host: string, prompts: string[], minutes: number): Game => ({
  rev: 0,
  host,
  phase: 'lobby',
  round: 1,
  prompts,
  minutes,
  endsAt: 0,
  captures: [],
  index: 0,
  rulings: {},
  totals: {}
})

export const start = (g: Game, now: number): Game => ({
  ...g,
  phase: 'play',
  endsAt: now + g.minutes * 60_000,
  wrapUp: null,
  captures: [],
  index: 0,
  rulings: {}
})

export const WRAP_UP_MS = 10_000

export const deadline = (g: Game) => Math.min(g.endsAt, g.wrapUp ?? Infinity)

export const allFound = (g: Game, finds: ReadonlyMap<string, Finds>, players: readonly string[]) =>
  players.length > 0 &&
  players.every(id => {
    const f = finds.get(id)
    return f?.round === g.round && g.prompts.every((_, i) => f.items[i])
  })

/** Start the final countdown when everyone is done, and call it off when something is missing again. */
export const withWrapUp = (g: Game, done: boolean, now: number): Game => {
  if (g.phase !== 'play' || done === (g.wrapUp != null)) return g
  return {...g, wrapUp: done ? now + WRAP_UP_MS : null}
}

/** Freeze everyone's finds into an ordered review list, or return to the lobby if there are none. */
export const toReview = (
  g: Game,
  finds: ReadonlyMap<string, Finds>,
  nameOf: (id: string) => string
): Game => {
  const captures: Capture[] = []
  for (const [by, f] of finds) {
    if (f.round !== g.round) continue
    for (const [key, {id, at}] of Object.entries(f.items)) {
      const prompt = Number(key)
      if (Number.isInteger(prompt) && prompt >= 0 && prompt < g.prompts.length)
        captures.push({id, by, name: nameOf(by), prompt, at})
    }
  }
  captures.sort((a, b) => a.prompt - b.prompt || a.at - b.at || (a.id < b.id ? -1 : 1))
  // Bumping the round makes leftover finds from an empty round harmless.
  if (!captures.length) return {...g, phase: 'lobby', round: g.round + 1}
  return {...g, phase: 'review', captures, index: 0, rulings: {}}
}

export const tally = (votes: ReadonlyMap<string, Votes>, round: number, id: string) => {
  let keep = 0
  let remove = 0
  for (const v of votes.values()) {
    if (v.round !== round) continue
    if (v.items[id] === 'keep') keep++
    if (v.items[id] === 'remove') remove++
  }
  return {keep, remove}
}

/** A capture survives a vote only with more than half the votes; a tie removes it. */
export const survives = ({keep, remove}: {keep: number; remove: number}) => keep > remove

export const rulingOf = (g: Game, id: string): Ruling =>
  g.rulings[id] ?? {removed: false, extra: false}

/** Record a ruling for the current capture and move on (to the scores after the last one). */
export const ruleAndNext = (g: Game, removed: boolean): Game => {
  const c = g.captures[g.index]
  if (!c) return g
  const rulings = {...g.rulings, [c.id]: {...rulingOf(g, c.id), removed}}
  const last = g.index >= g.captures.length - 1
  return {...g, rulings, phase: last ? 'score' : 'review', index: last ? g.index : g.index + 1}
}

export const roundPoints = (g: Game): Record<string, Total> => {
  const out: Record<string, Total> = {}
  for (const c of g.captures) {
    const t = (out[c.by] ??= {name: c.name, points: 0})
    const r = rulingOf(g, c.id)
    if (!r.removed) t.points += r.extra ? 2 : 1
  }
  return out
}

export const addTotals = (a: Record<string, Total>, b: Record<string, Total>) => {
  const out: Record<string, Total> = {...a}
  for (const [id, t] of Object.entries(b))
    out[id] = {name: t.name, points: (out[id]?.points ?? 0) + t.points}
  return out
}

export const nextRound = (g: Game, prompts: string[]): Game => ({
  ...g,
  phase: 'lobby',
  round: g.round + 1,
  prompts,
  captures: [],
  index: 0,
  rulings: {},
  totals: addTotals(g.totals, roundPoints(g))
})

export const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
