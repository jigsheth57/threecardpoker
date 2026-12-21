// Pure Three Card Poker logic: deck, hand evaluation, comparison, payouts.
import { randomInt } from 'node:crypto';

export const SUITS = ['S', 'H', 'D', 'C'];
export const CAT = { HIGH: 1, PAIR: 2, FLUSH: 3, STRAIGHT: 4, TRIPS: 5, STRAIGHT_FLUSH: 6 };
export const CAT_NAME = {
  1: 'High Card', 2: 'Pair', 3: 'Flush', 4: 'Straight', 5: 'Three of a Kind', 6: 'Straight Flush',
};

export const PAIR_PLUS_PAYS = { [CAT.PAIR]: 1, [CAT.FLUSH]: 3, [CAT.STRAIGHT]: 6, [CAT.TRIPS]: 30, [CAT.STRAIGHT_FLUSH]: 40 };
export const ANTE_BONUS_PAYS = { [CAT.STRAIGHT]: 1, [CAT.TRIPS]: 4, [CAT.STRAIGHT_FLUSH]: 5 };

export const DECKS = 3; // the dealer deals from a shoe of this many 52-card decks, reshuffled every hand

export function newDeck(decks = DECKS) {
  const deck = [];
  for (let d = 0; d < decks; d++) for (const s of SUITS) for (let r = 2; r <= 14; r++) deck.push({ r, s });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

const RANK_LABEL = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const rl = (r) => RANK_LABEL[r] || String(r);

export function evaluate(cards) {
  const rs = cards.map((c) => c.r).sort((a, b) => b - a);
  const flush = cards.every((c) => c.s === cards[0].s);
  let straightHigh = 0;
  if (new Set(rs).size === 3) {
    if (rs[0] - rs[2] === 2) straightHigh = rs[0];
    else if (rs[0] === 14 && rs[1] === 3 && rs[2] === 2) straightHigh = 3; // A-2-3 is the lowest straight
  }
  let cat, ranks;
  if (straightHigh && flush) { cat = CAT.STRAIGHT_FLUSH; ranks = [straightHigh]; }
  else if (rs[0] === rs[2]) { cat = CAT.TRIPS; ranks = [rs[0]]; }
  else if (straightHigh) { cat = CAT.STRAIGHT; ranks = [straightHigh]; }
  else if (flush) { cat = CAT.FLUSH; ranks = rs; }
  else if (rs[0] === rs[1] || rs[1] === rs[2]) {
    const p = rs[1];
    cat = CAT.PAIR; ranks = [p, rs.find((r) => r !== p)];
  } else { cat = CAT.HIGH; ranks = rs; }
  const detail = cat === CAT.HIGH ? `${rl(ranks[0])} High`
    : cat === CAT.PAIR ? `Pair of ${rl(ranks[0])}s` : CAT_NAME[cat];
  return { cat, ranks, name: CAT_NAME[cat], detail };
}

export function compare(a, b) {
  if (a.cat !== b.cat) return a.cat - b.cat;
  for (let i = 0; i < Math.max(a.ranks.length, b.ranks.length); i++) {
    const d = (a.ranks[i] || 0) - (b.ranks[i] || 0);
    if (d) return d;
  }
  return 0;
}

// Dealer needs Queen-high or better.
export const dealerQualifies = (h) => h.cat > CAT.HIGH || h.ranks[0] >= 12;

export const MAX_PLAY_MULT = 3; // Play bet may be 1x-3x the Ante

/**
 * Settle one player's round. `play` is the Play bet amount (0 = folded).
 * Amounts are chips returned to the player; stakes were already deducted
 * (ante + pairPlus when dealt, play when raised).
 */
export function settle({ ante, pairPlus, play }, hand, dealerHand) {
  const lines = [];
  let ret = 0;
  const qualifies = dealerQualifies(dealerHand);

  if (pairPlus > 0) {
    const m = PAIR_PLUS_PAYS[hand.cat];
    if (m) { ret += pairPlus * (1 + m); lines.push({ label: `Pair Plus (${hand.name})`, net: pairPlus * m }); }
    else lines.push({ label: 'Pair Plus', net: -pairPlus });
  }

  if (!play) {
    lines.push({ label: 'Ante (folded)', net: -ante });
  } else {
    const bonus = ANTE_BONUS_PAYS[hand.cat];
    if (bonus) { ret += ante * bonus; lines.push({ label: `Ante Bonus (${hand.name})`, net: ante * bonus }); }
    if (!qualifies) {
      ret += ante * 2 + play; // ante wins 1:1, play pushes
      lines.push({ label: 'Dealer does not qualify: Ante pays 1:1, Play pushes', net: ante });
    } else {
      const c = compare(hand, dealerHand);
      if (c > 0) { ret += (ante + play) * 2; lines.push({ label: 'Beat dealer: Ante + Play pay 1:1', net: ante + play }); }
      else if (c === 0) { ret += ante + play; lines.push({ label: 'Tie with dealer: push', net: 0 }); }
      else lines.push({ label: 'Dealer wins: Ante + Play lost', net: -(ante + play) });
    }
  }
  const wagered = ante + pairPlus + play;
  return { ret, net: ret - wagered, lines };
}
