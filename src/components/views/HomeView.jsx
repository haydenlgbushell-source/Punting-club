import React from 'react';
import { ArrowRight, Building2, MessageCircle } from 'lucide-react';
import { Page, PageHeader, Card, RankBadge, btn, useCountdown } from '../ui.jsx';
import WeeklyRecapCard from '../WeeklyRecapCard.jsx';
import { budgetHeadline } from '../BetBudget.jsx';
import JackpotCard from '../JackpotCard.jsx';
import { whatsappUrl, remindMessage } from '../../lib/share.js';
import { ladderStandings } from '../../lib/ladder.js';
import { weekActivity, betLabel, timeAgo } from '../../lib/weekActivity.js';
import { formatAuDateTime } from '../../lib/auTime.js';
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
    currentWeekNum, currentBettor, nextWedCutoff, setShowBetAnalyzer, calcCurrentWeek, myBetBudget,
  } = useApp();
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
    activeCompetitions[0];

  // ── Logged-in home: a dashboard for this week ──────────────────────────
  if (isLoggedIn) {
    const comp = activeCompetitions.find(c => c.code === effectiveViewedCode);
    const weekNo = comp?.start_date ? calcCurrentWeek(comp.start_date) : null;
    const thisWeekBets = (myTeamData?.bets || []).filter(b => b.weekNumber === currentWeekNum + 1);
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
    const closesLabel = closesIn ? `closes ${formatAuDateTime(nextWedCutoff)}` : 'bets closed';

    const headline = thisWeekBets.length > 0
      ? (thisWeekBets.length === 1 ? "Bet's in this week" : `${thisWeekBets.length} bets in this week`)
      : myTurn ? "You're up this week"
      : currentBettor ? `It's ${bettorFirst}'s turn to bet` : 'No bet in yet';
    const subline = [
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
          eyebrow={[comp?.name, weekNo && comp?.weeks ? `Week ${weekNo} of ${comp.weeks}` : null].filter(Boolean).join(' · ')}
          title={`G'day, ${currentUser?.firstName || 'mate'}`}
        />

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
                {remindHref ? (
                  <>
                    <a href={remindHref} target="_blank" rel="noopener noreferrer" className={`${btn.primary} w-full !rounded-xl !py-3.5 !text-[15px]`}><MessageCircle className="w-4 h-4" /> Remind {bettorFirst}</a>
                    {!outOfBudget && (
                      <button onClick={() => setShowBetAnalyzer(true)} className="text-sm font-semibold text-brand-100 hover:text-white py-1">Bet anyway</button>
                    )}
                  </>
                ) : !outOfBudget ? (
                  <button onClick={() => setShowBetAnalyzer(true)} className={`${btn.primary} w-full !rounded-xl !py-3.5 !text-[15px]`}>
                    {thisWeekBets.length > 0 ? 'Add another bet' : myTurn ? "Place this week's bet" : 'Submit a bet'}
                  </button>
                ) : (
                  <button onClick={() => navigateTo('team')} className="inline-flex items-center justify-center gap-1.5 border border-white/25 hover:border-white/50 text-white font-semibold rounded-xl px-5 py-3 text-sm transition-colors">My team <ArrowRight className="w-4 h-4" /></button>
                )}
              </div>
            </div>

            <JackpotCard comp={comp} compact className="lg:hidden" />

            <div className="grid md:grid-cols-2 gap-4">
              {/* This week across the competition */}
              {activity.total > 0 && (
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


  return (
    <>
      <section className="relative pt-10 sm:pt-16 pb-12 px-4 sm:px-6 overflow-hidden">

        <div className="max-w-5xl mx-auto text-center relative z-10">
          <p className="text-brand-700 text-xs sm:text-sm font-bold tracking-wider uppercase mb-4">Your pub's weekly punting comp</p>

          <h1 className="text-5xl sm:text-6xl lg:text-7xl font-bold mb-5 text-brand-950 leading-[1.02]">
            Bet as a team.<br />Take turns.<br /><span className="text-brand-600">Win the jackpot.</span>
          </h1>
          <p className="text-base sm:text-lg text-slate-600 mb-8 max-w-xl mx-auto leading-relaxed">
            Each week one mate places your team's multi. Winnings go on the ladder, and the top teams split the jackpot at season's end.
          </p>

          {/* Primary CTAs: most visitors arrive with a code from a mate */}
          <div className="flex flex-col sm:flex-row gap-3 justify-center mb-4 max-w-md sm:max-w-none mx-auto">
            <button onClick={() => { setSignupMode('join'); setShowSignupModal(true); }} className={`${btn.primary} !px-8 !py-3.5 !text-base`}>
              Join with a team code <ArrowRight className="w-4 h-4" />
            </button>
            <button onClick={() => { setSignupMode('create'); setShowSignupModal(true); }} className={`${btn.ghost} !px-8 !py-3.5 !text-base`}>
              Start a new team
            </button>
          </div>

          {/* Secondary CTAs */}
          <div className="flex flex-row flex-wrap justify-center gap-2.5 mb-10">
            <button
              onClick={openRequestComp}
              className="text-slate-600 hover:text-brand-800 px-3 py-2 text-sm font-semibold flex items-center justify-center gap-2 underline-offset-4 hover:underline"
            >
              <Building2 className="w-3.5 h-3.5 flex-shrink-0" /> Run a competition at your pub/club
            </button>
            <a
              href="https://wa.me/61419163012"
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-600 hover:text-brand-800 px-3 py-2 text-sm font-semibold flex items-center justify-center gap-2 underline-offset-4 hover:underline"
            >
              <MessageCircle className="w-3.5 h-3.5 flex-shrink-0" />
              Message us on WhatsApp
            </a>
          </div>

          {featuredComp && (
            <div className="max-w-xl mx-auto mb-10 text-left">
              <JackpotCard comp={featuredComp} />
            </div>
          )}

          {/* How it works, in three steps */}
          <ol className="grid sm:grid-cols-3 gap-3 max-w-3xl mx-auto text-left">
            {[
              ['Join or start a team', 'Sign up with your mates at the pub. The captain approves each member.'],
              ['Take turns betting', 'Each week one member uploads the team’s multi. The app reads the slip and tracks every leg.'],
              ['Climb the ladder', 'Winnings add up all season. The top teams split the jackpot.'],
            ].map(([t, d], i) => (
              <li key={t} className="bg-white border border-gray-200 rounded-2xl p-4 flex gap-3 sm:block">
                <span className="w-8 h-8 rounded-full bg-gold-500 text-brand-950 font-extrabold text-sm flex items-center justify-center flex-shrink-0 sm:mb-3">{i + 1}</span>
                <span className="block">
                  <span className="block font-bold text-sm text-slate-900">{t}</span>
                  <span className="block text-slate-600 text-xs leading-relaxed mt-1">{d}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {featuredComp && (
        <section className="pb-8 px-4 sm:px-6">
          <div className="max-w-5xl mx-auto">
            <h2 className="text-2xl font-bold text-slate-900 mb-3">Latest match report</h2>
            <WeeklyRecapCard key={featuredComp.id} competitionId={featuredComp.id} />
          </div>
        </section>
      )}

    </>
  );
};

export default HomeView;
