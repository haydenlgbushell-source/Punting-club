// Season winners and big moments, shared by the winners card and the pub TV page.
// Works on mapped ladder rows ({ id, team, total: "$870.00", bets: [...] }).
import { betStatus } from './betMath.js';
import { payoutsFor } from './jackpot.js';

export const toCents = (v) => {
  if (typeof v === 'number') return Math.round(v * 100);
  return Math.round((parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')) || 0) * 100);
};

const isWon = (b) => !b.rejected && betStatus(b.legs, b.overallStatus) === 'won';

// Every team in ladder order with a shared rank for equal totals (1, =2, =2, 4).
export function rankedTeams(teams) {
  const rows = (teams || []).map(t => ({ team: t, cents: toCents(t.total) }))
    .sort((a, b) => b.cents - a.cents || String(a.team.team).localeCompare(String(b.team.team)));
  return rows.map(r => ({
    ...r,
    rank: rows.filter(o => o.cents > r.cents).length + 1,
    tied: rows.some(o => o !== r && o.cents === r.cents),
  }));
}

// The top three with each place's prize from the host's split (null when no
// split is set, or the place isn't paid). Tied teams share the prizes of the
// places they cover, split evenly, so nobody is paid twice.
export function seasonPodium(teams, comp) {
  const ranked = rankedTeams(teams);
  const payouts = payoutsFor(comp);
  const prizeFor = (r) => {
    if (!payouts) return null;
    const sharing = ranked.filter(o => o.rank === r.rank).length;
    const covered = payouts.slice(r.rank - 1, r.rank - 1 + sharing);
    if (!covered.length) return null;
    return Math.floor(covered.reduce((s, a) => s + a, 0) / sharing);
  };
  return ranked.slice(0, 3).map(r => ({ ...r, prize: prizeFor(r) }));
}

// The single biggest collect of the season (or of one week): { team, bet, returnCents }.
export function biggestCollect(teams, week = null) {
  let best = null;
  (teams || []).forEach(t => (t.bets || []).forEach(b => {
    if (!isWon(b) || (week != null && b.weekNumber !== week)) return;
    const returnCents = toCents(b.actualReturn);
    if (!best || returnCents > best.returnCents) best = { team: t, bet: b, returnCents };
  }));
  return best;
}

// Bets that have won since the last refresh, for the TV page's "Bet landed!".
// A bet counts only if it was already on the board and not yet won, so the
// first load never fires a celebration for old results.
export function newlyWonBets(prevTeams, nextTeams) {
  if (!prevTeams) return [];
  const before = new Map();
  prevTeams.forEach(t => (t.bets || []).forEach(b => before.set(b.id, isWon(b))));
  const out = [];
  (nextTeams || []).forEach(t => (t.bets || []).forEach(b => {
    if (before.has(b.id) && !before.get(b.id) && isWon(b)) out.push({ team: t, bet: b, returnCents: toCents(b.actualReturn) });
  }));
  return out.sort((a, b) => b.returnCents - a.returnCents);
}
