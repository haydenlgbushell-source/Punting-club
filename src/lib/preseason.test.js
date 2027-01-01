// Bets aren't taken before a season's start date. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { seasonState, seasonLabel } from './season.js';

const comp = { status: 'active', start_date: '2027-01-10', weeks: 32 };

test('before the start date the season has not started', () => {
  const s = seasonState(comp, Date.parse('2027-01-09T12:00:00Z')); // Sat 9 Jan, 11pm Sydney
  assert.equal(s.notStarted, true);
  assert.equal(s.over, false);
  assert.match(seasonLabel(comp, Date.parse('2027-01-09T12:00:00Z')), /^Starts /);
});

test('from midnight Sydney time on the start date, betting is open', () => {
  assert.equal(seasonState(comp, Date.parse('2027-01-09T13:00:00Z')).notStarted, false); // 10 Jan 00:00 AEDT
});

test('a competition with no start date is never "not started"', () => {
  assert.equal(seasonState({ status: 'active' }).notStarted, false);
});
