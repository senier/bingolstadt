// Voice chat with simulated microphones that beep once a second. Included by e2e.mjs.
import assert from 'node:assert/strict'

/** `player(name, url, true)` opens a browser with a simulated microphone. */
export const voiceTest = async (player, base, snap) => {
  const li = (p, name) => p.locator('.players li').filter({hasText: name})
  /** Did `p` hear `name` within the next seconds? Beeps come every second. */
  const hears = async (p, name, ms = 4000) => {
    const id = await li(p, name).getAttribute('data-player')
    return p.waitForFunction(i => document.querySelector(`[data-player="${i}"]`)?.classList.contains('talking'), id, {timeout: ms, polling: 60}).then(() => true, () => false)
  }
  const click = (p, name) => p.getByRole('button', {name}).first().click()
  const join = async p => {
    await click(p, 'Join voice chat')
    await p.getByRole('button', {name: 'Leave voice chat'}).waitFor()
  }
  const quiet = async (p, name, why) => {
    await p.waitForTimeout(700) // let the last beep fade
    assert.equal(await hears(p, name, 2500), false, why)
  }

  const ida = await player('Ida', base, true)
  await ida.getByText('Round 1').waitFor()
  const jan = await player('Jan', ida.url(), true)
  const kim = await player('Kim', ida.url(), true)
  for (const p of [ida, jan, kim]) for (const n of ['Ida', 'Jan', 'Kim']) await li(p, n).waitFor({timeout: 20000})

  // Switching on sound must not break the connection, so nobody may be reported as gone.
  const drops = []
  for (const p of [ida, jan, kim]) p.on('console', m => / left\.$/.test(m.text()) && drops.push(m.text()))
  await join(ida)
  await join(jan)
  assert.ok(await hears(jan, 'Ida', 10000), 'Jan hears Ida')
  assert.ok(await hears(ida, 'Jan', 10000), 'Ida hears Jan')
  await snap(ida, '5-voice')
  await quiet(kim, 'Ida', 'Kim did not join and hears nothing')
  await join(kim) // later than the others
  assert.ok((await hears(kim, 'Ida', 10000)) && (await hears(ida, 'Kim', 10000)), 'latecomer hears and is heard')
  console.log('ok  voice: only those who joined hear each other')

  await click(ida, 'Mute')
  await quiet(jan, 'Ida', 'muted')
  await click(ida, 'Unmute')
  assert.ok(await hears(jan, 'Ida'), 'unmuted')
  console.log('ok  voice: mute')

  await click(ida, 'Start the round')
  await jan.locator('#timer').waitFor()
  await quiet(jan, 'Ida', 'silent during the round')
  await click(ida, 'End the round now')
  await jan.getByText('Round 2').waitFor({timeout: 10000}) // nobody found anything
  assert.ok((await hears(jan, 'Ida')) && (await hears(kim, 'Jan')), 'voice returns after the round')
  console.log('ok  voice: silent during the round, back afterwards')

  assert.deepEqual(drops, [], 'no reconnects')
  await jan.reload()
  await jan.click('.card .primary')
  await jan.getByRole('button', {name: 'Join voice chat'}).waitFor({timeout: 20000})
  await quiet(ida, 'Jan', 'microphone stays off after a reload')
  await join(jan)
  assert.ok((await hears(ida, 'Jan', 10000)) && (await hears(jan, 'Kim', 10000)), 'joins again after a reload')
  // A dropped connection comes back with sound, without anyone clicking.
  await jan.evaluate(() => window.dropConnections())
  await ida.getByText('Jan left.').first().waitFor()
  await jan.waitForTimeout(3000)
  assert.ok((await hears(ida, 'Jan', 15000)) && (await hears(jan, 'Ida', 15000)), 'sound returns after a drop')
  await click(kim, 'Leave voice chat')
  await quiet(ida, 'Kim', 'left')
  console.log('ok  voice: reload and leaving')
}
