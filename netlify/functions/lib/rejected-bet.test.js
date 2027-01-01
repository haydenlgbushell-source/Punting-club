// The club's reason for a rejected bet reaches that team, and nobody else. Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

process.env.SUPABASE_URL = 'http://fake';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'x';
const fake = require('./fake-supabase.test-helper.js');
const supaPath = require.resolve('@supabase/supabase-js', { paths: [path.join(__dirname, '..')] });
require.cache[supaPath] = { id: supaPath, filename: supaPath, loaded: true, exports: fake };
const { handler } = require('../data.js');

const id = (p, n) => `${p}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ANN = id('a', 1), BOB = id('a', 2), C1 = id('c', 1), T1 = id('b', 1), T2 = id('b', 2), B1 = id('e', 1);
const t = fake.DB.tables;
Object.assign(t, {
  competitions: [{ id: C1, name: 'Comp', status: 'active', is_private: false, start_date: '2026-12-02', buy_in: 100000 }],
  teams: [
    { id: T1, competition_id: C1, team_code: 'AAA111', team_name: 'Ann Team', captain_id: ANN, status: 'active' },
    { id: T2, competition_id: C1, team_code: 'BBB222', team_name: 'Bob Team', captain_id: BOB, status: 'active' },
  ],
  team_members: [
    { id: id('d', 1), team_id: T1, user_id: ANN, role: 'captain', can_bet: true },
    { id: id('d', 2), team_id: T2, user_id: BOB, role: 'captain', can_bet: true },
  ],
  users: [{ id: ANN, first_name: 'Ann', last_name: 'Smith' }, { id: BOB, first_name: 'Bob', last_name: 'Jones' }],
  bets: [{ id: B1, team_id: T1, submitted_by: ANN, overall_status: 'rejected', rejection_reason: 'Slip is cut off', stake: 5000, estimated_return: 20000, week_number: 1, bet_type: 'multi', submitted_at: '2026-12-03T01:00:00Z' }],
  bet_legs: [],
});
fake.DB.authUsers = { [ANN]: {}, [BOB]: {} };
const call = async (body, who) => {
  const res = await handler({ httpMethod: 'POST', headers: who ? { authorization: `Bearer tok_${who}` } : {}, body: JSON.stringify(body) });
  return { status: res.statusCode, body: JSON.parse(res.body) };
};
const betOf = (rows) => rows.find(r => r.id === T1)?.bets?.[0];

test('the team that placed it sees the club’s reason', async () => {
  const r = await call({ action: 'get_leaderboard', competitionId: C1 }, ANN);
  assert.equal(r.status, 200);
  assert.equal(betOf(r.body).rejection_reason, 'Slip is cut off');
});

test('other teams and logged-out visitors do not', async () => {
  for (const who of [BOB, null]) {
    const r = await call({ action: 'get_leaderboard', competitionId: C1 }, who);
    assert.equal(betOf(r.body)?.rejection_reason, undefined);
  }
});
