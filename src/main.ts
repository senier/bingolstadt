import './style.css'
import {APP_NAME, DEFAULT_MINUTES, DEFAULT_PROMPTS, MAX_PLAYERS, MAX_PROMPTS} from './config'
import {h, section} from './dom'
import * as G from './game'
import {MAX_IDEAS, MAX_IDEA_LENGTH, addIdea, dropPlayed, ideaKey, rankIdeas, toIdeas, toggleIdeaVote, withFavourites, type Ideas} from './ideas'
import {Explorer} from './map'
import {Net, newRoomCode, parseInvite} from './net'
import {pickPrompts} from './prompts'
import {checkRelay, packRelay, parseRelay, testRelay, type Relay} from './relay'
import * as shot from './screenshot'
import {TARGET_LABEL, setTitle} from './title'

const app = document.getElementById('app')!
const load = <T>(key: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null
  } catch {
    return null
  }
}
const save = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* private mode: play on without saving */
  }
}

const toasts = h('div', {className: 'toasts', role: 'status'})
document.body.append(toasts)
const toast = (msg: string) => {
  const t = h('div', {className: 'toast'}, msg)
  toasts.append(t)
  setTimeout(() => t.remove(), 6000)
}
const attempt = async (f: () => unknown) => {
  try {
    await f()
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e))
  }
}

/** Tells the player that the wrong thing was shared. Resolves to true to pick again. */
const askAgain = (problem: string) =>
  new Promise<boolean>(resolve => {
    const answer = (again: boolean) => () => {
      dialog.remove()
      resolve(again)
    }
    const dialog = h(
      'dialog',
      {oncancel: answer(false)},
      h('h2', {}, 'Please choose again'),
      h('p', {}, problem),
      h('p', {}, shot.sharesTab ? 'Choose “This tab” in the next dialog.' : `In the next dialog, choose the entry that starts with “${TARGET_LABEL}”, and keep this window visible while you play.`),
      h('div', {className: 'row'}, h('button', {className: 'primary', onclick: answer(true)}, 'Choose again'), h('button', {onclick: answer(false)}, 'Not now'))
    )
    document.body.append(dialog)
    dialog.showModal()
  })
/** Turn pictures on, asking again until the right window was picked or the player gives up. */
const enablePictures = async (problem?: string): Promise<boolean> => {
  if (problem && !(await askAgain(problem))) return false
  try {
    await shot.enable()
    return true
  } catch (e) {
    if (e instanceof shot.WrongTarget) return enablePictures(e.message)
    throw e
  }
}

const sign = (text: string) => h('h1', {className: 'sign'}, h('span', {}, text))
const footer = () =>
  h(
    'footer',
    {},
    'Pictures go straight to the other players and vanish when you close the tab. ',
    h('a', {href: 'https://github.com/senier/bingolstadt', target: '_blank', rel: 'noopener'}, 'Source code')
  )

/** Lets whoever creates rooms add a relay for friends who cannot connect directly. */
const connectionHelp = () => {
  const box = h('details', {className: 'card help'})
  const show = (message = '') => {
    const saved = checkRelay(load('relay'))
    const text = h('textarea', {id: 'relay', rows: 5, spellcheck: false, autocomplete: 'off', placeholder: '[{ "urls": "turn:…", "username": "…", "credential": "…" }]'})
    const status = h('p', {role: 'status'}, message)
    const test = h('button', {type: 'button', className: 'primary'}, saved ? 'Test again' : 'Test and save')
    test.addEventListener('click', async () => {
      const relay = saved ?? parseRelay(text.value)
      if (!relay) return void (status.textContent = 'No relay login found in this text. Paste the whole block, including “urls”, “username” and “credential”.')
      test.disabled = true
      status.textContent = 'Testing…'
      try {
        await testRelay(relay)
        save('relay', relay)
        show('The relay works.')
      } catch (e) {
        status.textContent = (e as Error).message
        test.disabled = false
      }
    })
    box.replaceChildren(
      h('summary', {}, saved ? 'Connection help: relay is on' : 'Connection help'),
      ...(saved
        ? [
            h('p', {}, `New rooms use ${saved.urls[0]!.split(':')[1]} for players who cannot connect directly. Your friends only need the invitation link.`),
            h('p', {className: 'soft'}, 'The link contains the relay login, so share it only with friends.'),
            status,
            h('div', {className: 'row'}, test, h('button', {type: 'button', onclick: () => (save('relay', null), show('The relay was removed.'))}, 'Remove'))
          ]
        : [
            h('p', {}, 'If a friend cannot connect, a relay (TURN server) can pass the data on. You need a login from a relay provider, for example a free account at ', h('a', {href: 'https://www.metered.ca/tools/openrelay/', target: '_blank', rel: 'noopener'}, 'Metered'), '. Your friends need nothing.'),
            h('label', {htmlFor: 'relay'}, 'Paste the “ICE servers” block here'),
            text,
            status,
            h('div', {className: 'row'}, test)
          ])
    )
  }
  show()
  return box
}

