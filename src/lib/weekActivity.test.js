import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekActivity, betLabel, timeAgo } from './weekActivity.js';

const teams = [
  { id: 'a', team: 'A', bets: [{ weekNumber: 3, submittedAtIso: '2026-12-24T01:00:00Z' }, { weekNumber: 2 }] },
  { id: 'b', team: 'B', bets: [{ weekNumber: 3, rejected: true }] },
  { id: 'c', team: 'C', bets: [{ weekNumber: 3, submittedAtIso: '2026-12-24T03:00:00Z' }] },
];

test('counts teams with a live bet this week, ignoring rejected bets', () => {
  const w = weekActivity(teams, 3);
  assert.equal(w.inCount, 2);
  assert.equal(w.total, 3);
  assert.deepEqual(w.waiting.map(t => t.id), ['b']);
  assert.deepEqual(w.recent.map(r => r.team.id), ['c', 'a']);
});

test('labels bets', () => {
  assert.equal(betLabel({ type: 'multi', legs: [1, 2, 3], stakeCents: 5000 }), '3-leg multi · $50');
  assert.equal(betLabel({ type: 'single', legs: [1], stakeCents: 4050 }), 'single · $40.50');
});

test('time ago', () => {
  const now = Date.parse('2026-12-24T05:00:00Z');
  assert.equal(timeAgo('2026-12-24T03:00:00Z', now), '2h ago');
  assert.equal(timeAgo('2026-12-24T04:59:40Z', now), 'just now');
  assert.equal(timeAgo('2026-12-22T03:00:00Z', now), 'Tue');
});
