// Tests for the Apple Wallet bet card. Run: npm test
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const W = require('./wallet');

const cfg = { passTypeId: 'pass.test.bet', teamId: 'ABCDE12345', secret: 's3cret', siteUrl: 'https://example.app' };
// Sat 9 Jan 2027, 2:31pm Sydney. Competition started Wed 23 Dec 2026 → week 4 (cutoffs 23 Dec, 30 Dec, 6 Jan).
const NOW = new Date('2027-01-09T03:31:00Z');
const comp = { name: 'Steyne Hotel Punting', start_date: '2026-12-23', buy_in: '50', status: 'active' };
const names = { u1: 'Hayden Bushell', u2: 'Jamie Crowe' };
const order = [{ user_id: 'u1', name: 'Hayden Bushell' }, { user_id: 'u2', name: 'Jamie Crowe' }];
const leg = (n, selection, odds, status = 'pending', extra = {}) => ({ leg_number: n, event: `Randwick R${n + 3}`, selection, odds, status, start_time: '14:55', ...extra });
const bet = (legs, extra = {}) => ({
  id: 'b1', team_id: 't1', bet_type: 'multi', stake: 5000, combined_odds: 32.13, estimated_return: 160650,
  overall_status: 'pending', submitted_at: '2027-01-07T01:00:00Z', submitted_by: 'u2', bet_legs: legs, ...extra,
});
const ctx = (over = {}) => ({
  team: { id: 't1', team_name: 'Genghis khan', anyone_can_bet: false }, comp, teamCount: 28, rank: 1, totalWonCents: 38750,
  weekBets: [], latestBet: null, order, names, now: NOW, ...over,
});
const keys = (fields) => fields.map(f => f.key);
const val = (fields, key) => fields.find(f => f.key === key)?.value;

test('before the bet is in: whose turn, when it closes, money left and pot', () => {
  const c = W.buildCardFields(ctx());
  assert.equal(c.primaryFields[0].label, 'Bet due');
  assert.equal(c.primaryFields[0].value, 'Wed 13 Jan, 12pm');
  assert.equal(val(c.secondaryFields, 'up'), 'Jamie Crowe'); // week 4 → order[(4-1) % 2]
  assert.equal(val(c.auxiliaryFields, 'left'), '$50');
  assert.equal(val(c.auxiliaryFields, 'pot'), '$1,400');
  assert.equal(val(c.headerFields, 'week'), 'Ladder 1st');
});

test('anyone-can-bet teams show "Anyone" as up to bet', () => {
  const c = W.buildCardFields(ctx({ team: { id: 't1', team_name: 'Genghis khan', anyone_can_bet: true } }));
  assert.equal(val(c.secondaryFields, 'up'), 'Anyone');
});

test('bet placed: pays, placed by, and one row per leg', () => {
  const b = bet([leg(1, '#6 Firebird', 3.4, 'won'), leg(2, '#2 Tidal Run', 2.1), leg(3, '#9 Seaspray', 4.5)]);
  const c = W.buildCardFields(ctx({ weekBets: [b], latestBet: b }));
  assert.equal(c.primaryFields[0].label, '3-leg multi · $50 at $32.13');
  assert.equal(c.primaryFields[0].value, 'Pays $1,606.50');
  assert.equal(val(c.headerFields, 'week'), 'Jamie');
  assert.deepEqual(keys(c.secondaryFields), ['leg1', 'leg1odds', 'leg1res']);
  assert.equal(val(c.secondaryFields, 'leg1res'), 'Won ✓');
  assert.deepEqual(c.auxiliaryFields.map(f => f.row), [0, 0, 0, 1, 1, 1]);
  assert.equal(val(c.auxiliaryFields, 'leg2res'), '2:55pm');
  assert.equal(val(c.auxiliaryFields, 'leg3odds'), '$4.50');
});

test('more than 3 legs: 2 on the front, the third line points to the back', () => {
  const legs = [1, 2, 3, 4, 5].map(n => leg(n, `Horse ${n}`, 2));
  const b = bet(legs);
  const c = W.buildCardFields(ctx({ weekBets: [b], latestBet: b }));
  const more = c.auxiliaryFields.find(f => f.key === 'more');
  assert.equal(more.label, '+3 more legs');
  assert.equal(more.row, 1);
  // The back lists every leg.
  assert.equal(c.backFields.filter(f => /^b0l\d$/.test(f.key)).length, 5);
});

test('result in: won amount and every leg ticked', () => {
  const b = bet([leg(1, 'A', 3.4, 'won'), leg(2, 'B', 2.1, 'won'), leg(3, 'C', 4.5, 'won')], { overall_status: 'won' });
  const c = W.buildCardFields(ctx({ weekBets: [b], latestBet: b }));
  assert.equal(c.primaryFields[0].value, 'Won $1,606.50');
  assert.equal(val(c.headerFields, 'week'), 'Ladder 1st');
});

test('only the "Latest" back field triggers a lock screen alert', () => {
  const b = bet([leg(1, 'A', 3.4)]);
  const c = W.buildCardFields(ctx({ weekBets: [b], latestBet: b }));
  const all = [...c.headerFields, ...c.primaryFields, ...c.secondaryFields, ...c.auxiliaryFields, ...c.backFields];
  assert.deepEqual(all.filter(f => f.changeMessage).map(f => f.key), ['latest']);
});

