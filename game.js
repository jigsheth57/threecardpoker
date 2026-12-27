// Table state machine. Knows nothing about sockets; the server wires `onChange`.
import { newDeck, evaluate, settle, dealerQualifies, compare, MAX_PLAY_MULT, DECKS } from './hands.js';

export const MAX_SEATS = 8;
export const START_CHIPS = 100;
export const MIN_ANTE = 1;
export const MAX_ANTE = 100;
export const MAX_PAIR_PLUS = 100;
// The shoe persists across hands and is reshuffled once this many cards (or fewer) are left.
export const RESHUFFLE_AT = 135;
// Total buy-ins per player: the starting stack counts as the first, so one top-up when broke.
export const MAX_BUYINS = 2;
const BET_MS = 30000, DECIDE_MS = 30000, RESULT_MS = Number(process.env.RESULT_MS) || 12000;

export class Game {
  constructor(onChange, timing = {}) {
    this.onChange = onChange;
    this.t = { bet: BET_MS, decide: DECIDE_MS, result: RESULT_MS, ...timing };
    this.players = new Map(); // token -> player
    // Saved {chips, buyins} for players who left or dropped, found again by browser token or by IP address.
    this.ledgerToken = new Map();
    this.ledgerIp = new Map();
    this.phase = 'betting';   // betting | deciding | showdown
    this.shoe = null;         // remaining cards of the 3-deck shoe
    this.shuffles = 0;        // how many times the shoe has been shuffled (drives the table animation)
    this.round = 0;
    this.dealer = null;
    this.deadline = null;
    this.timer = null;
    this.startBetting();
  }

  seatOf(p) { return p.seat; }
  get seated() { return [...this.players.values()].sort((a, b) => a.seat - b.seat); }
  inRound() { return this.seated.filter((p) => p.inRound); }

  join(token, name, ip) {
    let p = this.players.get(token);
    name = String(name || '').trim().slice(0, 14) || 'Player';
    if (p) { p.connected = true; p.leaving = false; if (name) p.name = name; if (ip) p.ip = ip; this.changed(); return { ok: true, player: p }; }
    const used = new Set(this.seated.map((x) => x.seat));
    let seat = -1;
    for (let i = 0; i < MAX_SEATS; i++) if (!used.has(i)) { seat = i; break; }
    if (seat < 0) return { ok: false, error: 'Table is full (8 players max).' };
    // Buy-ins are remembered per browser token AND per IP address, so clearing site data does not
    // grant a fresh stack. If another seated player shares this IP (NAT / proxy), only the token counts.
    const clash = !!ip && this.seated.some((x) => x.ip === ip);
    const saved = [this.ledgerToken.get(token), !clash && ip ? this.ledgerIp.get(ip) : null]
      .filter(Boolean).sort((a, b) => b.buyins - a.buyins)[0];
    p = {
      token, name, seat, chips: saved ? saved.chips : START_CHIPS, buyins: saved ? saved.buyins : 1,
      ip: ip || null, ipTracked: !!ip && !clash, busted: false, connected: true, leaving: false,
      bet: null, playBet: 0, inRound: false, cards: null, decision: null, hand: null, result: null,
    };
    this.players.set(token, p);
    if (this.phase === 'betting') this.topUpIfBroke(p);
    this.changed();
    return { ok: true, player: p };
  }

  disconnect(token) {
    const p = this.players.get(token);
    if (!p) return;
    p.connected = false;
    // Free the seat right away if they aren't part of the current hand.
    if (!p.inRound) this.remove(p);
    this.changed();
  }

  leave(token) {
    const p = this.players.get(token);
    if (!p) return;
    if (p.inRound) { p.leaving = true; p.connected = false; } else this.remove(p);
    this.changed();
  }

  remove(p) {
    const entry = { chips: p.chips, buyins: p.buyins };
    this.ledgerToken.set(p.token, entry);
    if (p.ipTracked && p.ip) this.ledgerIp.set(p.ip, entry);
    this.players.delete(p.token);
  }

