/**
 * Voice chat, straight between the browsers. Only players who joined it are sent to and heard.
 * `setOpen(false)` (during a round) silences every microphone and speaker without leaving.
 */
export type VoiceStatus = {on: boolean; muted: boolean}

export const toVoiceStatus = (v: unknown): VoiceStatus => {
  const o = (v ?? {}) as Record<string, unknown>
  return {on: o.on === true, muted: o.muted === true}
}

/** What the voice chat needs from the network. */
export type VoiceLink = {
  /** Connected browsers and the player behind each. */
  peers(): {peerId: string; userId: string}[]
  /** True on exactly one side of each pair. */
  goesFirst(peerId: string): boolean
  status(userId: string): VoiceStatus
  announce(s: VoiceStatus): Promise<unknown>
  send(stream: MediaStream, peerId: string): Promise<unknown>
  unsend(stream: MediaStream, peerId: string): void
  /** How loud a received stream is right now, from 0 to 1. */
  level(stream: MediaStream, peerId: string): number
}

type Meter = {analyser: AnalyserNode; source: MediaStreamAudioSourceNode; data: Uint8Array<ArrayBuffer>; heard: number}
type Speaker = {userId: string; audio: HTMLAudioElement; heard: number}

const LOUD = 0.02 // quiet speech is around 0.05, a silent room below 0.01
/** Both sides adding sound in the same instant can break the connection, so one of them waits. */
const TURN = 1000
const HOLD = 400 // milliseconds the indicator stays on between words

const volume = (m: Meter) => {
  m.analyser.getByteTimeDomainData(m.data)
  let sum = 0
  for (const v of m.data) sum += ((v - 128) / 128) ** 2
  return Math.sqrt(sum / m.data.length)
}
const recently = (s: {heard: number}, level: number) => {
  const now = performance.now()
  if (level > LOUD) s.heard = now
  return s.heard > 0 && now - s.heard < HOLD
}

export class Voice {
  status: VoiceStatus = {on: false, muted: false}
  /** False if this player has no microphone and only listens. */
  hasMic = false
  /** True if the browser refuses to play sound until the player clicks. */
  blocked = false
  private open = true
  private mic: MediaStream | null = null
  private micMeter: Meter | null = null
  private context: AudioContext | null = null
  private joining = false
  private readonly sentTo = new Set<string>()
  /** Peers we will send to when it is our turn. */
  private readonly waiting = new Map<string, ReturnType<typeof setTimeout>>()
  private readonly speakers = new Map<string, Speaker>()

  constructor(
    private readonly link: VoiceLink,
    private readonly changed: () => void
  ) {}

  /** Must be called from a click. */
  async join() {
    if (this.status.on || this.joining) return
    this.joining = true
    try {
      this.context ??= new AudioContext()
      void this.context.resume()
      try {
        this.mic = await navigator.mediaDevices.getUserMedia({
          audio: {echoCancellation: true, noiseSuppression: true, autoGainControl: true}
        })
      } catch (e) {
        // Without a microphone you can still listen. A refusal, however, means no.
        if ((e as DOMException).name !== 'NotFoundError')
          throw new Error('The microphone was not allowed or is in use, so you did not join the voice chat.')
      }
      this.hasMic = !!this.mic
      this.micMeter = this.mic && this.meter(this.mic)
      this.mic?.getAudioTracks()[0]?.addEventListener('ended', () => void this.leave())
      this.status = {on: true, muted: !this.mic}
      this.apply()
      await this.link.announce(this.status)
      this.sync()
    } finally {
      this.joining = false
      this.changed()
    }
  }

  async leave() {
    if (!this.status.on) return
    this.status = {on: false, muted: false}
    for (const id of [...this.sentTo, ...this.waiting.keys()]) this.stopSending(id)
    this.mic?.getTracks().forEach(t => t.stop())
    this.micMeter?.source.disconnect()
    this.mic = this.micMeter = null
    this.apply()
    this.changed()
    await this.link.announce(this.status)
  }

