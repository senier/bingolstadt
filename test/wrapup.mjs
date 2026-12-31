// Place search switched off, and the early end once everyone has found everything. Included by e2e.mjs.
import assert from 'node:assert/strict'

export const wrapupTest = async (player, base, snap, shoot) => {
  const click = (p, name) => p.getByRole('button', {name}).first().click()
  const field = p => p.getByRole('searchbox', {name: 'Find a place'}).count()
  const seconds = p => p.locator('#timer').textContent().then(t => t.split(':').reduce((m, s) => m * 60 + Number(s), 0))
  const done = p => p.getByText('Everyone has found everything')

  const olga = await player('Olga', base)
  await olga.getByText('Round 1').waitFor()
  const paul = await player('Paul', olga.url())
  await paul.getByText('The host is choosing').waitFor()
  for (let i = 0; i < 3; i++) await olga.locator('.edit').first().getByRole('button', {name: /^Remove/}).first().click()
  await paul.getByText('Place search is on').waitFor()
  await olga.getByLabel('Allow place search').uncheck()
  await paul.getByText('Place search is off').waitFor()
  await snap(olga, '7-options')
  await click(olga, 'Start the round')
  for (const p of [olga, paul]) await p.locator('#timer').waitFor()
  assert.deepEqual([await field(olga), await field(paul)], [0, 0])
  assert.equal(await paul.getByRole('button', {name: 'Random spot'}).count(), 1)
  console.log('ok  place search can be switched off')

  await shoot(olga, 0)
  await shoot(olga, 1)
  await shoot(paul, 0)
  await olga.waitForTimeout(1500)
  assert.ok((await seconds(olga)) > 60, 'no early end while someone is missing something')
  await shoot(paul, 1)
  for (const p of [olga, paul]) {
    await done(p).waitFor()
    assert.ok((await seconds(p)) <= 10, 'ten seconds left')
  }
  await snap(paul, '7-wrapup')
  await paul.getByRole('button', {name: /^Remove your picture/}).first().click()
  for (const p of [olga, paul]) await done(p).waitFor({state: 'detached'})
  await olga.waitForTimeout(12500)
  for (const p of [olga, paul]) assert.ok((await seconds(p)) > 60, 'the round goes on after a removal')
  await shoot(paul, 0)
  const t0 = Date.now()
  for (const p of [olga, paul]) await p.getByText('1 of 4').waitFor({timeout: 20000})
  assert.ok(Date.now() - t0 < 15000)
  console.log('ok  round ends early once everyone is done, unless a picture is removed')
}
