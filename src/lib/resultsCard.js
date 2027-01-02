// The weekly results summary: the ladder top 3 after a week and that week's
// biggest win. Used for the "results are in" phone alert (server) and the
// share picture on the Results screen (browser).
//
// summarise() takes plain rows: [{ name, bets: [{ week, returnCents, won }] }].
// The Results screen gets these from the mapped ladder rows via fromLadderRows().
import { betStatus } from './betMath.js';

const toCents = (v) => {
  if (typeof v === 'number') return Math.round(v);
  return Math.round((parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')) || 0) * 100);
};

// Mapped ladder rows ({ team, bets: [{ weekNumber, actualReturn: "$12.00", ... }] })
// → the plain shape summarise() takes. Rejected bets never count.
export function fromLadderRows(teams) {
  return (teams || []).map(t => ({
    name: t.team,
    bets: (t.bets || []).filter(b => !b.rejected).map(b => {
      const status = betStatus(b.legs, b.overallStatus);
      return { week: b.weekNumber, returnCents: toCents(b.actualReturn), won: status === 'won', settled: ['won', 'lost', 'void'].includes(status) };
    }),
  }));
}

// { week, top: [{ name, cents, rank }], biggestWin: { name, cents } | null,
//   winners, bets, settled }. The ladder counts every bet up to and including `week`.
export function summarise(rows, week) {
  const totals = (rows || []).map(r => ({
    name: r.name,
    cents: (r.bets || []).filter(b => (b.week || 0) <= week).reduce((s, b) => s + (b.returnCents || 0), 0),
  })).sort((a, b) => b.cents - a.cents || String(a.name).localeCompare(String(b.name)));
  const ranked = totals.map(t => ({ ...t, rank: totals.filter(o => o.cents > t.cents).length + 1, tied: totals.some(o => o !== t && o.cents === t.cents) }));
  const thisWeek = (rows || []).flatMap(r => (r.bets || []).filter(b => b.week === week).map(b => ({ ...b, name: r.name })));
  const wins = thisWeek.filter(b => b.won);
  const best = wins.slice().sort((a, b) => b.returnCents - a.returnCents)[0] || null;
  return {
    week,
    top: ranked.filter(t => t.cents > 0).slice(0, 3),
    biggestWin: best ? { name: best.name, cents: best.returnCents } : null,
    winners: wins.length,
    bets: thisWeek.length,
    settled: thisWeek.filter(b => b.settled !== false).length,
  };
}

export const shortMoney = (cents) => {
  const d = (Number(cents) || 0) / 100;
  return `$${d.toLocaleString('en-AU', { minimumFractionDigits: d % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
};

const place = (r) => `${r.tied ? '=' : ''}${r.rank}. `;

// The phone alert: { title, body }.
export function resultsAlert(summary) {
  const title = `Week ${summary.week} results are in`;
  const parts = [];
  if (summary.biggestWin) parts.push(`Biggest win: ${summary.biggestWin.name} ${shortMoney(summary.biggestWin.cents)}.`);
  else if (summary.bets) parts.push('No winners this week.');
  if (summary.top.length) parts.push(`Top 3: ${summary.top.map(t => `${place(t)}${t.name} ${shortMoney(t.cents)}`).join(', ')}.`);
  return { title, body: parts.join(' ') || 'See how every team went.' };
}

// The text that goes with the share picture (and on its own where a phone
// can't share pictures).
export function resultsShareText(summary, compName) {
  const lines = [`${compName ? `${compName}: ` : ''}Week ${summary.week} results`];
  if (summary.biggestWin) lines.push(`Biggest win: ${summary.biggestWin.name} ${shortMoney(summary.biggestWin.cents)}`);
  summary.top.forEach(t => lines.push(`${place(t)}${t.name} ${shortMoney(t.cents)}`));
  return lines.join('\n');
}
