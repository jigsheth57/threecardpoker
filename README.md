# ♠ Three Card Poker ♥

A casino-style **Three Card Poker** game for a room full of friends. One big screen shows the felt table; everyone else joins from their own phone by scanning a QR code. Each player plays against the dealer (not each other), sees only their own cards, and decides whether to **Play** or **Fold**.

![Table showdown](docs/table-showdown.png)

## Purpose

Three Card Poker is normally something you can only play at a casino. This project brings the table to a living room, office or party:

- **No app to install.** Players scan the QR code on the table screen and play in the phone browser.
- **Private hands.** Cards are dealt to phones. The server never sends a player's cards to anyone else, and never sends the dealer's cards before showdown.
- **Shared table screen.** Everyone can see who is seated, who is still betting, who is playing and who folded, without seeing anyone's cards. When the dealer's turn comes, everyone sees the dealer's hand.
- Up to **8 players** per table. Everyone starts with **$100** in play chips (no real money) and gets **2 buy-ins in total**: the starting $100 is buy-in 1, and if you go broke you get one top-up to $100 (buy-in 2). After that you're out, though you can keep watching. Your phone shows your buy-ins at the top.

## Quick start

Requires Node.js 20.19+ (the front end is built with Vite).

```bash
npm install
npm start        # builds the front end, then starts the game server
```

Or just run `./start.sh [port]`. It checks your Node version, installs dependencies if needed, then builds and starts the game (default port 8080).

1. Open `http://localhost:8080/table.html` on the big screen (TV or laptop).
2. Players on the **same Wi-Fi** scan the QR code shown on that screen and enter a name.
3. Place bets, look at your cards, play or fold.

