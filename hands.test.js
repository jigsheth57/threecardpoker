import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, compare, dealerQualifies, settle, CAT } from './hands.js';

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
