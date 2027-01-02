import React, { useState, useMemo, useEffect } from 'react';
import { betStatus } from '../../lib/betMath.js';
import { formatAuDateTime } from '../../lib/auTime.js';
import { Trophy, Users, Crown, ChevronDown, Star, Tv } from 'lucide-react';
import { ladderStandings, betOfTheWeek, teamForm, hasBetIn } from '../../lib/ladder.js';
import Badge from '../Badge.jsx';
import { seasonLabel, seasonState } from '../../lib/season.js';
import LegDot from '../LegDot.jsx';
import BetSlipCard from '../BetSlipCard.jsx';
import JackpotCard from '../JackpotCard.jsx';
import WinnersCard from '../WinnersCard.jsx';
import AwardsCard from '../AwardsCard.jsx';
import { PAYOUT_SPLITS } from '../../lib/jackpot.js';
import SwitcherDropdown from '../SwitcherDropdown.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { Page, PageHeader, Card, RankBadge, useCountdown } from '../ui.jsx';

const parseCurrency = (s) => {
  if (typeof s === 'number') return s;
  return parseFloat(String(s).replace(/[^0-9.\-]/g, '')) || 0;
};

// One shimmering placeholder row for the initial leaderboard load.
const SkeletonRow = () => (
  <div className="px-4 py-3.5 animate-pulse">
    <div className="flex items-center gap-2.5">
      <div className="w-8 h-8 rounded-full bg-gray-200 flex-shrink-0" />
      <div className="flex-1 space-y-1.5">
        <div className="h-3 bg-gray-200 rounded w-32" />
        <div className="h-2.5 bg-gray-100 rounded w-20" />
      </div>
      <div className="h-4 bg-gray-200 rounded w-16" />
    </div>
  </div>
);

