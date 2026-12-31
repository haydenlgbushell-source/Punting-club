// netlify/functions/lib/wallet.js — the Apple Wallet bet card.
//
// One card per person per team. It always shows the team's bet for the
// current competition week and changes by itself:
//   • before the bet is in   whose turn it is, when betting closes, money left
//   • bet placed             what it pays and every leg (odds and result)
//   • result in              won / lost / refunded, with every leg's result
// With more than 3 legs the front shows 2 legs and points to the back, which
// lists every leg.
//
// Only two lock screen alerts a week: when a bet is placed and when the bet's
// result is known. That's done with one back field ("Latest") that carries
// Apple's changeMessage; every other field updates quietly.
//
// Setup (all optional until the Apple account exists; without them the
// feature hides itself and nothing else is affected):
//   WALLET_PASS_TYPE_ID   e.g. pass.app.puntingclub.bet
//   WALLET_TEAM_ID        Apple Developer team id (10 characters)
//   WALLET_SIGNER_KEY     the pass certificate's private key, PEM or base64 PEM
//   WALLET_SIGNER_KEY_PASSPHRASE  (only if the key has one)
//   WALLET_AUTH_SECRET    random string; signs download links and card tokens
//   WALLET_SIGNER_CERT / WALLET_WWDR_CERT  PEM or base64 PEM. These are public
//     certificates, so they can instead be committed as
//     netlify/functions/wallet-certs/signer.pem and wwdr.pem (keeps the env
//     vars under Netlify's 4 KB limit for functions).
'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { betStatus, betReturn } = require('../../../src/lib/betMath.js');
const { weekAt, nextCutoff, todayInTz, APP_TZ } = require('../../../src/lib/auTime.js');
const { weeklyBudget } = require('../../../src/lib/weeklyLimit.js');
const { jackpotFor, formatDollars } = require('../../../src/lib/jackpot.js');
const { firstName, ordinal } = require('../../../src/lib/bettingOrder.js');

const COLORS = { bg: 'rgb(27,67,50)', fg: 'rgb(255,255,255)', label: 'rgb(232,177,10)' };
const HELPLINE = '1800 858 858';

// ── Config ──────────────────────────────────────────────────────────────────

const pem = (v) => {
  if (!v) return null;
  const s = String(v).trim();
  if (s.includes('-----BEGIN')) return s.replace(/\\n/g, '\n');
  try { return Buffer.from(s, 'base64').toString('utf8'); } catch (_) { return null; }
};
const certFile = (name) => {
  for (const dir of [path.join(__dirname, '..', 'wallet-certs'), path.join(process.cwd(), 'netlify', 'functions', 'wallet-certs')]) {
    try { return fs.readFileSync(path.join(dir, name), 'utf8'); } catch (_) { /* try next */ }
  }
  return null;
};

