// Season awards: biggest roughie, best multi, most consistent team and the
// wooden spoon. Shown on the Ladder and written into the final match report.
//
// Works on the app's mapped ladder rows ({ id, team, total: "$870.00", bets:
// [{ legs: [{ selection, odds, status }], combinedOdds, overallStatus,
// rejected, weekNumber, actualReturn }] }). The server passes totalCents and
// returnCents instead of the dollar strings.
import { betStatus } from './betMath.js';

const toCents = (v) => Math.round((parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')) || 0) * 100);
const num = (v) => { const n = parseFloat(String(v ?? '').replace(/[^0-9.]/g, '')); return Number.isFinite(n) && n >= 1 ? n : null; };
const totalOf = (t) => (t.totalCents != null ? t.totalCents : toCents(t.total));
const returnOf = (b) => (b.returnCents != null ? b.returnCents : toCents(b.actualReturn));
const live = (t) => (t.bets || []).filter(b => !b.rejected);
const won = (b) => betStatus(b.legs, b.overallStatus) === 'won';

// A multi's price: the stored combined odds, else the winning legs multiplied.
function multiOdds(b) {
  const stored = num(b.combinedOdds);
  if (stored) return stored;
  const odds = (b.legs || []).filter(l => l.status === 'won').map(l => num(l.odds));
  return odds.length && odds.every(Boolean) ? odds.reduce((a, o) => a * o, 1) : null;
}

// { roughie, multi, consistent, spoon }; each is null when nobody qualifies.
//   roughie:    the longest-priced winning leg in a bet that paid
//               { team, selection, odds, week }
//   multi:      the winning multi (2+ legs) at the biggest price
//               { team, legs, odds, returnCents, week }
//   consistent: most weeks with a winning bet, then best strike rate, then total
//               { team, winWeeks, betWeeks }
//   spoon:      the team(s) at the bottom of the ladder, once anyone has won
//               { teams: [team, ...], cents }
export function seasonAwards(teams) {
  const rows = teams || [];
  let roughie = null;
  let multi = null;
  rows.forEach(t => live(t).filter(won).forEach(b => {
    (b.legs || []).forEach(l => {
      const odds = num(l.odds);
      if (l.status === 'won' && odds && (!roughie || odds > roughie.odds)) {
        roughie = { team: t, selection: l.selection || 'A winner', odds, week: b.weekNumber };
      }
    });
    if ((b.legs || []).length >= 2) {
      const odds = multiOdds(b);
      if (odds && (!multi || odds > multi.odds)) multi = { team: t, legs: b.legs.length, odds, returnCents: returnOf(b), week: b.weekNumber };
    }
  }));

  let consistent = null;
  rows.forEach(t => {
    const bets = live(t);
    const betWeeks = new Set(bets.map(b => b.weekNumber)).size;
    const winWeeks = new Set(bets.filter(won).map(b => b.weekNumber)).size;
    if (!winWeeks) return;
    const c = { team: t, winWeeks, betWeeks };
    const better = !consistent
      || winWeeks > consistent.winWeeks
      || (winWeeks === consistent.winWeeks && winWeeks / betWeeks > consistent.winWeeks / consistent.betWeeks)
      || (winWeeks === consistent.winWeeks && winWeeks / betWeeks === consistent.winWeeks / consistent.betWeeks && totalOf(t) > totalOf(consistent.team));
    if (better) consistent = c;
  });

  // The spoon needs a real ladder: at least three teams and somebody on the board.
  let spoon = null;
  if (rows.length >= 3 && rows.some(t => totalOf(t) > 0)) {
    const low = Math.min(...rows.map(totalOf));
    spoon = { teams: rows.filter(t => totalOf(t) === low), cents: low };
  }

  return { roughie, multi, consistent, spoon };
}

export const oddsLabel = (o) => `$${Number(o).toFixed(2)}`;

// Plain lines for the final match report prompt.
export function awardLines(a, name = (t) => t.team) {
  const money = (c) => `$${(c / 100).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const out = [];
  if (a.roughie) out.push(`Biggest roughie: ${name(a.roughie.team)} with ${a.roughie.selection} at ${oddsLabel(a.roughie.odds)} (week ${a.roughie.week})`);
  if (a.multi) out.push(`Best multi: ${name(a.multi.team)}, a ${a.multi.legs}-leg multi at ${oddsLabel(a.multi.odds)} that returned ${money(a.multi.returnCents)} (week ${a.multi.week})`);
  if (a.consistent) out.push(`Most consistent: ${name(a.consistent.team)}, winners in ${a.consistent.winWeeks} of ${a.consistent.betWeeks} weeks`);
  if (a.spoon) out.push(`Wooden spoon: ${a.spoon.teams.map(name).join(' and ')} on ${money(a.spoon.cents)}`);
  return out;
}
