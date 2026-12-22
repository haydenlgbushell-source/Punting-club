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
