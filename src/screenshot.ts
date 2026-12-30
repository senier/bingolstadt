/**
 * Pictures of the Street View frame via screen sharing.
 * The frame belongs to Google, so the page cannot look inside it. Instead the player
 * shares once, and every shot is cut out of the shared picture. There are two ways:
 *
 * - Chromium shares this very tab. A capture handle proves it is the right one. (Chrome's own
 *   region cropping is avoided on purpose: applied while the stream starts, it stalled the
 *   video in about half of all attempts.)
 * - Firefox and others do not say what was shared. Coloured corner markers around the frame show
 *   where it is; a test picture right after sharing makes sure they are visible. See markers.ts.
 */
import {canvasReadable} from './coverage'
import {locate} from './markers'
import {markAsTarget} from './title'

type HandledTrack = MediaStreamTrack & {getCaptureHandle?(): {handle?: string} | null}
type HandleDevices = MediaDevices & {
  setCaptureHandleConfig?(c: {handle: string; permittedOrigins: string[]}): void
}

const MAX_WIDTH = 1280
const devices = navigator.mediaDevices as HandleDevices | undefined
const handle = crypto.randomUUID()
let track: HandledTrack | null = null
let video: HTMLVideoElement | null = null
const listeners = new Set<() => void>()

export const supported = !!devices?.getDisplayMedia && matchMedia('(pointer: fine)').matches
/** True where the browser can prove that this tab was shared, false where only the markers can. */
export const sharesTab = !!devices?.setCaptureHandleConfig
if (supported && sharesTab) devices!.setCaptureHandleConfig!({handle, permittedOrigins: [location.origin]})
export const ready = () => track?.readyState === 'live'
export const onChange = (f: () => void) => void listeners.add(f)
const changed = () => listeners.forEach(f => f())

export const stop = () => {
  track?.stop()
  track = video = null
  changed()
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

export const canvasHint =
'Your browser protects picture data (“canvas”). Choose Allow if it asks, or click the picture icon in the address bar, then try again.'

/** Browsers only send frames when something is repainted, so blink a pixel until one arrives. */
const firstFrame = async (v: HTMLVideoElement) => {
  const pixel = document.createElement('i')
  pixel.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;z-index:9999'
  document.body.append(pixel)
  let on = false
  const blink = setInterval(() => (pixel.style.background = (on = !on) ? '#000' : '#fff'), 100)
  try {
    await Promise.race([v.play(), sleep(5000).then(() => Promise.reject(new WrongTarget('No picture arrived from what you shared.')))])
  } finally {
    clearInterval(blink)
    pixel.remove()
  }
}

/** Four corner markers around an element's box. */
export const markers = () =>
  ['tl', 'tr', 'bl', 'br'].map(c => {
    const i = document.createElement('i')
    i.className = `mark ${c}`
    return i
  })

type Region = {x: number; y: number; w: number; h: number}

/** Where `el` is in the current video frame, or null if it cannot be found (yet). */
const find = (v: HTMLVideoElement, el: Element): Region | null => {
  const box = el.getBoundingClientRect()
  if (!v.videoWidth || !box.width) return null
  if (sharesTab) {
    // A resized window takes a moment to show up in the video: wait until the shapes agree.
    if (Math.abs(v.videoWidth / v.videoHeight - innerWidth / innerHeight) > 0.01) return null
    const k = v.videoWidth / innerWidth
    return {x: box.left * k, y: box.top * k, w: box.width * k, h: box.height * k}
  }
  const c = document.createElement('canvas')
  c.width = v.videoWidth
  c.height = v.videoHeight
  const g = c.getContext('2d', {willReadFrequently: true})!
  g.drawImage(v, 0, 0)
  return locate(g.getImageData(0, 0, c.width, c.height), box.width, box.height)
}

const waitFor = async (el: Element, ms: number): Promise<Region> => {
  const deadline = performance.now() + ms
  for (;;) {
    if (!video || !ready()) throw new Error('Sharing is off.')
    const r = find(video, el)
    if (r) return r
    if (performance.now() > deadline)
      throw sharesTab
        ? new Error('No picture arrived. Please try again.')
        : new WrongTarget('The game is not visible in what you shared.')
    await sleep(80)
  }
}

/** Something else than this game was shared. The player should pick again. */
export class WrongTarget extends Error {}

/** Take a test picture right away: put the markers on screen and look for them. */
const testCapture = async () => {
  const probe = document.createElement('div')
  probe.className = 'marked probe'
  const inner = document.createElement('div')
  inner.className = 'framed'
  inner.textContent = 'Taking a test picture…'
  probe.append(inner, ...markers())
  document.body.append(probe)
  try {
    await waitFor(inner, 4000)
  } finally {
    probe.remove()
  }
}

/** Must be called from a click. Rejects with a readable message. */
export const enable = async () => {
  if (ready()) return
  if (!supported) throw new Error('This browser cannot take pictures.')
  if (!sharesTab && !canvasReadable()) throw new Error(canvasHint)
  const unmark = markAsTarget()
  try {
    await sleep(300) // let the window manager notice the new title before the dialog lists it
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: sharesTab ? {displaySurface: 'browser'} : true,
        audio: false,
        ...(sharesTab ? {preferCurrentTab: true, selfBrowserSurface: 'include'} : {})
      } as DisplayMediaStreamOptions)
    } catch {
      throw new Error('Sharing was not allowed, so pictures are off.')
    }
    track = stream.getVideoTracks()[0] as HandledTrack
    track.addEventListener('ended', stop)
    if (sharesTab && track.getCaptureHandle?.()?.handle !== handle)
      throw new WrongTarget('You shared something else, not this tab.')
    const v = document.createElement('video')
    v.muted = true
    v.srcObject = stream
    await firstFrame(v)
    video = v
    if (!sharesTab) await testCapture()
  } catch (e) {
    stop()
    throw e
  } finally {
    unmark()
  }
  changed()
}

export const shoot = async (el: HTMLElement): Promise<Blob> => {
  await sleep(sharesTab ? 120 : 250) // let the click's own repaint through
  const r = await waitFor(el, 3000)
  const scale = Math.min(1, MAX_WIDTH / r.w)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(r.w * scale)
  canvas.height = Math.round(r.h * scale)
  canvas.getContext('2d')!.drawImage(video!, r.x, r.y, r.w, r.h, 0, 0, canvas.width, canvas.height)
  const encode = (type: string) => new Promise<Blob | null>(done => canvas.toBlob(done, type, 0.8))
  let blob = await encode('image/webp')
  if (blob?.type !== 'image/webp') blob = await encode('image/jpeg')
  if (!blob) throw new Error('The picture could not be saved.')
  return blob
}
