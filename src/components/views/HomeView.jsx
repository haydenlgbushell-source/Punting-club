import React, { useState } from 'react';
import { ArrowRight, Building2, MessageCircle, Bell } from 'lucide-react';
import { Page, PageHeader, Card, RankBadge, btn, useCountdown } from '../ui.jsx';
import WeeklyRecapCard from '../WeeklyRecapCard.jsx';
import { budgetHeadline } from '../BetBudget.jsx';
import JackpotCard from '../JackpotCard.jsx';
import WinnersCard from '../WinnersCard.jsx';
import { jackpotFor, formatDollars } from '../../lib/jackpot.js';
import { whatsappUrl, remindMessage } from '../../lib/share.js';
import { ladderStandings } from '../../lib/ladder.js';
import { weekActivity, betLabel, timeAgo } from '../../lib/weekActivity.js';
import { formatAuDateTime, formatAuDate } from '../../lib/auTime.js';
import { seasonLabel, openCompetitions } from '../../lib/season.js';
import { ordinal } from '../../lib/bettingOrder.js';
import { useApp } from '../../context/AppContext.jsx';

const HomeView = ({
  setCreateTeamForm, setCreateTeamError,
  setJoinTeamCode, setJoinTeamError, setJoinTeamSuccess,
  setTeamModalTab, setPrivateCompLookup, setPrivateCompLookupError,
  setShowCreateTeamModal,
  setRequestCompStep, setRequestCompForm, setRequestCompSuccess,
  setRequestCompError, setShowRequestCompModal,
}) => {
  const {
    isLoggedIn, currentUser, viewedRole, navigateTo, setShowSignupModal, setSignupMode, activeCompetitions,
    effectiveViewedCode, myTeamName, myTeamData, enrichedLeaderboardTeams, teamMembers,
    currentWeekNum, currentBettor, anyoneCanBet, seasonOver, nextWedCutoff, setShowBetAnalyzer, calcCurrentWeek, myBetBudget,
    pushStatus, pushBusy, togglePush, seasonNotStarted, seasonStartsOn,
  } = useApp();
  const [pushPromptHidden, setPushPromptHidden] = useState(() => {
    try { return localStorage.getItem('pc_push_prompt_hidden') === '1'; } catch (_) { return false; }
  });
  const hidePushPrompt = () => {
    setPushPromptHidden(true);
    try { localStorage.setItem('pc_push_prompt_hidden', '1'); } catch (_) { /* private mode */ }
  };
  const closesIn = useCountdown(nextWedCutoff);

  const openCompetitionModal = () => {
    setCreateTeamForm({ teamName: currentUser?.teamName || '', competitionCode: '', buyInMode: 'split' });
    setCreateTeamError(null);
    setJoinTeamCode('');
    setJoinTeamError(null);
    setJoinTeamSuccess(null);
    setTeamModalTab(viewedRole === 'captain' ? 'create' : 'join');
    setPrivateCompLookup(null);
    setPrivateCompLookupError(null);
    setShowCreateTeamModal(true);
  };
  const openRequestComp = () => {
    setRequestCompStep(1);
    setRequestCompForm({
      contactName: isLoggedIn ? `${currentUser?.firstName || currentUser?.first_name || ''} ${currentUser?.lastName || currentUser?.last_name || ''}`.trim() : '',
      contactPhone: isLoggedIn ? (currentUser?.phone || '') : '',
      contactEmail: isLoggedIn ? (currentUser?.email || '') : '',
      pubName: '', compName: '', estimatedTeams: '',
      preferredStartDate: '', preferredEndDate: '',
      buyIn: '', isPrivate: false, notes: '',
    });
    setRequestCompSuccess(false);
    setRequestCompError(null);
    setShowRequestCompModal(true);
  };

  const featuredComp =
    (isLoggedIn && activeCompetitions.find(c => c.code === (effectiveViewedCode || currentUser?.competitionCode))) ||
    // Logged out: only show a competition that's still running.
    openCompetitions(activeCompetitions)[0] || null;

  // ── Logged-in home: a dashboard for this week ──────────────────────────
  if (isLoggedIn) {
    const comp = activeCompetitions.find(c => c.code === effectiveViewedCode);
    const weekNo = comp?.start_date ? calcCurrentWeek(comp.start_date) : null;
    const weekBets = (myTeamData?.bets || []).filter(b => b.weekNumber === currentWeekNum + 1);
    // A rejected bet doesn't count: the week reads as if it was never placed.
    const thisWeekBets = weekBets.filter(b => !b.rejected);
    const rejectedBets = weekBets.filter(b => b.rejected);
    const myName = `${currentUser?.firstName || ''} ${currentUser?.lastName || ''}`.trim();
    const bettorMember = currentBettor ? teamMembers.find(m => m.name === currentBettor && m.role !== 'pending') : null;
    const myTurn = !!currentBettor && (bettorMember ? bettorMember.user_id === currentUser?.id : currentBettor === myName);
    const bettorFirst = (currentBettor || '').split(/\s+/)[0];
    const outOfBudget = !!(myBetBudget && myBetBudget.leftCents <= 0);
    // Someone else's turn, no bet yet, bets still open: offer a one-tap nudge.
    const canRemind = !myTurn && !!currentBettor && thisWeekBets.length === 0 && !!closesIn;
    const remindHref = canRemind
      ? whatsappUrl(remindMessage({ name: currentBettor, teamName: myTeamName, url: `${window.location.origin}/?nav=team` }), bettorMember?.users?.phone)
      : null;
    const standings = ladderStandings(enrichedLeaderboardTeams, currentWeekNum + 1);
    const ladder = enrichedLeaderboardTeams.slice(0, 6);
    const meIdx = enrichedLeaderboardTeams.findIndex(t => t.team === myTeamName);
    const meOnLadder = meIdx >= 0 ? enrichedLeaderboardTeams[meIdx] : null;
    const activity = weekActivity(enrichedLeaderboardTeams, currentWeekNum + 1);
    const closesLabel = seasonOver || seasonNotStarted ? null : closesIn ? `closes ${formatAuDateTime(nextWedCutoff)}` : 'bets closed';

    const headline = seasonOver ? 'Season finished'
      : seasonNotStarted ? `Season starts ${seasonStartsOn}`
      : thisWeekBets.length > 0
      ? (thisWeekBets.length === 1 ? "Bet's in this week" : `${thisWeekBets.length} bets in this week`)
      : myTurn ? "You're up this week"
      : currentBettor ? `It's ${bettorFirst}'s turn to bet`
      : anyoneCanBet ? 'Anyone can bet this week' : 'No bet in yet';
    const subline = seasonOver
      ? (meOnLadder?.rank ? `${myTeamName} finished ${ordinal(meOnLadder.rank)} with ${meOnLadder.total}` : 'Thanks for playing')
      : seasonNotStarted ? 'Betting opens on the first day. Get your team sorted before then.'
      : [
      myBetBudget ? budgetHeadline(myBetBudget).replace(' this week', thisWeekBets.length ? ' this week' : ' to bet') : null,
      thisWeekBets.length === 0 ? 'no bet placed yet' : null,
      !closesIn ? 'bets reopen Wednesday midday' : null,
    ].filter(Boolean).join(' · ');

    const ladderRow = (t, i, extraClass = '') => {
      const st = standings.get(t.id);
      const isMe = t.team === myTeamName;
      return (
        <div key={t.id || t.team} className={`flex items-center gap-3 py-2.5 px-4 ${isMe ? 'bg-[#FBF6E6]' : ''} ${extraClass}`}>
          <RankBadge rank={st?.rank ?? t.rank} tied={!!st?.tied} />
          <span className="min-w-0 truncate font-semibold text-sm text-slate-900">{t.team}</span>
          {isMe && <span className="text-[10px] font-bold uppercase bg-gold-500 text-brand-950 rounded-full px-1.5 py-0.5 flex-shrink-0">You</span>}
          {st?.move > 0 && <span className="text-xs font-bold text-emerald-600 flex-shrink-0" aria-label={`Up ${st.move}`}>▲{st.move}</span>}
          {st?.move < 0 && <span className="text-xs font-bold text-red-600 flex-shrink-0" aria-label={`Down ${-st.move}`}>▼{-st.move}</span>}
          <span className="ml-auto font-display text-lg font-bold tabular-nums text-slate-900">{t.total}</span>
        </div>
      );
    };

    return (
      <Page>
        <PageHeader
          eyebrow={[comp?.name, seasonLabel(comp)].filter(Boolean).join(' · ')}
          title={`G'day, ${currentUser?.firstName || 'mate'}`}
        />

        {seasonOver && <WinnersCard comp={comp} teams={enrichedLeaderboardTeams} className="mb-4" />}

        <div className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-4 items-start">
          <div className="min-w-0 space-y-4">
            {/* This week, for your team */}
            <div className="relative overflow-hidden bg-brand-800 text-white rounded-2xl p-5 sm:p-6 sm:flex sm:items-center sm:gap-6">
              <div aria-hidden="true" className="absolute -right-12 -top-16 w-44 h-44 rounded-full bg-white/[0.07]" />
              <div className="relative min-w-0 flex-1">
                <p className="font-display text-[13px] uppercase tracking-[0.12em] font-bold text-gold-500 truncate">{[myTeamName, closesLabel].filter(Boolean).join(' · ')}</p>
                <p className="font-display text-[32px] sm:text-4xl font-bold leading-[1.05] mt-1">{headline}</p>
                {subline && <p className={`text-[15px] mt-1 ${outOfBudget ? 'text-red-200' : 'text-brand-100'}`}>{subline}</p>}
              </div>
              <div className="relative mt-4 sm:mt-0 sm:w-60 flex-shrink-0 flex flex-col gap-2">
                {seasonNotStarted ? (
                  <button onClick={() => navigateTo('team')} className={`${btn.primary} w-full !rounded-xl !py-3.5 !text-[15px]`}>My team <ArrowRight className="w-4 h-4" /></button>
                ) : seasonOver ? (
                  <button onClick={() => navigateTo('leaderboard')} className={`${btn.primary} w-full !rounded-xl !py-3.5 !text-[15px]`}>Final ladder <ArrowRight className="w-4 h-4" /></button>
                ) : remindHref ? (
                  <>
                    <a href={remindHref} target="_blank" rel="noopener noreferrer" className={`${btn.primary} w-full !rounded-xl !py-3.5 !text-[15px]`}><MessageCircle className="w-4 h-4" /> Remind {bettorFirst}</a>
                    {!outOfBudget && (
                      <button onClick={() => setShowBetAnalyzer(true)} className="text-sm font-semibold text-brand-100 hover:text-white py-1">Bet anyway</button>
                    )}
                  </>
                ) : !outOfBudget ? (
                  <button onClick={() => setShowBetAnalyzer(true)} className={`${btn.primary} w-full !rounded-xl !py-3.5 !text-[15px]`}>
                    {thisWeekBets.length > 0 ? 'Add another bet' : myTurn || anyoneCanBet ? "Place this week's bet" : 'Submit a bet'}
                  </button>
                ) : (
                  <button onClick={() => navigateTo('team')} className="inline-flex items-center justify-center gap-1.5 border border-white/25 hover:border-white/50 text-white font-semibold rounded-xl px-5 py-3 text-sm transition-colors">My team <ArrowRight className="w-4 h-4" /></button>
                )}
              </div>
            </div>

            {!seasonOver && rejectedBets.map(b => {
              const legs = b.legs?.length || 0;
              const what = b.type === 'single' || legs <= 1 ? 'single' : `${legs}-leg multi`;
              const who = b.submittedBy ? `${b.submittedBy.split(/\s+/)[0]}'s ` : '';
              return (
                <div key={b.id} className="bg-white border border-red-200 border-l-4 border-l-red-700 rounded-2xl p-4 sm:p-5">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-red-800 bg-red-50 rounded-full px-2.5 py-1">Bet rejected</span>
                    {b.submittedAtIso && <span className="ml-auto text-xs text-slate-500">{formatAuDate(b.submittedAtIso)}</span>}
                  </div>
                  <p className="font-bold text-slate-900 mt-2">{who}{what} · {b.stake}</p>
                  <p className="text-sm text-slate-700 mt-1 leading-relaxed">
                    {b.rejectionReason ? <><b>Reason from the club:</b> “{b.rejectionReason}”</> : 'The club didn’t give a reason. Ask your captain or the pub.'}
                  </p>
                  <p className="text-sm text-slate-500 mt-2">It doesn’t count on the ladder{closesIn ? <>, and your team’s <b>{b.stake}</b> is back for this week</> : ''}.</p>
                  {closesIn && (
                    <button onClick={() => setShowBetAnalyzer(true)} className={`${btn.primary} w-full !rounded-xl !py-3 !text-[15px] mt-3`}>Upload the slip again</button>
                  )}
                </div>
              );
            })}

            {pushStatus === 'off' && !pushPromptHidden && (
              <Card className="p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <span className="w-10 h-10 rounded-xl bg-brand-800 text-gold-500 flex items-center justify-center flex-shrink-0"><Bell className="w-5 h-5" /></span>
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900">Get told on your phone</p>
                    <p className="text-sm text-slate-500">When a teammate bets, when a bet wins, or if one is rejected</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 mt-3">
                  <button disabled={pushBusy} onClick={togglePush} className={`${btn.primary} !rounded-xl !py-2.5`}>{pushBusy ? 'Turning on…' : 'Turn on'}</button>
                  <button onClick={hidePushPrompt} className="rounded-xl border border-gray-300 font-semibold text-slate-700 hover:bg-gray-50 py-2.5">Not now</button>
                </div>
              </Card>
            )}
            {pushStatus === 'ios-install' && !pushPromptHidden && (
              <Card className="p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <span className="w-10 h-10 rounded-xl bg-brand-800 text-gold-500 flex items-center justify-center flex-shrink-0"><Bell className="w-5 h-5" /></span>
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900">Want alerts on your iPhone?</p>
                    <p className="text-sm text-slate-500">Tap Share, then “Add to Home Screen”. Open Punt Club from there and turn alerts on.</p>
                  </div>
                </div>
                <button onClick={hidePushPrompt} className="mt-3 w-full rounded-xl border border-gray-300 font-semibold text-slate-700 hover:bg-gray-50 py-2.5">Got it</button>
              </Card>
            )}

            <JackpotCard comp={comp} compact className="lg:hidden" />

            <div className="grid md:grid-cols-2 gap-4">
              {/* This week across the competition */}
              {activity.total > 0 && !seasonOver && (
                <Card className="p-4 sm:p-5">
                  <div className="flex items-center gap-2">
                    <p className="text-[11px] uppercase tracking-wider font-bold text-slate-500">This week in the comp</p>
                    <span className="ml-auto text-xs font-bold text-brand-700">{activity.inCount} of {activity.total} in</span>
                  </div>
                  <div className="h-2 rounded-full bg-gray-100 overflow-hidden mt-2.5 mb-3" aria-hidden="true">
                    <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.round(activity.inCount / activity.total * 100)}%` }} />
                  </div>
                  {activity.recent.length === 0 ? (
                    <p className="text-sm text-slate-500">No bets in yet this week.</p>
                  ) : (
                    <ul className="space-y-2">
                      {activity.recent.map(({ team, bet }) => (
                        <li key={bet.id} className="flex items-center gap-2 text-sm min-w-0">
                          <span className="w-2 h-2 rounded-full bg-brand-500 flex-shrink-0" aria-hidden="true" />
                          <span className="font-semibold text-slate-900 truncate">{team.team}</span>
                          <span className="text-slate-500 truncate">{betLabel(bet)}</span>
                          <span className="ml-auto text-xs text-slate-400 flex-shrink-0">{timeAgo(bet.submittedAtIso)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {activity.waiting.length > 0 && activity.waiting.length <= 3 && (
                    <p className="text-xs text-slate-500 mt-2.5">Waiting on {activity.waiting.map(t => t.team).join(', ')}</p>
                  )}
                </Card>
              )}

              {/* Latest match report */}
              {featuredComp && <WeeklyRecapCard key={featuredComp.id} competitionId={featuredComp.id} />}
            </div>
          </div>

          {/* Right column on desktop; below on phones */}
          <div className="space-y-4">
            <JackpotCard comp={comp} compact className="hidden lg:flex" />
            <Card className="overflow-hidden">
              <div className="flex items-center px-4 pt-4 pb-1.5">
                <p className="text-[11px] uppercase tracking-wider font-bold text-slate-500">Ladder</p>
                <button onClick={() => navigateTo('leaderboard')} className="ml-auto text-sm font-semibold text-brand-700 hover:text-brand-900 flex items-center gap-1">See all <ArrowRight className="w-3.5 h-3.5" /></button>
              </div>
              {ladder.length === 0 ? (
                <p className="text-slate-500 text-sm py-6 text-center">The ladder fills in once teams have joined.</p>
              ) : (
                <div className="pb-2">
                  {/* Phones: top 3 (plus you); desktop: top 6 */}
                  {ladder.map((t, i) => ladderRow(t, i, i >= 3 ? (t.team === myTeamName ? '' : 'hidden lg:flex') : ''))}
                  {meIdx >= 6 && ladderRow(meOnLadder, meIdx)}
                </div>
              )}
            </Card>
            <nav aria-label="More" className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-sm font-semibold text-brand-700">
              <button onClick={() => navigateTo('competition')} className="py-1 hover:text-brand-900">Rules</button>
              <button onClick={() => navigateTo('faq')} className="py-1 hover:text-brand-900">FAQ</button>
              <button onClick={openCompetitionModal} className="py-1 hover:text-brand-900">{viewedRole === 'captain' ? 'Enter another competition' : 'Join another team'}</button>
              <button onClick={openRequestComp} className="py-1 hover:text-brand-900 inline-flex items-center gap-1.5"><Building2 className="w-3.5 h-3.5" /> Run a comp at your pub</button>
            </nav>
          </div>
        </div>
      </Page>
    );
  }


  // ── Logged-out home ────────────────────────────────────────────────────
  const featuredJackpot = jackpotFor(featuredComp);
  const featuredLeader = !isLoggedIn && featuredComp?.code === effectiveViewedCode ? enrichedLeaderboardTeams[0] : null;
  return (
    <>
      <section className="bg-brand-950 text-white px-4 sm:px-6 pt-8 sm:pt-14 pb-10 sm:pb-14">
        <div className="max-w-5xl mx-auto grid md:grid-cols-[minmax(0,1fr)_380px] gap-8 md:gap-12 items-center">
          <div>
            <p className="font-display text-[13px] sm:text-sm font-bold tracking-[0.14em] uppercase text-gold-500 mb-3">Your pub's weekly punting comp</p>
            <h1 className="text-[44px] sm:text-6xl lg:text-7xl font-bold leading-[1.0] mb-4">
              Bet as a team.<br />Take turns.<br /><span className="text-gold-500">Win the jackpot.</span>
            </h1>
            <p className="text-[15px] sm:text-lg text-brand-100 mb-7 max-w-xl leading-relaxed">
              Each week one mate places the team's bet. Winnings build up on the ladder, and the top teams split the jackpot at season's end.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 max-w-md sm:max-w-none">
              <button onClick={() => { setSignupMode('join'); setShowSignupModal(true); }} className={`${btn.primary} !px-8 !py-3.5 !text-base`}>
                Join with a team code <ArrowRight className="w-4 h-4" />
              </button>
              <button onClick={() => { setSignupMode('create'); setShowSignupModal(true); }} className="inline-flex items-center justify-center gap-1.5 border border-white/25 hover:border-white/50 text-white font-semibold rounded-full px-8 py-3.5 text-base transition-colors">
                Start a new team
              </button>
            </div>
          </div>

          {/* What's on right now */}
          {featuredComp && (
            <div className="bg-white text-slate-900 rounded-2xl p-5 shadow-xl shadow-black/20">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold rounded-full px-2.5 py-1 bg-brand-50 text-brand-800"><span className="w-1.5 h-1.5 rounded-full bg-green-600" aria-hidden="true" />Live now</span>
                {seasonLabel(featuredComp) && <span className="ml-auto text-xs text-slate-500">{seasonLabel(featuredComp)}</span>}
              </div>
              <p className="font-bold text-lg mt-2.5 leading-snug">{featuredComp.name}</p>
              <p className="text-sm text-slate-500">{[featuredComp.team_count ? `${featuredComp.team_count} team${featuredComp.team_count === 1 ? '' : 's'}` : null, 'bets close Wednesday midday'].filter(Boolean).join(' · ')}</p>
              <div className="flex items-end gap-3 mt-4">
                {featuredJackpot && (
                  <div>
                    <p className="text-[11px] uppercase tracking-wider font-bold text-slate-500">Season jackpot</p>
                    <p className="font-display text-4xl font-bold text-brand-800 tabular-nums leading-none mt-1">{formatDollars(featuredJackpot.total)}</p>
                  </div>
                )}
                {featuredLeader && (
                  <div className="ml-auto text-right min-w-0">
                    <p className="text-[11px] uppercase tracking-wider font-bold text-slate-500">Leading</p>
                    <p className="font-bold text-sm truncate">{featuredLeader.team}</p>
                    <p className="text-xs text-slate-500 tabular-nums">{featuredLeader.total}</p>
                  </div>
                )}
              </div>
              <button onClick={() => navigateTo('leaderboard')} className="mt-4 w-full text-sm font-semibold text-brand-700 hover:text-brand-900 inline-flex items-center justify-center gap-1 border-t border-gray-100 pt-3">See the ladder <ArrowRight className="w-3.5 h-3.5" /></button>
            </div>
          )}
        </div>
      </section>

      <section className="px-4 sm:px-6 py-10">
        <div className="max-w-5xl mx-auto">
          <p className="text-[11px] uppercase tracking-wider font-bold text-slate-500 mb-3">How it works</p>
          <ol className="bg-white border border-gray-200 rounded-2xl divide-y sm:divide-y-0 sm:divide-x divide-gray-100 sm:grid sm:grid-cols-3">
            {[
              ['Join or start a team', 'Sign up with your mates. The captain approves each member.'],
              ['Take turns betting', 'Snap your bet slip. The app reads it and tracks every leg.'],
              ['Climb the ladder', 'Winnings add up all season. The top teams split the jackpot.'],
            ].map(([t, d], i) => (
              <li key={t} className="p-4 sm:p-5 flex gap-3">
                <span className="w-7 h-7 rounded-full bg-gold-500 text-brand-950 font-extrabold text-sm flex items-center justify-center flex-shrink-0">{i + 1}</span>
                <span className="block">
                  <span className="block font-bold text-sm text-slate-900">{t}</span>
                  <span className="block text-slate-600 text-xs leading-relaxed mt-0.5">{d}</span>
                </span>
              </li>
            ))}
          </ol>

          <div className="flex flex-wrap justify-center gap-x-6 gap-y-1 mt-5">
            <button onClick={openRequestComp} className="text-brand-700 hover:text-brand-900 py-2 text-sm font-semibold inline-flex items-center gap-2">
              <Building2 className="w-3.5 h-3.5 flex-shrink-0" /> Run a comp at your pub or club
            </button>
            <a href="https://wa.me/61419163012" target="_blank" rel="noopener noreferrer" className="text-brand-700 hover:text-brand-900 py-2 text-sm font-semibold inline-flex items-center gap-2">
              <MessageCircle className="w-3.5 h-3.5 flex-shrink-0" /> Message us on WhatsApp
            </a>
          </div>

          {featuredComp && (
            <div className="mt-8">
              <h2 className="text-2xl font-bold text-slate-900 mb-3">Latest match report</h2>
              <WeeklyRecapCard key={featuredComp.id} competitionId={featuredComp.id} />
            </div>
          )}
        </div>
      </section>
    </>
  );
};

export default HomeView;
