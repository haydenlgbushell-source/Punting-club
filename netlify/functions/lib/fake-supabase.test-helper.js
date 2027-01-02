// Test helper only (not deployed code): an in-memory Supabase for running the real functions in tests.
// In-memory stand-in for @supabase/supabase-js used to run the real Netlify
// functions locally with made-up data. Supports the query shapes the app uses.
const crypto = require('crypto');
const DB = global.__FAKE_DB || (global.__FAKE_DB = { tables: {}, authUsers: {} });
const T = (n) => (DB.tables[n] = DB.tables[n] || []);
const singular = (t) => ({ competitions: 'competition', teams: 'team', users: 'user', bets: 'bet', bet_legs: 'bet_leg', team_members: 'team_member', weekly_recaps: 'weekly_recap' }[t] || t.replace(/s$/, ''));

function splitTop(s) { const out = []; let d = 0, cur = ''; for (const ch of s) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && d === 0) { out.push(cur.trim()); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur.trim()); return out; }
function parseSel(s) { return splitTop(String(s || '*').replace(/\s+/g, ' ')).map(p => { const m = /^([\w]+)(?:!(\w+))?\s*\((.*)\)$/s.exec(p); if (m) return { rel: m[1], inner: m[2] === 'inner', sub: parseSel(m[3]) }; return { col: p.trim() }; }); }
function project(table, row, sel) {
  const out = {}; const star = sel.some(s => s.col === '*');
  if (star) Object.assign(out, row); else for (const s of sel) if (s.col) out[s.col] = row[s.col];
  for (const s of sel) if (s.rel) {
    const fk = `${singular(s.rel)}_id`;
    let relTable = s.rel; let viaCol = null;
    if (row[fk] !== undefined) { const r = T(relTable).find(x => x.id === row[fk]); out[s.rel] = r ? project(relTable, r, s.sub) : null; continue; }
    const back = `${singular(table)}_id`;
    out[s.rel] = T(relTable).filter(x => x[back] === row.id).map(x => project(relTable, x, s.sub));
  }
  return out;
}
const get = (o, path) => path.split('.').reduce((a, k) => Array.isArray(a) ? a.map(x => x?.[k]) : a?.[k], o);
const cmpEq = (v, val) => Array.isArray(v) ? v.some(x => x === val) : v === val;

