// netlify/functions/lib/betBoard.js — "who hasn't bet this week" for the admin
// list, and the push reminders sent before the Wednesday-midday cutoff.
// The rules themselves live in src/lib/betBoard.js.
'use strict';

const { betWeek, teamWeek } = require('../../../src/lib/betBoard.js');
const { formatCutoff } = require('../../../src/lib/auTime.js');
const { sendToUsers } = require('./push');

const fullName = (u) => [u?.first_name, u?.last_name].filter(Boolean).join(' ').trim();
const first = (name) => String(name || '').trim().split(/\s+/)[0] || '';

// Every competition taking bets right now, with each team's status this week.
// Teams still to bet come first. Suspended teams are left out.
async function loadBetBoard(supabase, { now = Date.now() } = {}) {
  const { data: comps, error } = await supabase.from('competitions').select('*').eq('status', 'active');
  if (error) throw new Error(error.message);
  const open = (comps || []).map(c => ({ comp: c, win: betWeek(c, now) })).filter(x => x.win);
  if (!open.length) return [];

  const compIds = open.map(x => x.comp.id);
  let { data: teams, error: tErr } = await supabase.from('teams')
    .select('id, team_name, captain_id, competition_id, status, anyone_can_bet').in('competition_id', compIds);
  // anyone_can_bet comes from migration 20261231000000; fall back if it isn't there.
  if (tErr && /anyone_can_bet/.test(tErr.message || '')) {
    ({ data: teams, error: tErr } = await supabase.from('teams')
      .select('id, team_name, captain_id, competition_id, status').in('competition_id', compIds));
  }
  if (tErr) throw new Error(tErr.message);
  teams = (teams || []).filter(t => t.status !== 'suspended');
  const teamIds = teams.map(t => t.id);

  const earliest = Math.min(...open.map(x => x.win.startMs));
  const [{ data: members }, { data: bets }] = teamIds.length ? await Promise.all([
    supabase.from('team_members')
      .select('team_id, user_id, role, can_bet, betting_order, users(first_name, last_name, phone)')
      .in('team_id', teamIds),
    supabase.from('bets')
      .select('id, team_id, stake, submitted_at, submitted_by, overall_status')
      .in('team_id', teamIds).gte('submitted_at', new Date(earliest).toISOString()),
  ]) : [{ data: [] }, { data: [] }];

  // Captains who somehow aren't in team_members still need a name.
  const userById = new Map();
  for (const m of members || []) if (m.user_id && m.users) userById.set(m.user_id, m.users);
  const missing = [...new Set(teams.map(t => t.captain_id).filter(id => id && !userById.has(id)))];
  if (missing.length) {
    const { data: extra } = await supabase.from('users').select('id, first_name, last_name, phone').in('id', missing);
    for (const u of extra || []) userById.set(u.id, u);
  }

  return open.map(({ comp, win }) => {
    const rows = teams.filter(t => t.competition_id === comp.id).map(t => {
      const mine = (members || []).filter(m => m.team_id === t.id);
      const wk = teamWeek(t, mine, (bets || []).filter(b => b.team_id === t.id), win);
      const cap = t.captain_id ? userById.get(t.captain_id) : null;
      return {
        id: t.id,
        team_name: t.team_name,
        betIn: wk.betIn,
        bet: wk.bet ? {
          id: wk.bet.id, stake: wk.bet.stake, submitted_at: wk.bet.submitted_at,
          by: fullName(userById.get(wk.bet.submitted_by)) || null,
        } : null,
        anyoneCanBet: wk.anyoneCanBet,
        bettor: wk.bettor,
        bettors: wk.bettors,
        captain: t.captain_id ? { user_id: t.captain_id, name: fullName(cap) || null, phone: cap?.phone || null } : null,
      };
    }).sort((a, b) => (a.betIn - b.betIn) || String(a.team_name).localeCompare(String(b.team_name)));
    return {
      competition: { id: comp.id, name: comp.name, week: win.week, weeks: comp.weeks || null, cutoff: new Date(win.endMs).toISOString() },
      teams: rows,
    };
  });
}

// What each person is told. slot: 'evening' (Tuesday night), 'morning'
// (Wednesday, 3 hours to go) or 'manual' (an admin pressed Remind).
function reminderMessages(row, comp, slot) {
  const closes = slot === 'morning' ? 'today at 12 pm' : formatCutoff(new Date(comp.cutoff));
  const tag = `bet-reminder-${row.id}-w${comp.week}`;
  const url = '/?nav=team';
  const team = row.team_name || 'your team';
  const out = new Map(); // user_id → payload

  // The person whose turn it is, or everyone who can bet when the team skips turns.
  const bettors = row.bettor ? [row.bettor] : row.bettors;
  for (const b of bettors) {
    out.set(b.user_id, row.bettor
      ? { title: slot === 'morning' ? `3 hours left to bet for ${team}` : `Your turn to bet for ${team}`, body: `Bets close ${closes}. Upload your slip in the app.`, tag, url }
      : { title: `${team} hasn’t bet yet this week`, body: `Anyone in the team can put it on. Bets close ${closes}.`, tag, url });
  }
  // Wednesday and manual reminders also go to the captain.
  if (slot !== 'evening' && row.captain?.user_id && !out.has(row.captain.user_id)) {
    const who = row.bettor ? `It’s ${first(row.bettor.name)}’s turn. ` : '';
    out.set(row.captain.user_id, { title: `${team} hasn’t bet yet this week`, body: `${who}Bets close ${closes}.`, tag, url });
  }
  return out;
}

// Push a reminder to every team with no bet in yet this week.
// teamId: remind just that team. Returns { teams, sent }.
async function sendBetReminders(supabase, { slot = 'manual', teamId = null, now = Date.now(), log = console.log } = {}) {
  const board = await loadBetBoard(supabase, { now });
  let teams = 0, sent = 0;
  for (const { competition, teams: rows } of board) {
    for (const row of rows) {
      if (row.betIn || (teamId && row.id !== teamId)) continue;
      teams++;
      const byPayload = new Map();
      for (const [userId, p] of reminderMessages(row, competition, slot)) {
        const key = JSON.stringify(p);
        if (!byPayload.has(key)) byPayload.set(key, { p, users: [] });
        byPayload.get(key).users.push(userId);
      }
      for (const { p, users } of byPayload.values()) sent += await sendToUsers(supabase, users, p, log);
    }
  }
  return { teams, sent };
}

module.exports = { loadBetBoard, sendBetReminders, reminderMessages };