Options (environment variables):

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8080` | Port to listen on |
| `PUBLIC_URL` | derived from how you open the table page | Forces the URL in the QR code. By default it follows the address you opened `table.html` with: a public host name is used as-is (reverse-proxy `X-Forwarded-Host`/`X-Forwarded-Proto` are honoured), while `localhost` is replaced by the machine's LAN IP |
| `RESULT_MS` | `12000` | How long results stay on screen before the next hand |

Run the tests with `npm test`. For front-end development run `node server.js` in one terminal and `npm run dev` in another (Vite on port 5173 proxies the game server).

## How a hand plays

| Phase | What happens | Time limit |
|---|---|---|
| **Betting** | Each player chooses an Ante (and optional Pair Plus). The hand deals when everyone has bet, or the timer ends. Players who didn't bet sit the hand out. | 30 s |
| **Deciding** | Everyone gets 3 face-down cards on their phone and chooses **Play** (a Play bet of **1x, 2x or 3x** their Ante) or **Fold**. | 30 s (no choice = fold) |
| **Showdown** | The dealer's cards flip for everyone. Hands that played are revealed on the table; folded hands stay hidden. Payouts are settled. | 12 s, then the next hand starts |

New players can join at any time and are dealt in on the next hand. If you disconnect, you keep your chips and your seat is freed. If you drop below $2 you're topped up to $100 while you still have a buy-in left. Chips and buy-ins are remembered by browser **and by IP address**, so leaving and rejoining (or clearing the browser's storage) doesn't give you a fresh stack. A web server can only see an IP address, not a device's MAC address, so IP is what is tracked; players who share one IP (for example behind a single NAT or proxy) are tracked separately by browser instead.

### On the phone

<table>
<tr>
<td align="center"><img src="docs/phone-join.png" width="220"><br><sub>1. Join</sub></td>
<td align="center"><img src="docs/phone-betting.png" width="220"><br><sub>2. Bet</sub></td>
<td align="center"><img src="docs/phone-deciding.png" width="220"><br><sub>3. Play or fold</sub></td>
<td align="center"><img src="docs/phone-showdown.png" width="220"><br><sub>4. Result</sub></td>
</tr>
</table>

Every phone screen has a **? Rules** button (the join screen has "New here? How to play"). It opens a sheet with three tabs: **How to play**, **Payouts** and **Strategy** (a quick play-or-fold rule and Play bet sizing tips), so new players can learn the game right after scanning the QR code.

<table>
<tr>
<td align="center"><img src="docs/phone-rules.png" width="220"><br><sub>How to play</sub></td>
<td align="center"><img src="docs/phone-strategy.png" width="220"><br><sub>Strategy</sub></td>
</tr>
</table>

### On the table screen

Each seat shows that player's **Ante**, **Pair Plus** and **Play** bets as chips (with the Play multiplier). A player who folds gets a red **FOLD** stamp that stays on their seat through the showdown. The **Standings** panel above the QR code ranks everyone by **profit**: their chips minus every buy-in they've paid in ($100 each), so topping up never counts as winning. The most profitable player is the winner. It also shows each player's chips and a gold **×2** tag once they've used their second buy-in. Cards stay face-down until the showdown:

![Table while players decide](docs/table-deciding.png)

## Rules of the game

### 1. Bets

- **Ante** (required): your main bet against the dealer. $1 minimum. You must keep enough chips to cover at least a 1x Play bet.
- **Pair Plus** (optional): a side bet that pays if your 3 cards are a pair or better, **regardless of the dealer's hand**, and even if you fold.
- **Ante Bonus** (automatic): a bonus on the Ante for a strong hand, paid whenever you play, even if the dealer doesn't qualify.

### 2. The deal and your decision

You and the dealer each get 3 cards from a **shoe of three standard 52-card decks (156 cards)**. The shoe carries over from hand to hand and is reshuffled once **135 or fewer cards** are left (`RESHUFFLE_AT` in `game.js`). On the table screen it appears next to the dealer as one stacked pile of three decks; when it is reshuffled the pile is cut in two, riffled back together, fanned out across the felt and gathered up again. With three decks in play, the same card can appear more than once in a hand (for example two Aces of spades). After looking at your cards you either:

- **Play**: place a Play bet of **1x, 2x or 3x your Ante** (as many chips as you can afford), or
- **Fold**: give up your cards and forfeit your Ante. Your Pair Plus bet is still paid or lost on its own.

### 3. Dealer qualification and payouts

The dealer needs **Queen-high or better** to qualify.

| Situation | Result |
|---|---|
| Dealer **does not qualify** | Ante pays 1:1, Play bet is returned |
| Dealer qualifies and you **beat** them | Ante and Play both pay 1:1 |
| Dealer qualifies and **beats you** | You lose Ante and Play |
| **Tie** with a qualifying dealer | Ante and Play push (returned) |

### 4. Hand rankings (high to low)

Because there are only 3 cards, a **straight beats a flush** (fewer 3-card straights exist than flushes).

1. **Straight Flush**: three suited cards in sequence
2. **Three of a Kind**
3. **Straight**: three cards in sequence
4. **Flush**: three suited cards
5. **Pair**
6. **High Card**

Aces play high or low in a straight: **A-2-3** is the lowest straight and **Q-K-A** the highest. Straights do not wrap around (K-A-2 is not a straight).

### 5. Side-bet paytables

| Hand | Pair Plus | Ante Bonus |
|---|---|---|
| Straight Flush | 40:1 | 5:1 |
| Three of a Kind | 30:1 | 4:1 |
| Straight | 6:1 | 1:1 |
| Flush | 3:1 | – |
| Pair | 1:1 | – |

### Worked example

Ante $10, Pair Plus $5, you play 2x (a $20 Play bet) with a pair of 8s, and the dealer qualifies with Queen-high but your pair beats them:

- Ante +$10, Play +$20 → **+$30**
- Pair Plus (pair, 1:1) → **+$5**
- Net: **+$35**

The same hand folded would be: Ante −$10, Pair Plus +$5 → **−$5**.

## Project layout

```
hands.js         Deck, hand evaluation, comparison, payout math (pure, unit-tested)
hands.test.js    Tests for rankings, tie-breaks, qualification and payouts
game.js          Table state machine: seats, phases, timers, per-viewer state
server.js        Express server: SSE streams, player-action endpoint, QR code endpoint
web/             React front end (Vite multi-page build -> dist/)
  table.html, play.html          Entry pages for the table screen and the phones
  src/Table.jsx, src/Play.jsx    The two views
  src/lib/                       SSE hook, countdown, playing-card component
  src/components/reactbits/      React Bits components (Aurora, Particles, CountUp, ShinyText)
  src/styles.css                 Casino styling
docs/            Screenshots used in this README
```

**How hidden information works:** the server builds a separate view for each viewer (`tableView()` and `playerView()` in `game.js`). Cards a viewer isn't allowed to see are never included in what is sent, so nothing can be read from the browser's network traffic.

## Tech

- **Server:** Node.js, Express, `qrcode`. Live updates use **Server-Sent Events** (auto-reconnecting, with a heartbeat and a short seat-keeping grace period for dropped phones); player actions are plain HTTP POSTs.
- **Front end:** React + Vite.
- **Animation:** [GSAP](https://gsap.com) for card deals and flips, chip drops, the FOLD stamp, winner pulses and the animated standings order. [Lenis](https://lenis.darkroom.engineering) provides smooth scrolling on the phone view, driven from GSAP's ticker.
- **Visual effects:** [React Bits](https://reactbits.dev) components: **Aurora** (table backdrop), **Particles** (phone backdrop), **CountUp** (chip counts and winnings) and **ShinyText** (titles). Motion respects the system *reduce motion* setting.

## Not included

- The optional **6-Card Bonus** side bet.
- Real money, accounts or persistent storage. Chips live in server memory and reset when the server restarts.