class Q {
  constructor(table) { this.table = table; this.filters = []; this.op = 'select'; this.sel = '*'; this.opts = {}; this.ord = []; this.lim = null; this.mode = null; this.returning = false; }
  select(s = '*', opts = {}) { if (this.op === 'select') { this.sel = s; this.opts = opts; } else { this.returning = true; this.retSel = s; } return this; }
  insert(rows) { this.op = 'insert'; this.payload = rows; return this; }
  upsert(rows, o = {}) { this.op = 'upsert'; this.payload = rows; this.onConflict = o.onConflict; return this; }
  update(v) { this.op = 'update'; this.payload = v; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(c, v) { this.filters.push(r => cmpEq(get(r, c), v)); return this; }
  neq(c, v) { this.filters.push(r => get(r, c) !== v); return this; }
  in(c, vs) { this.filters.push(r => vs.includes(get(r, c))); return this; }
  gte(c, v) { this.filters.push(r => String(get(r, c)) >= String(v)); return this; }
  lte(c, v) { this.filters.push(r => String(get(r, c)) <= String(v)); return this; }
  ilike(c, v) { const re = new RegExp('^' + String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*') + '$', 'i'); this.filters.push(r => re.test(String(get(r, c) ?? ''))); return this; }
  filter(c, op, v) { if (op === 'eq') return this.eq(c, v); if (op === 'in') return this.in(c, String(v).replace(/[()]/g, '').split(',')); return this; }
  is(c, v) { this.filters.push(r => (get(r, c) ?? null) === v); return this; }
  order(c, o = {}) { this.ord.push([c, o.ascending !== false]); return this; }
  limit(n) { this.lim = n; return this; }
  maybeSingle() { this.mode = 'maybe'; return this; }
  single() { this.mode = 'single'; return this; }
  then(res, rej) { try { return Promise.resolve(this.run()).then(res, rej); } catch (e) { return Promise.reject(e).then(res, rej); } }
  run() {
    const tbl = T(this.table);
    const now = new Date().toISOString();
    const fill = (r) => ({ id: crypto.randomUUID(), created_at: now, ...(this.table === 'team_members' ? { joined_at: now } : {}), ...(this.table === 'bets' ? { submitted_at: now } : {}), ...r });
    let rows;
    if (this.op === 'insert' || this.op === 'upsert') {
      const list = (Array.isArray(this.payload) ? this.payload : [this.payload]).map(fill);
      rows = [];
      for (const r of list) {
        if (this.op === 'upsert' && this.onConflict) { const ex = tbl.find(x => x[this.onConflict] === r[this.onConflict]); if (ex) { Object.assign(ex, r, { id: ex.id }); rows.push(ex); continue; } }
        tbl.push(r); rows.push(r);
      }
    } else {
      const sel = parseSel(this.sel);
      let matched = tbl.filter(r => true);
      if (this.op === 'select') {
        let proj = matched.map(r => project(this.table, r, sel));
        // inner joins
        for (const s of sel) if (s.rel && s.inner) proj = proj.filter(p => Array.isArray(p[s.rel]) ? p[s.rel].length : p[s.rel]);
        proj = proj.filter(p => this.filters.every(f => f(p)) );
        // filter on raw cols too (for non-selected cols)
        if (this.filters.length) { const ids = new Set(tbl.filter(r => this.filters.every(f => { try { return f({ ...r, ...project(this.table, r, sel) }); } catch { return false; } })).map(r => r.id)); proj = matched.map(r => ({ r, p: project(this.table, r, sel) })).filter(x => ids.has(x.r.id)).map(x => x.p); for (const s of sel) if (s.rel && s.inner) proj = proj.filter(p => Array.isArray(p[s.rel]) ? p[s.rel].length : p[s.rel]); }
        for (const [c, asc] of this.ord.slice().reverse()) proj.sort((a, b) => { const x = a[c], y = b[c]; if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (x > y ? 1 : x < y ? -1 : 0) * (asc ? 1 : -1); });
        if (this.lim) proj = proj.slice(0, this.lim);
        if (this.opts.head) return { data: null, count: proj.length, error: null };
        return this.finish(proj);
      }
      matched = tbl.filter(r => this.filters.every(f => f(r)));
      if (this.op === 'update') { for (const r of matched) Object.assign(r, this.payload); rows = matched; }
      if (this.op === 'delete') { DB.tables[this.table] = tbl.filter(r => !matched.includes(r)); rows = matched; }
    }
    if (!this.returning && !this.mode) return { data: null, error: null };
    const sel = parseSel(this.retSel || '*');
    return this.finish(rows.map(r => project(this.table, r, sel)));
  }
  finish(list) {
    if (this.mode === 'single') return list.length === 1 ? { data: list[0], error: null } : { data: null, error: { message: `JSON object requested, multiple (or no) rows returned (${list.length})` } };
    if (this.mode === 'maybe') return list.length > 1 ? { data: null, error: { message: 'multiple rows' } } : { data: list[0] || null, error: null };
    return { data: list, error: null, count: list.length };
  }
}

function createClient() {
  const authApi = {
    async getUser(token) { const id = String(token || '').replace(/^tok_/, ''); const u = DB.authUsers[id]; return u ? { data: { user: { id, email: u.email } }, error: null } : { data: { user: null }, error: { message: 'bad token' } }; },
    async signUp({ email, password }) { if (Object.values(DB.authUsers).some(u => u.email === email)) return { data: null, error: { message: 'User already registered' } }; const id = crypto.randomUUID(); DB.authUsers[id] = { email, password }; return { data: { user: { id, email } }, error: null }; },
    async signInWithPassword({ email, password }) { const e = Object.entries(DB.authUsers).find(([, u]) => u.email === email && u.password === password); if (!e) return { data: null, error: { message: 'Invalid login credentials' } }; return { data: { user: { id: e[0], email }, session: { access_token: `tok_${e[0]}`, refresh_token: `ref_${e[0]}` } }, error: null }; },
    async refreshSession({ refresh_token }) { const id = String(refresh_token).replace(/^ref_/, ''); return { data: { session: { access_token: `tok_${id}`, refresh_token: `ref_${id}` } }, error: null }; },
    // Recovery tokens: generateLink makes one, verifyOtp uses it up (single use, like Supabase).
    async verifyOtp({ token_hash, type }) { const rec = (DB.recovery ||= {}); const id = type === 'recovery' && rec[token_hash]; if (!id) return { data: { user: null, session: null }, error: { message: 'Email link is invalid or has expired' } }; delete rec[token_hash]; return { data: { user: { id, email: DB.authUsers[id]?.email }, session: { access_token: `tok_${id}` } }, error: null }; },
    admin: { async generateLink({ type, email }) { const e = Object.entries(DB.authUsers).find(([, u]) => u.email === email); if (!e) return { data: null, error: { message: 'User not found' } }; const h = `rec_${crypto.randomUUID()}`; (DB.recovery ||= {})[h] = e[0]; (DB.generated ||= []).push({ type, email, hashed_token: h }); return { data: { properties: { hashed_token: h } }, error: null }; },
      async updateUserById(id, v) { Object.assign(DB.authUsers[id] || {}, v); return { data: {}, error: null }; }, async deleteUser(id) { delete DB.authUsers[id]; return { error: null }; } },
  };
  // Storage: DB.storage[bucket][path] = Buffer. Signed URLs are fake links.
  const store = (b) => ((DB.storage = DB.storage || {})[b] = DB.storage[b] || {});
  const storage = { from: (b) => ({
    async upload(path, bytes, o = {}) { if (store(b)[path] && !o.upsert) return { data: null, error: { message: 'exists' } }; store(b)[path] = bytes; return { data: { path }, error: null }; },
    async remove(paths) { for (const p of paths) delete store(b)[p]; return { data: paths, error: null }; },
    async createSignedUrls(paths, secs) { return { data: paths.filter(p => store(b)[p]).map(p => ({ path: p, signedUrl: `https://signed.test/${b}/${p}?exp=${secs}` })), error: null }; },
  }) };
  return { from: (t) => new Q(t), rpc: async () => ({ data: null, error: { message: 'function does not exist' } }), auth: authApi, storage };
}
module.exports = { createClient, DB };