function walletConfig() {
  const c = {
    passTypeId: process.env.WALLET_PASS_TYPE_ID || '',
    teamId: process.env.WALLET_TEAM_ID || '',
    signerKey: pem(process.env.WALLET_SIGNER_KEY),
    signerKeyPassphrase: process.env.WALLET_SIGNER_KEY_PASSPHRASE || undefined,
    signerCert: pem(process.env.WALLET_SIGNER_CERT) || certFile('signer.pem'),
    wwdr: pem(process.env.WALLET_WWDR_CERT) || certFile('wwdr.pem'),
    secret: process.env.WALLET_AUTH_SECRET || '',
    siteUrl: (process.env.WALLET_SITE_URL || process.env.URL || '').replace(/\/$/, ''),
  };
  c.ready = !!(c.passTypeId && c.teamId && c.signerKey && c.signerCert && c.wwdr && c.secret && /^https:\/\//.test(c.siteUrl));
  return c;
}
const walletReady = () => walletConfig().ready;

// ── Tokens ──────────────────────────────────────────────────────────────────

const hmac = (secret, text) => crypto.createHmac('sha256', secret).update(text).digest('base64url');

// The card's own token, sent back by Apple as "ApplePass <token>".
const passAuthToken = (secret, serial) => hmac(secret, `pass:${serial}`);

function checkPassAuth(secret, serial, header) {
  const m = /^ApplePass\s+(\S+)$/.exec(String(header || ''));
  if (!m || !secret || !serial) return false;
  const want = Buffer.from(passAuthToken(secret, serial));
  const got = Buffer.from(m[1]);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

// Short-lived download link so the browser can open the card without a login header.
function downloadToken(secret, serial, ttlMs = 10 * 60 * 1000, now = Date.now()) {
  const body = `${serial}.${now + ttlMs}`;
  return `${body}.${hmac(secret, `dl:${body}`)}`;
}
function readDownloadToken(secret, token, now = Date.now()) {
  const [serial, exp, sig] = String(token || '').split('.');
  if (!serial || !exp || !sig || !secret) return null;
  const want = Buffer.from(hmac(secret, `dl:${serial}.${exp}`));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  if (!(Number(exp) > now)) return null;
  return serial;
}

// ── Wording ─────────────────────────────────────────────────────────────────

const money = (cents) => {
  const d = (Number(cents) || 0) / 100;
  return `$${d.toLocaleString('en-AU', { minimumFractionDigits: d % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
};
const money2 = (cents) => `$${((Number(cents) || 0) / 100).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const odds = (v) => { const n = parseFloat(v); return Number.isFinite(n) && n > 0 ? `$${n.toFixed(2)}` : '–'; };
const clip = (s, n) => { const t = String(s || '').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };

const fmtCutoff = (d, tz = APP_TZ) => {
  if (!d) return '';
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-AU', {
    timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true,
  }).formatToParts(d).map(p => [p.type, p.value]));
  const mins = parts.minute === '00' ? '' : `:${parts.minute}`;
  return `${parts.weekday} ${parts.day} ${parts.month}, ${parts.hour}${mins}${String(parts.dayPeriod || '').toLowerCase().replace(/\./g, '')}`;
};

const legsOf = (bet) => (bet?.bet_legs || []).slice().sort((a, b) => (a.leg_number || 0) - (b.leg_number || 0));

const betKind = (bet) => {
  const n = legsOf(bet).length;
  return bet?.bet_type === 'single' || n === 1 ? 'Single' : `${n}-leg multi`;
};

// "3-leg multi · $50 at $32.13"
const betLine = (bet) => `${betKind(bet)} · ${money(bet.stake)}${bet.combined_odds ? ` at ${odds(bet.combined_odds)}` : ''}`;

// Short result for a leg on the front.
function legResult(leg, betSettled, tz = APP_TZ) {
  if (leg.status === 'won') return 'Won ✓';
  if (leg.status === 'lost') return 'Lost ✗';
  if (leg.status === 'void') return 'Void';
  if (leg.status === 'in_progress') return 'Live';
  if (betSettled) return '–';
  if (leg.start_time) {
    const [h, m] = leg.start_time.split(':').map(Number);
    const hr = ((h + 11) % 12) + 1;
    return `${hr}${m ? `:${String(m).padStart(2, '0')}` : ''}${h >= 12 ? 'pm' : 'am'}`;
  }
  return 'Pending';
}

// Text of the lock screen alert for a bet (also shown on the back as "Latest").
function alertText(bet, teamName, placedBy) {
  if (!bet) return 'No bet yet this season.';
  const legs = legsOf(bet);
  const status = betStatus(legs, bet.overall_status);
  const ret = betReturn(bet).returnCents;
  if (status === 'won') {
    const how = legs.length > 1 ? `All ${legs.length} legs got up` : `${clip(legs[0]?.selection, 40) || 'It'} got up`;
    return `Bet won! ${how}. ${teamName} collect ${money2(ret)}.`;
  }
  if (status === 'lost') {
    const up = legs.filter(l => l.status === 'won').length;
    const miss = legs.find(l => l.status === 'lost');
    const missText = miss ? ` ${clip(miss.selection, 40)} didn't get up.` : '';
    return legs.length > 1 ? `Bet lost. ${up} of ${legs.length} legs got up.${missText}` : `Bet lost.${missText}`;
  }
  if (status === 'void') return `Bet refunded. Every leg was void, ${money(bet.stake)} back.`;
  const who = placedBy ? ` by ${placedBy}` : '';
  return `Bet placed${who}: ${betLine(bet).replace(' · ', ', ')} to pay ${money2(bet.estimated_return)}.`;
}

// ── Card content ────────────────────────────────────────────────────────────
//
// ctx = {
//   team: { id, team_name, anyone_can_bet }, comp: { name, start_date, buy_in, ... },
//   teamCount, rank, totalWonCents,
//   weekBets: this week's bets (newest first, rejected removed, with bet_legs),
//   latestBet: the team's most recent bet of any week (for the "Latest" alert),
//   order: [{ user_id, name }] betting order, names: { user_id: 'Full Name' },
//   now: Date,
// }
function buildCardFields(ctx) {
  const { team, comp, now = new Date() } = ctx;
  const teamName = team?.team_name || 'Your team';
  const week = comp?.start_date ? weekAt(now.getTime(), comp.start_date) : null;
  const started = !!week && todayInTz(now) >= String(comp.start_date).slice(0, 10) && comp?.status !== 'completed';
  const bet = (ctx.weekBets || [])[0] || null;
  const nameOf = (uid) => (uid && ctx.names?.[uid]) || '';
  const placedBy = bet ? firstName(nameOf(bet.submitted_by)) : '';
  const rankText = ctx.rank ? ordinal(ctx.rank) : '–';
  const f = (key, label, value, extra = {}) => ({ key, label, value: String(value ?? ''), ...extra });

  const header = [];
  let primary;
  let secondary = [];
  let aux = [];

  if (bet) {
    const legs = legsOf(bet);
    const status = betStatus(legs, bet.overall_status);
    const settled = ['won', 'lost', 'void'].includes(status);
    header.push(settled
      ? f('week', `Week ${week}`, `Ladder ${rankText}`)
      : f('week', `Week ${week} · placed by`, placedBy || teamName));
    const ret = betReturn(bet).returnCents;
    const value = status === 'won' ? `Won ${money2(ret)}`
      : status === 'lost' ? 'Bet lost'
      : status === 'void' ? `Refunded ${money(bet.stake)}`
      : `Pays ${money2(bet.estimated_return)}`;
    primary = f('main', betLine(bet), value);

    const legRow = (leg, i) => [
      f(`leg${i}`, clip(`Leg ${i} · ${leg.event || ''}`, 26), clip(leg.selection, 22)),
      f(`leg${i}odds`, 'Odds', odds(leg.odds), { textAlignment: 'PKTextAlignmentCenter' }),
      f(`leg${i}res`, 'Result', legResult(leg, settled), { textAlignment: 'PKTextAlignmentRight' }),
    ];
    const rows = legs.length > 3
      ? [legRow(legs[0], 1), legRow(legs[1], 2), [f('more', `+${legs.length - 2} more legs`, 'Tap ··· to see them all')]]
      : legs.map((l, i) => legRow(l, i + 1));
    secondary = rows[0] || [];
    aux = [...(rows[1] || []).map(x => ({ ...x, row: 0 })), ...(rows[2] || []).map(x => ({ ...x, row: 1 }))];
  } else if (started) {
    header.push(f('week', `Week ${week}`, `Ladder ${rankText}`));
    primary = f('main', 'Bet due', fmtCutoff(nextCutoff(now)));
    const n = (ctx.order || []).length;
    const up = team?.anyone_can_bet ? 'Anyone' : n ? clip(ctx.order[(week - 1) % n]?.name, 20) : 'Not set';
    secondary = [f('team', 'Team', clip(teamName, 22)), f('up', 'Up to bet', up, { textAlignment: 'PKTextAlignmentRight' })];
    const budget = weeklyBudget(comp, (ctx.weekBets || []).map(b => ({ stakeCents: b.stake, submittedAt: b.submitted_at })), now.getTime());
    const jp = jackpotFor({ ...comp, team_count: ctx.teamCount });
    aux = [
      f('left', 'To spend', money(budget?.leftCents ?? 5000)),
      f('pot', 'Pot', jp ? formatDollars(jp.total) : '–', { textAlignment: 'PKTextAlignmentCenter' }),
      f('won', 'Total won', money(ctx.totalWonCents || 0), { textAlignment: 'PKTextAlignmentRight' }),
    ];
  } else if (comp?.status === 'completed') {
    header.push(f('week', 'Season', 'Finished'));
    primary = f('main', comp?.name ? clip(comp.name, 30) : 'Final ladder', `Finished ${rankText}`);
    secondary = [f('team', 'Team', clip(teamName, 22)), f('won', 'Total won', money2(ctx.totalWonCents || 0), { textAlignment: 'PKTextAlignmentRight' })];
  } else {
    header.push(f('week', 'Season', comp?.start_date ? 'Not started' : 'Date to come'));
    primary = f('main', comp?.name ? clip(comp.name, 30) : 'Punting Club', clip(teamName, 24));
    secondary = [f('team', 'Team', clip(teamName, 22))];
  }

  // Back of the card: every leg of every bet this week, then the comp.
  const back = [f('latest', 'Latest', alertText(ctx.latestBet, teamName, firstName(nameOf(ctx.latestBet?.submitted_by))), { changeMessage: '%@' })];
  (ctx.weekBets || []).forEach((b, bi) => {
    const tag = (ctx.weekBets.length > 1) ? `Bet ${bi + 1} · ` : '';
    const by = firstName(nameOf(b.submitted_by));
    back.push(f(`b${bi}`, `${tag}This week's bet`, `Week ${week}${by ? ` · placed by ${by}` : ''}\n${betLine(b).replace(' · ', ', ')}, pays ${money2(b.estimated_return)}`));
    legsOf(b).forEach((l, li) => {
      const when = [l.event_date, l.start_time].filter(Boolean).join(' ');
      const res = { won: 'Won', lost: 'Lost', void: 'Void', in_progress: 'Live' }[l.status] || 'Pending';
      back.push(f(`b${bi}l${li}`, `Leg ${li + 1} · ${clip(l.event, 40)}${when ? ` · ${when}` : ''}`, `${clip(l.selection, 60)} @ ${odds(l.odds)} · ${res}`));
    });
  });
  if (comp?.name) back.push(f('comp', 'Competition', `${comp.name}${ctx.teamCount ? ` · ${ctx.teamCount} teams` : ''}\nLadder ${rankText} · ${money2(ctx.totalWonCents || 0)} won`));
  if (ctx.siteUrl) back.push(f('open', 'Punting Club', 'Open Punting Club', { attributedValue: `<a href="${ctx.siteUrl}/?nav=team">Open Punting Club</a>` }));
  back.push(f('help', 'Play responsibly', `Punting Club only tracks your team's bets. Gambling Help Online: ${HELPLINE}`));

  return { headerFields: header, primaryFields: [primary], secondaryFields: secondary, auxiliaryFields: aux, backFields: back };
}

// The pass.json for a card. Same input → same output, so a hash of it tells
// us whether anything on the card changed.
function buildPassJson(ctx, cfg, serial) {
  return {
    formatVersion: 1,
    passTypeIdentifier: cfg.passTypeId,
    teamIdentifier: cfg.teamId,
    serialNumber: serial,
    authenticationToken: passAuthToken(cfg.secret, serial),
    webServiceURL: `${cfg.siteUrl}/wallet`,
    organizationName: 'Punting Club',
    description: `Punting Club bet card for ${ctx.team?.team_name || 'your team'}`,
    backgroundColor: COLORS.bg,
    foregroundColor: COLORS.fg,
    labelColor: COLORS.label,
    sharingProhibited: true,
    eventTicket: buildCardFields({ ...ctx, siteUrl: cfg.siteUrl }),
  };
}

const contentHash = (passJson) => crypto.createHash('sha256').update(JSON.stringify(passJson)).digest('hex');

// ── Data ────────────────────────────────────────────────────────────────────

// Everything needed to draw the cards for one competition, loaded once.
async function loadCompetition(supabase, compId, now = new Date()) {
  const [{ data: comp }, { data: teams }] = await Promise.all([
    supabase.from('competitions').select('*').eq('id', compId).maybeSingle(),
    supabase.from('teams')
      .select('id, team_name, status, anyone_can_bet, team_members(user_id, role, betting_order, users(first_name, last_name)), bets(id, team_id, bet_type, stake, combined_odds, estimated_return, overall_status, submitted_at, submitted_by, bet_legs(*))')
      .eq('competition_id', compId),
  ]);
  const live = (teams || []).filter(t => t.status !== 'suspended');
  const totals = live.map(t => ({
    id: t.id,
    won: (t.bets || []).filter(b => b.overall_status !== 'rejected').reduce((s, b) => s + (betReturn(b).returnCents || 0), 0),
  })).sort((a, b) => b.won - a.won);
  const rankOf = new Map(totals.map((t, i) => [t.id, { rank: i + 1, won: t.won }]));
  const week = comp?.start_date ? weekAt(now.getTime(), comp.start_date) : null;

  const ctxFor = (teamId) => {
    const team = live.find(t => t.id === teamId) || (teams || []).find(t => t.id === teamId);
    if (!team) return null;
    const names = {};
    for (const m of team.team_members || []) {
      if (m.user_id && m.users) names[m.user_id] = `${m.users.first_name || ''} ${m.users.last_name || ''}`.trim();
    }
    const order = (team.team_members || [])
      .filter(m => m.user_id && m.role !== 'pending')
      .sort((a, b) => (a.betting_order ?? 1e9) - (b.betting_order ?? 1e9))
      .map(m => ({ user_id: m.user_id, name: names[m.user_id] || 'Member' }));
    const bets = (team.bets || []).filter(b => b.overall_status !== 'rejected')
      .sort((a, b) => String(b.submitted_at || '').localeCompare(String(a.submitted_at || '')));
    const weekBets = week ? bets.filter(b => b.submitted_at && weekAt(new Date(b.submitted_at).getTime(), comp.start_date) === week) : [];
    const r = rankOf.get(team.id) || {};
    return {
      team, comp, teamCount: live.length, rank: r.rank, totalWonCents: r.won || 0,
      weekBets, latestBet: bets[0] || null, order, names, now,
    };
  };
  return { comp, ctxFor };
}

module.exports = {
  walletConfig, walletReady, passAuthToken, checkPassAuth, downloadToken, readDownloadToken,
  buildCardFields, buildPassJson, contentHash, alertText, loadCompetition, fmtCutoff,
};
