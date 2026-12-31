// netlify/functions/lib/wallet-service.js — signs Wallet cards and keeps them up to date.
//
//   cardFor(supabase, serial)     the signed .pkpass for one card (or null)
//   refreshCards(supabase, opts)  re-draw cards for some teams/competitions and
//                                 tell Apple about the ones that changed
//
// Every function here quietly does nothing when Wallet isn't set up yet (see
// lib/wallet.js for the env vars), so bets and results are never blocked.
'use strict';

const http2 = require('http2');
const { PKPass } = require('passkit-generator');
const images = require('./wallet-images');
const { walletConfig, buildPassJson, contentHash, loadCompetition } = require('./wallet');

function signPass(passJson, cfg) {
  const pass = new PKPass(
    { ...images, 'pass.json': Buffer.from(JSON.stringify(passJson)) },
    { wwdr: cfg.wwdr, signerCert: cfg.signerCert, signerKey: cfg.signerKey, signerKeyPassphrase: cfg.signerKeyPassphrase },
  );
  return pass.getAsBuffer();
}

// Draw one card. Returns { buffer, updatedAt } or null if it doesn't exist.
async function cardFor(supabase, serial, { log = console.log } = {}) {
  const cfg = walletConfig();
  if (!cfg.ready) return null;
  const { data: row } = await supabase.from('wallet_passes')
    .select('serial_number, team_id, content_hash, updated_at, teams(competition_id)')
    .eq('serial_number', serial).maybeSingle();
  if (!row?.teams?.competition_id) return null;
  const { ctxFor } = await loadCompetition(supabase, row.teams.competition_id);
  const ctx = ctxFor(row.team_id);
  if (!ctx) return null;
  const json = buildPassJson(ctx, cfg, serial);
  const hash = contentHash(json);
  let updatedAt = row.updated_at;
  if (hash !== row.content_hash) {
    updatedAt = new Date().toISOString();
    const { error } = await supabase.from('wallet_passes').update({ content_hash: hash, updated_at: updatedAt }).eq('serial_number', serial);
    if (error) log(`[wallet] could not save card state: ${error.message}`);
  }
  return { buffer: signPass(json, cfg), updatedAt };
}

// Tell Apple that these devices have a newer card. Wallet then asks our web
// service for it. Dead tokens (410) are removed. Returns the number sent.
async function pushToDevices(supabase, regs, cfg, log) {
  if (!regs.length) return 0;
  const host = process.env.WALLET_APNS_HOST || 'https://api.push.apple.com';
  let client;
  try {
    client = http2.connect(host, { cert: cfg.signerCert, key: cfg.signerKey, passphrase: cfg.signerKeyPassphrase });
  } catch (e) { log(`[wallet] APNs connect failed: ${e.message}`); return 0; }
  client.on('error', (e) => log(`[wallet] APNs error: ${e.message}`));
  const tokens = [...new Set(regs.map(r => r.push_token))];
  const gone = [];
  let sent = 0;
  await Promise.all(tokens.map(token => new Promise((resolve) => {
    let req;
    try {
      req = client.request({ ':method': 'POST', ':path': `/3/device/${token}`, 'apns-topic': cfg.passTypeId, 'content-type': 'application/json' });
    } catch (e) { log(`[wallet] APNs request failed: ${e.message}`); return resolve(); }
    req.setTimeout(10000, () => { req.close(); resolve(); });
    req.on('response', (h) => {
      const status = h[':status'];
      if (status === 200) sent++;
      else if (status === 410 || status === 400) gone.push(token);
      else log(`[wallet] APNs status ${status}`);
    });
    req.on('error', (e) => { log(`[wallet] APNs send failed: ${e.message}`); resolve(); });
    req.on('close', resolve);
    req.resume();
    req.end('{}');
  })));
  client.close();
  if (gone.length) await supabase.from('wallet_registrations').delete().in('push_token', gone);
  return sent;
}

// Re-draw cards and push the ones whose content changed.
//   teamIds / betIds / competitionIds narrow it down; all: true does every card.
// A ladder move in one team changes other teams' cards, so it always works a
// whole competition at a time.
async function refreshCards(supabase, { teamIds = [], betIds = [], competitionIds = [], all = false, log = console.log } = {}) {
  try {
    const cfg = walletConfig();
    if (!cfg.ready) return 0;
    const comps = new Set(competitionIds.filter(Boolean));
    let tIds = teamIds.filter(Boolean);
    if (betIds.length) {
      const { data: bets } = await supabase.from('bets').select('team_id').in('id', betIds.filter(Boolean));
      tIds = tIds.concat((bets || []).map(b => b.team_id));
    }
    let passes;
    if (all) {
      ({ data: passes } = await supabase.from('wallet_passes').select('serial_number, team_id, content_hash, teams(competition_id)'));
    } else {
      if (tIds.length) {
        const { data: teams } = await supabase.from('teams').select('competition_id').in('id', [...new Set(tIds)]);
        (teams || []).forEach(t => t.competition_id && comps.add(t.competition_id));
      }
      if (!comps.size) return 0;
      const { data: compTeams } = await supabase.from('teams').select('id').in('competition_id', [...comps]);
      const ids = (compTeams || []).map(t => t.id);
      if (!ids.length) return 0;
      ({ data: passes } = await supabase.from('wallet_passes').select('serial_number, team_id, content_hash, teams(competition_id)').in('team_id', ids));
    }
    if (!passes?.length) return 0;

    const byComp = new Map();
    for (const p of passes) {
      const c = p.teams?.competition_id;
      if (!c) continue;
      if (!byComp.has(c)) byComp.set(c, []);
      byComp.get(c).push(p);
    }
    const changed = [];
    const now = new Date().toISOString();
    for (const [compId, list] of byComp) {
      const { ctxFor } = await loadCompetition(supabase, compId);
      for (const p of list) {
        const ctx = ctxFor(p.team_id);
        if (!ctx) continue;
        const hash = contentHash(buildPassJson(ctx, cfg, p.serial_number));
        if (hash === p.content_hash) continue;
        const { error } = await supabase.from('wallet_passes').update({ content_hash: hash, updated_at: now }).eq('serial_number', p.serial_number);
        if (!error) changed.push(p.serial_number);
      }
    }
    if (!changed.length) return 0;
    const { data: regs } = await supabase.from('wallet_registrations').select('push_token, serial_number').in('serial_number', changed);
    const sent = await pushToDevices(supabase, regs || [], cfg, log);
    log(`[wallet] ${changed.length} card(s) changed, ${sent} device(s) told`);
    return sent;
  } catch (e) {
    log(`[wallet] refresh failed: ${e.message}`);
    return 0;
  }
}

module.exports = { cardFor, refreshCards, signPass, pushToDevices };
