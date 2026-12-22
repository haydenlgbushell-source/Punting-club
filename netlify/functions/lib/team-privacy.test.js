// Team details (members, deposits, bets) must not be readable without logging in
// as a member of that team or an admin. Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const TEAM = '11111111-1111-4111-8111-111111111111';
const MEMBER = '22222222-2222-4222-8222-222222222222';
const PENDING = '33333333-3333-4333-8333-333333333333';
const STRANGER = '44444444-4444-4444-8444-444444444444';
const TOKENS = { 'tok-member': MEMBER, 'tok-pending': PENDING, 'tok-stranger': STRANGER };

const memberRows = [
  { team_id: TEAM, user_id: MEMBER, role: 'member', deposit_paid: true, users: { id: MEMBER, first_name: 'Ann', phone: '0400000001' } },
  { team_id: TEAM, user_id: PENDING, role: 'pending', deposit_paid: false, users: { id: PENDING, first_name: 'Bob', phone: '0400000002' } },
];

// A tiny stand-in for the Supabase client: every query chain resolves to rows
// for the table it started on, filtered by the .eq() calls it saw.
const fakeClient = {
  auth: { getUser: async (t) => (TOKENS[t] ? { data: { user: { id: TOKENS[t] } }, error: null } : { data: null, error: { message: 'bad token' } }) },
  from(table) {
    const eqs = {};
    const rows = () => {
      if (table === 'teams') return [{ id: TEAM, captain_id: null, team_members: memberRows }];
      if (table === 'team_members') return memberRows.filter(r => Object.entries(eqs).every(([k, v]) => r[k] === v));
      if (table === 'bets') return [{ id: 'b1', team_id: TEAM, stake: 2000 }];
      return [];
    };
    const chain = new Proxy({}, {
      get(_, prop) {
        if (prop === 'then') {
          return (res, rej) => Promise.resolve({ data: rows(), error: null }).then(res, rej);
        }
        if (prop === 'single' || prop === 'maybeSingle') return async () => ({ data: rows()[0] || null, error: null });
        if (prop === 'eq') return (k, v) => { eqs[k] = v; return chain; };
        return () => chain;
      },
    });
    return chain;
  },
};

process.env.SUPABASE_URL = 'http://localhost';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'x';
const supaPath = require.resolve('@supabase/supabase-js', { paths: [path.join(__dirname, '..')] });
require.cache[supaPath] = { id: supaPath, filename: supaPath, loaded: true, exports: { createClient: () => fakeClient } };
const { handler } = require('../data.js');

const call = async (action, token) => {
  const res = await handler({
    httpMethod: 'POST',
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: JSON.stringify({ action, teamId: TEAM }),
  });
  return { status: res.statusCode, body: JSON.parse(res.body) };
};

for (const action of ['get_team', 'get_team_members', 'get_team_bets']) {
  test(`${action}: refused without logging in`, async () => {
    const r = await call(action, null);
    assert.equal(r.status, 401);
    assert.ok(r.body.error);
  });
  test(`${action}: refused for someone not on the team`, async () => {
    const r = await call(action, 'tok-stranger');
    assert.equal(r.status, 403);
  });
  test(`${action}: allowed for a team member`, async () => {
    const r = await call(action, 'tok-member');
    assert.equal(r.status, 200);
  });
}

test('get_team_members: a member sees phone numbers', async () => {
  const r = await call('get_team_members', 'tok-member');
  assert.equal(r.body[0].users.phone, '0400000001');
});

test('get_team_members: someone awaiting approval sees names but no phone numbers', async () => {
  const r = await call('get_team_members', 'tok-pending');
  assert.equal(r.status, 200);
  assert.equal(r.body.length, 2);
  assert.ok(r.body.every(m => m.users.phone === undefined));
});

test('get_team and get_team_bets: someone awaiting approval is refused', async () => {
  assert.equal((await call('get_team', 'tok-pending')).status, 403);
  assert.equal((await call('get_team_bets', 'tok-pending')).status, 403);
});
