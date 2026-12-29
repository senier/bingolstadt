// Plays two rounds with three separate Chrome profiles, a local signalling relay
// and a stand-in for Street View. Run: npm run e2e  (CHROME=/path/to/chrome, HEADED needs a display)
import assert from 'node:assert/strict'
import {mkdirSync, rmSync} from 'node:fs'
import {chromium} from 'playwright'
import {build, preview} from 'vite'
import {WebSocketServer} from 'ws'

// Minimal Nostr relay: enough to introduce the browsers to each other.
const subs = new Map()
const matches = (f, e) =>
  (!f.kinds || f.kinds.includes(e.kind)) &&
  (!f.since || e.created_at >= f.since) &&
  Object.keys(f).filter(k => k[0] === '#').every(k => e.tags.some(t => t[0] === k[1] && f[k].includes(t[1])))
new WebSocketServer({port: 7787}).on('connection', s => {
  subs.set(s, new Map())
  s.on('close', () => subs.delete(s))
  s.on('message', raw => {
    const [type, a, ...filters] = JSON.parse(raw)
    if (type === 'EVENT') {
      s.send(JSON.stringify(['OK', a.id, true, '']))
      for (const [c, q] of subs) for (const [id, fs] of q) if (fs.some(f => matches(f, a))) c.send(JSON.stringify(['EVENT', id, a]))
    }
    if (type === 'REQ') { subs.get(s).set(a, filters); s.send(JSON.stringify(['EOSE', a])) }
    if (type === 'CLOSE') subs.get(s).delete(a)
  })
})

process.env.VITE_RELAY_URLS = 'ws://127.0.0.1:7787'
await build({logLevel: 'error', build: {outDir: 'dist-e2e'}})
const server = await preview({logLevel: 'error', build: {outDir: 'dist-e2e'}, preview: {port: 4179, strictPort: true}})
const base = 'http://localhost:4179/'
const out = 'test/out'
rmSync(out, {recursive: true, force: true})
mkdirSync(out, {recursive: true})

