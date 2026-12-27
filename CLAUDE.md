# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
./start.sh [port]         # checks Node, installs if needed, then `npm start`
npm install
npm start                 # `prestart` runs `vite build`, then `node server.js` (port 8080, PORT to override)
npm test                  # node --test (hands.test.js)
node --test --test-name-pattern="settlement"   # run a single test by name
npm run build             # vite build -> dist/
npm run dev               # Vite dev server on :5173; proxies /api and /events to :8080, so also run `node server.js`
```

There is no linter. Requires Node 20.19+ (Vite 8).

Useful env vars: `PORT`, `PUBLIC_URL` (forces the QR code URL), `RESULT_MS` (how long showdown stays up; set it low when scripting a full hand).

## Architecture

A casino-style Three Card Poker game: one **table screen** (`/table.html`, big display) plus up to 8 **phones** (`/play.html`, joined via QR code), all talking to one in-memory game. Live state is pushed over **Server-Sent Events** (`GET /events/table`, `GET /events/player?token=`); player actions are plain HTTP `POST /api/player` (`{t:'join'|'bet'|'unbet'|'decide'|'leave', token, ...}`).

**Server (plain ESM at the repo root):**
- `hands.js` is pure logic: deck, `evaluate`/`compare`, `dealerQualifies`, paytables, and `settle()`. It has no state and no I/O. This is the only unit-tested module.
- `game.js` is the table state machine (`Game`): phases `betting -> deciding -> showdown -> betting`, driven by `setTimeout` timers plus "everyone has acted" shortcuts. It knows nothing about the transport; `server.js` passes an `onChange` callback and re-broadcasts on every change.
- `server.js` wires Express (serves `dist/`, `/api/join-info` for the QR code) and the SSE streams (`tableStreams`, `playerStreams`; 15 s `ping` heartbeat; a dropped phone stream waits `DROP_GRACE_MS`, default 8 s, before `Game.disconnect`). One `Game` instance per process; all state is in memory.

**Front end (`web/`, React + Vite, multi-page):** `lib/live.js` has `useEventStream` (EventSource + reconnect watchdog) and `postAction`; a phone re-POSTs `join` every time its stream (re)opens. `Table.jsx` and `Play.jsx` are the two views (`Rules.jsx` is the phone's "How to play" sheet: rules, payouts and strategy text, so keep it in sync with `hands.js` paytables and the game rules), each mounted from its own `*-main.jsx`. `vite.config.js` builds to `dist/`, which is what the server serves, so **changes under `web/` are invisible until rebuilt** (`npm start` rebuilds; a running server just serves the last build).

## Invariants worth knowing

- **Hidden information is stripped on the server.** `Game.tableView()` and `Game.playerView(token)` are the only things sent to clients. The table never receives anyone's cards before showdown, never receives folded players' cards, and phones never receive the dealer's cards before showdown. When adding fields to game state, decide explicitly whether each view may see it; never broadcast raw `players`.
- **Money is deducted up front; `settle()` returns gross.** Ante + Pair Plus are taken at deal time, the Play bet at decision time. `settle()` returns `ret` (chips handed back, including stakes) and `net`. `game.showdown()` adds `ret` to the player's chips. Play bet is 1x-3x the ante (`MAX_PLAY_MULT`); at bet time only a 1x Play bet needs to be affordable.
- **Identity is the browser token plus the IP address.** The phone stores `tcpToken` in `localStorage`; the server keys seated players by it. Chips and buy-ins are also remembered per IP (`clientIp()` in `server.js`, honouring `X-Forwarded-For`; a web server never sees a MAC address). When a player leaves or disconnects outside a hand, `{chips, buyins}` goes into `Game.ledgerToken` and `Game.ledgerIp`, and a rejoin is matched by either (the stricter, higher `buyins` entry wins), so clearing storage doesn't reset anything. If another seated player already shares the IP, the newcomer is tracked by token only (`ipTracked: false`). Players mid-hand keep their seat until the hand ends and are auto-folded on timeout. Ledgers are memory-only. **Buy-ins:** `MAX_BUYINS = 2` total (the starting $100 counts as the first); a seated player under $2 is topped up to $100 at the next betting phase (`topUpIfBroke`) while buy-ins remain, otherwise they are `busted` (stay seated as a spectator, can't bet, don't block the everyone-has-bet early deal).
- **Rules specifics:** the shoe is `DECKS = 3` x 52 cards (`hands.js`), kept across hands in `Game.shoe` and reshuffled at the start of betting once `RESHUFFLE_AT` (135) or fewer cards remain (`tableView().shoe` carries `left`/`reshuffleAt`, but the table UI deliberately shows no card counter; it only animates a reshuffle via `shoe.shuffles`), so duplicate cards can land in one hand; `evaluate()` handles that (e.g. a suited pair ranks as a flush). A-2-3 is the lowest straight, Q-K-A the highest, no wraparound; a straight beats a flush; dealer qualifies with Q-high or better. Ante Bonus pays only players who play (even if the dealer does not qualify); Pair Plus pays even on a fold. 6-Card Bonus is intentionally not implemented.
- **Standings rank by profit, not chips.** `tableView().standings` sorts by `chips - buyins * START_CHIPS`, adding back stakes still on the felt during `deciding` so a seat doesn't dip mid-hand (ties: more chips, then lower seat).
- **Timers are absolute timestamps.** `deadline` (ms epoch) is sent to clients, which count down locally (`useCountdown`). Phase advances are server-side only.
- **QR join URL follows the request host** (`joinBase` in `server.js`): `localhost` is swapped for the LAN IP, public host names (and `X-Forwarded-*`) are used as-is, `PUBLIC_URL` overrides everything.

## Front-end notes

- `web/src/components/reactbits/` holds [React Bits](https://reactbits.dev) components (Aurora, Particles, CountUp, ShinyText). They were fetched from the React Bits registry rather than written by hand; fetch new ones the same way instead of recalling them from memory, and read each component's own props before using it.
- GSAP drives the card/chip/stamp animations; Lenis is only used on the phone page (`play-main.jsx`), driven from `gsap.ticker` (`autoRaf: false`, one frame driver only). The table page is a fixed, non-scrolling viewport.
- The join form's name input must stay mounted while typing; the phone page re-renders on every broadcast, so keep input state local to `JoinForm`.
- `docs/*.png` (embedded in the README) are real screenshots of the running app; regenerate them if the layout changes noticeably.
