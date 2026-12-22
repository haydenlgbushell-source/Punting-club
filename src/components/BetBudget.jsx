// "Money left this week" for a team, shown before anyone uploads a slip.
// The figures come from src/lib/weeklyLimit.js, the same rule the server
// enforces when a bet is submitted.
import React from 'react';
import { Wallet } from 'lucide-react';
import { formatCutoff } from '../lib/auTime.js';

// $50 for whole dollars, $12.50 otherwise.
export const money = (cents) => {
  const c = Math.max(0, Math.round(cents || 0));
  return `$${(c / 100).toLocaleString('en-AU', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
};

// One short line, e.g. "$20 left this week" or "Weekly limit used".
export const budgetHeadline = (b) => (b.leftCents <= 0 ? 'Weekly limit used' : `${money(b.leftCents)} left this week`);

// Detail under the headline, e.g. "$30 of $50 used" / "Final week: limit raised to $100".
export const budgetDetail = (b) => {
  const parts = [];
  if (b.usedCents > 0) parts.push(`${money(b.usedCents)} of ${money(b.limitCents)} used`);
  else parts.push(`Weekly limit ${money(b.limitCents)}`);
  if (b.boosted) parts.push('raised for the final week');
  return parts.join(' · ');
};

// Card for the bet sheet. tone: 'light' (white sheet) or 'dark' (green hero).
const BetBudget = ({ budget, teamName, nextCutoff, tone = 'light', className = '' }) => {
  if (!budget) return null;
  const pct = budget.limitCents ? Math.min(100, Math.round((budget.usedCents / budget.limitCents) * 100)) : 0;
  const out = budget.leftCents <= 0;
  const low = !out && budget.leftCents < budget.limitCents * 0.25;
  const dark = tone === 'dark';
  const bar = out ? 'bg-red-500' : low ? 'bg-amber-500' : 'bg-gold-500';

  return (
    <div
      className={`${dark ? 'bg-white/[0.06] border-white/10 text-white' : out ? 'bg-red-50 border-red-200' : 'bg-white border-gray-200'} border rounded-2xl p-4 ${className}`}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-start gap-3">
        <span className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${dark ? 'bg-white/10 text-gold-400' : out ? 'bg-red-100 text-red-700' : 'bg-brand-50 text-brand-700'}`}>
          <Wallet className="w-5 h-5" />
        </span>
        <div className="min-w-0 flex-1">
          {teamName && <p className={`text-[11px] uppercase tracking-wider font-bold ${dark ? 'text-brand-200' : 'text-slate-500'} truncate`}>{teamName}</p>}
          <p className={`font-display text-xl font-bold leading-tight tabular-nums ${dark ? 'text-white' : out ? 'text-red-700' : 'text-slate-900'}`}>{budgetHeadline(budget)}</p>
          <p className={`text-xs mt-0.5 ${dark ? 'text-brand-100' : 'text-slate-500'}`}>{budgetDetail(budget)}</p>
        </div>
      </div>
      <div className={`mt-3 h-2 rounded-full overflow-hidden ${dark ? 'bg-white/10' : 'bg-gray-100'}`} aria-hidden="true">
        <div className={`h-full rounded-full ${bar} transition-all`} style={{ width: `${pct}%` }} />
      </div>
      {out && (
        <p className={`text-xs mt-2 ${dark ? 'text-brand-100' : 'text-red-700'}`}>
          Your team can't place more bets this week.{budget.isFinalWeek ? ' This is the last week of the competition.' : nextCutoff ? ` The limit resets on ${formatCutoff(nextCutoff)}.` : ''}
        </p>
      )}
    </div>
  );
};

export default BetBudget;
