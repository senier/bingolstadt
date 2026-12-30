/** The one place the name lives (plus index.html and package.json). */
export const APP_NAME = 'Bingolstadt'
export const APP_ID = 'senier/bingolstadt/v1'
export const MAX_PLAYERS = 8
export const DEFAULT_MINUTES = 10
export const DEFAULT_PROMPTS = 5
export const MAX_PROMPTS = 25

/** Tell each browser its public address, so that players can connect directly. */
export const STUN_SERVERS = ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478']

/** Comma-separated override for the public signalling relays (used by the e2e test). */
export const RELAY_URLS: string[] = (import.meta.env.VITE_RELAY_URLS ?? '')
  .split(',')
  .map((s: string) => s.trim())
  .filter(Boolean)
