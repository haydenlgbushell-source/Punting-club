// Ladder extras: proper ties, movement since last week and the bet of the week.
// Works on the app's mapped ladder rows ({ id, total: "$870.00", bets: [...] }).

const toCents = (v) => {
  if (typeof v === 'number') return Math.round(v * 100);
  return Math.round((parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')) || 0) * 100);
};

// Standard competition ranking: equal totals share a rank (1, =2, =2, 4).
function ranks(rows) {
  const out = new Map();
  rows.forEach(r => {
    const higher = rows.filter(o => o.cents > r.cents).length;
    const tied = rows.some(o => o !== r && o.cents === r.cents);
    out.set(r.id, { rank: higher + 1, tied });
  });
  return out;
}

// For each team: { rank, tied, move }. move > 0 means it climbed since the
// ladder before last week's results (bets from the previous and current week).
export function ladderStandings(teams, currentWeek) {
  const now = teams.map(t => ({ id: t.id, cents: toCents(t.total) }));
  const prev = teams.map(t => ({
    id: t.id,
    cents: toCents(t.total) - (t.bets || [])
      .filter(b => (b.weekNumber || 0) >= currentWeek - 1)
      .reduce((s, b) => s + toCents(b.actualReturn), 0),
  }));
  const nowR = ranks(now);
  const prevR = ranks(prev);
  const result = new Map();
  teams.forEach(t => {
    const n = nowR.get(t.id);
    const move = currentWeek > 2 ? prevR.get(t.id).rank - n.rank : 0;
    result.set(t.id, { ...n, move });
  });
  return result;
}

// The biggest winning bet (profit over stake) placed in the given week, or null.
export function betOfTheWeek(teams, week) {
  let best = null;
  teams.forEach(t => (t.bets || []).forEach(b => {
    if (b.weekNumber !== week || b.overallStatus !== 'won') return;
    const profitCents = toCents(b.actualReturn) - toCents(b.stake);
    if (profitCents > 0 && (!best || profitCents > best.profitCents)) best = { team: t, bet: b, profitCents };
  }));
  return best;
}

// Recent form: one entry per finished week (oldest first, at most `max`),
// from the team's first live bet that week. status is won | lost | void |
// pending | in_progress, or 'none' when the team didn't bet.
export function teamForm(team, currentWeek, max = 6) {
  const out = [];
  for (let w = Math.max(1, currentWeek - max); w < currentWeek; w++) {
    const bets = (team.bets || []).filter(b => b.weekNumber === w && !b.rejected);
    if (!bets.length) { out.push({ week: w, status: 'none' }); continue; }
    const statuses = bets.map(b => betStatusOf(b));
    // A week with any winning bet counts as won; otherwise lost beats void; any open bet keeps it open.
    const status = statuses.includes('won') ? 'won'
      : statuses.some(s => s === 'pending' || s === 'in_progress') ? 'pending'
      : statuses.includes('lost') ? 'lost' : 'void';
    out.push({ week: w, status });
  }
  return out;
}

const betStatusOf = (b) => {
  const legs = b.legs || [];
  if (!legs.length) return b.overallStatus || 'pending';
  if (legs.some(l => l.status === 'lost')) return 'lost';
  if (legs.some(l => l.status !== 'won' && l.status !== 'void')) return 'pending';
  if (legs.every(l => l.status === 'void')) return 'void';
  return 'won';
};

// True when the team has a live (not rejected) bet in this week.
export const hasBetIn = (team, week) => (team.bets || []).some(b => b.weekNumber === week && !b.rejected);
