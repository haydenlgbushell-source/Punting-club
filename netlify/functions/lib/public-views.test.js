// What logged-out visitors and people on other teams get from the public
// competition list and ladder. Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

process.env.SUPABASE_URL = 'http://fake';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'x';
process.env.ADMIN_JWT_SECRET = 'secret';
const fake = require('./fake-supabase.test-helper.js');
const supaPath = require.resolve('@supabase/supabase-js', { paths: [path.join(__dirname, '..')] });
require.cache[supaPath] = { id: supaPath, filename: supaPath, loaded: true, exports: fake };
const { handler } = require('../data.js');

const id = (p, n) => `${p}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const PUB = id('c', 1), PRIV = id('c', 2);
const ANN = id('a', 1), BOB = id('a', 2), CAT = id('a', 3), DAN = id('a', 4);
const T1 = id('b', 1), T2 = id('b', 2), T3 = id('b', 3);
const t = fake.DB.tables;
Object.assign(t, {
  competitions: [
    { id: PUB, code: 'OPEN01', name: 'Open', status: 'active', is_private: false, start_date: '2026-12-02', weeks: 32, created_at: '2026-11-01' },
    { id: PRIV, code: 'SECRET', name: 'Private', status: 'active', is_private: true, start_date: '2026-12-02', weeks: 32, created_at: '2026-11-02' },
  ],
  users: [ANN, BOB, CAT, DAN].map((u, i) => ({ id: u, first_name: ['Ann', 'Bob', 'Cat', 'Dan'][i], last_name: 'Smith' })),
  teams: [
    { id: T1, team_code: 'AAA111', team_name: 'Ann Team', captain_id: ANN, competition_id: PUB, status: 'verified' },
    { id: T2, team_code: 'BBB222', team_name: 'Bob Team', captain_id: BOB, competition_id: PUB, status: 'verified' },
    { id: T3, team_code: 'CCC333', team_name: 'Cat Team', captain_id: CAT, competition_id: PRIV, status: 'verified' },
  ],
  team_members: [
    { id: id('d', 1), team_id: T1, user_id: ANN, role: 'captain' },
    { id: id('d', 2), team_id: T1, user_id: DAN, role: 'pending' },
    { id: id('d', 3), team_id: T2, user_id: BOB, role: 'captain' },
    { id: id('d', 4), team_id: T3, user_id: CAT, role: 'captain' },
  ],
  bets: [{ id: id('e', 1), team_id: T1, stake: 5000, overall_status: 'pending', submitted_by: ANN, submitted_at: '2026-12-03T01:00:00Z', week_number: 1 }],
  bet_legs: [],
});
fake.DB.authUsers = { [ANN]: {}, [BOB]: {}, [CAT]: {}, [DAN]: {} };
const tok = (u) => `tok_${u}`;

const call = async (body, token) => {
  const res = await handler({ httpMethod: 'POST', headers: token ? { authorization: `Bearer ${token}` } : {}, body: JSON.stringify(body) });
  return { status: res.statusCode, body: JSON.parse(res.body) };
};

test('logged out: no private competitions and no invite codes', async () => {
  const { body } = await call({ action: 'get_active_competitions' });
  assert.deepEqual(body.map(c => c.code), ['OPEN01']);
  assert.ok(body[0].teams.every(x => x.team_code === undefined));
});

test('logged in: your own team keeps its invite code, others do not', async () => {
  const { body } = await call({ action: 'get_active_competitions' }, tok(ANN));
  const teams = body.find(c => c.code === 'OPEN01').teams;
  assert.equal(teams.find(x => x.id === T1).team_code, 'AAA111');
  assert.equal(teams.find(x => x.id === T2).team_code, undefined);
});

test('a private competition is listed for people with a team in it', async () => {
  const { body } = await call({ action: 'get_active_competitions' }, tok(CAT));
  assert.ok(body.some(c => c.code === 'SECRET'));
});

test('ladder, logged out: names and results only, join requests not counted', async () => {
  const { status, body } = await call({ action: 'get_leaderboard', competitionId: PUB, currentWeek: 1 });
  assert.equal(status, 200);
  const ann = body.find(x => x.id === T1);
  assert.equal(ann.team_members, undefined);
  assert.equal(ann.team_code, undefined);
  assert.equal(ann.memberCount, 1);
  assert.equal(ann.bets[0].submitted_by_name, 'Ann');
  assert.equal(ann.bets[0].submitted_by, undefined);
});

test('ladder, your own team: full names', async () => {
  const { body } = await call({ action: 'get_leaderboard', competitionId: PUB, currentWeek: 1 }, tok(ANN));
  const ann = body.find(x => x.id === T1);
  assert.equal(ann.bets[0].submitted_by_name, 'Ann Smith');
  assert.equal(ann.team_code, 'AAA111');
});

test('private ladder: closed to logged-out visitors and other players', async () => {
  assert.equal((await call({ action: 'get_leaderboard', competitionId: PRIV })).status, 401);
  assert.equal((await call({ action: 'get_leaderboard', competitionId: PRIV }, tok(BOB))).status, 403);
  assert.equal((await call({ action: 'get_leaderboard', competitionId: PRIV }, tok(CAT))).status, 200);
});