  /** Broke players get a fresh stack while they have buy-ins left; after that they are out. */
  topUpIfBroke(p) {
    p.rebought = false;
    if (p.chips >= MIN_ANTE * 2) { p.busted = false; return; }
    if (p.buyins < MAX_BUYINS) { p.chips = START_CHIPS; p.buyins++; p.rebought = true; p.busted = false; }
    else p.busted = true;
  }

  placeBet(token, ante, pairPlus) {
    const p = this.players.get(token);
    if (!p || this.phase !== 'betting') return 'Betting is closed.';
    if (p.busted) return `You are out of chips and all ${MAX_BUYINS} buy-ins are used.`;
    ante = Math.floor(Number(ante)); pairPlus = Math.floor(Number(pairPlus) || 0);
    if (!(ante >= MIN_ANTE && ante <= MAX_ANTE)) return `Ante must be ${MIN_ANTE}-${MAX_ANTE}.`;
    if (!(pairPlus >= 0 && pairPlus <= MAX_PAIR_PLUS)) return `Pair Plus must be 0-${MAX_PAIR_PLUS}.`;
    if (ante * 2 + pairPlus > p.chips) return 'Not enough chips (you must cover a matching Play bet).';
    p.bet = { ante, pairPlus };
    this.changed();
    if (this.seated.every((x) => x.bet || !x.connected || x.busted)) this.deal();
    return null;
  }

  clearBet(token) {
    const p = this.players.get(token);
    if (p && this.phase === 'betting') { p.bet = null; this.changed(); }
  }

  /** Play (mult = 1..3 x ante) or fold. Returns an error string, or null. */
  decide(token, play, mult = 1) {
    const p = this.players.get(token);
    if (!p || this.phase !== 'deciding' || !p.inRound || p.decision) return null;
    let bet = 0;
    if (play) {
      mult = Math.floor(Number(mult)) || 1;
      if (mult < 1 || mult > MAX_PLAY_MULT) return `Play bet must be 1x-${MAX_PLAY_MULT}x your ante.`;
      bet = p.bet.ante * mult;
      if (bet > p.chips) return 'Not enough chips for that Play bet.';
    }
    p.decision = play ? 'play' : 'fold';
    p.playBet = bet;
    p.chips -= bet;
    this.changed();
    if (this.inRound().every((x) => x.decision)) this.showdown();
    return null;
  }

  // ---- phases ----
  setTimer(ms, fn) {
    clearTimeout(this.timer);
    this.deadline = Date.now() + ms;
    this.duration = ms; // phase length, so clients can draw a progress bar
    this.timer = setTimeout(fn, ms);
  }

  reshuffle() { this.shoe = newDeck(); this.shuffles++; }

  startBetting() {
    this.phase = 'betting';
    this.dealer = null;
    if (!this.shoe || this.shoe.length <= RESHUFFLE_AT) this.reshuffle();
    for (const p of [...this.players.values()]) {
      if (p.leaving || !p.connected) { this.remove(p); continue; }
      Object.assign(p, { bet: null, playBet: 0, inRound: false, cards: null, decision: null, hand: null, result: null });
      this.topUpIfBroke(p);
    }
    this.setTimer(this.t.bet, () => this.deal());
    this.changed();
  }

  deal() {
    const bettors = this.seated.filter((p) => p.bet && p.connected);
    if (!bettors.length) { this.startBetting(); return; } // nobody bet: restart the clock
    this.round++;
    if (this.shoe.length < bettors.length * 3 + 3) this.reshuffle(); // safety: never run dry mid-deal
    const deck = this.shoe;
    this.phase = 'deciding';
    for (const p of this.seated) {
      if (p.bet && p.connected) {
        p.inRound = true;
        p.chips -= p.bet.ante + p.bet.pairPlus;
        p.cards = [deck.pop(), deck.pop(), deck.pop()];
        p.hand = evaluate(p.cards);
      } else { p.bet = null; p.inRound = false; }
    }
    const cards = [deck.pop(), deck.pop(), deck.pop()];
    this.dealer = { cards, hand: evaluate(cards), revealed: false };
    this.setTimer(this.t.decide, () => {
      for (const p of this.inRound()) if (!p.decision) this.decide(p.token, false);
    });
    this.changed();
  }

