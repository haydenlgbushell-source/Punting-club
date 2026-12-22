// Weekly stake limit — ONE implementation shared by the browser and the
// Netlify functions, so the "money left this week" figure on the bet sheet is
// exactly what the server enforces when a slip is submitted.
//
// Rules:
//   - The limit comes from the competition (weekly_limit_cents, default $50).
//   - In the final week (week >= competition.weeks) the host's boosted
//     final_week_limit_cents applies when it is set.
//   - A team's spend is the stakes of its bets submitted in the current
//     competition week (Wednesday-midday cutoff, Sydney time), ignoring
//     rejected bets.
//
// Money is in CENTS, matching the database.

import { weekAt } from './auTime.js';

export const DEFAULT_WEEKLY_LIMIT_CENTS = 5000;

// Limit that applies to a competition at `now`.
export function weeklyLimitInfo(comp, now = Date.now()) {
  const week = comp?.start_date ? weekAt(now, comp.start_date) : null;
  const isFinalWeek = !!(comp?.weeks && week && week >= comp.weeks);
  const boosted = isFinalWeek && comp?.final_week_limit_cents ? comp.final_week_limit_cents : null;
  const limitCents = boosted || comp?.weekly_limit_cents || DEFAULT_WEEKLY_LIMIT_CENTS;
  return { week, isFinalWeek, boosted: !!boosted, limitCents };
}

// How much of the limit a team has used and has left this week.
// `bets` items: { stakeCents, submittedAt (ISO string or ms), rejected }.
export function weeklyBudget(comp, bets, now = Date.now()) {
  const info = weeklyLimitInfo(comp, now);
  let usedCents = 0;
  if (info.week) {
    for (const b of bets || []) {
      if (!b || b.rejected || !b.submittedAt) continue;
      const at = typeof b.submittedAt === 'number' ? b.submittedAt : new Date(b.submittedAt).getTime();
      if (Number.isNaN(at) || weekAt(at, comp.start_date) !== info.week) continue;
      usedCents += Math.max(0, Math.round(Number(b.stakeCents) || 0));
    }
  }
  return { ...info, usedCents, leftCents: Math.max(0, info.limitCents - usedCents) };
}
