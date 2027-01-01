// The weekly limit is checked in one locked database step when it's available,
// and falls back to the old check before the migration is applied. Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

process.env.SUPABASE_URL = 'http://fake';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'x';
const fake = require('./fake-supabase.test-helper.js');
let rpcImpl = null; // null = function not there yet
const client = fake.createClient();
client.rpc = async (name, args) => (rpcImpl ? rpcImpl(name, args) : { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.insert_bet_within_weekly_limit' } });
const supaPath = require.resolve('@supabase/supabase-js', { paths: [path.join(__dirname, '..')] });
require.cache[supaPath] = { id: supaPath, filename: supaPath, loaded: true, exports: { createClient: () => client } };
const { handler } = require('../data.js');

const id = (p, n) => `${p}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const C = id('c', 1), ANN = id('a', 1), T1 = id('b', 1);
Object.assign(fake.DB.tables, {
  competitions: [{ id: C, code: 'OPEN01', name: 'Open', status: 'active', start_date: '2026-12-02', weeks: 60, weekly_limit_cents: 5000 }],
  users: [{ id: ANN, first_name: 'Ann' }],
  teams: [{ id: T1, team_code: 'AAA111', team_name: 'Ann Team', captain_id: ANN, competition_id: C }],
  team_members: [{ id: id('d', 1), team_id: T1, user_id: ANN, role: 'captain', can_bet: true }],
  bets: [], bet_legs: [], push_subscriptions: [],
});
fake.DB.authUsers = { [ANN]: {} };

const bet = (n) => ({ action: 'submit_bet', teamId: T1, weekNumber: 5, betType: 'single', stake: 2000, combinedOdds: 2, estimatedReturn: 4000, submissionValid: true, legs: [{ event: `Race ${n}`, selection: `Horse ${n}`, odds: 2 }] });
const call = async (body) => {
  const res = await handler({ httpMethod: 'POST', headers: { authorization: `Bearer tok_${ANN}` }, body: JSON.stringify(body) });
  return { status: res.statusCode, body: JSON.parse(res.body) };
};

test('before the migration: bets still save with the old check', async () => {
  const r = await call(bet(1));
  assert.equal(r.status, 200);
  assert.equal(fake.DB.tables.bets.length, 1);
});

test('with the locked step: the database decides, and its "no room" answer reaches the player', async () => {
  let seen = null;
  rpcImpl = async (name, args) => { seen = { name, args }; return { data: null, error: { code: 'P0001', message: 'weekly_limit_exceeded:1000' } }; };
  const r = await call(bet(2));
  assert.equal(seen.name, 'insert_bet_within_weekly_limit');
  assert.equal(seen.args.p_limit_cents, 5000);
  assert.ok(seen.args.p_week_end);
  assert.equal(r.status, 409);
  assert.match(r.body.error, /\$10\.00 left/);
});

test('with the locked step: a bet that fits is saved once, with its legs', async () => {
  rpcImpl = async (name, args) => { const row = { id: id('e', 9), ...args.p_bet }; fake.DB.tables.bets.push(row); return { data: row, error: null }; };
  const before = fake.DB.tables.bets.length;
  const r = await call(bet(3));
  assert.equal(r.status, 200);
  assert.equal(fake.DB.tables.bets.length, before + 1);
  assert.ok(fake.DB.tables.bet_legs.some(l => l.bet_id === id('e', 9)));
});
