/**
 * Captures of the Street View frame via tab sharing.
 * The frame belongs to Google, so the page cannot look inside it. Instead the
 * player shares this tab once and every shot is cut out of the tab's picture.
 *
 * A capture handle proves that the shared tab is this very tab, so nothing else can
 * be captured. Chrome's own region cropping is avoided on purpose: applied while the
 * stream starts, it stalled the video in about half of all attempts.
 */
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

export const supported = !!devices?.setCaptureHandleConfig && !!devices.getDisplayMedia
if (supported) devices!.setCaptureHandleConfig!({handle, permittedOrigins: [location.origin]})
export const ready = () => track?.readyState === 'live'
export const onChange = (f: () => void) => void listeners.add(f)
const changed = () => listeners.forEach(f => f())

export const stop = () => {
  track?.stop()
  track = video = null
  changed()
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

/** Chrome only sends frames when something is repainted, so blink a pixel until one arrives. */
const firstFrame = async (v: HTMLVideoElement) => {
  const pixel = document.createElement('i')
  pixel.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;z-index:9999'
  document.body.append(pixel)
  let on = false
  const blink = setInterval(() => (pixel.style.background = (on = !on) ? '#000' : '#fff'), 100)
  try {
    await Promise.race([v.play(), sleep(5000).then(() => Promise.reject(new Error('Tab sharing did not start. Please try again.')))])
  } finally {
    clearInterval(blink)
    pixel.remove()
  }
}

/** Must be called from a click. Rejects with a readable message. */
export const enable = async () => {
  if (ready()) return
  if (!supported) throw new Error('Captures need desktop Chrome, Edge or another Chromium browser.')
  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: {displaySurface: 'browser'},
      audio: false,
      preferCurrentTab: true,
      selfBrowserSurface: 'include'
    } as DisplayMediaStreamOptions)
  } catch {
    throw new Error('Tab sharing was not allowed, so captures are off.')
  }
  track = stream.getVideoTracks()[0] as HandledTrack
  track.addEventListener('ended', stop)
  if (track.getCaptureHandle?.()?.handle !== handle) {
    stop()
    throw new Error('Please share this tab, not another tab, window or screen.')
  }
  const v = document.createElement('video')
  v.muted = true
  v.srcObject = stream
  try {
    await firstFrame(v)
  } catch (e) {
    stop()
    throw e
  }
  video = v
  changed()
}

export const shoot = async (el: HTMLElement): Promise<Blob> => {
  // A resized window takes a moment to show up in the video: wait until the shapes agree.
  const deadline = performance.now() + 3000
  await sleep(120) // let the click's own repaint through
  for (;;) {
    const v = video
    if (!v || !ready()) throw new Error('Tab sharing is off.')
    if (v.videoWidth && Math.abs(v.videoWidth / v.videoHeight - innerWidth / innerHeight) < 0.01) {
      const box = el.getBoundingClientRect()
      const k = v.videoWidth / innerWidth
      const scale = Math.min(k, MAX_WIDTH / box.width)
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(box.width * scale)
      canvas.height = Math.round(box.height * scale)
      canvas
        .getContext('2d')!
        .drawImage(v, box.left * k, box.top * k, box.width * k, box.height * k, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, 'image/webp', 0.8))
      if (!blob) throw new Error('The picture could not be saved.')
      return blob
    }
    if (performance.now() > deadline) throw new Error('No picture arrived. Please try again.')
    await sleep(50)
  }
}
