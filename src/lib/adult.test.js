import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adultCheck } from './adult.js';

const now = new Date('2027-01-02T00:00:00Z');

test('tick box alone is enough', () => {
  assert.equal(adultCheck(null, true, now), null);
  assert.equal(adultCheck('', true, now), null);
});

test('no tick and no date of birth is refused', () => {
  assert.match(adultCheck(null, false, now), /18 or over/);
  assert.match(adultCheck(undefined, undefined, now), /18 or over/);
  assert.match(adultCheck(null, 'true', now), /18 or over/);
});

test('a date of birth still has to be 18+', () => {
  assert.equal(adultCheck('1990-05-01', false, now), null);
  assert.match(adultCheck('2015-05-01', true, now), /18 or over/);
  assert.match(adultCheck('not-a-date', true, now), /date of birth/);
});