const LeaderboardView = () => {
  const {
    isLoggedIn,
    activeCompetitions, effectiveViewedCode, switchViewedCompetition,
    teamsInViewedComp, viewedMyTeam, switchViewedTeam,
    enrichedLeaderboardTeams, myTeamName, currentWeekNum,
    nextWedCutoff, lastChecked, resultLog,
    calcCurrentWeek,
  } = useApp();

  const [selectedTeamIdx, setSelectedTeamIdx] = useState(null);
  // Show shimmer rows until the first data arrives (or a short grace period lapses).
  const [showSkeleton, setShowSkeleton] = useState(enrichedLeaderboardTeams.length === 0);
  useEffect(() => {
    if (enrichedLeaderboardTeams.length) { setShowSkeleton(false); return; }
    const t = setTimeout(() => setShowSkeleton(false), 1500);
    return () => clearTimeout(t);
  }, [enrichedLeaderboardTeams.length]);

  // Toggle a team row open, usable from click or keyboard.
  const toggleRow = (idx) => setSelectedTeamIdx(prev => (prev === idx ? null : idx));
  const rowKeyDown = (e, idx) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleRow(idx); }
  };

  const leaderTotal = useMemo(() => {
    if (!enrichedLeaderboardTeams.length) return 0;
    return Math.max(...enrichedLeaderboardTeams.map(t => parseCurrency(t.total)));
  }, [enrichedLeaderboardTeams]);

  const currentWeekNo = currentWeekNum + 1;
  const standings = useMemo(() => ladderStandings(enrichedLeaderboardTeams, currentWeekNo), [enrichedLeaderboardTeams, currentWeekNo]);
  const bestBet = useMemo(() => betOfTheWeek(enrichedLeaderboardTeams, currentWeekNo - 1), [enrichedLeaderboardTeams, currentWeekNo]);

  // "▲ 2" / "▼ 1" since last week. Arrow shape and colour both carry it.
  const Move = ({ move }) => (!move ? null : (
    <span className={`text-xs font-bold tabular-nums ${move > 0 ? 'text-green-700' : 'text-orange-700'}`} aria-label={move > 0 ? `Up ${move} since last week` : `Down ${-move} since last week`}>
      {move > 0 ? '▲' : '▼'} {Math.abs(move)}
    </span>
  ));

  // Recent form as small dots; colour and a title carry the result.
  const FORM_DOT = { won: 'bg-green-600', lost: 'bg-red-500', void: 'bg-slate-400', pending: 'bg-slate-300', none: 'bg-white border border-slate-300' };
  const FORM_WORD = { won: 'won', lost: 'lost', void: 'void', pending: 'still running', none: 'no bet' };
  const Form = ({ team }) => {
    const form = teamForm(team, currentWeekNo);
    if (!form.length) return null;
    return (
      <span className="inline-flex items-center gap-[3px]" aria-label={`Form: ${form.map(f => `week ${f.week} ${FORM_WORD[f.status]}`).join(', ')}`}>
        {form.map(f => <span key={f.week} title={`Week ${f.week}: ${FORM_WORD[f.status]}`} className={`w-2 h-2 rounded-full ${FORM_DOT[f.status]}`} />)}
      </span>
    );
  };
  // This week: the result once settled, otherwise whether the bet is in.
  const WeekTag = ({ team, weekBet, status }) => {
    if (weekBet && ['won', 'lost', 'void'].includes(status)) return <Badge status={status} />;
    return hasBetIn(team, currentWeekNo)
      ? <span className="text-[11px] font-bold rounded-full px-2 py-0.5 bg-brand-50 text-brand-800 whitespace-nowrap">✓ Bet in</span>
      : <span className="text-[11px] font-bold rounded-full px-2 py-0.5 bg-gray-100 text-slate-500 whitespace-nowrap">{closesIn ? 'Waiting' : 'No bet'}</span>;
  };

  const getComputedStatus = (weekBet) => betStatus(weekBet?.legs, weekBet?.overallStatus);

  const getRowBg = (isMe) => (isMe ? 'bg-[#FBF6E6]' : 'bg-white');

  const comp = activeCompetitions.find(c => c.code === effectiveViewedCode);
  // Places paid from the jackpot (0 until the host picks a prize split).
  const paidPlaces = PAYOUT_SPLITS[comp?.payout_structure]?.length || 0;
  const weekLabel = seasonLabel(comp) || '';
  const closesIn = useCountdown(nextWedCutoff);
  const teamsIn = enrichedLeaderboardTeams.filter(t => hasBetIn(t, currentWeekNo)).length;
  const subtitle = seasonState(comp).over ? 'Final ladder' : [
    closesIn ? `Bets close ${formatAuDateTime(nextWedCutoff)}` : 'Bets closed for this week',
    enrichedLeaderboardTeams.length ? `${teamsIn} of ${enrichedLeaderboardTeams.length} teams in` : null,
  ].filter(Boolean).join(' · ');

  return (
    <Page>
        <PageHeader
          eyebrow={[comp?.name, weekLabel].filter(Boolean).join(' · ')}
          title="Ladder"
          subtitle={subtitle}
          actions={comp?.code ? (
            <a href={`/?tv=${encodeURIComponent(comp.code)}`} target="_blank" rel="noopener noreferrer"
              className="hidden md:inline-flex items-center gap-1.5 bg-white border border-gray-300 hover:border-brand-400 text-slate-700 hover:text-brand-800 font-semibold rounded-full px-4 py-2 text-sm transition-colors">
              <Tv className="w-4 h-4" aria-hidden="true" /> Pub TV screen
            </a>
          ) : null}
        />
        {lastChecked && (
          <p className="text-slate-400 text-xs -mt-4 mb-4" title={resultLog.slice(0, 3).map(l => `${l.time} — ${l.message}`).join('\n')}>
            Results last checked {lastChecked.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}
          </p>
        )}

        {/* Competition switcher */}
        {activeCompetitions.length > 1 && (
          <SwitcherDropdown
            label="Competition"
            items={activeCompetitions}
            selectedValue={effectiveViewedCode}
            onSelect={switchViewedCompetition}
            className="mb-3"
          />
        )}

        {/* Team toggle */}
        {isLoggedIn && teamsInViewedComp.length > 1 && (
          <SwitcherDropdown
            label="Team"
            items={teamsInViewedComp}
            selectedValue={viewedMyTeam?.id}
            onSelect={switchViewedTeam}
            valueKey="id"
            labelKey="team_name"
            className="mb-3"
          />
        )}

        {seasonState(comp).over
          ? <WinnersCard comp={comp} teams={enrichedLeaderboardTeams} className="mb-4" />
          : <JackpotCard comp={comp} compact className="mb-4" />}

        {bestBet && (
          <div className="bg-brand-900 text-white rounded-2xl p-4 mb-4 flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-gold-500 text-brand-950 flex items-center justify-center flex-shrink-0"><Star className="w-5 h-5" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] uppercase tracking-wider font-bold text-brand-200">Bet of the week · Week {bestBet.bet.weekNumber}</p>
              <p className="text-sm font-bold truncate">{bestBet.team.team} · {bestBet.bet.legs?.length > 1 ? `${bestBet.bet.legs.length}-leg ${String(bestBet.bet.type || 'multi').toLowerCase()}` : (bestBet.bet.type || 'Bet')}</p>
              <p className="text-xs text-brand-100 truncate">{[bestBet.bet.combinedOdds ? `${bestBet.bet.stake} at $${Number(bestBet.bet.combinedOdds).toFixed(2)}` : bestBet.bet.stake, bestBet.bet.submittedBy ? `by ${bestBet.bet.submittedBy.split(/\s+/)[0]}` : null].filter(Boolean).join(' · ')}</p>
            </div>
            <span className="font-display text-2xl font-bold text-gold-300 tabular-nums whitespace-nowrap">+${(bestBet.profitCents / 100).toLocaleString('en-AU', { maximumFractionDigits: 0 })}</span>
          </div>
        )}

        {/* ── DESKTOP COLUMN HEADERS (hidden on mobile) ── */}
        <Card className="overflow-hidden">
        <div className="hidden md:grid grid-cols-12 gap-2 px-4 py-2.5 border-b border-gray-100 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
          <div className="col-span-1">#</div>
          <div className="col-span-3">Team</div>
          <div className="col-span-1 text-right">Total</div>
          <div className="col-span-1 text-right">Behind</div>
          <div className="col-span-2 pl-3 border-l border-gray-200">Form</div>
          <div className="col-span-4">This week</div>
        </div>

        {/* ── TEAM ROWS ── */}
        <div className="divide-y divide-gray-100">
          {enrichedLeaderboardTeams.length === 0 && showSkeleton && (
            <>{[0, 1, 2, 3, 4].map(i => <SkeletonRow key={i} />)}</>
          )}
          {enrichedLeaderboardTeams.length === 0 && !showSkeleton && (
            <div className="text-center py-16">
              <Trophy className="w-16 h-16 text-brand-700/30 mb-4 mx-auto" />
              <p className="text-slate-500 font-semibold text-lg">No teams yet</p>
              <p className="text-slate-500 text-sm mt-1">Teams will appear here once they register and submit bets.</p>
            </div>
          )}
          {enrichedLeaderboardTeams.map((team, idx) => {
            const isMe = isLoggedIn && team.team === myTeamName;
            const currentWeek = currentWeekNum + 1;
            const weekBet = team.bets.find(b => b.weekNumber === currentWeek && !b.rejected) || null;
            const rowId = team.id || idx;
            const isOpen = selectedTeamIdx === rowId;
            const computedStatus = getComputedStatus(weekBet);
            const rowBg = getRowBg(isMe);
            const teamTotal = parseCurrency(team.total);
            const behind = leaderTotal - teamTotal;
            const st = standings.get(team.id) || { rank: team.rank, tied: false, move: 0 };
            const levelLabel = st.tied ? (st.rank === 1 ? 'Joint leader' : 'Level') : (team.rank === 1 ? 'Leader' : '—');

            return (
              <React.Fragment key={rowId}>
              {(() => {
                // Line under the last paid place; teams tied on that place stay above it.
                if (!paidPlaces || idx === 0) return null;
                const prev = standings.get(enrichedLeaderboardTeams[idx - 1].id);
                if (!prev || prev.rank > paidPlaces || st.rank <= paidPlaces) return null;
                return (
                  <div role="separator" aria-label={`Teams above this line are in the money. Top ${paidPlaces} paid.`} className="px-4 py-1.5 bg-brand-50 border-t border-dashed border-brand-300 text-[11px] font-bold uppercase tracking-wider text-brand-800 flex items-center justify-between">
                    <span>In the money above this line</span>
                    <span className="normal-case tracking-normal font-semibold text-brand-700">{paidPlaces === 1 ? 'Winner takes all' : `Top ${paidPlaces} paid`}</span>
                  </div>
                );
              })()}
              <div className={rowBg}>

                {/* ── MOBILE CARD (shown below md) ── */}
                <div
                  className="md:hidden cursor-pointer active:bg-gray-100/60 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
                  role="button" tabIndex={0} aria-expanded={isOpen}
                  aria-label={`${team.team}, ${st.tied ? 'equal ' : 'rank '}${st.rank}, ${team.total}. Tap to ${isOpen ? 'collapse' : 'expand'} details`}
                  onClick={() => toggleRow(rowId)}
                  onKeyDown={(e) => rowKeyDown(e, rowId)}
                >
                  {/* Top row: rank, name, total */}
                  <div className="flex items-center gap-3 px-4 pt-3 pb-0.5">
                    <RankBadge rank={st.rank} tied={st.tied} />
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-sm truncate flex items-center gap-1">
                        {team.team}
                        {isMe && <span className="text-[10px] font-bold uppercase bg-gold-500 text-brand-950 rounded-full px-1.5 py-0.5 flex-shrink-0">You</span>}
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <div className="font-display font-bold text-slate-900 text-xl leading-tight tabular-nums">{team.total}</div>
                    </div>
                  </div>

                  {/* Bottom row: behind, members, status, chevron */}
                  <div className="flex items-center gap-2 pl-[60px] pr-4 pb-3">
                    <Move move={st.move} />
                    {st.move !== 0 && <span className="text-slate-300 text-xs" aria-hidden="true">·</span>}
                    {behind > 0 ? (
                      <span className="text-slate-500 text-xs font-semibold">
                        ${behind.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} behind
                      </span>
                    ) : (
                      <span className="text-green-700 text-xs font-bold">{levelLabel === '—' ? 'Leader' : levelLabel}</span>
                    )}
                    <span className="ml-1"><Form team={team} /></span>
                    <div className="ml-auto flex items-center gap-1.5">
                      <WeekTag team={team} weekBet={weekBet} status={computedStatus} />
                      <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                    </div>
                  </div>
                </div>

                {/* ── DESKTOP ROW (shown at md+) ── */}
                <div
                  className="hidden md:grid grid-cols-12 gap-2 items-center px-4 py-3 cursor-pointer hover:bg-gray-50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
                  role="button" tabIndex={0} aria-expanded={isOpen}
                  aria-label={`${team.team}, ${st.tied ? 'equal ' : 'rank '}${st.rank}, ${team.total}. Activate to ${isOpen ? 'collapse' : 'expand'} details`}
                  onClick={() => toggleRow(rowId)}
                  onKeyDown={(e) => rowKeyDown(e, rowId)}
                >
                  <div className="col-span-1">
                    <RankBadge rank={st.rank} tied={st.tied} />
                  </div>
                  <div className="col-span-3 min-w-0 pl-1">
                    <div className="font-bold text-sm truncate flex items-center gap-1">
                      {team.team}
                      {isMe && <span className="text-[10px] font-bold uppercase bg-gold-500 text-brand-950 rounded-full px-1.5 py-0.5 flex-shrink-0">You</span>}
                    </div>
                    {st.move !== 0 && <div className="text-xs"><Move move={st.move} /></div>}
                  </div>
                  <div className="col-span-1 text-right">
                    <div className="font-display font-bold text-slate-900 text-lg tabular-nums">{team.total}</div>
                  </div>
                  <div className="col-span-1 text-right">
                    {behind > 0
                      ? <span className="text-slate-500 text-xs font-semibold">${behind.toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      : <span className="text-green-700 text-xs font-bold">{levelLabel}</span>
                    }
                  </div>
                  <div className="col-span-2 pl-3 border-l border-gray-200"><Form team={team} /></div>
                  <div className="col-span-4">
                    {weekBet ? (
                      <div className="flex items-center gap-2 flex-wrap">
                        <WeekTag team={team} weekBet={weekBet} status={computedStatus} />
                        <span className="text-slate-700 text-xs font-semibold">{weekBet.legs?.length > 1 ? `${weekBet.legs.length}-leg multi` : (weekBet.type || 'Bet')} · {weekBet.stake}</span>
                        {weekBet.legs?.length > 0 && (
                          <div className="flex gap-1 flex-wrap">
                            {weekBet.legs.map((leg, li) => <LegDot key={li} leg={leg} />)}
                          </div>
                        )}
                      </div>
                    ) : <WeekTag team={team} weekBet={null} status={null} />}
                  </div>
                </div>

                {/* ── EXPANDED DETAIL (shared mobile + desktop) ── */}
                {isOpen && (
                  <div className="border-t border-gray-100 bg-gray-50 px-4 py-3">
                    {/* All bets grid for mobile season view */}
                    {team.bets?.length > 0 && (
                      <div className="mb-3 pb-3 border-b border-gray-200">
                        <p className="text-slate-500 text-xs uppercase tracking-wider mb-2">Every bet this season</p>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                          {team.bets.map((bet, bi) => {
                            const st = getComputedStatus(bet);
                            return (
                              <div key={bi} className="bg-white rounded-lg border border-gray-200 p-2">
                                <div className="flex items-center justify-between mb-1">
                                  <span className="text-xs font-semibold text-slate-600">Wk {bet.weekNumber}</span>
                                  <Badge status={st} />
                                </div>
                                <div className="text-xs text-slate-500">{bet.stake} → {bet.estimatedReturn || 'N/A'}</div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Member roster */}
                    {team.memberList?.length > 0 && (
                      <div className="mb-3 pb-3 border-b border-gray-200">
                        <p className="text-slate-500 text-xs uppercase tracking-wider mb-2 flex items-center gap-1"><Users className="w-3 h-3" /> Members</p>
                        <div className="flex flex-wrap gap-2">
                          {team.memberList.map((m, mi) => (
                            <div key={mi} className="flex items-center gap-1.5 bg-gray-100 rounded-full px-2.5 py-1">
                              <div className="w-5 h-5 rounded-full bg-brand-500/20 border border-brand-200 flex items-center justify-center text-brand-600 font-bold text-xs flex-shrink-0">
                                {(m.name || m).charAt(0).toUpperCase()}
                              </div>
                              <span className="text-xs text-slate-700 font-medium">{m.name || m}</span>
                              {m.role === 'captain' && <Crown className="w-3 h-3 text-brand-600" />}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Current week bet slip */}
                    {weekBet ? <BetSlipCard bet={weekBet} /> : <p className="text-slate-400 text-sm italic text-center py-4">No bet submitted this week</p>}
                  </div>
                )}
              </div>
              </React.Fragment>
            );
          })}
        </div>
        </Card>
        {enrichedLeaderboardTeams.length > 0 && currentWeekNo > 1 && (
          <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-slate-500 mt-3" aria-hidden="true">
            <span className="font-semibold">Form, oldest first:</span>
            {['won', 'lost', 'pending', 'none'].map(k => (
              <span key={k} className="inline-flex items-center gap-1"><span className={`w-2 h-2 rounded-full ${FORM_DOT[k]}`} />{FORM_WORD[k]}</span>
            ))}
            <span>· Tap a team to see every bet</span>
          </p>
        )}

        <AwardsCard teams={enrichedLeaderboardTeams} over={seasonState(comp).over} className="mt-5" />
    </Page>
  );
};

export default LeaderboardView;
