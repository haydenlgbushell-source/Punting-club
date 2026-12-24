import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ladderStandings, betOfTheWeek, teamForm, hasBetIn } from './ladder.js';

const team = (id, total, bets = []) => ({ id, total, bets });
const bet = (weekNumber, actualReturn, overallStatus = 'won', stake = '$50.00') => ({ weekNumber, actualReturn, overallStatus, stake });

test('equal totals share a rank', () => {
  const s = ladderStandings([team('a', '$870.00'), team('b', '$870.00'), team('c', '$770.00')], 8);
  assert.deepEqual([s.get('a').rank, s.get('b').rank, s.get('c').rank], [1, 1, 3]);
  assert.equal(s.get('a').tied, true);
  assert.equal(s.get('c').tied, false);
});

test('movement compares with the ladder before last week', () => {
  // c won $500 last week (week 7) and jumped from 3rd to 1st.
  const s = ladderStandings([
    team('a', '$600.00'), team('b', '$500.00'), team('c', '$900.00', [bet(7, '$500.00')]),
  ], 8);
  assert.equal(s.get('c').move, 2);
  assert.equal(s.get('a').move, -1);
  assert.equal(s.get('b').move, -1);
});

test('no movement in the first two weeks', () => {
  const s = ladderStandings([team('a', '$100.00', [bet(1, '$100.00')]), team('b', '$0.00')], 2);
  assert.equal(s.get('a').move, 0);
});

test('bet of the week is the biggest profit that week', () => {
  const best = betOfTheWeek([
    team('a', '$0', [bet(7, '$200.00')]),
    team('b', '$0', [bet(7, '$470.00'), bet(6, '$900.00')]),
    team('c', '$0', [bet(7, '$0.00', 'lost')]),
  ], 7);
  assert.equal(best.team.id, 'b');
  assert.equal(best.profitCents, 42000);
  assert.equal(betOfTheWeek([team('a', '$0', [bet(7, '$0.00', 'lost')])], 7), null);
});

test('form lists finished weeks with the result of that week', () => {
  const team = { bets: [
    { weekNumber: 1, legs: [{ status: 'won' }] },
    { weekNumber: 2, legs: [{ status: 'won' }, { status: 'lost' }] },
    { weekNumber: 4, legs: [{ status: 'pending' }] },
    { weekNumber: 5, rejected: true, legs: [{ status: 'won' }] },
  ] };
  assert.deepEqual(teamForm(team, 6).map(f => f.status), ['won', 'lost', 'none', 'pending', 'none']);
  assert.deepEqual(teamForm(team, 6, 2).map(f => f.week), [4, 5]);
  assert.equal(hasBetIn(team, 4), true);
  assert.equal(hasBetIn(team, 5), false);
});
