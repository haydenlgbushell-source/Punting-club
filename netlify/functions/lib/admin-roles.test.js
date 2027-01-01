// Admin logins only reach their own part of the panel; admin lists and
// warnings agree with the data. Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createHmac } = require('node:crypto');

process.env.SUPABASE_URL = 'http://fake';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'x';
process.env.ADMIN_JWT_SECRET = 'secret';
const fake = require('./fake-supabase.test-helper.js');
const supaPath = require.resolve('@supabase/supabase-js', { paths: [path.join(__dirname, '..')] });
require.cache[supaPath] = { id: supaPath, filename: supaPath, loaded: true, exports: fake };
const { handler } = require('../data.js');

const id = (p, n) => `${p}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const C = id('c', 1), ANN = id('a', 1), T1 = id('b', 1), T2 = id('b', 2);
const t = fake.DB.tables;
Object.assign(t, {
  competitions: [{ id: C, code: 'OPEN01', name: 'Open', status: 'active', start_date: '2026-12-02', weeks: 32, buy_in: 1000 }],
  users: [{ id: ANN, first_name: 'Ann', last_name: 'Smith', phone: '0400000001', created_at: '2026-11-01' }],
  teams: [
    { id: T1, team_code: 'AAA111', team_name: 'Ann Team', captain_id: ANN, competition_id: C, finalised: true, created_at: '2026-11-01' },
    { id: T2, team_code: 'BBB222', team_name: 'Second Team', captain_id: ANN, competition_id: C, finalised: false, created_at: '2026-11-02' },
  ],
  team_members: [{ id: id('d', 1), team_id: T1, user_id: ANN, role: 'captain' }, { id: id('d', 2), team_id: T2, user_id: ANN, role: 'captain' }],
  bets: [{ id: id('e', 1), team_id: T1, stake: 5000, overall_status: 'lost', submitted_at: '2026-12-03T01:00:00Z' }],
  audit_log: [],
});

const tokenFor = (role) => {
  const payload = Buffer.from(JSON.stringify({ role, exp: Date.now() + 3600_000 })).toString('base64');
  return `${payload}.${createHmac('sha256', 'secret').update(payload).digest('hex')}`;
};
const call = async (body) => {
  const res = await handler({ httpMethod: 'POST', headers: {}, body: JSON.stringify(body) });
  return { status: res.statusCode, body: JSON.parse(res.body) };
};

test('a pub admin gets no player list and no mobile numbers', async () => {
  const users = await call({ action: 'get_all_users', adminToken: tokenFor('pub_admin') });
  assert.deepEqual(users.body, []);
  const teams = await call({ action: 'get_all_teams', adminToken: tokenFor('pub_admin') });
  assert.equal(teams.body[0].users.phone, undefined);
});

test('a pub admin cannot change bets; a campaign manager cannot delete or edit competitions', async () => {
  assert.equal((await call({ action: 'update_bet_result', betId: id('e', 1), overallStatus: 'won', adminToken: tokenFor('pub_admin') })).status, 403);
  assert.equal((await call({ action: 'update_competition', id: C, name: 'X', adminToken: tokenFor('campaign') })).status, 403);
});

test('the owner sees every team a player is on', async () => {
  const users = await call({ action: 'get_all_users', adminToken: tokenFor('owner') });
  assert.equal(users.body[0].team_members.length, 2);
});

test('moving the start date once bets exist asks first', async () => {
  const r = await call({ action: 'update_competition', id: C, startDate: '2026-12-09', adminToken: tokenFor('owner') });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'confirm_move_weeks');
  assert.equal(t.competitions[0].start_date, '2026-12-02');
  const ok = await call({ action: 'update_competition', id: C, startDate: '2026-12-09', confirmMoveWeeks: true, adminToken: tokenFor('owner') });
  assert.equal(ok.status, 200);
});

test('changing the buy-in reports teams that split the old one', async () => {
  const r = await call({ action: 'update_competition', id: C, buyIn: '1200', adminToken: tokenFor('owner') });
  assert.equal(r.body.finalisedAtOldBuyIn, 1);
});