const home = () => {
  const name = h('input', {id: 'name', maxLength: 24, value: load<string>('name') ?? '', autocomplete: 'nickname', required: true})
  const invited = parseInvite(location.hash)
  const code = invited?.code
  const link = h('input', {id: 'link', placeholder: 'Paste an invitation link'})
  const go = (room: string, inLink: Relay | null, creating: boolean) => {
    save('name', name.value.trim())
    // Our own relay login goes into the link only for rooms we create.
    const own = checkRelay(load('relay'))
    const shared = creating ? own : inLink
    history.replaceState(null, '', `#${room}${shared ? `~${packRelay(shared)}` : ''}`)
    void play(room, shared ?? own, name.value.trim(), creating)
  }
  const form = h(
    'form',
    {
      className: 'card',
      onsubmit: (e: Event) => {
        e.preventDefault()
        if (!name.value.trim()) return name.focus()
        const pasted = parseInvite(link.value)
        if (link.value && !pasted) return toast('That does not look like an invitation link.')
        if (pasted) go(pasted.code, pasted.relay, false)
        else if (invited) go(invited.code, invited.relay, false)
        else go(newRoomCode(), null, true)
      }
    },
    h('label', {htmlFor: 'name'}, 'Your name'),
    name,
    !code && h('label', {htmlFor: 'link'}, 'Joining friends?'),
    !code && link,
    h('button', {className: 'primary'}, code ? 'Join the room' : 'Create or join a room')
  )
  app.replaceChildren(
    h(
      'main',
      {className: 'home'},
      sign(APP_NAME),
      h('p', {className: 'lead'}, 'Everyone gets the same list. Find each thing somewhere in Street View before time runs out, then judge each other’s finds.'),
      shot.supported
        ? form
        : h('p', {className: 'warn'}, `${APP_NAME} cannot run in this browser, because it has no way to take pictures. Please open the link on a computer in Chrome, Edge or Firefox.`),
      shot.supported && !code && connectionHelp(),
      footer()
    )
  )
  if (shot.supported) name.focus()
}

