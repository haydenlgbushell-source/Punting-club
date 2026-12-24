import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekResults } from './weekResults.js';

test('orders bets won, running, lost, then teams with no bet', () => {
  const teams = [
    { id: 'a', bets: [{ weekNumber: 2, legs: [{ status: 'lost' }, { status: 'pending' }], stake: '$50.00' }] },
    { id: 'b', bets: [{ weekNumber: 2, legs: [{ status: 'won' }, { status: 'pending' }], estimatedReturn: '$200.00' }] },
    { id: 'c', bets: [{ weekNumber: 2, legs: [{ status: 'won' }], actualReturn: '$220.00' }] },
    { id: 'd', bets: [{ weekNumber: 1, legs: [{ status: 'won' }] }, { weekNumber: 2, rejected: true }] },
  ];
  const r = weekResults(teams, 2);
  assert.deepEqual(r.rows.map(x => [x.team.id, x.kind]), [['c', 'won'], ['b', 'running'], ['a', 'lost'], ['d', 'none']]);
  assert.equal(r.rows[1].legsLeft, 1);
  assert.equal(r.rows[1].toWinCents, 20000);
  assert.deepEqual(r.stats, { bets: 3, won: 1, running: 1, paidOutCents: 22000 });
});