  async setMuted(muted: boolean) {
    if (!this.status.on || !this.mic) return
    this.status = {on: true, muted}
    this.apply()
    this.changed()
    await this.link.announce(this.status)
  }

  setOpen(open: boolean) {
    if (this.open === open) return
    this.open = open
    this.apply()
  }

  /** Send our microphone to everyone in the voice chat, and to nobody else. */
  sync() {
    const peers = this.link.peers()
    const connected = new Set(peers.map(p => p.peerId))
    for (const id of this.sentTo) if (!connected.has(id)) this.sentTo.delete(id)
    for (const id of [...this.waiting.keys()]) if (!connected.has(id)) this.stopSending(id)
    for (const [id, s] of this.speakers)
      if (!connected.has(id)) {
        this.drop(s)
        this.speakers.delete(id)
      }
    if (this.mic)
      for (const {peerId, userId} of peers) {
        const active = this.sentTo.has(peerId) || this.waiting.has(peerId)
        const wanted = this.link.status(userId).on
        if (wanted && !active) this.startSending(this.mic, peerId)
        else if (!wanted && active) this.stopSending(peerId)
      }
    this.apply()
  }

  private startSending(mic: MediaStream, peerId: string) {
    const send = () => {
      this.waiting.delete(peerId)
      this.sentTo.add(peerId)
      this.link.send(mic, peerId).catch(() => this.sentTo.delete(peerId))
    }
    if (this.link.goesFirst(peerId)) send()
    else this.waiting.set(peerId, setTimeout(send, TURN))
  }
  private stopSending(peerId: string) {
    clearTimeout(this.waiting.get(peerId))
    this.waiting.delete(peerId)
    if (this.sentTo.delete(peerId) && this.mic) this.link.unsend(this.mic, peerId)
  }

  receive(stream: MediaStream, peerId: string, userId: string) {
    if (!stream.getAudioTracks().length) return
    const old = this.speakers.get(peerId)
    if (old) this.drop(old) // also for the same stream: its track may be a new one after a pause
    const audio = new Audio()
    audio.srcObject = stream
    this.speakers.set(peerId, {userId, audio, heard: 0})
    this.apply()
  }

  /** Try again after a click, if the browser had blocked sound. */
  unblock() {
    if (!this.blocked) return
    this.blocked = false
    void this.context?.resume()
    this.apply()
    this.changed()
  }

  /** Players who can be heard right now, for the indicator. */
  talking(): Set<string> {
    const out = new Set<string>()
    if (!this.status.on || !this.open) return out
    // The connection knows the others' volume. For our own there is only an analyser, which some
    // browsers keep paused; then just our own indicator is missing.
    for (const [peerId, s] of this.speakers)
      if (this.link.status(s.userId).on && recently(s, this.link.level(s.audio.srcObject as MediaStream, peerId))) out.add(s.userId)
    if (this.micMeter && !this.status.muted && recently(this.micMeter, volume(this.micMeter))) out.add('me')
    return out
  }

  private apply() {
    this.mic?.getAudioTracks().forEach(t => (t.enabled = this.open && !this.status.muted))
    for (const s of this.speakers.values()) {
      const play = this.open && this.status.on
      s.audio.muted = !play
      if (!play) s.audio.pause()
      else {
        if (s.audio.paused)
          s.audio.play().catch((e: DOMException) => {
            if (e.name !== 'NotAllowedError' || this.blocked) return
            this.blocked = true
            this.changed()
          })
      }
    }
  }
  private drop(s: Speaker) {
    s.audio.pause()
    s.audio.srcObject = null
  }
  private meter(stream: MediaStream): Meter | null {
    if (!this.context) return null
    const source = this.context.createMediaStreamSource(stream)
    const analyser = this.context.createAnalyser()
    analyser.fftSize = 512
    source.connect(analyser) // not connected to the speakers: this only measures
    return {analyser, source, data: new Uint8Array(analyser.fftSize), heard: 0}
  }
}
