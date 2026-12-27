import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, RESHUFFLE_AT, MAX_BUYINS, START_CHIPS } from './game.js';
import { evaluate, compare, dealerQualifies, settle, newDeck, DECKS, CAT } from './hands.js';

const h = (s) => evaluate(s.split(' ').map((x) => ({ r: { T: 10, J: 11, Q: 12, K: 13, A: 14 }[x[0]] || +x[0], s: x[1] })));

test('categories', () => {
  assert.equal(h('2H 3H 4H').cat, CAT.STRAIGHT_FLUSH);
  assert.equal(h('7H 7D 7C').cat, CAT.TRIPS);
  assert.equal(h('5H 6D 7C').cat, CAT.STRAIGHT);
  assert.equal(h('2H 9H KH').cat, CAT.FLUSH);
  assert.equal(h('9H 9D KC').cat, CAT.PAIR);
  assert.equal(h('2H 9D KC').cat, CAT.HIGH);
});
test('ordering: straight beats flush; A-2-3 lowest, Q-K-A highest straight', () => {
  assert.ok(compare(h('5H 6D 7C'), h('2H 9H KH')) > 0);
  assert.ok(compare(h('QH KD AC'), h('KH QD JC')) > 0);
  assert.ok(compare(h('4H 5D 6C'), h('AH 2D 3C')) > 0);
  assert.equal(h('AH 2D 3C').cat, CAT.STRAIGHT);
  assert.equal(h('QH KD 2C').cat, CAT.HIGH); // no wraparound
});
test('tie-breaks', () => {
  assert.ok(compare(h('9H 9D 2C'), h('9S 9C 3D')) < 0);
  assert.ok(compare(h('AH 5D 2C'), h('KH QD 9C')) > 0);
  assert.equal(compare(h('AH 5D 2C'), h('AS 5C 2D')), 0);
});
test('dealer qualification', () => {
  assert.ok(!dealerQualifies(h('JH 9D 2C')));
  assert.ok(dealerQualifies(h('QH 4D 2C')));
  assert.ok(dealerQualifies(h('2H 2D 5C')));
});
test('settlement', () => {
  const bet = { ante: 10, pairPlus: 5, play: 10 };
  const lose = h('9H 7D 2C'), win = h('AH KD 2C');
  // not qualified dealer: ante pays 1:1, play pushes, PP loses
  assert.equal(settle(bet, win, h('JH 9D 2C')).net, 10 - 5);
  // beat qualified dealer
  assert.equal(settle(bet, win, h('QH 9D 2C')).net, 20 - 5);
  // lose
  assert.equal(settle(bet, lose, h('QH 9D 2C')).net, -20 - 5);
  // tie pushes
  assert.equal(settle({ ante: 10, pairPlus: 0, play: 10 }, win, h('AS KC 2D')).net, 0);
  // fold: lose ante, pair plus still paid (pair 1:1)
  assert.equal(settle({ ante: 10, pairPlus: 5, play: 0 }, h('9H 9D 2C'), h('QH 9S 2D')).net, -10 + 5);
  // ante bonus on straight even if dealer doesn't qualify: +10 ante, +10 bonus
  assert.equal(settle({ ante: 10, pairPlus: 0, play: 10 }, h('5H 6D 7C'), h('JH 9D 2C')).net, 20);
  // straight flush pair plus 40:1
  assert.equal(settle({ ante: 5, pairPlus: 5, play: 0 }, h('5H 6H 7H'), h('AH KD 2C')).net, -5 + 200);
});
test('play bet of 2x / 3x the ante', () => {
  const win = h('AH KD 2C'), lose = h('9H 7D 2C'), q = h('QH 9D 2C'), nq = h('JH 9D 2C');
  // ante 10, play 30 (3x): beat dealer -> +10 +30
  assert.equal(settle({ ante: 10, pairPlus: 0, play: 30 }, win, q).net, 40);
  // lose -> -(10+30)
  assert.equal(settle({ ante: 10, pairPlus: 0, play: 30 }, lose, q).net, -40);
  // dealer doesn't qualify: ante +10, play 30 returned
  assert.equal(settle({ ante: 10, pairPlus: 0, play: 30 }, lose, nq).net, 10);
  // tie pushes everything
  assert.equal(settle({ ante: 10, pairPlus: 0, play: 20 }, win, h('AS KC 2D')).net, 0);
});
test('dealer uses a shoe of three 52-card decks', () => {
  const deck = newDeck();
  assert.equal(DECKS, 3);
  assert.equal(deck.length, 156);
  const counts = new Map();
  for (const c of deck) counts.set(c.r + c.s, (counts.get(c.r + c.s) || 0) + 1);
  assert.equal(counts.size, 52);
  assert.ok([...counts.values()].every((n) => n === 3));
});
test('duplicate cards from a multi-deck shoe still rank sensibly', () => {
  assert.equal(h('AS AS AS').cat, CAT.TRIPS);
  assert.equal(h('AS AS KS').cat, CAT.FLUSH); // pair that is also suited: flush outranks pair
  assert.equal(h('AS AH 2C').cat, CAT.PAIR);
});
test('shoe persists across hands and reshuffles once 135 or fewer cards remain', async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const g = new Game(() => {}, { bet: 60000, decide: 60000, result: 5 });
  g.join('a', 'A'); g.join('b', 'B');
  const first = g.tableView().shoe;
  assert.equal(first.left, 156);
  assert.equal(RESHUFFLE_AT, 135);
  const seen = [];
  for (let hand = 0; hand < 4; hand++) {
    g.placeBet('a', 1, 0); g.placeBet('b', 1, 0); // everyone bet -> deals at once
    g.decide('a', false); g.decide('b', false);   // everyone folds -> showdown
    await sleep(40);                              // result timer -> next betting phase
    seen.push(g.tableView().shoe);
  }
  clearTimeout(g.timer);
  // 2 players + dealer = 9 cards/hand: 147, 138 (kept), then 129 <= 135 -> reshuffled to 156
  assert.deepEqual(seen.map((s) => s.left), [147, 138, 156, 147]);
  assert.deepEqual(seen.map((s) => s.shuffles), [1, 1, 2, 2]);
});

