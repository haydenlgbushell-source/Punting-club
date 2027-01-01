// Handing over the captaincy and leaving a team. Run: npm test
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
const ANN = id('a', 1), BOB = id('a', 2), CAT = id('a', 3), DAN = id('a', 4), T1 = id('b', 1);
const t = fake.DB.tables;
Object.assign(t, {
  teams: [{ id: T1, team_code: 'AAA111', team_name: 'Ann Team', captain_id: ANN }],
  team_members: [
    { id: id('d', 1), team_id: T1, user_id: ANN, role: 'captain', can_bet: true },
    { id: id('d', 2), team_id: T1, user_id: BOB, role: 'member', can_bet: true },
    { id: id('d', 3), team_id: T1, user_id: CAT, role: 'member', can_bet: true },
    { id: id('d', 4), team_id: T1, user_id: DAN, role: 'pending', can_bet: false },
  ],
  betting_order: [{ id: id('g', 1), team_id: T1, user_id: CAT, position: 2 }],
});
fake.DB.authUsers = { [ANN]: {}, [BOB]: {}, [CAT]: {}, [DAN]: {} };
const call = async (body, who) => {
  const res = await handler({ httpMethod: 'POST', headers: { authorization: `Bearer tok_${who}` }, body: JSON.stringify(body) });
  return { status: res.statusCode, body: JSON.parse(res.body) };
};
const roleOf = (u) => t.team_members.find(m => m.user_id === u)?.role;

test('a member cannot make themselves or anyone captain', async () => {
  assert.equal((await call({ action: 'transfer_captain', teamId: T1, userId: BOB }, BOB)).status, 403);
  assert.equal((await call({ action: 'update_member', teamId: T1, userId: BOB, updates: { role: 'captain' } }, ANN)).status, 400);
});

test('the captain cannot hand over to someone still waiting to join', async () => {
  assert.equal((await call({ action: 'transfer_captain', teamId: T1, userId: DAN }, ANN)).status, 400);
});

test('handing over moves the role: one captain, old captain stays as a member', async () => {
  assert.equal((await call({ action: 'transfer_captain', teamId: T1, userId: BOB }, ANN)).status, 200);
  assert.equal(t.teams[0].captain_id, BOB);
  assert.equal(roleOf(BOB), 'captain');
  assert.equal(roleOf(ANN), 'member');
  assert.equal(t.team_members.filter(m => m.role === 'captain').length, 1);
});

test('the captain cannot leave; a member can, and comes out of the betting order', async () => {
  assert.equal((await call({ action: 'leave_team', teamId: T1 }, BOB)).status, 409);
  assert.equal((await call({ action: 'leave_team', teamId: T1 }, CAT)).status, 200);
  assert.equal(roleOf(CAT), undefined);
  assert.ok(!t.betting_order.some(b => b.user_id === CAT));
});
