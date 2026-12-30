/**
 * An optional relay (TURN server) for players whose network blocks direct connections.
 * Whoever creates a room pastes its login once. The invitation link carries it to the others,
 * because a blocked player can be reached in no other way.
 */
export type Relay = {urls: string[]; username: string; credential: string}

const ADDRESS = /^turns?:[a-z0-9.:[\]-]+(\?transport=(udp|tcp))?$/i
const MAX_ADDRESSES = 4 // browsers get slow with more

const toRelay = (urls: unknown, username: unknown, credential: unknown): Relay | null => {
  if (!Array.isArray(urls) || typeof username !== 'string' || typeof credential !== 'string') return null
  const good = [...new Set(urls.filter((u): u is string => typeof u === 'string' && ADDRESS.test(u)))].slice(0, MAX_ADDRESSES)
  if (!good.length || !username || !credential || username.length + credential.length > 400) return null
  return {urls: good, username, credential}
}

/** Reads the block that providers show for copying, whether JSON or JavaScript. */
export const parseRelay = (text: string): Relay | null => {
  const field = (name: string) => new RegExp(`\\b${name}["']?\\s*:\\s*(["'])(.+?)\\1`).exec(text)?.[2]
  return toRelay(text.match(/turns?:[^\s"',\]]+/gi) ?? [], field('username'), field('credential'))
}
/** Checks what was saved earlier. */
export const checkRelay = (v: unknown): Relay | null => {
  const r = (v ?? {}) as Partial<Relay>
  return toRelay(r.urls, r.username, r.credential)
}

// `?` is the usual cause of `_` in the result, which some messengers read as formatting.
export const packRelay = (r: Relay): string => {
  const bytes = new TextEncoder().encode(JSON.stringify([r.urls.map(u => u.replace('?', ' ')), r.username, r.credential]))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
export const unpackRelay = (text: string): Relay | null => {
  try {
    const bytes = Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
    const [urls, username, credential] = JSON.parse(new TextDecoder().decode(bytes)) as [string[], string, string]
    return toRelay(urls.map(u => u.replace(' ', '?')), username, credential)
  } catch {
    return null
  }
}

/** Asks the relay for a connection. Resolves if it grants one, otherwise says what went wrong. */
export const testRelay = async (r: Relay, wait = 12_000) => {
  const pc = new RTCPeerConnection({iceServers: [r], iceTransportPolicy: 'relay'})
  let refused = false
  let timer = 0
  try {
    const works = new Promise<boolean>(resolve => {
      timer = window.setTimeout(() => resolve(false), wait)
      pc.onicecandidate = e => {
        if (e.candidate?.type === 'relay' || e.candidate?.candidate.includes(' typ relay')) resolve(true)
        else if (!e.candidate) resolve(false) // tried every address
      }
      pc.onicecandidateerror = e => (refused ||= e.errorCode >= 400 && e.errorCode < 500)
    })
    pc.createDataChannel('test')
    await pc.setLocalDescription()
    if (!(await works))
      throw new Error(
        refused
          ? 'The relay refused this login. A new login can take two minutes to start working.'
          : 'The relay did not answer. Check the text you pasted, or try again in two minutes.'
      )
  } finally {
    clearTimeout(timer)
    pc.close()
  }
}
