import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rankedTeams, seasonPodium, biggestCollect, newlyWonBets } from './winners.js';

const team = (id, total, bets = []) => ({ id, team: id, total, bets });
const bet = (id, actualReturn, overallStatus = 'won', extra = {}) => ({ id, actualReturn, overallStatus, legs: [], weekNumber: 1, ...extra });
const comp = (payout_structure) => ({ buy_in: 1000, team_count: 4, payout_structure });

test('ranks share equal totals', () => {
  const r = rankedTeams([team('a', '$500.00'), team('b', '$900.00'), team('c', '$500.00')]);
  assert.deepEqual(r.map(x => [x.team.id, x.rank, x.tied]), [['b', 1, false], ['a', 2, true], ['c', 2, true]]);
});

test('podium pays the host split', () => {
  const p = seasonPodium([team('a', '$300.00'), team('b', '$900.00'), team('c', '$500.00'), team('d', '$1.00')], comp('top3'));
  assert.deepEqual(p.map(x => [x.team.id, x.prize]), [['b', 2400], ['c', 1000], ['a', 600]]);
});

test('no split set means no prize amounts', () => {
  const p = seasonPodium([team('a', '$300.00'), team('b', '$900.00')], comp(null));
  assert.deepEqual(p.map(x => x.prize), [null, null]);
});

test('winner takes all pays only first', () => {
  const p = seasonPodium([team('a', '$300.00'), team('b', '$900.00')], comp('winner_takes_all'));
  assert.deepEqual(p.map(x => x.prize), [4000, null]);
});

test('teams tied for first share 1st and 2nd prizes evenly', () => {
  const p = seasonPodium([team('a', '$900.00'), team('b', '$900.00'), team('c', '$100.00')], comp('top2'));
  assert.deepEqual(p.map(x => [x.rank, x.prize]), [[1, 2000], [1, 2000], [3, null]]);
});

test('biggest collect ignores rejected and losing bets', () => {
  const best = biggestCollect([
    team('a', '$0', [bet('1', '$900.00', 'won', { rejected: true }), bet('2', '$50.00', 'lost')]),
    team('b', '$0', [bet('3', '$120.00'), bet('4', '$300.00', 'won', { weekNumber: 2 })]),
  ]);
  assert.equal(best.bet.id, '4');
  assert.equal(best.returnCents, 30000);
  assert.equal(biggestCollect([team('b', '$0', [bet('3', '$120.00'), bet('4', '$300.00', 'won', { weekNumber: 2 })])], 1).bet.id, '3');
});

test('newly won bets: only bets that flipped to won since the last load', () => {
  const before = [team('a', '$0', [bet('1', '$0.00', 'pending'), bet('2', '$80.00', 'won')])];
  const after = [team('a', '$0', [bet('1', '$250.00', 'won'), bet('2', '$80.00', 'won'), bet('3', '$99.00', 'won')])];
  assert.deepEqual(newlyWonBets(before, after).map(x => x.bet.id), ['1']);
  assert.deepEqual(newlyWonBets(null, after), []);
});
