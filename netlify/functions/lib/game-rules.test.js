// Rejected bets, full competitions, finished seasons and admin results. Run: npm test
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
const { verifyAdminToken } = require('../security.js');

const id = (p, n) => `${p}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const OPEN = id('c', 1), OLD = id('c', 2);
const ANN = id('a', 1), BOB = id('a', 2);
const T1 = id('b', 1), TOLD = id('b', 2);
const BET = id('e', 1), L1 = id('f', 1), L2 = id('f', 2);
const t = fake.DB.tables;
Object.assign(t, {
  competitions: [
    { id: OPEN, code: 'OPEN01', name: 'Open', status: 'active', start_date: '2026-12-02', weeks: 32, max_teams: 1 },
    { id: OLD, code: 'OLD001', name: 'Old', status: 'active', start_date: '2026-03-18', weeks: 8, max_teams: 20 },
  ],
  users: [{ id: ANN, first_name: 'Ann' }, { id: BOB, first_name: 'Bob' }],
  teams: [
    { id: T1, team_code: 'AAA111', team_name: 'Ann Team', captain_id: ANN, competition_id: OPEN, status: 'verified' },
    { id: TOLD, team_code: 'OLDTM1', team_name: 'Old Team', captain_id: ANN, competition_id: OLD, status: 'verified' },
  ],
  team_members: [{ id: id('d', 1), team_id: T1, user_id: ANN, role: 'captain' }, { id: id('d', 2), team_id: TOLD, user_id: ANN, role: 'captain' }],
  bets: [{ id: BET, team_id: T1, stake: 5000, overall_status: 'rejected', submitted_at: '2026-12-03T01:00:00Z' }],
  bet_legs: [{ id: L1, bet_id: BET, status: 'pending', selection: 'A' }, { id: L2, bet_id: BET, status: 'pending', selection: 'B' }],
  audit_log: [], admin_notifications: [],
});
fake.DB.authUsers = { [ANN]: {}, [BOB]: {} };

// A signed admin token, made the same way security.js checks it.
const adminToken = (() => {
  const payload = Buffer.from(JSON.stringify({ role: 'owner', exp: Date.now() + 3600_000 })).toString('base64');
  return `${payload}.${createHmac('sha256', 'secret').update(payload).digest('hex')}`;
})();

const call = async (body, token) => {
  const res = await handler({ httpMethod: 'POST', headers: token ? { authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) });
  return { status: res.statusCode, body: JSON.parse(res.body) };
};

test('test admin token is accepted', () => { assert.equal(verifyAdminToken(adminToken).role, 'owner'); });

test('fixing the legs of a rejected bet keeps it rejected', async () => {
  for (const legId of [L1, L2]) assert.equal((await call({ action: 'update_bet_leg', legId, status: 'won', adminToken })).status, 200);
  assert.equal(t.bets.find(b => b.id === BET).overall_status, 'rejected');
});

test('a full competition takes no new team', async () => {
  const r = await call({ action: 'create_additional_team', userId: BOB, teamName: 'Bob Team', competitionCode: 'OPEN01' }, `tok_${BOB}`);
  assert.equal(r.status, 409);
  assert.match(r.body.error, /full/);
});

test('nobody can join a team whose season has finished', async () => {
  const r = await call({ action: 'join_existing_team', userId: BOB, teamCode: 'OLDTM1' }, `tok_${BOB}`);
  assert.equal(r.status, 409);
  assert.ok(!t.team_members.some(m => m.user_id === BOB));
  const p = await call({ action: 'get_team_preview', teamCode: 'OLDTM1' });
  assert.equal(p.body.seasonFinished, true);
});

test('joining an open team still works', async () => {
  const r = await call({ action: 'join_existing_team', userId: BOB, teamCode: 'AAA111' }, `tok_${BOB}`);
  assert.equal(r.status, 200);
});

test('an admin result must be a real result', async () => {
  assert.equal((await call({ action: 'update_bet_result', betId: BET, overallStatus: 'wonn', adminToken })).status, 400);
});

test('an empty max teams box means no limit', async () => {
  t.competitions.push({ id: id('c', 3), code: 'OPEN02', name: 'Open 2', status: 'active', start_date: '2026-12-02', weeks: 32, max_teams: 0 });
  const r = await call({ action: 'create_additional_team', userId: BOB, teamName: 'Bob Unlimited', competitionCode: 'OPEN02' }, `tok_${BOB}`);
  assert.equal(r.status, 200);
});

test('bets are refused before the season starts', async () => {
  const future = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
  const CF = '90000000-0000-4000-8000-000000000001', TF = '90000000-0000-4000-8000-000000000002';
  fake.DB.tables.competitions.push({ id: CF, code: 'SOON01', name: 'Soon', status: 'active', start_date: future, weeks: 32, buy_in: 1000 });
  fake.DB.tables.teams.push({ id: TF, team_code: 'SOON11', team_name: 'Early Birds', captain_id: ANN, competition_id: CF });
  fake.DB.tables.team_members.push({ id: '90000000-0000-4000-8000-000000000003', team_id: TF, user_id: ANN, role: 'captain', can_bet: true });
  const r = await call({ action: 'submit_bet', teamId: TF, betType: 'single', stake: 1000, combinedOdds: 2, estimatedReturn: 2000, legs: [{ legNumber: 1, selection: "X", odds: 2 }] }, `tok_${ANN}`);
  assert.equal(r.status, 409);
  assert.match(r.body.error, /hasn’t started/);
});
