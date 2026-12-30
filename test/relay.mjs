// A player whose network blocks direct connections, with and without a relay. Included by e2e.mjs.
// Needs the relay server coturn (`apt install coturn`) and is skipped without it.
import assert from 'node:assert/strict'
import {spawn, spawnSync} from 'node:child_process'
import {networkInterfaces} from 'node:os'

export const relayTest = async (player, base, snap) => {
  const ip = Object.values(networkInterfaces()).flat().find(i => i.family === 'IPv4' && !i.internal).address
  if (spawnSync('turnserver', ['--version']).error) return console.log('--  relay: skipped, coturn is not installed')
  const turn = spawn('turnserver', ['-n', '--lt-cred-mech', '--user=ida:secret', '--realm=test', `--listening-ip=${ip}`, `--relay-ip=${ip}`, '--listening-port=3479', '--no-tls', '--no-dtls', '--no-cli', '--log-file=stdout', '--pidfile=/tmp/e2e-turn.pid'])
  const block = password => JSON.stringify([{urls: 'stun:' + ip}, {urls: `turn:${ip}:3479`, username: 'ida', credential: password}])
  const li = (p, name) => p.locator('.players li').filter({hasText: name})
  const blocked = {blocked: true}
  try {
    // Without a relay the blocked player finds nobody.
    const hal = await player('Hal', base)
    await hal.getByText('Round 1').waitFor()
    const liv = await player('Liv', hal.url(), false, blocked)
    await liv.waitForTimeout(12000)
    assert.equal(await li(liv, 'Hal').count(), 0, 'blocked without a relay')
    console.log('ok  relay: needed for a blocked player')

    const setup = async p => {
      await p.getByText('Connection help').click()
      const button = p.getByRole('button', {name: 'Test and save'})
      const status = p.locator('.help [role=status]')
      await p.fill('#relay', 'hello')
      await button.click()
      await status.getByText('No relay login found').waitFor()
      await p.fill('#relay', block('wrong'))
      await button.click()
      await status.getByText('refused this login').waitFor({timeout: 15000})
      await p.fill('#relay', block('secret'))
      await button.click()
      await status.getByText('The relay works.').waitFor({timeout: 15000})
      await snap(p, '6-relay')
    }
    const mia = await player('Mia', base, true, {setup})
    await mia.getByText('Round 1').waitFor()
    assert.match(mia.url(), /~[\w-]+$/)
    const ned = await player('Ned', mia.url(), true, blocked)
    for (const [p, n] of [[mia, 'Ned'], [ned, 'Mia']]) await li(p, n).waitFor({timeout: 25000})
    await ned.getByText('Round 1').waitFor()
    for (const p of [mia, ned]) {
      await p.getByRole('button', {name: 'Join voice chat'}).click()
      await p.getByRole('button', {name: 'Leave voice chat'}).waitFor()
    }
    for (const [p, n] of [[mia, 'Ned'], [ned, 'Mia']])
      await p.locator('.players li.talking').filter({hasText: n}).waitFor({timeout: 15000})
    console.log('ok  relay: blocked player joins with just the link, game and voice')
  } finally {
    turn.kill()
  }
}
