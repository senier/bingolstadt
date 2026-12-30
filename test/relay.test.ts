import {expect, it} from 'vitest'
import {parseInvite} from '../src/net'
import {checkRelay, packRelay, parseRelay, unpackRelay} from '../src/relay'

const json = `[
  { "urls": "stun:stun.relay.example.com:80" },
  { "urls": "turn:global.relay.example.com:80", "username": "ab12", "credential": "p+/w=" },
  { "urls": "turn:global.relay.example.com:80?transport=tcp", "username": "ab12", "credential": "p+/w=" },
  { "urls": "turns:global.relay.example.com:443?transport=tcp", "username": "ab12", "credential": "p+/w=" }
]`
const relay = {
  urls: ['turn:global.relay.example.com:80', 'turn:global.relay.example.com:80?transport=tcp', 'turns:global.relay.example.com:443?transport=tcp'],
  username: 'ab12',
  credential: 'p+/w='
}
const code = 'abcd1234.abcdefghijkl123456789012'

it('reads the pasted block as JSON or JavaScript', () => {
  expect(parseRelay(json)).toEqual(relay)
  expect(parseRelay(`var pc = new RTCPeerConnection({iceServers: ${json.replace(/"(\w+)":/g, '$1:').replaceAll('"', "'")}})`)).toEqual(relay)
})
it('rejects other text', () => {
  for (const t of ['', 'hello', 'turn:x.example.com:80', '{"urls":"stun:a:80","username":"a","credential":"b"}']) expect(parseRelay(t)).toBeNull()
  expect(checkRelay(null)).toBeNull()
  expect(checkRelay({urls: ['https://x'], username: 'a', credential: 'b'})).toBeNull()
})
it('travels in the invitation link', () => {
  expect(unpackRelay(packRelay(relay))).toEqual(relay)
  expect(packRelay(relay)).toMatch(/^[A-Za-z0-9]+$/)
  expect(parseInvite(`https://example.com/bingolstadt/#${code}~${packRelay(relay)}`)).toEqual({code, relay})
})
it('still opens links without a relay or with a damaged one', () => {
  expect(parseInvite(`#${code}`)).toEqual({code, relay: null})
  expect(parseInvite(`#${code}~zzz`)).toEqual({code, relay: null})
  expect(parseInvite('#nonsense')).toBeNull()
})