const play = async (code: string, relay: Relay | null, name: string, creating: boolean) => {
  app.replaceChildren(h('main', {className: 'home'}, sign(APP_NAME), h('p', {}, 'Joining the room…')))
  let laidOut = false
  let scheduled = false
  const changed = () => {
    if (scheduled) return
    scheduled = true
    queueMicrotask(() => {
      scheduled = false
      if (laidOut) render()
    })
  }
  const net = new Net(code, relay, changed, toast)
  await net.init()
  const store = `room:${code}`
  type Saved = {game?: G.Game; finds?: G.Finds; votes?: G.Votes; ideas?: Ideas}
  const saved: Saved = load<Saved>(store) ?? {}
  let finds: G.Finds = saved.finds ?? {round: 0, items: {}}
  let votes: G.Votes = saved.votes ?? {round: 0, items: {}}
  let ideas = toIdeas(saved.ideas)
  await net.setName(name)
  // After a reload the microphone stays off until the player joins again.
  await net.leaveVoice()
  if (saved.ideas) await net.setIdeas(ideas)
  if (saved.finds) await net.setFinds(finds)
  if (saved.votes) await net.setVotes(votes)
  if (creating) await net.create(G.newGame(net.me, pickPrompts(DEFAULT_PROMPTS), DEFAULT_MINUTES))
  const joinedAt = Date.now()
  /** Newest version of the game this browser knows, including the one saved before a reload. */
  let newest: G.Game | null = saved.game ? {...saved.game, rev: saved.game.rev ?? 0} : null
  let restoring = false
  /**
   * The game lives only in the players' browsers. If a host reloads while alone, nobody else
   * has it, so the host puts the saved copy back; the same if an old copy overtakes a newer one.
   */
  const restore = () => {
    const g = net.game
    if (g && (!newest || (g.rev ?? 0) >= newest.rev)) newest = {...g, rev: g.rev ?? 0}
    else if (!restoring && newest?.host === net.me && (g || Date.now() - joinedAt > 4000)) {
      restoring = true
      void attempt(() => net.create(newest!)).finally(() => (restoring = false))
    }
  }

  // Layout: the stage stays in place so Street View is never reloaded by an update.
  const side = h('aside', {})
  const mapEl = h('div', {id: 'map'})
  const frame = h('iframe', {title: 'Street View', hidden: true, allow: 'fullscreen'})
  const view = h('div', {id: 'view', className: 'framed'}, mapEl, frame)
  const viewFrame = shot.sharesTab ? view : h('div', {className: 'marked'}, view, ...shot.markers())
  const bar = h('div', {className: 'bar'})
  const stage = h('div', {id: 'stage'}, bar, viewFrame)
  const pane = h('div', {className: 'pane'})
  const ideaBox = h('div', {className: 'pane ideas', hidden: true})
  const board = h('div', {id: 'board'}, pane, ideaBox)
  app.replaceChildren(h('div', {className: 'game'}, side, stage, board))
  const explorer = new Explorer(mapEl, frame, changed, toast)
  const sideView = section(side)
  const barView = section(bar)
  const boardView = section(pane)
  shot.onChange(changed)

  const isHost = () => net.game?.host === net.me
  const invite = () =>
    attempt(async () => {
      await navigator.clipboard.writeText(location.href)
      toast('Invitation link copied.')
    })

  let busy = -1
  const capture = (prompt: number) =>
    attempt(async () => {
      const g = net.game
      if (!g || busy >= 0) return
      if (!shot.ready() && !(await enablePictures())) return
      if (!explorer.inStreetView) return toast('Open Street View first: click a blue line on the map.')
      if (g.phase !== 'play' || net.now() >= g.endsAt) return
      busy = prompt
      render()
      try {
        const blob = await shot.shoot(view)
        if (net.now() >= g.endsAt) return toast('Too late, time is up.')
        const id = crypto.randomUUID()
        const at = Math.round((net.now() - (g.endsAt - g.minutes * 60_000)) / 1000)
        const items = finds.round === g.round ? finds.items : {}
        finds = {round: g.round, items: {...items, [prompt]: {id, at}}}
        await Promise.all([net.setFinds(finds), net.shareImage(id, blob)])
      } catch (e) {
        if (!(e instanceof shot.WrongTarget)) throw e
        shot.stop()
        void attempt(() => enablePictures(e.message))
      } finally {
        busy = -1
        render()
      }
    })
  const discard = (prompt: number) =>
    attempt(async () => {
      const {[prompt]: _, ...items} = finds.items
      finds = {...finds, items}
      await net.setFinds(finds)
    })
  const vote = (id: string, v: G.Vote) =>
    attempt(async () => {
      const g = net.game
      if (!g) return
      votes = {round: g.round, items: {...(votes.round === g.round ? votes.items : {}), [id]: v}}
      await net.setVotes(votes)
    })
  const takeOver = () =>
    net.update(g => ({
      ...g,
      endsAt: g.endsAt - (net.now() - Date.now()), // translate to our clock
      wrapUp: null, // starts again if everyone is still done
      host: net.me
    }))

  const players = (g: G.Game | null) => {
    const points = g ? (g.phase === 'score' ? G.addTotals(g.totals, G.roundPoints(g)) : g.totals) : {}
    return h(
      'ul',
      {className: 'players'},
      ...net.onlineIds().map(id =>
        h(
          'li',
          {'data-player': id},
          h('span', {}, net.nameOf(id), id === net.me && ' (you)'),
          net.voices.get(id)?.on && h('small', {className: 'mic', role: 'img', 'aria-label': net.voices.get(id)!.muted ? 'in voice chat, muted' : 'in voice chat'}, net.voices.get(id)!.muted ? '🔇' : '🎙️'),
          g?.host === id && h('small', {}, 'host'),
          g?.phase === 'play' &&
            h('small', {}, `${Object.keys(net.finds.get(id)?.round === g.round ? net.finds.get(id)!.items : {}).length}/${g.prompts.length}`),
          !!Object.keys(points).length && h('b', {}, String(points[id]?.points ?? 0))
        )
      )
    )
  }
  const voicePanel = (g: G.Game) => {
    const {status, hasMic, blocked} = net.voice
    if (g.phase === 'play') return status.on && h('p', {className: 'soft'}, 'Voice chat is silent during the round.')
    if (!status.on) return h('button', {title: 'Your browser will ask for the microphone', onclick: () => attempt(() => net.voice.join())}, '🎙️ Join voice chat')
    return h(
      'div',
      {className: 'row voice'},
      hasMic
        ? h('button', {'aria-pressed': String(status.muted), onclick: () => attempt(() => net.voice.setMuted(!status.muted))}, status.muted ? 'Unmute' : 'Mute')
        : h('span', {className: 'soft'}, 'No microphone found, listening only.'),
      h('button', {onclick: () => attempt(() => net.voice.leave())}, 'Leave voice chat'),
      blocked && h('p', {className: 'warn'}, 'Your browser blocked the sound. Click anywhere to hear the others.')
    )
  }
  const hostGone = (g: G.Game) =>
    !net.online(g.host) &&
    h('div', {className: 'warn'}, h('p', {}, 'The host is gone.'), h('button', {onclick: () => attempt(takeOver)}, 'Take over as host'))
  const enableButton = () =>
    (shot.ready()
      ? h('p', {className: 'ok'}, 'Pictures are on. The test picture worked.')
      : h(
          'div',
          {className: 'note'},
          h('p', {}, shot.sharesTab ? 'Your browser will ask to share this tab. Only the Street View area is ever pictured, and only when you click a prompt.' : `Your browser will ask what to share. Choose the entry that starts with “${TARGET_LABEL}” and keep this window visible. Only the Street View area is ever pictured, and only when you click a prompt.`),
          h('button', {onclick: () => attempt(() => enablePictures())}, 'Turn on pictures')
        ))

  const renderSide = (g: G.Game | null) => {
    const online = net.onlineIds()
    const deps = [g, online, [...net.names], [...net.finds], [...net.voices], net.voice.status, net.voice.hasMic, net.voice.blocked, shot.ready(), busy, Date.now() - joinedAt > 10_000]
    if (!g) {
      const alone = online.length < 2
      sideView(deps, () => [
        sign(APP_NAME),
        h('p', {}, alone ? 'Looking for your friends… Keep this tab open.' : 'Connected. Loading the game…'),
        Date.now() - joinedAt > 10_000 &&
          h(
            'div',
            {className: 'note'},
            h('p', {}, alone ? 'Nobody is here right now. You can wait, or host the game yourself.' : 'The host does not seem to be here. Wait for them, or host the game yourself.'),
            h('button', {onclick: () => attempt(() => net.create({...(newest ?? G.newGame(net.me, pickPrompts(DEFAULT_PROMPTS), DEFAULT_MINUTES)), host: net.me}))}, newest ? 'Continue as host' : 'Host a new game here')
          ),
        players(g)
      ])
      return
    }
    const host = isHost()
    if (g.phase === 'play') {
      const mine = finds.round === g.round ? finds.items : {}
      sideView(deps, () => [
        h('div', {className: 'timer', id: 'timer'}, G.clock(G.deadline(g) - net.now())),
        g.wrapUp != null && h('p', {className: 'ok', role: 'status'}, 'Everyone has found everything! The round is about to end. To keep playing, remove one of your pictures.'),
        h(
          'ol',
          {className: 'prompts'},
          ...g.prompts.map((p, i) => {
            const f = mine[i]
            const img = f && net.images.get(f.id)
            return h(
              'li',
              {className: f ? 'found' : ''},
              h('button', {className: 'prompt', disabled: busy >= 0, title: f ? 'Click to replace your picture' : 'Click to take a picture', onclick: () => capture(i)}, img && h('img', {src: img, alt: 'Your picture'}), h('span', {}, p), busy === i && h('small', {}, 'Saving…')),
              !!f && h('button', {className: 'quiet', 'aria-label': `Remove your picture of ${p}`, onclick: () => discard(i)}, '✕')
            )
          })
        ),
        !shot.ready() && enableButton(),
        h('h2', {}, 'Players'),
        players(g),
        voicePanel(g),
        host && h('button', {onclick: () => attempt(() => net.update(s => ({...s, endsAt: Date.now()})))}, 'End the round now'),
        hostGone(g)
      ])
      return
    }
    sideView(deps, () => [
      sign(APP_NAME),
      h('h2', {}, 'Players'),
      players(g),
      voicePanel(g),
      online.length < MAX_PLAYERS && h('button', {onclick: invite}, 'Copy invitation link'),
      g.phase === 'lobby' && enableButton(),
      hostGone(g),
      footer()
    ])
  }

  const renderLobby = (g: G.Game) => {
    const host = isHost()
    const setPrompts = (f: (p: string[]) => string[]) => attempt(() => net.update(s => ({...s, prompts: f(s.prompts)})))
    boardView([g.phase, host, g.prompts, g.minutes, g.round, g.noSearch], () => [
      h('h2', {}, `Round ${g.round}`),
      h('p', {}, host ? 'Change the list however you like, then start.' : 'The host is choosing what to look for.'),
      h(
        'ol',
        {className: 'edit'},
        ...g.prompts.map((p, i) =>
          h(
            'li',
            {},
            host ? h('input', {value: p, maxLength: 100, 'aria-label': `Prompt ${i + 1}`, onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value.trim(); void setPrompts(a => a.map((x, j) => (j === i ? v || x : x))) }}) : h('span', {}, p),
            host && h('button', {className: 'quiet', title: 'Swap for another prompt', 'aria-label': `Swap ${p}`, onclick: () => setPrompts(a => a.map((x, j) => (j === i ? pickPrompts(1, a)[0]! : x)))}, '↻'),
            host && g.prompts.length > 1 && h('button', {className: 'quiet', 'aria-label': `Remove ${p}`, onclick: () => setPrompts(a => a.filter((_, j) => j !== i))}, '✕')
          )
        )
      ),
      host &&
        h(
          'div',
          {className: 'row'},
          h('button', {disabled: g.prompts.length >= MAX_PROMPTS, onclick: () => setPrompts(a => [...a, ...pickPrompts(1, a)])}, 'Add a prompt'),
          h('button', {onclick: () => setPrompts(a => pickPrompts(a.length, a))}, 'Shuffle all'),
          h('label', {}, 'Minutes ', h('input', {type: 'number', min: 1, max: 60, value: String(g.minutes), onchange: (e: Event) => { const v = Math.round(Number((e.target as HTMLInputElement).value)); void attempt(() => net.update(s => ({...s, minutes: Math.min(60, Math.max(1, v || DEFAULT_MINUTES))}))) }})),
          h('label', {title: 'Lets players jump to a city, street or place by name'}, h('input', {type: 'checkbox', checked: !g.noSearch, onchange: (e: Event) => { const noSearch = !(e.target as HTMLInputElement).checked; void attempt(() => net.update(s => ({...s, noSearch}))) }}), ' Allow place search')
        ),
      host ? h('button', {className: 'primary', onclick: () => attempt(() => net.update(s => G.start(s, Date.now())))}, 'Start the round') : h('p', {}, `The round will last ${g.minutes} minutes. Place search is ${g.noSearch ? 'off' : 'on'}.`)
    ])
  }

  const setIdeas = (next: Ideas) => {
    ideas = next
    void attempt(() => net.setIdeas(ideas))
  }
  // The form is built once and never replaced, so typing survives other players' changes.
  const ideaInput = h('input', {id: 'idea', maxLength: MAX_IDEA_LENGTH, placeholder: 'e.g. a red phone box'})
  const ideaList = h('div', {})
  const ideaView = section(ideaList)
  ideaBox.append(
    h('h2', {}, 'Your own words'),
    h('p', {}, 'Suggest things to look for and vote for the ones you like.'),
    h(
      'form',
      {
        className: 'row',
        onsubmit: (e: Event) => {
          e.preventDefault()
          const text = ideaInput.value.trim()
          if (!text) return
          if (ideas.words.length >= MAX_IDEAS) return toast(`You can suggest up to ${MAX_IDEAS} words at a time.`)
          const key = ideaKey(text)
          if (net.game?.prompts.some(p => ideaKey(p) === key)) toast('That is already on the list.')
          // Someone else had the same idea: count it as a vote instead.
          else if (rankIdeas(net.ideas).some(i => i.key === key)) !ideas.votes.includes(key) && !ideas.words.some(w => ideaKey(w) === key) && setIdeas(toggleIdeaVote(ideas, key))
          else setIdeas(addIdea(ideas, text))
          ideaInput.value = ''
        }
      },
      h('label', {htmlFor: 'idea', className: 'hidden'}, 'Your suggestion'),
      ideaInput,
      h('button', {}, 'Suggest')
    ),
    ideaList
  )

  const renderIdeas = (g: G.Game) => {
    const host = isHost()
    const ranked = rankIdeas(net.ideas, g.prompts)
    const setPrompts = (f: (p: string[]) => string[]) => attempt(() => net.update(s => ({...s, prompts: f(s.prompts)})))
    ideaView([ranked, host, g.prompts.length, [...net.names]], () => [
      !ranked.length && h('p', {className: 'soft'}, 'No suggestions yet.'),
      h(
        'ul',
        {className: 'edit'},
        ...ranked.map(i => {
          const mine = i.by.includes(net.me)
          const voted = i.voters.includes(net.me)
          return h(
            'li',
            {},
            h('button', {className: 'votes-for', 'aria-pressed': String(voted), disabled: mine, title: i.voters.map(net.nameOf).join(', '), 'aria-label': `Vote for ${i.word}`, onclick: () => setIdeas(toggleIdeaVote(ideas, i.key))}, `👍 ${i.votes}`),
            h('span', {}, i.word, h('small', {}, ` ${mine ? 'you' : i.by.map(net.nameOf).join(', ')}`)),
            host && h('button', {disabled: g.prompts.length >= MAX_PROMPTS, 'aria-label': `Add ${i.word} to the list`, onclick: () => setPrompts(a => (a.some(p => ideaKey(p) === i.key) ? a : [...a, i.word]))}, 'Add'),
            mine && h('button', {className: 'quiet', 'aria-label': `Withdraw ${i.word}`, onclick: () => setIdeas({...ideas, words: ideas.words.filter(w => ideaKey(w) !== i.key)})}, '✕')
          )
        })
      ),
      host && !!ranked.length && h('button', {onclick: () => setPrompts(a => withFavourites(a, rankIdeas(net.ideas)))}, 'Use the favourites'),
      host && !!ranked.length && h('p', {className: 'soft'}, 'Puts the most popular suggestions at the top of the list. It keeps its length, so prompts at the end make room.')
    ])
  }

  const picture = (c: G.Capture) => {
    const src = net.images.get(c.id)
    if (!src) void net.want(c.id, changed)
    return src ? h('img', {src, alt: `${c.name}’s picture`}) : h('div', {className: 'missing'}, 'Waiting for this picture…')
  }

  const renderReview = (g: G.Game) => {
    const c = g.captures[g.index]
    if (!c) return
    const host = isHost()
    const t = G.tally(net.votes, g.round, c.id)
    const mine = votes.round === g.round ? votes.items[c.id] : undefined
    const ruling = G.rulingOf(g, c.id)
    const next = (removed: boolean) => attempt(() => net.update(s => (s.index === g.index ? G.ruleAndNext(s, removed) : s)))
    boardView([g.phase, c, g.index, host, t, mine, ruling, net.images.get(c.id)], () => [
      h('div', {className: 'row spread'}, h('h2', {}, g.prompts[c.prompt] ?? ''), h('span', {}, `${g.index + 1} of ${g.captures.length}`)),
      h('div', {className: 'photo'}, picture(c)),
      h('p', {}, `Found by ${c.name} after ${G.clock(c.at * 1000)}`),
      h(
        'div',
        {className: 'row votes'},
        h('button', {'aria-pressed': String(mine === 'keep'), onclick: () => vote(c.id, 'keep')}, `Keep (${t.keep})`),
        h('button', {'aria-pressed': String(mine === 'remove'), onclick: () => vote(c.id, 'remove')}, `Remove (${t.remove})`)
      ),
      host
        ? h(
            'div',
            {className: 'row hostbar'},
            h('button', {disabled: g.index === 0, onclick: () => attempt(() => net.update(s => ({...s, index: Math.max(0, s.index - 1)})))}, 'Back'),
            h('button', {className: 'primary', disabled: t.keep + t.remove === 0, onclick: () => next(!G.survives(t))}, 'Accept the vote'),
            h('button', {onclick: () => next(false)}, 'Keep anyway'),
            h('button', {onclick: () => next(true)}, 'Remove anyway'),
            h('button', {'aria-pressed': String(ruling.extra), onclick: () => attempt(() => net.update(s => ({...s, rulings: {...s.rulings, [c.id]: {...ruling, extra: !ruling.extra}}})))}, 'Extra point')
          )
        : h('p', {}, 'More than half must vote “Keep”. The host moves on.')
    ])
  }

  const renderScore = (g: G.Game) => {
    const round = G.roundPoints(g)
    const total = Object.entries(G.addTotals(g.totals, round)).sort(([, a], [, b]) => b.points - a.points)
    boardView([g, isHost(), g.captures.map(c => net.images.get(c.id))], () => [
      h('h2', {}, `After round ${g.round}`),
      h(
        'table',
        {},
        h('thead', {}, h('tr', {}, h('th', {}, 'Player'), h('th', {}, 'This round'), h('th', {}, 'Total'))),
        h('tbody', {}, ...total.map(([id, t]) => h('tr', {}, h('td', {}, t.name), h('td', {}, `+${round[id]?.points ?? 0}`), h('td', {}, h('b', {}, String(t.points))))))
      ),
      isHost()
        ? h(
            'div',
            {className: 'row'},
            h('button', {className: 'primary', onclick: () => attempt(() => net.update(s => (s.phase === 'score' ? G.nextRound(s, pickPrompts(s.prompts.length, s.prompts)) : s)))}, 'Next round'),
            h('button', {onclick: () => attempt(() => net.update(s => ({...s, phase: 'review'})))}, 'Back to voting')
          )
        : h('p', {}, 'The host starts the next round.'),
      h('div', {className: 'gallery'}, ...g.captures.map(c => h('figure', {className: G.rulingOf(g, c.id).removed ? 'removed' : ''}, picture(c), h('figcaption', {}, `${g.prompts[c.prompt]} · ${c.name}`))))
    ])
  }

  let previous = ''
  let hostSeen = ''
  function render() {
    restore()
    const g = net.game
    const phase = g?.phase ?? 'wait'
    app.firstElementChild!.className = `game ${phase}`
    const step = `${phase}${g?.round}`
    if (step !== previous) {
      if (phase === 'play') explorer.showMap()
      if (phase === 'lobby') net.clearImages()
      if (phase === 'play') {
        explorer.prepareRandom()
        const left = dropPlayed(ideas, g!.prompts)
        if (left.words.length !== ideas.words.length || left.votes.length !== ideas.votes.length) setIdeas(left)
      }
      if (phase !== 'play') frame.removeAttribute('src')
      previous = step
      setTitle(APP_NAME)
    }
    if (g && g.host !== hostSeen && net.online(g.host)) {
      hostSeen = g.host
      void net.syncClock()
    }
    // No hints during the round: everyone is silent until the voting.
    net.voice.setOpen(phase === 'lobby' || phase === 'review' || phase === 'score')
    save(store, {game: newest ?? undefined, finds, votes, ideas} satisfies Saved)
    renderSide(g)
    ideaBox.hidden = phase !== 'lobby'
    if (g?.phase === 'lobby') renderIdeas(g)
    if (!g) boardView([phase], () => [])
    else if (g.phase === 'lobby') renderLobby(g)
    else if (g.phase === 'review') renderReview(g)
    else if (g.phase === 'score') renderScore(g)
    else {
      const query = h('input', {type: 'search', placeholder: 'City, street or place', 'aria-label': 'Find a place'})
      barView([explorer.inStreetView, g.noSearch], () => [
        explorer.inStreetView && h('button', {onclick: () => explorer.showMap()}, 'Back to the map'),
        !g.noSearch && h('form', {onsubmit: (e: Event) => { e.preventDefault(); void attempt(async () => { if (query.value.trim() && !(await explorer.search(query.value.trim()))) toast('No such place found.') }) }}, query, h('button', {}, 'Go')),
        h('button', {onclick: () => attempt(() => explorer.random())}, 'Random spot'),
        h('span', {}, explorer.inStreetView ? 'Click a prompt to take a picture. No arrows to walk? Go back and click a street nearby.' : 'Street View is available on the blue lines.')
      ])
    }
  }

  let ending = -1
  let wrapping = false
  /** When each player was last here. Whoever just reloads the page still counts as playing. */
  const lastHere = new Map<string, number>()
  const checkWrapUp = async (g: G.Game) => {
    const now = Date.now()
    for (const id of net.onlineIds()) lastHere.set(id, now)
    const playing = [...lastHere].filter(([, at]) => now - at < 30_000).map(([id]) => id)
    const done = G.allFound(g, net.finds, playing)
    if (wrapping || G.withWrapUp(g, done, now) === g) return
    wrapping = true
    try {
      await net.update(s => (s.round === g.round ? G.withWrapUp(s, done, now) : s))
    } catch (e) {
      console.warn(e) // tried again at the next tick
    } finally {
      wrapping = false
    }
  }
  setInterval(() => {
    const g = net.game
    if (!g) return changed()
    if (g.phase !== 'play') return
    if (isHost()) void checkWrapUp(g)
    const left = G.deadline(g) - net.now()
    const timer = document.getElementById('timer')
    if (timer) {
      timer.textContent = G.clock(left)
      timer.classList.toggle('late', left < 60_000)
      setTitle(`${G.clock(left)} · ${APP_NAME}`)
    }
    // Give last-second finds a moment to arrive before freezing the list.
    if (isHost() && left < -2000 && ending !== g.round) {
      ending = g.round
      const next = G.toReview(g, net.finds, net.nameOf)
      if (next.phase === 'lobby') toast('Nobody found anything. Try again?')
      void attempt(() => net.update(s => (s.phase === 'play' && s.round === g.round ? next : s)))
    }
  }, 250)
  setInterval(() => void net.syncClock(), 30_000)
  setInterval(() => {
    const talking = net.voice.talking()
    for (const li of side.querySelectorAll<HTMLElement>('[data-player]')) {
      const id = li.dataset.player!
      li.classList.toggle('talking', talking.has(id === net.me ? 'me' : id))
    }
  }, 40) // often enough to catch a short word
  addEventListener('pointerdown', () => net.voice.unblock())
  addEventListener('beforeunload', e => {
    if (net.game?.phase === 'play') e.preventDefault()
  })
  laidOut = true
  render()
}

addEventListener('hashchange', () => location.reload())
home()
