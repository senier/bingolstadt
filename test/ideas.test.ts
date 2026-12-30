import {expect, it} from 'vitest'
import {addIdea, dropPlayed, rankIdeas, toIdeas, toggleIdeaVote, withFavourites, type Ideas} from '../src/ideas'

const all = new Map<string, Ideas>([
  ['a', {words: ['A Goat', 'a boat'], votes: ['a moat']}],
  ['b', {words: ['a goat'], votes: ['a boat', 'gone']}],
  ['c', {words: ['a moat'], votes: ['a goat', 'a goat']}]
])

it('merges equal words and ranks by the number of different voters', () =>
  expect(rankIdeas(all).map(i => [i.word, i.votes])).toEqual([['A Goat', 3], ['a boat', 2], ['a moat', 2]]))
it('hides words that are already on the list', () =>
  expect(rankIdeas(all, ['A GOAT']).map(i => i.key)).toEqual(['a boat', 'a moat']))
it('puts favourites first, keeps the length, and is stable', () => {
  const once = withFavourites(['x', 'y', 'z', 'w'], rankIdeas(all))
  expect(once).toEqual(['A Goat', 'a boat', 'a moat', 'x'])
  expect(withFavourites(once, rankIdeas(all))).toEqual(once)
  expect(withFavourites(['x', 'y'], rankIdeas(all))).toEqual(['A Goat', 'a boat'])
})
it('adds each word once and toggles votes', () => {
  const one = addIdea({words: [], votes: []}, '  a   red  Car ')
  expect(one.words).toEqual(['a red Car'])
  expect(addIdea(one, 'A RED CAR')).toBe(one)
  expect(toggleIdeaVote(toggleIdeaVote(one, 'k'), 'k').votes).toEqual([])
})
it('forgets played words', () => expect(dropPlayed({words: ['Cat', 'dog'], votes: ['cow', 'pig']}, ['cat', 'Cow'])).toEqual({words: ['dog'], votes: ['pig']}))
it('survives nonsense from other browsers', () => expect(toIdeas({words: [1, 'ok'], votes: 'x'})).toEqual({words: ['ok'], votes: []}))
