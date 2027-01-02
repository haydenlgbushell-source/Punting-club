// "Still to bet this week" and the cutoff reminders. Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createHmac } = require('node:crypto');
const webpush = require('web-push');

process.env.SUPABASE_URL = 'http://fake';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'x';
process.env.ADMIN_JWT_SECRET = 'secret';
process.env.VAPID_PUBLIC_KEY = 'test-public';
process.env.VAPID_PRIVATE_KEY = 'test-private';
webpush.setVapidDetails = () => {};
const pushed = [];
webpush.sendNotification = async (sub, body) => { pushed.push({ endpoint: sub.endpoint, ...JSON.parse(body) }); };

const fake = require('./fake-supabase.test-helper.js');
const supaPath = require.resolve('@supabase/supabase-js', { paths: [path.join(__dirname, '..')] });
require.cache[supaPath] = { id: supaPath, filename: supaPath, loaded: true, exports: fake };
const { handler } = require('../data.js');
const { loadBetBoard, sendBetReminders } = require('./betBoard');
const { betWeek, reminderSlot, rotation } = require('../../../src/lib/betBoard.js');
const { todayInTz } = require('../../../src/lib/auTime.js');

const id = (p, n) => `${p}0000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const C1 = id('c', 1), C_FUTURE = id('c', 2), C_DONE = id('c', 3);
const ANN = id('a', 1), BOB = id('a', 2), CAT = id('a', 3), DAN = id('a', 4), EVE = id('a', 5), FAY = id('a', 6);
const T_IN = id('b', 1), T_OUT = id('b', 2), T_REJ = id('b', 3), T_ANY = id('b', 4), T_SUSP = id('b', 5), T_FUT = id('b', 6);

// A competition that started 15 days ago (Sydney), so it's in week 3 or so.
const daysAgo = (n) => todayInTz(new Date(Date.now() - n * 86400000));
const comp = { id: C1, name: 'Open', status: 'active', start_date: daysAgo(15), weeks: 32 };
const win = betWeek(comp);
const inWeek = new Date(win.startMs + 60_000).toISOString();
const lastWeek = new Date(win.startMs - 60_000).toISOString();

const t = fake.DB.tables;
Object.assign(t, {
  competitions: [
    comp,
    { id: C_FUTURE, name: 'Next season', status: 'active', start_date: daysAgo(-30), weeks: 32 },
    { id: C_DONE, name: 'Old', status: 'completed', start_date: daysAgo(400), weeks: 10 },
  ],
  users: [ANN, BOB, CAT, DAN, EVE, FAY].map((u, i) => ({ id: u, first_name: ['Ann', 'Bob', 'Cat', 'Dan', 'Eve', 'Fay'][i], last_name: 'Smith', phone: `040000000${i}` })),
  teams: [
    { id: T_IN, competition_id: C1, team_name: 'Alpha', captain_id: ANN, status: 'verified' },
    { id: T_OUT, competition_id: C1, team_name: 'Bravo', captain_id: BOB, status: 'verified' },
    { id: T_REJ, competition_id: C1, team_name: 'Charlie', captain_id: DAN, status: 'verified' },
    { id: T_ANY, competition_id: C1, team_name: 'Delta', captain_id: EVE, status: 'verified', anyone_can_bet: true },
    { id: T_SUSP, competition_id: C1, team_name: 'Echo', captain_id: FAY, status: 'suspended' },
    { id: T_FUT, competition_id: C_FUTURE, team_name: 'Future', captain_id: FAY, status: 'verified' },
  ],
  team_members: [
    { team_id: T_IN, user_id: ANN, role: 'captain', can_bet: true, betting_order: 1 },
    // Bravo: Bob is captain; Cat is second in the order. Week N's bettor = order[(N-1) % 2].
    { team_id: T_OUT, user_id: BOB, role: 'captain', can_bet: true, betting_order: 1 },
    { team_id: T_OUT, user_id: CAT, role: 'member', can_bet: true, betting_order: 2 },
    { team_id: T_OUT, user_id: FAY, role: 'pending', can_bet: true, betting_order: 3 },
    { team_id: T_REJ, user_id: DAN, role: 'captain', can_bet: true, betting_order: 1 },
    { team_id: T_ANY, user_id: EVE, role: 'captain', can_bet: true, betting_order: 1 },
    { team_id: T_ANY, user_id: CAT, role: 'member', can_bet: true, betting_order: 2 },
    { team_id: T_SUSP, user_id: FAY, role: 'captain', can_bet: true },
  ],
  bets: [
    { id: id('e', 1), team_id: T_IN, stake: 5000, overall_status: 'pending', submitted_by: ANN, submitted_at: inWeek },
    { id: id('e', 2), team_id: T_OUT, stake: 5000, overall_status: 'lost', submitted_by: BOB, submitted_at: lastWeek },
    { id: id('e', 3), team_id: T_REJ, stake: 5000, overall_status: 'rejected', submitted_by: DAN, submitted_at: inWeek },
  ],
  push_subscriptions: [ANN, BOB, CAT, DAN, EVE, FAY].map((u, i) => ({ id: id('f', i), user_id: u, endpoint: `https://push/${u}`, p256dh: 'k', auth: 'a' })),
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
const bravoBettor = ((win.week - 1) % 2 === 0) ? BOB : CAT;

test('only open competitions, and no suspended teams', async () => {
  const board = await loadBetBoard(fake.createClient());
  assert.deepEqual(board.map(c => c.competition.id), [C1]);
  assert.deepEqual(board[0].teams.map(x => x.team_name).sort(), ['Alpha', 'Bravo', 'Charlie', 'Delta']);
  assert.equal(board[0].competition.week, win.week);
});

