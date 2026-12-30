import {joinRoom, type MessageAction, type RequestAction, type SharedState, type UserState} from 'trystero'
import {APP_ID, MAX_PLAYERS, RELAY_URLS, TURN_SERVERS} from './config'
import type {Finds, Game, Votes} from './game'
import {toIdeas, type Ideas} from './ideas'

export type Profile = {name: string}
type ImageMeta = {id: string}

/** Room link: `#<room>.<secret>`. The part after # never reaches the web server. */
export const newRoomCode = () => {
  const part = (n: number) =>
    Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(36).padStart(2, '0').slice(-2)).join('')
  return `${part(4)}.${part(12)}`
}
export const parseRoomCode = (text: string) => /(?:^|#)([a-z0-9]{8})\.([a-z0-9]{24})$/.exec(text.trim())?.slice(1, 3).join('.') ?? null

export class Net {
  me = ''
  readonly names = new Map<string, string>()
  readonly finds = new Map<string, Finds>()
  readonly votes = new Map<string, Votes>()
  readonly ideas = new Map<string, Ideas>()
  readonly images = new Map<string, string>()
  private readonly blobs = new Map<string, Blob>()
  private readonly wanted = new Set<string>()
  private readonly room
  private readonly gameState: SharedState<Game | null>
  private readonly profile: UserState<Profile | null>
  private readonly findState: UserState<Finds | null>
  private readonly voteState: UserState<Votes | null>
  private readonly ideaState: UserState<Ideas | null>
  private readonly image: MessageAction<Blob | ArrayBuffer>
  private readonly fetchImage: RequestAction<string, ArrayBuffer | null>
  private readonly time: RequestAction<null, number>
  /** Host clock minus local clock, in milliseconds. */
  private offset = 0

  constructor(code: string, changed: () => void, notify: (msg: string) => void) {
    const [id, password] = code.split('.') as [string, string]
    this.room = joinRoom(
      {
        appId: APP_ID,
        password,
        maxUsers: MAX_PLAYERS,
        ...(RELAY_URLS.length ? {relayConfig: {urls: RELAY_URLS}} : {}),
        ...(TURN_SERVERS.length ? {turnConfig: TURN_SERVERS} : {})
      },
      id
    )
    this.gameState = this.room.makeState<Game>('game', null, {maxBytes: 65536})
    this.profile = this.room.makeUserState<Profile>('profile')
    this.findState = this.room.makeUserState<Finds>('finds')
    this.voteState = this.room.makeUserState<Votes>('votes')
    this.ideaState = this.room.makeUserState<Ideas>('ideas')
    this.image = this.room.makeAction<Blob | ArrayBuffer>('image')
    this.fetchImage = this.room.makeAction<string, ArrayBuffer | null>('fetch', {kind: 'request'})
    this.time = this.room.makeAction<null, number>('time', {kind: 'request'})

    this.gameState.onChange(changed)
    // Keep the last known value of players who drop out, so their finds still count.
    const mirror = <T, V>(state: UserState<T | null>, into: Map<string, V>, get: (v: T) => V) =>
      state.onChange((v, {userId}) => {
        if (v) into.set(userId, get(v))
        changed()
      })
    mirror(this.profile, this.names, p => String(p.name).slice(0, 24))
    mirror(this.findState, this.finds, f => f)
    mirror(this.voteState, this.votes, v => v)
    mirror(this.ideaState, this.ideas, toIdeas)

    this.image.onReceive(({byteLength}) => byteLength < 3_000_000)
    this.image.onMessage((data, {metadata}) => {
      const imageId = (metadata as ImageMeta | undefined)?.id
      if (imageId) this.store(imageId, new Blob([data], {type: 'image/webp'}))
      changed()
    })
    this.fetchImage.onRequest(async imageId => (await this.blobs.get(imageId)?.arrayBuffer()) ?? null)
    this.time.onRequest(() => Date.now())

    this.room.onUserJoin(changed)
    this.room.onUserLeave(({userId}) => {
      notify(`${this.nameOf(userId)} left.`)
      changed()
    })
    this.room.onError(e => {
      if (e.code === 'room-full') notify(`This room is full (${MAX_PLAYERS} players).`)
      else if (e.code === 'peer-connect-failed')
        notify('Could not connect to one player. A strict network or VPN may be blocking it.')
      else if (e.code === 'relay-failed') console.warn('relay failed', e.message)
      else console.warn(e.code, e.message)
    })
  }

  async init() {
    this.me = (await this.room.getSelf()).userId
  }

  get game() {
    return this.gameState.get()
  }
  update(next: (g: Game) => Game) {
    return this.gameState.set(g => (g ? {...next(g), rev: (g.rev ?? 0) + 1} : g))
  }
  create(g: Game) {
    return this.gameState.set(g)
  }

  online = (id: string) => id === this.me || id in this.room.getUsers()
  onlineIds = () => [...new Set([this.me, ...Object.keys(this.room.getUsers())])].filter(Boolean)
  nameOf = (id: string) => this.names.get(id) ?? 'Someone'

  setName = (name: string) => this.profile.set({name})
  setFinds = (f: Finds) => this.findState.set(f)
  setVotes = (v: Votes) => this.voteState.set(v)
  setIdeas = (i: Ideas) => this.ideaState.set(i)

  /** Current time on the host's clock. */
  now = () => Date.now() + (this.game?.host === this.me ? 0 : this.offset)
  async syncClock() {
    const host = this.game?.host
    const target = host && host !== this.me ? this.room.getUsers()[host]?.peerIds[0] : undefined
    if (!target) return
    const t0 = Date.now()
    try {
      const theirs = await this.time.request(null, {target, timeoutMs: 3000})
      this.offset = theirs - (t0 + Date.now()) / 2
    } catch {
      /* keep the previous estimate */
    }
  }

  private store(id: string, blob: Blob) {
    const old = this.images.get(id)
    if (old) URL.revokeObjectURL(old)
    this.blobs.set(id, blob)
    this.images.set(id, URL.createObjectURL(blob))
  }
  shareImage(id: string, blob: Blob) {
    this.store(id, blob)
    return this.image.send(blob, {metadata: {id}})
  }
  /** Ask the others for a picture we missed, e.g. after joining late or reloading. */
  async want(id: string, done: () => void) {
    if (this.images.has(id) || this.wanted.has(id)) return
    this.wanted.add(id)
    for (const target of Object.keys(this.room.getPeers())) {
      try {
        const data = await this.fetchImage.request(id, {target, timeoutMs: 6000})
        if (!data) continue
        this.store(id, new Blob([data], {type: 'image/webp'}))
        break
      } catch {
        /* try the next player */
      }
    }
    if (!this.images.has(id)) setTimeout(() => this.wanted.delete(id), 3000)
    done()
  }
  clearImages() {
    this.images.forEach(url => URL.revokeObjectURL(url))
    this.images.clear()
    this.blobs.clear()
    this.wanted.clear()
  }
}
