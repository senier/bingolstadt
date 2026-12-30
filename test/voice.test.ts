import {beforeEach, expect, it, vi} from 'vitest'
import {Voice, toVoiceStatus, type VoiceStatus} from '../src/voice'

const track = () => ({enabled: true, stopped: false, addEventListener() {}, stop() { this.stopped = true }})
let mic: ReturnType<typeof track>
let audios: {muted: boolean; paused: boolean; srcObject: unknown}[]

beforeEach(() => {
  mic = track()
  audios = []
  const node = {connect() {}, disconnect() {}}
  vi.stubGlobal('navigator', {mediaDevices: {getUserMedia: async () => ({getAudioTracks: () => [mic], getTracks: () => [mic]})}})
  vi.stubGlobal('AudioContext', class { resume = async () => {}; createMediaStreamSource = () => node; createAnalyser = () => ({fftSize: 0}) })
  vi.stubGlobal('Audio', class { muted = false; paused = true; srcObject = null; constructor() { audios.push(this) } async play() { this.paused = false } pause() { this.paused = true } })
})
const setup = (others: Record<string, VoiceStatus>) => {
  const log: string[] = []
  const voice = new Voice(
    {
      peers: () => Object.keys(others).map(u => ({peerId: `p-${u}`, userId: u})),
      goesFirst: p => p !== 'p-zoe',
      status: u => others[u]!,
      announce: async s => void log.push(`on=${s.on} muted=${s.muted}`),
      send: async (_, p) => void log.push(`send ${p}`),
      unsend: (_, p) => void log.push(`unsend ${p}`),
      level: () => 0
    },
    () => {}
  )
  return {voice, log}
}
const on = {on: true, muted: false}
const off = {on: false, muted: false}

it('sends the microphone only to players in the voice chat', async () => {
  const others: Record<string, VoiceStatus> = {ann: on, bob: off}
  const {voice, log} = setup(others)
  voice.sync()
  expect(log).toEqual([])
  await voice.join()
  expect(log).toEqual(['on=true muted=false', 'send p-ann'])
  others.bob = on
  others.ann = off
  voice.sync()
  expect(log.slice(2).sort()).toEqual(['send p-bob', 'unsend p-ann'])
  await voice.leave()
  expect(log.slice(4)).toEqual(['unsend p-bob', 'on=false muted=false'])
  expect(mic.stopped).toBe(true)
})
it('waits for its turn, and does not send if the other left meanwhile', async () => {
  vi.useFakeTimers()
  const others: Record<string, VoiceStatus> = {zoe: on}
  const {voice, log} = setup(others)
  await voice.join()
  expect(log).not.toContain('send p-zoe')
  vi.advanceTimersByTime(1100)
  expect(log).toContain('send p-zoe')
  await voice.leave()
  log.length = 0
  await voice.join()
  others.zoe = off
  voice.sync()
  vi.advanceTimersByTime(1100)
  expect(log).not.toContain('send p-zoe')
  vi.useRealTimers()
})
it('switches microphone and speakers off during the round, and keeps a mute', async () => {
  const {voice} = setup({ann: on})
  await voice.join()
  voice.receive({getAudioTracks: () => [1]} as unknown as MediaStream, 'p-ann', 'ann')
  expect([mic.enabled, audios[0]!.muted, audios[0]!.paused]).toEqual([true, false, false])
  voice.setOpen(false)
  expect([mic.enabled, audios[0]!.muted, audios[0]!.paused]).toEqual([false, true, true])
  await voice.setMuted(true)
  voice.setOpen(true)
  expect([mic.enabled, audios[0]!.muted]).toEqual([false, false])
  await voice.setMuted(false)
  expect(mic.enabled).toBe(true)
})
it('stays off when joining during a round', async () => {
  const {voice} = setup({})
  voice.setOpen(false)
  await voice.join()
  expect(mic.enabled).toBe(false)
})
it('treats unknown or broken values as not in the voice chat', () => {
  for (const v of [null, undefined, 'x', {}, {on: 1}]) expect(toVoiceStatus(v)).toEqual(off)
  expect(toVoiceStatus({on: true, muted: true})).toEqual({on: true, muted: true})
})
