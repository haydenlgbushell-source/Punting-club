// Who has bet this week across the whole competition, for the Home screen.
// Works on the app's mapped ladder rows ({ id, team, bets: [{ weekNumber, rejected, submittedAtIso, ... }] }).

// { inCount, total, recent: [{ team, bet }] } — recent is newest first.
export function weekActivity(teams, week, limit = 3) {
  const rows = (teams || []).map(t => {
    const bets = (t.bets || []).filter(b => b.weekNumber === week && !b.rejected);
    return { team: t, bets };
  });
  const recent = rows
    .flatMap(r => r.bets.map(bet => ({ team: r.team, bet })))
    .sort((a, b) => String(b.bet.submittedAtIso || '').localeCompare(String(a.bet.submittedAtIso || '')))
    .slice(0, limit);
  return {
    inCount: rows.filter(r => r.bets.length > 0).length,
    total: rows.length,
    recent,
    waiting: rows.filter(r => r.bets.length === 0).map(r => r.team),
  };
}

// "3-leg multi · $50", "single · $40"
export function betLabel(bet) {
  const legs = bet?.legs?.length || 0;
  const type = String(bet?.type || '').toLowerCase();
  const kind = type === 'multi' || legs > 1 ? (legs > 1 ? `${legs}-leg multi` : 'multi') : 'single';
  const stake = bet?.stakeCents != null
    ? `$${(bet.stakeCents / 100).toFixed(bet.stakeCents % 100 ? 2 : 0)}`
    : (bet?.stake || '');
  return [kind, stake].filter(Boolean).join(' · ');
}

// "2h ago", "Tue", "just now"
export function timeAgo(iso, now = Date.now()) {
  const t = Date.parse(iso || '');
  if (Number.isNaN(t)) return '';
  const mins = Math.round((now - t) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', weekday: 'short' }).format(new Date(t));
}