test('alert text: placed, won, lost, refunded', () => {
  const legs3 = (s) => [leg(1, '#6 Firebird', 3.4, s[0]), leg(2, '#2 Tidal Run', 2.1, s[1]), leg(3, '#9 Seaspray', 4.5, s[2])];
  assert.equal(W.alertText(bet(legs3(['pending', 'pending', 'pending'])), 'Genghis khan', 'Jamie'),
    'Bet placed by Jamie: 3-leg multi, $50 at $32.13 to pay $1,606.50.');
  assert.equal(W.alertText(bet(legs3(['won', 'won', 'won'])), 'Genghis khan', 'Jamie'),
    'Bet won! All 3 legs got up. Genghis khan collect $1,606.50.');
  assert.equal(W.alertText(bet(legs3(['won', 'won', 'lost'])), 'Genghis khan', 'Jamie'),
    "Bet lost. 2 of 3 legs got up. #9 Seaspray didn't get up.");
  assert.equal(W.alertText(bet(legs3(['void', 'void', 'void'])), 'Genghis khan', 'Jamie'),
    'Bet refunded. Every leg was void, $50 back.');
  assert.equal(W.alertText(null, 'Genghis khan'), 'No bet yet this season.');
});

test('the alert text only changes when a bet is placed or settles, not as legs tick off', () => {
  const a = W.alertText(bet([leg(1, 'A', 2), leg(2, 'B', 2)]), 'T', 'J');
  const b = W.alertText(bet([leg(1, 'A', 2, 'won'), leg(2, 'B', 2)]), 'T', 'J');
  assert.equal(a, b);
});

test('content hash is stable and changes with the card', () => {
  const j1 = W.buildPassJson(ctx(), cfg, '11111111-1111-1111-1111-111111111111');
  const j2 = W.buildPassJson(ctx(), cfg, '11111111-1111-1111-1111-111111111111');
  assert.equal(W.contentHash(j1), W.contentHash(j2));
  const b = bet([leg(1, 'A', 3.4)]);
  const j3 = W.buildPassJson(ctx({ weekBets: [b], latestBet: b }), cfg, '11111111-1111-1111-1111-111111111111');
  assert.notEqual(W.contentHash(j1), W.contentHash(j3));
  assert.equal(j1.webServiceURL, 'https://example.app/wallet');
  assert.ok(j1.authenticationToken.length >= 16);
});

test('card token and download link checks', () => {
  const serial = '22222222-2222-2222-2222-222222222222';
  const tok = W.passAuthToken('s3cret', serial);
  assert.ok(W.checkPassAuth('s3cret', serial, `ApplePass ${tok}`));
  assert.ok(!W.checkPassAuth('s3cret', serial, `ApplePass ${tok}x`));
  assert.ok(!W.checkPassAuth('other', serial, `ApplePass ${tok}`));
  const link = W.downloadToken('s3cret', serial, 60_000, 1000);
  assert.equal(W.readDownloadToken('s3cret', link, 2000), serial);
  assert.equal(W.readDownloadToken('s3cret', link, 70_000), null); // expired
  assert.equal(W.readDownloadToken('s3cret', link.replace(/.$/, c => (c === 'A' ? 'B' : 'A')), 2000), null);
});

test('signs a real .pkpass with a test certificate', (t) => {
  let dir;
  try {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wallet-'));
    const ossl = (...a) => execFileSync('openssl', a, { cwd: dir, stdio: 'pipe' });
    ossl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'ca.key', '-out', 'ca.pem', '-days', '2', '-subj', '/CN=Test WWDR');
    ossl('req', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'signer.key', '-out', 'signer.csr', '-subj', '/CN=Pass Type ID: pass.test.bet');
    ossl('x509', '-req', '-in', 'signer.csr', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-CAcreateserial', '-out', 'signer.pem', '-days', '2');
  } catch (e) {
    t.skip(`openssl not available: ${e.message}`);
    return;
  }
  const { signPass } = require('./wallet-service');
  const full = {
    ...cfg,
    wwdr: fs.readFileSync(path.join(dir, 'ca.pem'), 'utf8'),
    signerCert: fs.readFileSync(path.join(dir, 'signer.pem'), 'utf8'),
    signerKey: fs.readFileSync(path.join(dir, 'signer.key'), 'utf8'),
  };
  const b = bet([leg(1, 'A', 3.4, 'won'), leg(2, 'B', 2.1), leg(3, 'C', 4.5), leg(4, 'D', 1.5)]);
  const buf = signPass(W.buildPassJson(ctx({ weekBets: [b], latestBet: b }), full, '33333333-3333-3333-3333-333333333333'), full);
  assert.equal(buf.slice(0, 2).toString(), 'PK'); // a zip
  const text = buf.toString('latin1');
  for (const name of ['pass.json', 'manifest.json', 'signature', 'icon.png', 'logo.png', 'thumbnail.png']) {
    assert.ok(text.includes(name), `missing ${name}`);
  }
});
