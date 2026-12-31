import { test } from 'node:test';
import assert from 'node:assert/strict';
import { betStatus, betReturn, storedOverallStatus } from './betMath.js';

const won = [{ status: 'won', odds: 2 }, { status: 'won', odds: 2 }];
const lostLeg = [{ status: 'won' }, { status: 'lost' }];

test('a rejected bet never pays, even if every leg won', () => {
  const bet = { overall_status: 'rejected', stake: 5000, estimated_return: 20000, bet_legs: won };
  assert.equal(betStatus(won, 'rejected'), 'rejected');
  assert.equal(betReturn(bet).returnCents, 0);
});

test("an admin's Confirm Won / Confirm Lost decides the result", () => {
  assert.equal(betStatus(lostLeg, 'won'), 'won');
  assert.equal(betReturn({ overall_status: 'won', stake: 5000, estimated_return: 20000, bet_legs: lostLeg }).returnCents, 20000);
  assert.equal(betStatus(won, 'lost'), 'lost');
  assert.equal(betReturn({ overall_status: 'lost', stake: 5000, estimated_return: 20000, bet_legs: won }).returnCents, 0);
});

test('a stored pending result still follows the legs', () => {
  assert.equal(betStatus(lostLeg, 'pending'), 'lost');
  assert.equal(betStatus(won, 'pending'), 'won');
  assert.equal(betStatus([{ status: 'void' }], 'partial'), 'void');
});

test('what the checker stores comes from the legs only', () => {
  assert.equal(storedOverallStatus(lostLeg), 'lost');
  assert.equal(storedOverallStatus([{ status: 'void' }]), 'partial');
});
