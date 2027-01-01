import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekAt, weekBoundsMs } from './auTime.js';

test('every instant inside a week\'s bounds is that week', () => {
  const start = '2026-12-02';
  for (const week of [1, 2, 6, 20]) {
    const { startMs, endMs } = weekBoundsMs(week, start);
    assert.equal(weekAt(endMs - 1, start), week);
    assert.equal(weekAt(endMs, start), week + 1);
    if (startMs) assert.equal(weekAt(startMs, start), week);
  }
  assert.equal(weekBoundsMs(1, start).startMs, null);
});
