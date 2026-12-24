import test from 'node:test';
import assert from 'node:assert/strict';
import { upcomingTurns, joinNames, ordinal, firstName } from './bettingOrder.js';

const order = [{ name: 'Jamie Crowe', user_id: 'j' }, { name: 'Hayden Bushell', user_id: 'h' }, { name: 'Sam Lee', user_id: 's' }];
const cutoff = new Date('2026-12-31T01:00:00Z');

test('starts with this week\'s bettor and rotates', () => {
  const rows = upcomingTurns(order, 1, cutoff, false);
  assert.deepEqual(rows.map(r => r.user_id), ['h', 's', 'j']);
  assert.deepEqual(rows.map(r => r.status), ['up', 'next', 'later']);
  assert.deepEqual(rows.map(r => r.week), [2, 3, 4]);
});

test('status follows real bets, not position', () => {
  assert.equal(upcomingTurns(order, 0, cutoff, true)[0].status, 'in');
  assert.equal(upcomingTurns(order, 0, cutoff, false)[0].status, 'up');
});

test('each turn closes a week after the last', () => {
  const rows = upcomingTurns(order, 4, cutoff, false);
  assert.equal(rows[0].closesAt.toISOString(), '2026-12-31T01:00:00.000Z');
  assert.equal(rows[2].closesAt.toISOString(), '2027-01-14T01:00:00.000Z');
  assert.equal(rows[0].user_id, 'h'); // week 5 → index 4 % 3 = 1
});

test('empty order gives no rows', () => {
  assert.deepEqual(upcomingTurns([], 0, cutoff, false), []);
  assert.deepEqual(upcomingTurns(null, 0, cutoff, false), []);
});

test('helpers', () => {
  assert.equal(joinNames(['Jamie']), 'Jamie');
  assert.equal(joinNames(['Jamie', 'Sam', 'Alex']), 'Jamie, Sam and Alex');
  assert.equal(ordinal(1), '1st');
  assert.equal(ordinal(12), '12th');
  assert.equal(ordinal(22), '22nd');
  assert.equal(ordinal(0), '–');
  assert.equal(firstName('Jamie Crowe'), 'Jamie');
});
