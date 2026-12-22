// Tests for the rules shared by the app and the server (src/lib). Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { betStatus, betReturn, storedOverallStatus } = require('../../../src/lib/betMath.js');
const { weekAt, zonedToUtcMs, nextCutoff } = require('../../../src/lib/auTime.js');

test('betStatus: one lost leg busts the multi even while others are pending', () => {
  assert.equal(betStatus([{ status: 'lost' }, { status: 'pending' }]), 'lost');
  assert.equal(betStatus([{ status: 'won' }, { status: 'pending' }]), 'pending');
  assert.equal(betStatus([{ status: 'won' }, { status: 'in_progress' }]), 'in_progress');
  assert.equal(betStatus([{ status: 'won' }, { status: 'void' }]), 'won');
  assert.equal(betStatus([{ status: 'void' }, { status: 'void' }]), 'void');
  assert.equal(betStatus([], 'rejected'), 'rejected');
  assert.equal(storedOverallStatus([{ status: 'void' }]), 'partial');
});

test('betReturn: void legs reduce the odds; all-void refunds the stake; losses pay 0', () => {
  const legs = [{ status: 'won', odds: '2.00' }, { status: 'won', odds: '1.50' }, { status: 'void', odds: '3.00' }];
  // $50 stake × 2.00 × 1.50 = $150 (not the $450 estimated return)
  assert.deepEqual(betReturn({ stake: 5000, estimated_return: 45000, bet_legs: legs }).returnCents, 15000);
  assert.equal(betReturn({ stake: 5000, estimated_return: 45000, bet_legs: legs.map(l => ({ ...l, status: 'won' })) }).returnCents, 45000);
  assert.equal(betReturn({ stake: 5000, estimated_return: 45000, bet_legs: legs.map(l => ({ ...l, status: 'void' })) }).returnCents, 5000);
  assert.equal(betReturn({ stake: 5000, estimated_return: 45000, bet_legs: [{ status: 'lost' }, { status: 'won' }] }).returnCents, 0);
  // Missing winning-leg odds → fall back to dividing out the void leg's odds
  assert.equal(betReturn({ stake: 5000, estimated_return: 45000, bet_legs: [{ status: 'won' }, { status: 'void', odds: '3.00' }] }).returnCents, 15000);
});

test('weekAt: weeks roll over at Wednesday 12:00 midday Sydney time, across daylight saving', () => {
  const start = '2026-10-01'; // a Thursday; DST starts Sun 4 Oct 2026
  const at = (d, t) => zonedToUtcMs(d, t);
  assert.equal(weekAt(at('2026-10-07', '11:59'), start), 1);
  assert.equal(weekAt(at('2026-10-07', '12:00'), start), 2);
  assert.equal(weekAt(at('2026-10-14', '11:59'), start), 2);  // AEDT now — still exactly midday local
  assert.equal(weekAt(at('2026-10-14', '12:00'), start), 3);
  assert.equal(weekAt(at('2027-04-07', '12:30'), start), 28); // after DST ends (5 Apr 2027)
});

test('nextCutoff is the coming Wednesday midday', () => {
  const sun = new Date(zonedToUtcMs('2026-11-08', '10:00'));
  assert.equal(nextCutoff(sun).toISOString(), new Date(zonedToUtcMs('2026-11-11', '12:00')).toISOString());
  const wedAfter = new Date(zonedToUtcMs('2026-11-11', '12:00'));
  assert.equal(nextCutoff(wedAfter).toISOString(), new Date(zonedToUtcMs('2026-11-18', '12:00')).toISOString());
});

test('ageOn: 18th birthday counts from the Australian date', () => {
  const { ageOn } = require('../../../src/lib/auTime.js');
  const now = new Date(zonedToUtcMs('2026-11-08', '09:00'));
  assert.equal(ageOn('2008-11-08', now), 18);
  assert.equal(ageOn('2008-11-09', now), 17);
  assert.equal(ageOn('not-a-date', now), null);
});

// ── Weekly stake limit (bet sheet "money left" and submit_bet use the same rule)
const { weeklyBudget, weeklyLimitInfo } = require('../../../src/lib/weeklyLimit.js');

test('weeklyBudget: counts this week only, ignores rejected bets, default $50', () => {
  // Competition starts Thu 4 Dec 2025; week 2 runs Wed 10 Dec 12pm → Wed 17 Dec 12pm Sydney.
  const comp = { start_date: '2025-12-04', weeks: 4, weekly_limit_cents: 5000 };
  const now = Date.parse('2025-12-12T01:00:00Z'); // Fri 12 Dec, week 2
  const bets = [
    { stakeCents: 2000, submittedAt: '2025-12-11T02:00:00Z' },               // week 2
    { stakeCents: 1000, submittedAt: '2025-12-11T03:00:00Z', rejected: true }, // rejected
    { stakeCents: 4000, submittedAt: '2025-12-09T02:00:00Z' },               // week 1
  ];
  const b = weeklyBudget(comp, bets, now);
  assert.equal(b.week, 2);
  assert.equal(b.limitCents, 5000);
  assert.equal(b.usedCents, 2000);
  assert.equal(b.leftCents, 3000);
  assert.equal(weeklyBudget({ start_date: '2025-12-04' }, [], now).limitCents, 5000);
});

test('weeklyBudget: host-boosted limit applies in the final week only', () => {
  const comp = { start_date: '2025-12-04', weeks: 2, weekly_limit_cents: 5000, final_week_limit_cents: 10000 };
  const wk1 = weeklyLimitInfo(comp, Date.parse('2025-12-05T01:00:00Z'));
  assert.equal(wk1.limitCents, 5000);
  assert.equal(wk1.boosted, false);
  const final = weeklyBudget(comp, [{ stakeCents: 7000, submittedAt: '2025-12-12T00:00:00Z' }], Date.parse('2025-12-12T01:00:00Z'));
  assert.equal(final.boosted, true);
  assert.equal(final.limitCents, 10000);
  assert.equal(final.leftCents, 3000);
  // Over-spending never shows a negative figure
  assert.equal(weeklyBudget(comp, [{ stakeCents: 9000, submittedAt: '2025-12-04T00:00:00Z' }], Date.parse('2025-12-05T01:00:00Z')).leftCents, 0);
});
