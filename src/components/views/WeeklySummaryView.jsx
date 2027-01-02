import React, { useState, useEffect } from 'react';
import SwitcherDropdown from '../SwitcherDropdown.jsx';
import WeeklyRecapCard from '../WeeklyRecapCard.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { Page, PageHeader, Card } from '../ui.jsx';
import { weekResults } from '../../lib/weekResults.js';
import { weekStartDate } from '../../lib/auTime.js';
import { seasonState, seasonLabel } from '../../lib/season.js';
import { Share2 } from 'lucide-react';
import { summarise, fromLadderRows, resultsShareText } from '../../lib/resultsCard.js';
import { shareResultsImage } from '../../lib/resultsImage.js';

const money = (c) => `$${(c / 100).toLocaleString('en-AU', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

const LEG_DOT = { won: 'bg-green-600', lost: 'bg-red-500', void: 'bg-slate-400' };
const TAG = 'text-[11px] font-bold rounded-full px-2 py-0.5';

// Results: pick a week, read the match report, see how every team's bet went.
const WeeklySummaryView = () => {
  const {
    isLoggedIn,
    activeCompetitions, effectiveViewedCode, switchViewedCompetition,
    teamsInViewedComp, viewedMyTeam, switchViewedTeam,
    leaderboardTeams, myTeamName, currentWeekNum, showToast,
  } = useApp();
  const [sharing, setSharing] = useState(false);

  const comp = activeCompetitions.find(c => c.code === effectiveViewedCode);
  // Once the season is over, stop at its last week (every week is finished).
  const over = seasonState(comp).over;
  const thisWeek = over && comp?.weeks ? comp.weeks : currentWeekNum + 1;
  const lastFinished = over ? thisWeek : Math.max(1, thisWeek - 1);
  const [week, setWeek] = useState(lastFinished);
  // Jump to the latest finished week when the competition or the week changes.
  useEffect(() => { setWeek(lastFinished); }, [lastFinished, effectiveViewedCode]);

  const { rows, stats } = weekResults(leaderboardTeams, week);
  const isCurrent = !over && week === thisWeek;
  const weeks = Array.from({ length: Math.max(1, thisWeek) }, (_, i) => i + 1);
  const startLabel = comp?.start_date ? weekStartDate(comp.start_date, week) : null;

  // A picture of the week's results (top 3 and biggest win) for the group chat.
  const shareWeek = async () => {
    setSharing(true);
    try {
      const summary = summarise(fromLadderRows(leaderboardTeams), week);
      const how = await shareResultsImage(summary, comp?.name, resultsShareText(summary, comp?.name));
      if (how === 'downloaded') showToast?.('Picture saved. Post it in your group chat.', 'success');
    } catch (_) {
      showToast?.('Couldn’t make the picture. Try again.', 'error');
    } finally { setSharing(false); }
  };

  const result = (r) => {
    if (r.kind === 'won') return <><p className="font-display text-xl font-bold text-green-700 tabular-nums">+{money(r.returnCents)}</p><span className={`${TAG} bg-green-50 text-green-800`}>Won</span></>;
    if (r.kind === 'lost') return <><p className="font-display text-xl font-bold text-slate-400 tabular-nums">$0</p><span className={`${TAG} bg-gray-100 text-slate-500`}>Lost</span></>;
    if (r.kind === 'void') return <><p className="font-display text-xl font-bold text-slate-700 tabular-nums">{money(r.returnCents)}</p><span className={`${TAG} bg-gray-100 text-slate-600`}>Refunded</span></>;
    if (r.kind === 'running') return <><p className="font-display text-xl font-bold text-slate-900 tabular-nums">{r.toWinCents ? `${money(r.toWinCents)} to win` : 'Running'}</p><span className={`${TAG} bg-[#FDF2C4] text-[#7A5A00]`}>{r.legsLeft ? `${r.legsLeft} leg${r.legsLeft === 1 ? '' : 's'} to run` : 'Settling'}</span></>;
    return <span className="text-xs text-slate-400">No bet</span>;
  };

  return (
    <Page>
      <PageHeader
        eyebrow={[comp?.name, seasonLabel(comp)].filter(Boolean).join(' · ')}
        title="Results"
      />

      {(activeCompetitions.length > 1 || (isLoggedIn && teamsInViewedComp.length > 1)) && (
        <div className="flex flex-col sm:flex-row gap-2 mb-5">
          {activeCompetitions.length > 1 && (
            <SwitcherDropdown label="Competition" items={activeCompetitions} selectedValue={effectiveViewedCode} onSelect={switchViewedCompetition} />
          )}
          {isLoggedIn && teamsInViewedComp.length > 1 && (
            <SwitcherDropdown label="Team" items={teamsInViewedComp} selectedValue={viewedMyTeam?.id} onSelect={switchViewedTeam} valueKey="id" labelKey="team_name" />
          )}
        </div>
      )}

      {/* Week picker */}
      <div className="flex items-center gap-2 mb-4 -mx-4 px-4 sm:mx-0 sm:px-0 overflow-x-auto" role="tablist" aria-label="Week">
        {weeks.map(w => (
          <button
            key={w} role="tab" aria-selected={w === week} onClick={() => setWeek(w)}
            className={`flex-shrink-0 rounded-full px-3.5 py-1.5 text-sm font-semibold border transition-colors ${w === week ? 'bg-brand-800 border-brand-800 text-white' : 'bg-white border-gray-200 text-slate-700 hover:border-brand-300'}`}
          >
            {w === thisWeek && !over ? 'This week' : `Wk ${w}`}
          </button>
        ))}
        {startLabel && <span className="hidden sm:inline ml-auto pl-2 text-xs text-slate-500 whitespace-nowrap">Week of {startLabel}</span>}
      </div>

      <div className="grid lg:grid-cols-2 gap-4 items-start">
        <div className="space-y-4 min-w-0">
          {!isCurrent && comp?.id && <WeeklyRecapCard key={`${comp.id}-${week}`} competitionId={comp.id} weekNumber={week} />}

          {stats.bets > 0 && (
            <Card className="grid grid-cols-4 divide-x divide-gray-100 py-3 text-center">
              {[
                [stats.bets, stats.bets === 1 ? 'bet' : 'bets', 'text-slate-900'],
                [stats.won, 'won', 'text-green-700'],
                [stats.running, 'still running', 'text-slate-900'],
                [money(stats.paidOutCents), 'paid out', 'text-slate-900'],
              ].map(([v, l, c]) => (
                <div key={l} className="min-w-0 px-1">
                  <p className={`font-display text-2xl font-bold tabular-nums truncate ${c}`}>{v}</p>
                  <p className="text-xs text-slate-500">{l}</p>
                </div>
              ))}
            </Card>
          )}

          {!isCurrent && stats.bets > 0 && (
            <button
              type="button" onClick={shareWeek} disabled={sharing}
              className="w-full h-12 rounded-2xl bg-brand-800 hover:bg-brand-700 disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2"
            >
              <Share2 className="w-4 h-4" aria-hidden="true" /> {sharing ? 'Making the picture…' : `Share week ${week} results`}
            </button>
          )}
        </div>

        <Card className="overflow-hidden min-w-0">
          <p className="text-[11px] uppercase tracking-wider font-bold text-slate-500 px-4 pt-4 pb-2">{isCurrent ? 'This week so far' : 'How everyone did'}</p>
          {stats.bets === 0 ? (
            <p className="text-slate-500 text-sm px-4 pb-5">
              {isCurrent ? 'No bets in yet this week.' : `No bets went in for week ${week}.`}
            </p>
          ) : (
            <div className="divide-y divide-gray-100 border-t border-gray-100">
              {rows.map((r, i) => {
                const isMe = r.team.team === myTeamName;
                const legs = r.bet?.legs || [];
                return (
                  <div key={r.bet?.id || `${r.team.id}-${i}`} className={`flex items-center gap-3 px-4 py-3 ${isMe ? 'bg-[#FBF6E6]' : ''}`}>
                    <div className="min-w-0 flex-1">
                      <p className={`text-[15px] font-bold truncate ${r.kind === 'none' ? 'text-slate-400' : 'text-slate-900'}`}>
                        {r.team.team}
                        {isMe && <span className="ml-1.5 text-[10px] font-bold uppercase bg-gold-500 text-brand-950 rounded-full px-1.5 py-0.5 align-middle">You</span>}
                      </p>
                      {r.bet && (
                        <>
                          <p className="text-xs text-slate-500 truncate mt-0.5">
                            {[r.bet.submittedBy, legs.length > 1 ? `${legs.length}-leg multi` : String(r.bet.type || 'single').toLowerCase(), r.bet.stake].filter(Boolean).join(' · ')}
                          </p>
                          {legs.length > 0 && (
                            <span className="flex gap-[3px] mt-1.5" aria-label={legs.map((l, li) => `leg ${li + 1} ${l.status || 'pending'}`).join(', ')}>
                              {legs.map((l, li) => <span key={li} title={`${l.selection || `Leg ${li + 1}`}: ${l.status || 'pending'}`} className={`w-2 h-2 rounded-full ${LEG_DOT[l.status] || 'bg-slate-300'}`} />)}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                    <div className="text-right flex-shrink-0 flex flex-col items-end gap-1">{result(r)}</div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </Page>
  );
};

export default WeeklySummaryView;