const browsers = []
const player = async (name, url) => {
  const b = await chromium.launch({
    executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
    headless: !process.env.HEADED,
    args: ['--no-sandbox', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--auto-accept-this-tab-capture', '--auto-select-tab-capture-source-by-title=Bingolstadt', '--disable-features=WebRtcHideLocalIpsWithMdns']
  })
  browsers.push(b)
  const ctx = await b.newContext({viewport: {width: 1280, height: 800}, permissions: ['clipboard-read', 'clipboard-write']})
  await ctx.route('https://www.google.com/maps**', r => {
    const [lat] = new URL(r.request().url()).searchParams.get('cbll').split(',')
    const hue = Math.round((Number(lat) + 90) * 7) % 360
    return r.fulfill({contentType: 'text/html', body: `<body style="margin:0;background:hsl(${hue} 80% 45%);color:#fff;font:700 60px sans-serif;display:grid;place-items:center;height:100vh">${name} ${lat}`})
  })
  await ctx.route('https://tile.openstreetmap.org/**', r => r.abort())
  const p = await ctx.newPage()
  await p.addInitScript(() => new MutationObserver(l => l.forEach(m => m.addedNodes.forEach(n => n.className === 'toast' && console.info('toast:', n.textContent)))).observe(document, {childList: true, subtree: true}))
  p.on('console', m => m.text().startsWith('toast:') && console.log(`     [${name}]`, m.text()))
  p.on('pageerror', e => console.error(`[${name}]`, e))
  await p.goto(url)
  await p.fill('#name', name)
  await p.click('.card .primary')
  return p
}
const seen = (p, text, timeout = 20000) => p.getByText(text).first().waitFor({timeout})
const snap = async (p, f) => p.screenshot({path: `${out}/${f}.png`})
const click = (p, name) => p.getByRole('button', {name, exact: false}).first().click()
// Colour of the stand-in now on screen, and of a picture near its corners.
const colours = img => img.evaluate(async el => {
  await el.decode()
  const c = new OffscreenCanvas(el.naturalWidth, el.naturalHeight).getContext('2d')
  c.drawImage(el, 0, 0)
  return [[6, 6], [el.naturalWidth - 6, 6], [6, el.naturalHeight - 6], [el.naturalWidth - 6, el.naturalHeight - 6]].map(([x, y]) => [...c.getImageData(x, y, 1, 1).data.slice(0, 3)])
})
const shoot = async (p, i) => {
  await click(p, 'Random spot')
  await p.waitForTimeout(700)
  await p.locator('.prompt').nth(i).click()
  const img = p.locator('.prompts li').nth(i).locator('img')
  await img.waitFor({timeout: 10000})
  const shown = (await p.frameLocator('iframe').locator('body').evaluate(b => getComputedStyle(b).backgroundColor)).match(/\d+/g).map(Number)
  for (const c of await colours(img)) assert.ok(c.every((v, k) => Math.abs(v - shown[k]) < 45), `picture ${c} but view ${shown}`)
}

try {
  const anna = await player('Anna', base)
  await seen(anna, 'Round 1')
  await snap(anna, '1-lobby')
  const link = anna.url()
  const ben = await player('Ben', link)
  const cem = await player('Cem', link)
  for (const p of [anna, ben, cem]) for (const n of ['Anna', 'Ben', 'Cem']) await seen(p, n)
  console.log('ok  three players meet')

  // Host edits reach everyone.
  await anna.locator('.edit input').first().fill('a <b>bold</b> cat')
  await anna.locator('.edit input').first().press('Tab')
  await seen(ben, 'a <b>bold</b> cat')
  console.log('ok  prompt edits arrive, as plain text')

  await click(anna, 'Start the round')
  for (const p of [anna, ben, cem]) await p.locator('#timer').waitFor()
  await shoot(anna, 0)
  await shoot(ben, 0)
  await shoot(ben, 2)
  await snap(ben, '2-play')
  await shoot(cem, 1)
  // Discarding works, and nobody else sees pictures during play.
  await cem.locator('.prompts li').nth(1).getByRole('button', {name: 'Remove your picture'}).click()
  await seen(anna, '0/5')
  assert.equal(await anna.locator('.prompts img').count(), 1)
  await shoot(cem, 1)
  console.log('ok  captures, replacing and discarding')

  // Ben reloads mid-round: his finds and the round must survive.
  ben.on('dialog', d => d.accept())
  await ben.reload()
  await ben.click('.card .primary')
  await ben.locator('#timer').waitFor({timeout: 20000})
  await ben.locator('.found').nth(1).waitFor()
  console.log('ok  reload during a round')

  // Cem disappears: his picture must still be judged.
  await browsers[2].close()
  await click(anna, 'End the round now')
  for (const p of [anna, ben]) await seen(p, '1 of 4')
  const sizes = []
  for (let i = 1; i <= 4; i++) {
    for (const p of [anna, ben]) {
      await seen(p, `${i} of 4`)
      await p.locator('.photo img').waitFor()
    }
    sizes.push(await ben.locator('.photo img').evaluate(async img => (await img.decode(), [img.naturalWidth, img.naturalHeight])))
    if (i === 1) {
      await click(ben, 'Keep (')
      await seen(anna, 'Keep (1)')
      await snap(anna, '3-review')
      await click(anna, 'Extra point')
      await click(anna, 'Accept the vote')
    } else if (i === 2) {
      await click(ben, 'Keep (')
      await click(anna, 'Remove (')
      await seen(anna, 'Remove (1)')
      await seen(anna, 'Keep (1)')
      await click(anna, 'Accept the vote') // a tie removes
    } else await click(anna, 'Keep anyway')
  }
  console.log('ok  review; picture sizes', JSON.stringify(sizes))
  const table = p => p.locator('tbody tr').evaluateAll(rows => rows.map(r => [...r.cells].map(c => c.textContent)).sort())
  await seen(ben, 'After round 1')
  const scores = await table(ben)
  assert.deepEqual(scores, await table(anna))
  assert.deepEqual(scores, [['Anna', '+2', '2'], ['Ben', '+1', '1'], ['Cem', '+1', '1']])
  await snap(ben, '4-scores')
  console.log('ok  scores agree', JSON.stringify(scores))

  // Next round, then the host leaves and Ben takes over.
  await click(anna, 'Next round')
  await seen(ben, 'Round 2')
  await click(anna, 'Start the round')
  await ben.locator('#timer').waitFor()
  await browsers[0].close()
  await seen(ben, 'The host is gone.', 60000)
  await click(ben, 'Take over as host')
  await shoot(ben, 3)
  await click(ben, 'End the round now')
  await seen(ben, '1 of 1')
  await click(ben, 'Keep anyway')
  await seen(ben, 'After round 2')
  assert.deepEqual((await table(ben)).find(r => r[0] === 'Ben'), ['Ben', '+1', '2'])
  console.log('ok  host leaves, takeover, totals carry over')

  // A late joiner sees everything, including pictures.
  const dora = await player('Dora', link)
  await seen(dora, 'After round 2')
  await dora.locator('.gallery img').waitFor({timeout: 15000})
  console.log('ok  late joiner')

  // The host reloads while alone: friends who join afterwards must still get the game.
  const enter = p => p.click('.card .primary')
  const emil = await player('Emil', base)
  await seen(emil, 'Round 1')
  await emil.locator('.edit input').first().fill('a very special goat')
  await emil.locator('.edit input').first().press('Tab')
  // ... even if the game was saved by a version without revision numbers.
  await emil.evaluate(() => {
    const k = Object.keys(localStorage).find(x => x.startsWith('room:'))
    const v = JSON.parse(localStorage[k])
    delete v.game.rev
    localStorage[k] = JSON.stringify(v)
  })
  await emil.reload()
  await enter(emil)
  const fay = await player('Fay', emil.url())
  for (const p of [emil, fay]) await p.getByText('Round 1').waitFor({timeout: 15000})
  await seen(fay, 'The host is choosing')
  assert.equal(await emil.locator('.edit input').first().inputValue(), 'a very special goat')
  await seen(fay, 'a very special goat')
  console.log('ok  host reloads while alone')

  // The host is away while a friend takes over: the old copy must not undo that.
  const room = emil.url()
  await emil.goto('about:blank')
  await fay.getByText('The host is gone.').waitFor({timeout: 60000})
  await click(fay, 'Take over as host')
  await fay.getByRole('button', {name: 'Shuffle all'}).click()
  await emil.goto(room)
  await enter(emil)
  await seen(emil, 'The host is choosing')
  await emil.waitForTimeout(6000)
  assert.equal(await fay.getByRole('button', {name: 'Start the round'}).count(), 1)
  assert.equal(await emil.getByRole('button', {name: 'Start the round'}).count(), 0)
  console.log('ok  returning host does not undo a takeover')

  // The creator never comes back: anyone can host.
  const gus = await player('Gus', base + '#aaaabbbb.aaaabbbbccccddddeeeeffff')
  const hana = await player('Hana', base + '#aaaabbbb.aaaabbbbccccddddeeeeffff')
  await seen(gus, 'Hana')
  await hana.getByRole('button', {name: 'Host a new game here'}).click({timeout: 20000})
  await seen(gus, 'The host is choosing')
  console.log('ok  room without its creator')
  console.log('ALL PASSED')
} catch (e) {
  console.error(e)
  process.exitCode = 1
  let i = 0
  for (const b of browsers) for (const c of b.contexts()) for (const p of c.pages()) await snap(p, `fail-${i++}`).catch(() => {})
} finally {
  await Promise.all(browsers.map(b => b.close().catch(() => {})))
  await server.close()
  process.exit()
}
