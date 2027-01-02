// Bet slip photos: only the bettor can add them, only the team and the
// owner / campaign admins can see them, and the bookmaker ref is saved. Run: npm test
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
const ANN = id('a', 1), AMY = id('a', 3), BOB = id('a', 2), C1 = id('c', 1), T1 = id('b', 1), T2 = id('b', 2);
const OLD = id('e', 9);
const t = fake.DB.tables;
Object.assign(t, {
  competitions: [{ id: C1, name: 'Comp', status: 'active', is_private: false, buy_in: 100000 }],
  teams: [
    { id: T1, competition_id: C1, team_code: 'AAA111', team_name: 'Ann Team', captain_id: ANN, status: 'active' },
    { id: T2, competition_id: C1, team_code: 'BBB222', team_name: 'Bob Team', captain_id: BOB, status: 'active' },
  ],
  team_members: [
    { id: id('d', 1), team_id: T1, user_id: ANN, role: 'captain', can_bet: true },
    { id: id('d', 3), team_id: T1, user_id: AMY, role: 'member', can_bet: true },
    { id: id('d', 2), team_id: T2, user_id: BOB, role: 'captain', can_bet: true },
  ],
  users: [{ id: ANN, first_name: 'Ann' }, { id: AMY, first_name: 'Amy' }, { id: BOB, first_name: 'Bob' }],
  bets: [{ id: OLD, team_id: T1, submitted_by: ANN, stake: 1000, overall_status: 'lost', submitted_at: '2026-07-01T01:00:00Z', slip_paths: [] }],
  bet_legs: [],
});
fake.DB.authUsers = { [ANN]: {}, [AMY]: {}, [BOB]: {} };

const tokenFor = (role) => {
  const payload = Buffer.from(JSON.stringify({ role, exp: Date.now() + 3600_000 })).toString('base64');
  return `${payload}.${createHmac('sha256', 'secret').update(payload).digest('hex')}`;
};
const call = async (body, who) => {
  const res = await handler({ httpMethod: 'POST', headers: who ? { authorization: `Bearer tok_${who}` } : {}, body: JSON.stringify(body) });
  return { status: res.statusCode, body: JSON.parse(res.body) };
};
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]).toString('base64');

let betId;
test('submit_bet keeps the bookmaker and bet reference', async () => {
  const r = await call({ action: 'submit_bet', teamId: T1, weekNumber: 1, betType: 'multi', stake: 2000, combinedOdds: '3.0', estimatedReturn: 6000,
    bookmaker: '  TAB ', betReference: 'AB12345678', legs: [{ event: 'A v B', selection: 'A' }] }, ANN);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  betId = r.body.id;
  const row = t.bets.find(b => b.id === betId);
  assert.equal(row.bookmaker, 'TAB');
  assert.equal(row.bet_reference, 'AB12345678');
});

test('only the bettor can add a photo, and it must be a JPEG', async () => {
  assert.equal((await call({ action: 'save_bet_slip', betId, index: 0, data: JPEG }, AMY)).status, 403);
  assert.equal((await call({ action: 'save_bet_slip', betId, index: 0, data: JPEG })).status, 401);
  assert.equal((await call({ action: 'save_bet_slip', betId, index: 0, data: Buffer.from('<svg/>').toString('base64') }, ANN)).status, 400);
  assert.equal((await call({ action: 'save_bet_slip', betId, index: 7, data: JPEG }, ANN)).status, 400);
  const ok = await call({ action: 'save_bet_slip', betId, index: 0, data: JPEG }, ANN);
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body, { saved: true, count: 1 });
  assert.ok(fake.DB.storage['bet-slips'][`${T1}/${betId}/1.jpg`]);
});

test('photos can’t be added to an old bet', async () => {
  assert.equal((await call({ action: 'save_bet_slip', betId: OLD, index: 0, data: JPEG }, ANN)).status, 409);
});

test('team members and owner/campaign admins see the slip; others do not', async () => {
  for (const who of [ANN, AMY]) {
    const r = await call({ action: 'get_bet_slip', betId }, who);
    assert.equal(r.status, 200);
    assert.equal(r.body.reference, 'AB12345678');
    assert.equal(r.body.photos.length, 1);
    assert.match(r.body.photos[0], /^https:\/\/signed\.test\/bet-slips\//);
  }
  assert.equal((await call({ action: 'get_bet_slip', betId }, BOB)).status, 403);
  assert.equal((await call({ action: 'get_bet_slip', betId })).status, 401);
  assert.equal((await call({ action: 'get_bet_slip', betId, adminToken: tokenFor('owner') })).status, 200);
  assert.equal((await call({ action: 'get_bet_slip', betId, adminToken: tokenFor('campaign') })).status, 200);
  assert.equal((await call({ action: 'get_bet_slip', betId, adminToken: tokenFor('pub_admin') })).status, 403);
});

test('the public ladder does not carry the reference or photo paths', async () => {
  const r = await call({ action: 'get_leaderboard', competitionId: C1 });
  const bet = r.body.find(x => x.id === T1)?.bets?.find(b => b.id === betId);
  assert.ok(bet);
  assert.equal(bet.bet_reference, undefined);
  assert.equal(bet.slip_paths, undefined);
});

test('deleting the team removes its slip photos', async () => {
  const r = await call({ action: 'delete_team', id: T1, adminToken: tokenFor('owner') });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(Object.keys(fake.DB.storage['bet-slips']).length, 0);
});
