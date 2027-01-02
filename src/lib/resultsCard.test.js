import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarise, fromLadderRows, resultsAlert, resultsShareText } from './resultsCard.js';

const rows = [
  { name: 'Tripod', bets: [{ week: 1, returnCents: 50000, won: true }, { week: 2, returnCents: 0 }] },
  { name: 'Long Shots', bets: [{ week: 2, returnCents: 90000, won: true }, { week: 3, returnCents: 99900, won: true }] },
  { name: 'Bush', bets: [{ week: 2, returnCents: 20000, won: true }] },
  { name: 'Duds', bets: [{ week: 2, returnCents: 0 }] },
];

test('ladder counts bets up to the week only, biggest win is that week', () => {
  const s = summarise(rows, 2);
  assert.deepEqual(s.top.map(t => [t.name, t.cents, t.rank]), [['Long Shots', 90000, 1], ['Tripod', 50000, 2], ['Bush', 20000, 3]]);
  assert.deepEqual(s.biggestWin, { name: 'Long Shots', cents: 90000 });
  assert.equal(s.winners, 2);
  assert.equal(s.bets, 4);
});

test('teams on $0 stay off the top 3, ties share a place', () => {
  const s = summarise([{ name: 'A', bets: [{ week: 1, returnCents: 100, won: true }] }, { name: 'B', bets: [{ week: 1, returnCents: 100, won: true }] }, { name: 'C', bets: [] }], 1);
  assert.deepEqual(s.top.map(t => [t.name, t.rank, t.tied]), [['A', 1, true], ['B', 1, true]]);
  assert.match(resultsAlert(s).body, /Top 3: =1\. A \$1, =1\. B \$1\./);
});

test('alert wording', () => {
  const a = resultsAlert(summarise(rows, 2));
  assert.equal(a.title, 'Week 2 results are in');
  assert.equal(a.body, 'Biggest win: Long Shots $900. Top 3: 1. Long Shots $900, 2. Tripod $500, 3. Bush $200.');
  const none = resultsAlert(summarise([{ name: 'Duds', bets: [{ week: 1, returnCents: 0 }] }], 1));
  assert.equal(none.body, 'No winners this week.');
});

test('share text lists the week', () => {
  assert.equal(resultsShareText(summarise(rows, 2), 'Steyne 2027'), 'Steyne 2027: Week 2 results\nBiggest win: Long Shots $900\n1. Long Shots $900\n2. Tripod $500\n3. Bush $200');
});

test('ladder rows: rejected bets never count, dollars become cents', () => {
  const r = fromLadderRows([{ team: 'X', bets: [
    { weekNumber: 1, actualReturn: '$12.50', overallStatus: 'won', legs: [] },
    { weekNumber: 1, actualReturn: '$99.00', overallStatus: 'won', rejected: true, legs: [] },
  ] }]);
  assert.deepEqual(r, [{ name: 'X', bets: [{ week: 1, returnCents: 1250, won: true, settled: true }] }]);
});
