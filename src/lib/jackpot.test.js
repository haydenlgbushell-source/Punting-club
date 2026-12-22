import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jackpotFor, formatDollars, payoutsFor } from './jackpot.js';

test('jackpot is buy-in × teams entered', () => {
  assert.deepEqual(jackpotFor({ buy_in: 1000, team_count: 5 }), { buyIn: 1000, teams: 5, total: 5000 });
});

test('falls back to the teams list when there is no count', () => {
  assert.equal(jackpotFor({ buy_in: 100, teams: [{}, {}] }).total, 200);
});

test('no buy-in or no competition gives nothing to show', () => {
  assert.equal(jackpotFor(null), null);
  assert.equal(jackpotFor({ buy_in: null, team_count: 3 }), null);
});

test('no teams yet is a $0 jackpot, not a missing one', () => {
  assert.deepEqual(jackpotFor({ buy_in: '$1,000', team_count: 0 }), { buyIn: 1000, teams: 0, total: 0 });
});

test('dollars are formatted the Australian way', () => {
  assert.equal(formatDollars(12500), '$12,500');
});

test('payouts follow the stored split', () => {
  assert.deepEqual(payoutsFor({ buy_in: 1000, team_count: 5, payout_structure: 'winner_takes_all' }), [5000]);
  assert.deepEqual(payoutsFor({ buy_in: 1000, team_count: 5, payout_structure: 'top2' }), [3500, 1500]);
  assert.deepEqual(payoutsFor({ buy_in: 1000, team_count: 5, payout_structure: 'top3' }), [3000, 1250, 750]);
});

test('rounding leftovers go to 1st so places add up to the jackpot', () => {
  const p = payoutsFor({ buy_in: 333, team_count: 1, payout_structure: 'top3' });
  assert.equal(p.reduce((a, b) => a + b, 0), 333);
});

test('no split set means no payouts to show', () => {
  assert.equal(payoutsFor({ buy_in: 1000, team_count: 5 }), null);
  assert.equal(payoutsFor({ buy_in: 1000, team_count: 5, payout_structure: 'bogus' }), null);
});
