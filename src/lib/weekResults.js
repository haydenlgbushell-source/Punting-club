// One week's results across the competition, for the Results screen.
// Works on the app's mapped ladder rows ({ id, team, bets: [...] }).
import { betStatus } from './betMath.js';

const cents = (v) => Math.round((parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')) || 0) * 100);

// rows: one per bet (won first, then still running, refunded, lost), then
// teams with no bet. stats: { bets, won, running, paidOutCents }.
export function weekResults(teams, week) {
  const bets = [];
  const noBet = [];
  (teams || []).forEach(team => {
    const tb = (team.bets || []).filter(b => b.weekNumber === week && !b.rejected);
    if (!tb.length) noBet.push({ team, bet: null, kind: 'none' });
    tb.forEach(bet => {
      const s = betStatus(bet.legs, bet.overallStatus);
      const kind = s === 'won' ? 'won' : s === 'lost' ? 'lost' : s === 'void' ? 'void' : 'running';
      const legsLeft = (bet.legs || []).filter(l => l.status !== 'won' && l.status !== 'lost' && l.status !== 'void').length;
      bets.push({ team, bet, kind, legsLeft, returnCents: cents(bet.actualReturn), toWinCents: cents(bet.estimatedReturn) });
    });
  });
  const order = { won: 0, running: 1, void: 2, lost: 3 };
  bets.sort((a, b) => order[a.kind] - order[b.kind] || (b.kind === 'won' ? b.returnCents - a.returnCents : 0));
  return {
    rows: [...bets, ...noBet],
    stats: {
      bets: bets.length,
      won: bets.filter(r => r.kind === 'won').length,
      running: bets.filter(r => r.kind === 'running').length,
      paidOutCents: bets.filter(r => r.kind === 'won' || r.kind === 'void').reduce((s, r) => s + r.returnCents, 0),
    },
  };
}
