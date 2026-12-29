import type {TurnServerConfig} from 'trystero'

/** The one place the name lives (plus index.html and package.json). */
export const APP_NAME = 'Bingolstadt'
export const APP_ID = 'senier/bingolstadt/v1'
export const MAX_PLAYERS = 8
export const DEFAULT_MINUTES = 10
export const DEFAULT_PROMPTS = 5
export const MAX_PROMPTS = 25

/**
 * Around one in ten home/office network pairs cannot connect directly.
 * Add a TURN server here to cover them. Everything in this file is public,
 * so only use credentials that are safe to publish (e.g. quota-limited).
 */
export const TURN_SERVERS: TurnServerConfig[] = []

/** Comma-separated override for the public signalling relays (used by the e2e test). */
export const RELAY_URLS: string[] = (import.meta.env.VITE_RELAY_URLS ?? '')
  .split(',')
  .map((s: string) => s.trim())
  .filter(Boolean)
