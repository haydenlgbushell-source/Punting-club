// Switching an account off instead of deleting it. Run: npm test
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
const ANN = id('a', 1), BOB = id('a', 2), DUP = id('a', 3), T1 = id('b', 1);
const t = fake.DB.tables;
Object.assign(t, {
  users: [
    { id: ANN, first_name: 'Ann', last_name: 'Smith', active: true },
    { id: BOB, first_name: 'Bob', last_name: 'Jones', active: true },
    { id: DUP, first_name: 'Dup', last_name: 'Signup', active: true },
  ],
  teams: [{ id: T1, team_code: 'AAA111', team_name: 'Ann Team', captain_id: ANN }],
  team_members: [
    { id: id('d', 1), team_id: T1, user_id: ANN, role: 'captain', can_bet: true },
    { id: id('d', 2), team_id: T1, user_id: BOB, role: 'member', can_bet: true },
  ],
  betting_order: [{ id: id('g', 1), team_id: T1, user_id: BOB, position: 1 }],
  bets: [{ id: id('e', 1), team_id: T1, submitted_by: BOB, stake: 5000, overall_status: 'lost' }],
  audit_log: [],
});
fake.DB.authUsers = { [ANN]: {}, [BOB]: {}, [DUP]: {} };

const owner = (() => {
  const payload = Buffer.from(JSON.stringify({ role: 'owner', exp: Date.now() + 3600_000 })).toString('base64');
  return `${payload}.${createHmac('sha256', 'secret').update(payload).digest('hex')}`;
})();
const call = async (body, who) => {
  const res = await handler({ httpMethod: 'POST', headers: who ? { authorization: `Bearer tok_${who}` } : {}, body: JSON.stringify(body) });
  return { status: res.statusCode, body: JSON.parse(res.body) };
};

test('a captain can’t be switched off or deleted until someone else is captain', async () => {
  assert.equal((await call({ action: 'set_user_active', userId: ANN, active: false, adminToken: owner })).status, 409);
  assert.equal((await call({ action: 'delete_user', userId: ANN, adminToken: owner })).status, 409);
  assert.ok(t.team_members.some(m => m.user_id === ANN), 'memberships untouched');
});

test('someone with bets can’t be deleted, only switched off', async () => {
  assert.equal((await call({ action: 'delete_user', userId: BOB, adminToken: owner })).status, 409);
  assert.ok(t.users.some(u => u.id === BOB));
});

test('switching off keeps bets and the team, takes them out of the betting order, and blocks them', async () => {
  assert.equal((await call({ action: 'set_user_active', userId: BOB, active: false, adminToken: owner })).status, 200);
  assert.equal(t.users.find(u => u.id === BOB).active, false);
  assert.equal(t.bets.length, 1);
  assert.ok(t.team_members.some(m => m.user_id === BOB));
  assert.ok(!t.betting_order.some(b => b.user_id === BOB));
  assert.equal((await call({ action: 'get_team_bets', teamId: T1 }, BOB)).status >= 400, true, 'switched-off member is refused');
  assert.equal((await call({ action: 'get_team_bets', teamId: T1 }, ANN)).status, 200, 'others carry on');
  assert.equal((await call({ action: 'set_user_active', userId: BOB, active: true, adminToken: owner })).status, 200);
  assert.equal(t.users.find(u => u.id === BOB).active, true);
});

test('an account with no bets and no team can still be deleted', async () => {
  assert.equal((await call({ action: 'delete_user', userId: DUP, adminToken: owner })).status, 200);
});
