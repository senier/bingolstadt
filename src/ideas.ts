/** Players' own words, suggested and voted on in the lobby. */
export const MAX_IDEAS = 10
export const MAX_IDEA_LENGTH = 60

/** What one player suggested, and the keys of the others' suggestions they voted for. */
export type Ideas = {words: string[]; votes: string[]}
export type RankedIdea = {key: string; word: string; votes: number; by: string[]; voters: string[]}

export const cleanWord = (s: unknown) => String(s).replace(/\s+/g, ' ').trim().slice(0, MAX_IDEA_LENGTH)
/** The same word from two players, or in different capitals, is one suggestion. */
export const ideaKey = (word: string) => cleanWord(word).toLocaleLowerCase()

/** Everyone's suggestions, most popular first. Suggesting a word counts as voting for it. */
export const rankIdeas = (all: ReadonlyMap<string, Ideas>, used: readonly string[] = []): RankedIdea[] => {
  const taken = new Set(used.map(ideaKey))
  const found = new Map<string, {word: string; by: Set<string>; voters: Set<string>}>()
  for (const [id, {words}] of all)
    for (const raw of words.slice(0, MAX_IDEAS)) {
      const word = cleanWord(raw)
      const key = ideaKey(word)
      if (!key || taken.has(key)) continue
      const idea = found.get(key) ?? {word, by: new Set(), voters: new Set()}
      idea.by.add(id)
      idea.voters.add(id)
      found.set(key, idea)
    }
  for (const [id, {votes}] of all) for (const key of votes) found.get(key)?.voters.add(id)
  return [...found]
    .map(([key, i]) => ({key, word: i.word, votes: i.voters.size, by: [...i.by], voters: [...i.voters]}))
    .sort((a, b) => b.votes - a.votes || (a.key < b.key ? -1 : 1))
}

/**
 * Put the most popular suggestions first; the list keeps its length, so prompts drop off the end.
 * `ranked` includes suggestions already on the list, so doing this twice changes nothing.
 */
export const withFavourites = (prompts: readonly string[], ranked: readonly RankedIdea[]) => {
  const keys = new Set(ranked.map(r => r.key))
  return [...ranked.map(r => r.word), ...prompts.filter(p => !keys.has(ideaKey(p)))].slice(0, prompts.length)
}

export const toggleIdeaVote = (mine: Ideas, key: string): Ideas => ({
  ...mine,
  votes: mine.votes.includes(key) ? mine.votes.filter(k => k !== key) : [...mine.votes, key].slice(-80)
})
export const addIdea = (mine: Ideas, text: string): Ideas => {
  const word = cleanWord(text)
  if (!word || mine.words.length >= MAX_IDEAS || mine.words.some(w => ideaKey(w) === ideaKey(word))) return mine
  return {...mine, words: [...mine.words, word]}
}
/** Forget suggestions that were played, so they do not come back next round. */
export const dropPlayed = (mine: Ideas, prompts: readonly string[]): Ideas => {
  const played = new Set(prompts.map(ideaKey))
  return {words: mine.words.filter(w => !played.has(ideaKey(w))), votes: mine.votes.filter(k => !played.has(k))}
}
/** Values from other browsers are not trusted to have the right shape. */
export const toIdeas = (v: unknown): Ideas => {
  const list = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : [])
  const o = (v ?? {}) as Record<string, unknown>
  return {words: list(o.words).slice(0, MAX_IDEAS), votes: list(o.votes).slice(0, 80)}
}