  showdown() {
    this.phase = 'showdown';
    this.dealer.revealed = true;
    this.dealer.qualifies = dealerQualifies(this.dealer.hand);
    for (const p of this.inRound()) {
      const played = p.decision === 'play';
      const r = settle({ ...p.bet, play: p.playBet }, p.hand, this.dealer.hand);
      p.chips += r.ret;
      p.result = { ...r, outcome: !played ? 'fold' : !this.dealer.qualifies ? 'nq' : ['lose', 'tie', 'win'][Math.sign(compare(p.hand, this.dealer.hand)) + 1] };
    }
    this.setTimer(this.t.result, () => this.startBetting());
    this.changed();
  }

  // ---- views (hidden info is stripped here, never on the client) ----
  changed() { this.onChange(); }

  tableView() {
    const reveal = this.phase === 'showdown';
    const seats = Array.from({ length: MAX_SEATS }, (_, i) => {
      const p = this.seated.find((x) => x.seat === i);
      if (!p) return null;
      let status = 'waiting';
      if (this.phase === 'betting') status = p.bet ? 'ready' : 'betting';
      else if (p.inRound) status = p.decision === 'play' ? 'playing' : p.decision === 'fold' ? 'folded' : 'thinking';
      else status = 'sitting-out';
      if (p.busted) status = 'busted';
      const out = { seat: i, name: p.name, chips: p.chips, status, connected: p.connected, bet: p.inRound || p.bet ? { ...p.bet, play: p.playBet } : null };
      if (reveal && p.inRound) {
        out.result = { net: p.result.net, outcome: p.result.outcome };
        out.hand = p.hand.detail;
        if (p.decision === 'play') out.cards = p.cards; // folded hands stay hidden
      }
      return out;
    });
    // Ranked by profit: chips (plus stakes still on the felt this hand) minus every buy-in paid in, so
    // topping up never counts as winning. Ties go to the bigger stack, then the lower seat.
    const standings = this.seated.map((p) => {
      const onFelt = this.phase === 'deciding' && p.inRound ? p.bet.ante + p.bet.pairPlus + p.playBet : 0;
      return { name: p.name, chips: p.chips, seat: p.seat, buyins: p.buyins, profit: p.chips + onFelt - p.buyins * START_CHIPS };
    }).sort((a, b) => b.profit - a.profit || b.chips - a.chips || a.seat - b.seat);
    return {
      view: 'table', phase: this.phase, round: this.round, deadline: this.deadline, seats, standings, startChips: START_CHIPS,
      shoe: { decks: DECKS, total: DECKS * 52, left: this.shoe.length, reshuffleAt: RESHUFFLE_AT, shuffles: this.shuffles },
      dealer: this.dealer && {
        cards: reveal ? this.dealer.cards : null, hand: reveal ? this.dealer.hand.detail : null,
        qualifies: reveal ? this.dealer.qualifies : null,
      },
    };
  }

  playerView(token) {
    const p = this.players.get(token);
    if (!p) return null;
    const reveal = this.phase === 'showdown';
    return {
      view: 'player', phase: this.phase, deadline: this.deadline, duration: this.duration, round: this.round,
      me: { seat: p.seat, name: p.name, chips: p.chips, rebought: !!p.rebought, buyins: p.buyins, maxBuyins: MAX_BUYINS, busted: !!p.busted },
      bet: p.bet, playBet: p.playBet, inRound: p.inRound, cards: p.inRound ? p.cards : null,
      hand: p.inRound ? p.hand.detail : null, decision: p.decision,
      result: reveal && p.inRound ? p.result : null,
      dealer: reveal ? { cards: this.dealer.cards, hand: this.dealer.hand.detail, qualifies: this.dealer.qualifies } : null,
      limits: { minAnte: MIN_ANTE, maxAnte: MAX_ANTE, maxPairPlus: MAX_PAIR_PLUS, maxPlayMult: MAX_PLAY_MULT },
    };
  }
}
