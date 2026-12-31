// netlify/functions/wallet.js — Apple Wallet web service, served at /wallet/*.
//
//   GET    /wallet/download?t=<link token>                      the card (.pkpass), from the Team screen button
//   POST   /wallet/v1/devices/:device/registrations/:type/:serial   a phone added the card
//   DELETE /wallet/v1/devices/:device/registrations/:type/:serial   a phone removed it
//   GET    /wallet/v1/devices/:device/registrations/:type?passesUpdatedSince=  which cards changed
//   GET    /wallet/v1/passes/:type/:serial                       the latest card
//   POST   /wallet/v1/log                                        Wallet's error log
//
// The v1 routes are Apple's protocol:
// https://developer.apple.com/documentation/walletpasses/adding-a-web-service-to-update-passes
'use strict';

const { createClient } = require('@supabase/supabase-js');
const { walletConfig, checkPassAuth, readDownloadToken } = require('./lib/wallet');
const { cardFor } = require('./lib/wallet-service');

let supabase;
const db = () => (supabase ||= createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE = /^[A-Za-z0-9._-]{1,200}$/;

const reply = (statusCode, body = '', headers = {}) => ({ statusCode, headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
const pkpass = (card) => ({
  statusCode: 200,
  headers: {
    'Content-Type': 'application/vnd.apple.pkpass',
    'Content-Disposition': 'attachment; filename="punting-club.pkpass"',
    'Last-Modified': new Date(card.updatedAt).toUTCString(),
    'Cache-Control': 'no-store',
  },
  body: card.buffer.toString('base64'),
  isBase64Encoded: true,
});

// Split the request path into the part after /wallet.
function route(event) {
  const raw = String(event.rawUrl ? new URL(event.rawUrl).pathname : event.path || '');
  const i = raw.indexOf('/wallet/');
  const rest = i >= 0 ? raw.slice(i + '/wallet/'.length) : raw.replace(/^\/?(\.netlify\/functions\/wallet\/?)?/, '');
  return rest.split('/').filter(Boolean).map(decodeURIComponent);
}

const header = (event, name) => {
  const h = event.headers || {};
  return h[name] ?? h[name.toLowerCase()] ?? Object.entries(h).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];
};

exports.handler = async (event) => {
  const cfg = walletConfig();
  if (!cfg.ready) return reply(404, 'Apple Wallet is not set up yet.');
  const method = event.httpMethod;
  const parts = route(event);

  try {
    // Download link from the app.
    if (method === 'GET' && parts[0] === 'download') {
      const serial = readDownloadToken(cfg.secret, event.queryStringParameters?.t);
      if (!serial || !UUID.test(serial)) return reply(410, 'This link has expired. Go back to Punting Club and tap Add to Apple Wallet again.');
      const card = await cardFor(db(), serial);
      return card ? pkpass(card) : reply(404, 'Card not found.');
    }

    if (parts[0] !== 'v1') return reply(404);

    // POST /v1/log
    if (parts[1] === 'log' && method === 'POST') {
      try { console.log('[wallet] device log:', JSON.stringify(JSON.parse(event.body || '{}').logs || []).slice(0, 2000)); } catch (_) { /* ignore */ }
      return reply(200);
    }

    // GET /v1/passes/:type/:serial
    if (parts[1] === 'passes' && parts.length === 4 && method === 'GET') {
      const [, , type, serial] = parts;
      if (type !== cfg.passTypeId || !UUID.test(serial)) return reply(404);
      if (!checkPassAuth(cfg.secret, serial, header(event, 'Authorization'))) return reply(401);
      const card = await cardFor(db(), serial);
      if (!card) return reply(404);
      const since = Date.parse(header(event, 'If-Modified-Since') || '');
      if (since && Math.floor(new Date(card.updatedAt).getTime() / 1000) <= Math.floor(since / 1000)) return reply(304);
      return pkpass(card);
    }

    // /v1/devices/:device/registrations/:type[/:serial]
    if (parts[1] === 'devices' && parts[3] === 'registrations') {
      const device = parts[2];
      const type = parts[4];
      const serial = parts[5];
      if (!SAFE.test(device || '') || type !== cfg.passTypeId) return reply(404);

      if (serial) {
        if (!UUID.test(serial)) return reply(404);
        if (!checkPassAuth(cfg.secret, serial, header(event, 'Authorization'))) return reply(401);
        if (method === 'POST') {
          let pushToken = '';
          try { pushToken = String(JSON.parse(event.body || '{}').pushToken || ''); } catch (_) { /* bad body */ }
          if (!SAFE.test(pushToken)) return reply(400);
          const { data: pass } = await db().from('wallet_passes').select('serial_number').eq('serial_number', serial).maybeSingle();
          if (!pass) return reply(404);
          const { data: existing } = await db().from('wallet_registrations')
            .select('serial_number').eq('device_library_id', device).eq('serial_number', serial).maybeSingle();
          const { error } = await db().from('wallet_registrations')
            .upsert({ device_library_id: device, serial_number: serial, push_token: pushToken }, { onConflict: 'device_library_id,serial_number' });
          if (error) { console.log(`[wallet] register failed: ${error.message}`); return reply(500); }
          return reply(existing ? 200 : 201);
        }
        if (method === 'DELETE') {
          await db().from('wallet_registrations').delete().eq('device_library_id', device).eq('serial_number', serial);
          return reply(200);
        }
        return reply(405);
      }

      if (method === 'GET') {
        const { data: regs } = await db().from('wallet_registrations').select('serial_number').eq('device_library_id', device);
        const serials = (regs || []).map(r => r.serial_number);
        if (!serials.length) return reply(204);
        let q = db().from('wallet_passes').select('serial_number, updated_at').in('serial_number', serials);
        const since = Number(event.queryStringParameters?.passesUpdatedSince);
        if (Number.isFinite(since) && since > 0) q = q.gt('updated_at', new Date(since).toISOString());
        const { data: rows } = await q;
        if (!rows?.length) return reply(204);
        const last = Math.max(...rows.map(r => new Date(r.updated_at).getTime()));
        return reply(200, { serialNumbers: rows.map(r => r.serial_number), lastUpdated: String(last + 1) }, { 'Content-Type': 'application/json' });
      }
      return reply(405);
    }

    return reply(404);
  } catch (e) {
    console.error('[wallet] error:', e.stack || e);
    return reply(500);
  }
};
