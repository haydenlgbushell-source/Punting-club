// Admin dashboard: which teams haven't bet this week, whose turn it is, and a
// way to chase them (push reminder, or WhatsApp the captain).
// Data comes from the get_bet_board action (netlify/functions/lib/betBoard.js).
import React, { useState } from 'react';
import { Clock, CheckCircle, Bell, MessageCircle, RefreshCw, Loader2 } from 'lucide-react';
import { formatCutoff, formatAuDateTime } from '../lib/auTime.js';
import { whatsappUrl } from '../lib/share.js';
import { money } from './BetBudget.jsx';

const first = (name) => String(name || '').trim().split(/\s+/)[0] || '';

function nudgeText(team, comp) {
  const who = team.bettor ? `It's ${first(team.bettor.name)}'s turn.` : 'Anyone in the team can put it on.';
  return `Hi ${first(team.captain?.name) || 'there'}, ${team.team_name} hasn't put a bet in yet this week. ${who} Bets close ${formatCutoff(new Date(comp.cutoff))}.`;
}

function CompBoard({ comp, teams, canRemind, onRemind, reminding }) {
  const [showAll, setShowAll] = useState(false);
  const todo = teams.filter(t => !t.betIn);
  const done = teams.filter(t => t.betIn);
  const SHOW = 6;
  const shown = showAll ? todo : todo.slice(0, SHOW);
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
        <div>
          <p className="font-bold text-slate-900">{comp.name}</p>
          <p className="text-xs text-slate-500">
            Week {comp.week}{comp.weeks ? ` of ${comp.weeks}` : ''} · bets close {formatCutoff(new Date(comp.cutoff))}
          </p>
        </div>
        <p className="text-sm font-semibold text-slate-700">
          <span className={todo.length ? 'text-red-700' : 'text-green-700'}>{done.length} of {teams.length}</span> teams in
        </p>
      </div>

      {todo.length === 0 ? (
        <p className="text-sm text-green-700 flex items-center gap-2 bg-green-50 rounded-lg px-3 py-2.5"><CheckCircle className="w-4 h-4" />Every team has bet this week.</p>
      ) : (
        <div className="space-y-2">
          {shown.map(t => (
            <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 bg-red-50 border border-red-500/20 rounded-lg px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">{t.team_name}</p>
                <p className="text-xs text-slate-600">
                  {t.anyoneCanBet ? 'Anyone can bet' : t.bettor ? `${t.bettor.name}'s turn` : 'No one set to bet'}
                  {t.captain?.name ? ` · Captain ${t.captain.name}` : ''}
                </p>
              </div>
              <div className="flex gap-2">
                {t.captain?.phone && (
                  <a href={whatsappUrl(nudgeText(t, comp), t.captain.phone)} target="_blank" rel="noopener noreferrer"
                    className="bg-white border border-gray-300 text-slate-700 px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1">
                    <MessageCircle className="w-3.5 h-3.5" />WhatsApp
                  </a>
                )}
                {canRemind && (
                  <button onClick={() => onRemind(t.id)} disabled={!!reminding}
                    className="bg-brand-700 hover:bg-brand-600 text-white px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 disabled:opacity-50">
                    {reminding === t.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bell className="w-3.5 h-3.5" />}Remind
                  </button>
                )}
              </div>
            </div>
          ))}
          {todo.length > SHOW && (
            <button onClick={() => setShowAll(v => !v)} className="w-full text-xs font-semibold text-brand-700 hover:text-brand-800 py-1.5">
              {showAll ? 'Show fewer' : `Show all ${todo.length} teams still to bet`}
            </button>
          )}
        </div>
      )}

      {done.length > 0 && (
        <details className="mt-3">
          <summary className="text-xs text-slate-500 cursor-pointer select-none">Show the {done.length} team{done.length === 1 ? '' : 's'} already in</summary>
          <div className="mt-2 space-y-1">
            {done.map(t => (
              <div key={t.id} className="flex items-center justify-between text-xs bg-gray-50 rounded-lg px-3 py-2">
                <span className="font-semibold text-slate-800 flex items-center gap-1.5"><CheckCircle className="w-3.5 h-3.5 text-green-600" />{t.team_name}</span>
                <span className="text-slate-500">{money(t.bet?.stake)}{t.bet?.by ? ` by ${first(t.bet.by)}` : ''} · {formatAuDateTime(t.bet?.submitted_at)}</span>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

export default function StillToBetCard({ board, loading, error, onRefresh, canRemind, onRemind, reminding }) {
  const comps = board || [];
  const todoCount = comps.reduce((n, c) => n + c.teams.filter(t => !t.betIn).length, 0);
  return (
    <div className="rounded-xl p-5 bg-white border border-gray-200">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <h3 className="font-bold text-slate-900 flex items-center gap-2"><Clock className="w-4 h-4 text-brand-700" />Still to bet this week</h3>
        <div className="flex items-center gap-2">
          {canRemind && todoCount > 1 && (
            <button onClick={() => onRemind(null)} disabled={!!reminding}
              className="bg-brand-700 hover:bg-brand-600 text-white px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 disabled:opacity-50">
              {reminding === 'all' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bell className="w-3.5 h-3.5" />}Remind all {todoCount}
            </button>
          )}
          <button onClick={onRefresh} aria-label="Refresh" className="text-slate-500 hover:text-slate-900 p-1.5"><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /></button>
        </div>
      </div>
      {error ? (
        <p className="text-sm text-red-700">Couldn’t load this week’s bets: {error}</p>
      ) : loading && !board ? (
        <p className="text-sm text-slate-500">Loading…</p>
      ) : comps.length === 0 ? (
        <p className="text-sm text-slate-500">No competition is taking bets right now.</p>
      ) : (
        <div className="space-y-6">
          {comps.map(c => <CompBoard key={c.competition.id} comp={c.competition} teams={c.teams} canRemind={canRemind} onRemind={onRemind} reminding={reminding} />)}
        </div>
      )}
      {canRemind && comps.length > 0 && (
        <p className="text-xs text-slate-500 mt-4">Reminders go out by themselves on Tuesday at 7 pm and Wednesday at 9 am. They only reach members who have switched on alerts.</p>
      )}
    </div>
  );
}
