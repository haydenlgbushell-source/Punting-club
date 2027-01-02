import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seasonAwards, awardLines } from './awards.js';

const leg = (selection, odds, status = 'won') => ({ selection, odds, status });
const bet = (weekNumber, legs, extra = {}) => ({ weekNumber, legs, overallStatus: 'pending', actualReturn: '$0', ...extra });
const team = (id, total, bets) => ({ id, team: id, total, bets });

const teams = [
  team('Tripod', '$900.00', [
    bet(1, [leg('Roughie', 21)], { actualReturn: '$420.00' }),
    bet(2, [leg('A', 2), leg('B', 3)], { combinedOdds: 6, actualReturn: '$120.00' }),
    bet(3, [leg('C', 1.5)], { actualReturn: '$30.00' }),
  ]),
  team('Long Shots', '$500.00', [
    bet(1, [leg('Huge', 51), leg('Lost leg', 2, 'lost')]), // lost multi: no roughie, no multi
    bet(2, [leg('D', 3), leg('E', 4), leg('F', 2)], { actualReturn: '$480.00' }), // 24.00 from the legs
    bet(3, [leg('G', 2)], { actualReturn: '$40.00' }),
    bet(4, [leg('H', 2)], { actualReturn: '$40.00' }),
  ]),
  team('Duds', '$0.00', [bet(1, [leg('X', 2, 'lost')])]),
  team('Sneaky', '$9999.00', [bet(5, [leg('Fake', 101)], { rejected: true, actualReturn: '$9999.00' })]),
];

test('roughie is the longest winning leg in a bet that paid, rejected bets ignored', () => {
  const a = seasonAwards(teams);
  assert.equal(a.roughie.team.team, 'Tripod');
  assert.equal(a.roughie.selection, 'Roughie');
  assert.equal(a.roughie.odds, 21);
});

test('best multi uses stored odds, else multiplies the legs', () => {
  const a = seasonAwards(teams);
  assert.equal(a.multi.team.team, 'Long Shots');
  assert.equal(a.multi.odds, 24);
  assert.equal(a.multi.legs, 3);
  assert.equal(a.multi.returnCents, 48000);
});

test('most consistent counts winning weeks, then strike rate', () => {
  const a = seasonAwards(teams);
  assert.equal(a.consistent.team.team, 'Tripod'); // 3 of 3 beats 3 of 4
  assert.deepEqual([a.consistent.winWeeks, a.consistent.betWeeks], [3, 3]);
});

test('wooden spoon is the bottom team, shared on a tie', () => {
  const a = seasonAwards([...teams, team('Also Duds', '$0.00', [])]);
  assert.deepEqual(a.spoon.teams.map(t => t.team).sort(), ['Also Duds', 'Duds']);
  assert.equal(a.spoon.cents, 0);
});

test('nothing to award before anyone wins', () => {
  const a = seasonAwards([team('A', '$0', []), team('B', '$0', []), team('C', '$0', [])]);
  assert.deepEqual(a, { roughie: null, multi: null, consistent: null, spoon: null });
});

test('server shape: totalCents and returnCents', () => {
  const a = seasonAwards([
    { team: 'A', totalCents: 5000, bets: [{ weekNumber: 1, legs: [leg('Q', 5)], overallStatus: 'won', returnCents: 5000 }] },
    { team: 'B', totalCents: 0, bets: [] },
    { team: 'C', totalCents: 100, bets: [] },
  ]);
  assert.deepEqual(awardLines(a), [
    'Biggest roughie: A with Q at $5.00 (week 1)',
    'Most consistent: A, winners in 1 of 1 weeks',
    'Wooden spoon: B on $0.00',
  ]);
});