test('a team is in only with a bet this week that wasn’t rejected', async () => {
  const [{ teams }] = await loadBetBoard(fake.createClient());
  const by = Object.fromEntries(teams.map(x => [x.team_name, x]));
  assert.equal(by.Alpha.betIn, true);
  assert.equal(by.Alpha.bet.by, 'Ann Smith');
  assert.equal(by.Bravo.betIn, false, 'last week’s bet doesn’t count');
  assert.equal(by.Charlie.betIn, false, 'a rejected bet doesn’t count');
  assert.equal(by.Delta.betIn, false);
  // Teams still to bet come first.
  assert.equal(teams[teams.length - 1].team_name, 'Alpha');
});

test('whose turn follows the betting order and skips pending members', async () => {
  const [{ teams }] = await loadBetBoard(fake.createClient());
  const bravo = teams.find(x => x.team_name === 'Bravo');
  assert.equal(bravo.bettor.user_id, bravoBettor);
  assert.deepEqual(bravo.bettors.map(b => b.user_id), [BOB, CAT]);
  assert.equal(teams.find(x => x.team_name === 'Delta').bettor, null, 'anyone-can-bet teams have no single bettor');
  assert.deepEqual(rotation([{ user_id: 'x', role: 'view-only' }, { user_id: 'y', role: 'member', can_bet: false }]), []);
});

test('Tuesday night reminder goes to whoever’s turn it is', async () => {
  pushed.length = 0;
  const r = await sendBetReminders(fake.createClient(), { slot: 'evening' });
  assert.equal(r.teams, 3);
  const to = (u) => pushed.filter(p => p.endpoint === `https://push/${u}`);
  assert.equal(to(ANN).length, 0, 'teams already in get nothing');
  assert.equal(to(FAY).length, 0, 'pending and suspended get nothing');
  assert.match(to(bravoBettor)[0].title, /Your turn to bet for Bravo/);
  assert.match(to(DAN)[0].title, /Your turn to bet for Charlie/);
  // Delta lets anyone bet: both Eve and Cat are told.
  assert.ok(to(EVE).some(p => /Delta hasn’t bet yet/.test(p.title)));
  assert.ok(to(CAT).some(p => /Delta hasn’t bet yet/.test(p.title)));
  if (bravoBettor === CAT) assert.equal(to(BOB).length, 0, 'the captain isn’t told on Tuesday');
});

test('Wednesday morning reminder also tells the captain', async () => {
  pushed.length = 0;
  await sendBetReminders(fake.createClient(), { slot: 'morning' });
  const to = (u) => pushed.filter(p => p.endpoint === `https://push/${u}`);
  assert.match(to(bravoBettor)[0].title, /3 hours left to bet for Bravo/);
  assert.match(to(bravoBettor)[0].body, /today at 12 pm/);
  if (bravoBettor === CAT) assert.match(to(BOB)[0].body, /It’s Cat’s turn/);
  assert.equal(pushed.filter(p => /Bravo/.test(p.title)).length, bravoBettor === BOB ? 1 : 2);
});

test('the reminder hour follows the Sydney clock through daylight saving', () => {
  // January (AEDT, UTC+11)
  assert.equal(reminderSlot(new Date('2027-01-05T08:00:00Z')), 'evening');
  assert.equal(reminderSlot(new Date('2027-01-05T09:00:00Z')), null);
  assert.equal(reminderSlot(new Date('2027-01-05T22:00:00Z')), 'morning');
  assert.equal(reminderSlot(new Date('2027-01-05T23:00:00Z')), null);
  // July (AEST, UTC+10)
  assert.equal(reminderSlot(new Date('2027-07-06T08:00:00Z')), null);
  assert.equal(reminderSlot(new Date('2027-07-06T09:00:00Z')), 'evening');
  assert.equal(reminderSlot(new Date('2027-07-06T22:00:00Z')), null);
  assert.equal(reminderSlot(new Date('2027-07-06T23:00:00Z')), 'morning');
});

test('admin list: pub admin sees it without phone numbers', async () => {
  const owner = await call({ action: 'get_bet_board', adminToken: tokenFor('owner') });
  assert.equal(owner.status, 200);
  assert.ok(owner.body[0].teams.find(x => x.team_name === 'Bravo').captain.phone);
  const pub = await call({ action: 'get_bet_board', adminToken: tokenFor('pub_admin') });
  assert.equal(pub.status, 200);
  assert.equal(pub.body[0].teams.find(x => x.team_name === 'Bravo').captain.phone, undefined);
  assert.equal((await call({ action: 'get_bet_board' })).status, 401);
});

test('Remind button: one team only, logged, and not for pub admins', async () => {
  pushed.length = 0;
  const r = await call({ action: 'send_bet_reminders', teamId: T_REJ, adminToken: tokenFor('campaign') });
  assert.equal(r.status, 200);
  assert.equal(r.body.teams, 1);
  assert.ok(pushed.every(p => /Charlie/.test(p.title)));
  assert.ok(t.audit_log.some(e => e.action === 'Bet Reminder Sent'));
  assert.equal((await call({ action: 'send_bet_reminders', adminToken: tokenFor('pub_admin') })).status, 403);
  assert.equal((await call({ action: 'send_bet_reminders', teamId: 'nope', adminToken: tokenFor('owner') })).status, 400);
});
