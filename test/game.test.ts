import {describe, expect, it} from 'vitest'
import * as G from '../src/game'
import {PROMPTS, pickPrompts} from '../src/prompts'

const name = (id: string) => id.toUpperCase()
const base = () => G.start(G.newGame('a', ['cat', 'dog'], 10), 1000)
const finds = (round = 1) =>
  new Map<string, G.Finds>([
    ['a', {round, items: {1: {id: 'a1', at: 5}}}],
    ['b', {round, items: {0: {id: 'b0', at: 9}, 1: {id: 'b1', at: 3}, 7: {id: 'bad', at: 1}}}]
  ])

describe('rounds', () => {
  it('sets the end time from the length', () => expect(base().endsAt).toBe(601_000))
  it('orders the review by prompt, then time, and drops unknown prompts', () =>
    expect(G.toReview(base(), finds(), name).captures.map(c => c.id)).toEqual(['b0', 'b1', 'a1']))
  it('ignores finds from other rounds and goes back to the lobby', () => {
    const g = G.toReview(base(), finds(4), name)
    expect([g.phase, g.round]).toEqual(['lobby', 2])
  })
})

describe('early end', () => {
  const g = base()
  const all = (id: string): [string, G.Finds] => [id, {round: 1, items: {0: {id: id + 0, at: 1}, 1: {id: id + 1, at: 2}}}]
  it('needs every player to have found everything in this round', () => {
    expect(G.allFound(g, new Map([all('a'), all('b')]), ['a', 'b'])).toBe(true)
    expect(G.allFound(g, new Map([all('a')]), ['a', 'b'])).toBe(false)
    expect(G.allFound(g, finds(), ['a', 'b'])).toBe(false)
    expect(G.allFound({...g, round: 2}, new Map([all('a')]), ['a'])).toBe(false)
    expect(G.allFound(g, new Map(), [])).toBe(false)
  })
  it('counts down ten seconds, once, and goes back to the normal end if something is missing', () => {
    const w = G.withWrapUp(g, true, 5000)
    expect(G.deadline(w)).toBe(15_000)
    expect(G.withWrapUp(w, true, 9000)).toBe(w)
    expect(G.deadline(G.withWrapUp(w, false, 9000))).toBe(601_000)
  })
  it('never makes the round longer', () => expect(G.deadline(G.withWrapUp(g, true, 598_000))).toBe(601_000))
  it('does not carry over to the next round', () => expect(G.deadline(G.start(G.withWrapUp(g, true, 5000), 1000))).toBe(601_000))
})

describe('votes', () => {
  const votes = (...v: G.Vote[]) => new Map(v.map((x, i) => [String(i), {round: 1, items: {c: x}}]))
  it('needs more than half to survive', () => {
    expect(G.survives(G.tally(votes('keep', 'keep', 'remove'), 1, 'c'))).toBe(true)
    expect(G.survives(G.tally(votes('keep', 'remove'), 1, 'c'))).toBe(false)
  })
  it('ignores votes from other rounds', () => expect(G.tally(votes('keep'), 2, 'c')).toEqual({keep: 0, remove: 0}))
})

describe('scores', () => {
  it('gives 1, 2 or 0 points and carries totals over', () => {
    let g = G.toReview(base(), finds(), name)
    g = {...g, rulings: {b0: {removed: false, extra: true}}}
    g = G.ruleAndNext(g, false)
    g = G.ruleAndNext(g, true)
    g = G.ruleAndNext(g, false)
    expect(g.phase).toBe('score')
    expect(G.roundPoints(g)).toEqual({a: {name: 'A', points: 1}, b: {name: 'B', points: 2}})
    const n = G.nextRound(g, ['x'])
    expect([n.round, n.totals.b?.points]).toEqual([2, 2])
    expect(G.addTotals(n.totals, {b: {name: 'B', points: 3}}).b?.points).toBe(5)
  })
})

describe('prompts', () => {
  it('are unique', () => expect(new Set(PROMPTS).size).toBe(PROMPTS.length))
  it('avoid the ones given', () => {
    const first = pickPrompts(20)
    expect(pickPrompts(20, first).some(p => first.includes(p))).toBe(false)
  })
})

it('formats the clock', () => expect([G.clock(61_000), G.clock(-5)]).toEqual(['1:01', '0:00']))
