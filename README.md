# Bingolstadt

A street-level scavenger hunt for 2–8 friends. Everyone gets the same list of things to
find in Street View, takes a picture of each one, and then votes on everybody's finds.

**Play:** https://senier.github.io/bingolstadt/

There is no game server, account or API key. The page is static, and the players' browsers
talk directly to each other.

## How to play

1. Create a room and send your friends the invitation link. Anyone with the link can join.
2. Everyone can suggest their own words and vote on them. The host edits the list, can take over the
   favourites, sets the length of the round and starts it. Switching off place search makes it harder.
3. Click a blue line on the map, search for a place or try a random spot. A click near a line drops
   you on it. Walk around, then click a prompt to take a picture. The first time, the browser asks
   to share **this tab** (Chrome, Edge) or something else (Firefox and relatives: pick the entry that starts with **👉 SHARE THIS**). A test
   picture checks the choice at once, and you can choose again if it was wrong.
4. When time is up, everyone votes. If all players have found everything, the round ends ten seconds
   later, unless someone removes a picture. A picture needs more than half the votes to stay.
5. Each picture that stays is worth one point, or two if the host gives an extra point.

**Voice chat:** click *Join voice chat* to talk in the lobby, while voting and at the scores. Only
players who joined it hear each other. During a round, all microphones are off. Headphones avoid echo.

You need a computer with Chrome, Edge, Firefox or a browser based on them. Firefox variants with
strong fingerprinting protection, such as LibreWolf, ask once to allow canvas access. Browsers that
cannot take pictures are turned away on the start page.

## Things to know

- **Street View may stop working.** The page uses two undocumented Google addresses that need no
  key, and Google may change or block them: Street View itself (`src/map.ts`) and the blue lines
  (`src/coverage.ts`). Without the lines, clicks still open Street View where there is any.
- **Some players may not connect.** A strict network or VPN can block direct connections. A relay
  (TURN server) fixes that. Whoever creates the room pastes the login from a provider under
  *Connection help* on the start page. The invitation link then contains it, so the others need
  nothing, but anyone with the link could use the relay. Relayed data stays encrypted.
- **It is made for friends.** The host is trusted, and a modified browser could cheat.
- **Pictures are kept in memory only** and are dropped when the next round starts. Names, prompts, votes and
  scores are saved in each player's browser so that a reload does not lose the game.
- **Other services see some traffic:** Google (Street View, connection setup), OpenStreetMap (map
  and place search), Cloudflare (connection setup) and public Nostr relays (encrypted
  introductions). Players' browsers learn each other's IP addresses.

## Development

```sh
npm install
npm run dev     # local server
npm test        # rules
npm run build   # type check and build into dist/
npm run e2e     # full game in several Chrome windows; needs a display (or xvfb-run) and HEADED=1
```

Every push to `main` runs the rule tests, builds the page and deploys it to GitHub Pages.

| File | Purpose |
|---|---|
| `src/game.ts` | Rules and scoring, without network or page code |
| `src/net.ts` | Rooms, shared state and pictures over [Trystero](https://github.com/dmotz/trystero) |
| `src/screenshot.ts` | Taking pictures of the Street View area |
| `src/markers.ts` | Finding that area in a shared window (Firefox) |
| `src/coverage.ts` | Where Street View exists, and the nearest street to a click |
| `src/map.ts` | Map, search and Street View |
| `src/main.ts` | Interface |
| `src/relay.ts` | Optional relay for strict networks |
| `src/voice.ts` | Voice chat |
| `src/ideas.ts` | Players' suggestions and votes |
| `src/prompts.ts` | The list of things to find |
