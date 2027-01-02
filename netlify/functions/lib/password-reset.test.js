// Password reset by email. Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

process.env.SUPABASE_URL = 'http://fake';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'x';
process.env.URL = 'https://club.example';
const fake = require('./fake-supabase.test-helper.js');
const supaPath = require.resolve('@supabase/supabase-js', { paths: [path.join(__dirname, '..')] });
require.cache[supaPath] = { id: supaPath, filename: supaPath, loaded: true, exports: fake };
const { handler } = require('../auth.js');
const { buildResetEmail, maskPhone, resetLink } = require('./resetEmail.js');

const ANN = 'a0000000-0000-4000-8000-000000000001';
const BOB = 'a0000000-0000-4000-8000-000000000002';
const OFF = 'a0000000-0000-4000-8000-000000000003';
Object.assign(fake.DB.tables, {
  users: [
    { id: ANN, first_name: 'Ann', phone: '0412345678', email: 'family@example.com', active: true },
    // Bob shares Ann's inbox: each reset still goes to the right account.
    { id: BOB, first_name: 'Bob', phone: '0422222222', email: 'family@example.com', active: true },
    { id: OFF, first_name: 'Off', phone: '0433333333', email: 'off@example.com', active: false },
  ],
  team_members: [], teams: [],
});
fake.DB.authUsers = {
  [ANN]: { email: '0412345678@puntingclub.app', password: 'oldpassword' },
  [BOB]: { email: '0422222222@puntingclub.app', password: 'bobpassword' },
  [OFF]: { email: '0433333333@puntingclub.app', password: 'offpassword' },
};

const sent = [];
global.fetch = async (url, opts) => { sent.push({ url, body: JSON.parse(opts.body) }); return { ok: true, text: async () => '' }; };

let ip = 0;
const call = async (body) => {
  // A new IP per call so the rate limiter doesn't get in the way of the tests.
  const res = await handler({ httpMethod: 'POST', headers: { 'x-forwarded-for': `10.0.0.${++ip}` }, body: JSON.stringify(body) });
  return { status: res.statusCode, body: JSON.parse(res.body) };
};
const tokenFrom = (mail) => new URL(mail.body.text.match(/https:\/\/\S+/)[0]).searchParams.get('reset');

test('without email set up, it still says to ask the club admin', async () => {
  delete process.env.RESEND_API_KEY; delete process.env.RESET_EMAIL_FROM;
  const r = await call({ action: 'reset_password', phone: '0412 345 678' });
  assert.equal(r.status, 200);
  assert.equal(r.body.mode, 'admin');
  assert.equal(sent.length, 0);
});

test('emails a one-time link to the real address, and the link sets a new password once', async () => {
  process.env.RESEND_API_KEY = 're_test'; process.env.RESET_EMAIL_FROM = 'Punting Club <no-reply@club.example>';
  const r = await call({ action: 'reset_password', phone: '0412 345 678' });
  assert.equal(r.status, 200);
  assert.equal(r.body.mode, 'email');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, 'https://api.resend.com/emails');
  assert.deepEqual(sent[0].body.to, ['family@example.com']);
  assert.match(sent[0].body.text, /Hi Ann/);
  assert.match(sent[0].body.text, /0412 \*\*\* 678/);
  assert.doesNotMatch(sent[0].body.text, /0412345678/);
  const token = tokenFrom(sent[0]);
  assert.ok(token);

  assert.equal((await call({ action: 'complete_reset', token, newPassword: 'short' })).status, 400);
  const done = await call({ action: 'complete_reset', token, newPassword: 'brandnewpass' });
  assert.equal(done.status, 200);
  assert.equal(done.body.phone, '0412345678');
  assert.equal(fake.DB.authUsers[ANN].password, 'brandnewpass');
  assert.equal(fake.DB.authUsers[BOB].password, 'bobpassword', 'Bob untouched');

  const again = await call({ action: 'complete_reset', token, newPassword: 'anotherpass1' });
  assert.equal(again.status, 400, 'a link works only once');
  assert.equal(fake.DB.authUsers[ANN].password, 'brandnewpass');

  const login = await call({ action: 'login', phone: '0412345678', password: 'brandnewpass' });
  assert.equal(login.status, 200);
});

test('a shared inbox gets a link for the right person', async () => {
  sent.length = 0;
  await call({ action: 'reset_password', phone: '0422222222' });
  assert.equal(sent.length, 1);
  assert.match(sent[0].body.text, /Hi Bob/);
  const done = await call({ action: 'complete_reset', token: tokenFrom(sent[0]), newPassword: 'bobsnewpass' });
  assert.equal(done.body.phone, '0422222222');
  assert.equal(fake.DB.authUsers[BOB].password, 'bobsnewpass');
  assert.equal(fake.DB.authUsers[ANN].password, 'brandnewpass');
});

test('same reply for unknown numbers and switched-off accounts, and nothing is sent', async () => {
  sent.length = 0;
  const known = await call({ action: 'reset_password', phone: '0412345678' });
  sent.length = 0;
  const unknown = await call({ action: 'reset_password', phone: '0499999999' });
  const off = await call({ action: 'reset_password', phone: '0433333333' });
  const junk = await call({ action: 'reset_password', phone: '12' });
  assert.equal(sent.length, 0);
  for (const r of [unknown, off, junk]) { assert.equal(r.status, 200); assert.deepEqual(r.body, known.body); }
});

test('bad or made-up tokens are refused', async () => {
  assert.equal((await call({ action: 'complete_reset', token: 'rec_nope', newPassword: 'whatever123' })).status, 400);
  assert.equal((await call({ action: 'complete_reset', newPassword: 'whatever123' })).status, 400);
});

test('email text: masked number, escaped name, link on the site', () => {
  assert.equal(maskPhone('0412345678'), '0412 *** 678');
  assert.equal(resetLink('abc', { URL: 'https://x.example/' }), 'https://x.example/?reset=abc');
  assert.equal(resetLink('abc', { URL: 'https://x.example', PUBLIC_SITE_URL: 'https://club.au' }), 'https://club.au/?reset=abc');
  const m = buildResetEmail({ firstName: '<b>Ann</b>', phone: '0412345678', link: 'https://x/?reset=1' });
  assert.ok(!m.html.includes('<b>Ann</b>'));
  assert.ok(m.html.includes('&lt;b&gt;Ann&lt;/b&gt;'));
});