test('players get two buy-ins in total, then they are out', () => {
  const g = new Game(() => {}, { bet: 60000, decide: 60000, result: 60000 });
  g.join('t1', 'A', '10.0.0.5');
  const p = g.players.get('t1');
  assert.equal(MAX_BUYINS, 2);
  assert.equal(p.buyins, 1);
  p.chips = 0; g.startBetting();                 // broke -> second (last) buy-in
  assert.equal(p.chips, START_CHIPS); assert.equal(p.buyins, 2); assert.equal(p.rebought, true);
  p.chips = 1; g.startBetting();                 // broke again -> no buy-ins left
  assert.equal(p.busted, true); assert.equal(p.chips, 1);
  assert.match(g.placeBet('t1', 1, 0), /out of chips/);
  assert.equal(g.tableView().seats[0].status, 'busted');
  assert.equal(g.playerView('t1').me.busted, true);
  clearTimeout(g.timer);
});
test('buy-ins follow the IP address, so clearing browser storage does not reset them', () => {
  const g = new Game(() => {}, { bet: 60000, decide: 60000, result: 60000 });
  g.join('old-token', 'A', '10.0.0.7');
  const p = g.players.get('old-token');
  p.chips = 0; g.startBetting();                 // uses the 2nd buy-in
  p.chips = 40;
  g.leave('old-token');                          // leaves with $40 and 2 buy-ins used
  g.join('fresh-token', 'B', '10.0.0.7');        // new token, same IP
  const q = g.players.get('fresh-token');
  assert.equal(q.chips, 40); assert.equal(q.buyins, 2);
  g.join('other', 'C', '10.0.0.8');              // different IP: a brand new player
  assert.equal(g.players.get('other').buyins, 1);
  clearTimeout(g.timer);
});
test('two seated players sharing one IP are tracked separately (by token)', () => {
  const g = new Game(() => {}, { bet: 60000, decide: 60000, result: 60000 });
  g.join('a', 'A', '10.0.0.9'); g.join('b', 'B', '10.0.0.9');
  assert.equal(g.players.get('a').ipTracked, true);
  assert.equal(g.players.get('b').ipTracked, false);
  g.players.get('b').chips = 5; g.leave('b'); g.leave('a');
  assert.equal(g.ledgerToken.get('b').chips, 5);              // B is remembered by token...
  assert.notEqual(g.ledgerIp.get('10.0.0.9').chips, 5);       // ...and never overwrites the IP entry
  clearTimeout(g.timer);
});

test('standings rank by profit (chips minus all buy-ins), not by chips', () => {
  const g = new Game(() => {}, { bet: 60000, decide: 60000, result: 60000 });
  g.join('a', 'Rebuyer', '10.0.0.1');
  g.join('b', 'Steady', '10.0.0.2');
  const a = g.players.get('a'), b = g.players.get('b');
  a.chips = 0; g.startBetting();                 // Rebuyer buys back in: $100 chips, 2 buy-ins paid
  a.chips = 150;                                 // most chips, but $200 paid in -> -$50
  b.chips = 120;                                 // +$20
  const [first, second] = g.tableView().standings;
  assert.equal(first.name, 'Steady'); assert.equal(first.profit, 20);
  assert.equal(second.name, 'Rebuyer'); assert.equal(second.profit, -50); assert.equal(second.buyins, 2);
  clearTimeout(g.timer);
});
test('standings do not dip while a stake is on the felt', () => {
  const g = new Game(() => {}, { bet: 60000, decide: 60000, result: 60000 });
  g.join('a', 'A', '10.0.0.1');
  g.join('b', 'B', '10.0.0.2');
  assert.equal(g.placeBet('a', 10, 5), null); assert.equal(g.placeBet('b', 10, 0), null);
  assert.equal(g.phase, 'deciding');            // everyone has bet, so the hand dealt itself
  assert.equal(g.decide('a', true, 2), null);    // 10 ante + 5 pair plus + 20 play now deducted
  assert.equal(g.players.get('a').chips, 65);
  const rows = g.tableView().standings;
  assert.ok(rows.every((r) => r.profit === 0), 'nobody is up or down until the hand is settled');
  clearTimeout(g.timer);
});
