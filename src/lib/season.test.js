import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seasonState, seasonLabel, openCompetitions } from './season.js';

const at = (iso) => Date.parse(iso);
const comp = { status: 'active', start_date: '2026-03-18', weeks: 32 };

test('a running season shows its week', () => {
  assert.equal(seasonState(comp, at('2026-04-02T00:00:00Z')).over, false);
  assert.match(seasonLabel(comp, at('2026-04-02T00:00:00Z')), /^Week \d+ of 32$/);
});

test('a season past its last week is over, and its week stops at the last one', () => {
  const s = seasonState(comp, at('2027-01-01T00:00:00Z'));
  assert.equal(s.over, true);
  assert.equal(s.week, 32);
  assert.equal(seasonLabel(comp, at('2027-01-01T00:00:00Z')), 'Season finished');
});

test('a closed competition is over even mid-season', () => {
  assert.equal(seasonState({ ...comp, status: 'closed' }, at('2026-04-02T00:00:00Z')).over, true);
});

test('only running competitions are open', () => {
  const now = at('2027-01-01T00:00:00Z');
  const next = { status: 'active', start_date: '2027-01-07', weeks: 32, code: 'NEW' };
  assert.deepEqual(openCompetitions([comp, next], now).map(c => c.code), ['NEW']);
});
