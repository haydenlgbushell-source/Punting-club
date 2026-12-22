import React from 'react';
import { Trophy, Zap, Users, TrendingUp, ArrowRight, Settings2, CalendarRange, Building2, BookOpen, HelpCircle, MessageCircle, PlusCircle } from 'lucide-react';
import { Page, PageHeader, Card, CardTitle, RankBadge, btn, useCountdown } from '../ui.jsx';
import WeeklyRecapCard from '../WeeklyRecapCard.jsx';
import { money, budgetHeadline } from '../BetBudget.jsx';
import JackpotCard from '../JackpotCard.jsx';
import { whatsappUrl, remindMessage } from '../../lib/share.js';
import { ladderStandings } from '../../lib/ladder.js';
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
    const activeCount = teamMembers.filter(m => m.role !== 'pending').length;
    const ladder = enrichedLeaderboardTeams.slice(0, 5);
    const standings = ladderStandings(enrichedLeaderboardTeams, currentWeekNum + 1);
    const meOnLadder = enrichedLeaderboardTeams.find(t => t.team === myTeamName);
    return (
      <Page>
        <PageHeader
          eyebrow={`G'day ${currentUser?.firstName || ''}`.trim()}
          title={myTeamName || 'Your team'}
          subtitle={[comp?.name, weekNo && comp?.weeks ? `Week ${weekNo} of ${comp.weeks}` : null].filter(Boolean).join(' · ')}
        />

        {/* This week */}
        <div className="bg-brand-900 text-white rounded-2xl p-5 sm:p-6 mb-4 grid sm:grid-cols-[1fr_auto] gap-5 sm:items-center">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wider font-bold text-brand-200 mb-1">This week</p>
            {thisWeekBets.length > 0 ? (
              <p className="font-display text-2xl sm:text-3xl font-bold leading-tight">Bet's in. {thisWeekBets.length === 1 ? '1 bet' : `${thisWeekBets.length} bets`} placed.</p>
            ) : myTurn ? (
              <p className="font-display text-2xl sm:text-3xl font-bold leading-tight">You're up, {currentUser?.firstName || 'mate'}</p>
            ) : (
              <p className="font-display text-2xl sm:text-3xl font-bold leading-tight">{currentBettor ? `It's ${bettorFirst}'s turn to bet` : 'No bet in yet'}</p>
            )}
            <p className="text-brand-100 text-sm mt-1">{closesIn ? `Bets close in ${closesIn}` : 'Bets are closed for this week'}</p>
            {myBetBudget && (
              <div className="mt-3 max-w-xs">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className={`font-bold ${myBetBudget.leftCents <= 0 ? 'text-red-300' : 'text-gold-400'}`}>{budgetHeadline(myBetBudget)}</span>
                  <span className="text-brand-200 text-xs tabular-nums">of {money(myBetBudget.limitCents)}{myBetBudget.boosted ? ' final week' : ''}</span>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-white/10 overflow-hidden" aria-hidden="true">
                  <div className={`h-full rounded-full ${myBetBudget.leftCents <= 0 ? 'bg-red-400' : 'bg-gold-500'}`} style={{ width: `${Math.min(100, Math.round(myBetBudget.usedCents / myBetBudget.limitCents * 100))}%` }} />
                </div>
              </div>
            )}
            <div className="flex gap-2 flex-wrap mt-4">
              {remindHref ? (
                <>
                  <a href={remindHref} target="_blank" rel="noopener noreferrer" className={btn.primary}><MessageCircle className="w-4 h-4" /> Remind {bettorFirst}</a>
                  {!outOfBudget && (
                    <button onClick={() => setShowBetAnalyzer(true)} className="inline-flex items-center justify-center gap-1.5 border border-white/25 hover:border-white/50 text-white font-semibold rounded-full px-5 py-2.5 text-sm transition-colors">Bet anyway</button>
                  )}
                </>
              ) : (
                <>
                  {!outOfBudget && (
                    <button onClick={() => setShowBetAnalyzer(true)} className={btn.primary}>{thisWeekBets.length > 0 ? 'Add another bet' : myTurn ? 'Place your bet' : 'Submit bet'}</button>
                  )}
                  <button onClick={() => navigateTo('team')} className="inline-flex items-center justify-center gap-1.5 border border-white/25 hover:border-white/50 text-white font-semibold rounded-full px-5 py-2.5 text-sm transition-colors">My team <ArrowRight className="w-4 h-4" /></button>
                </>
              )}
            </div>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-1 gap-3 sm:gap-2 sm:text-right sm:border-l sm:border-white/10 sm:pl-6">
            {[['Position', meOnLadder ? (standings.get(meOnLadder.id)?.tied ? `=${standings.get(meOnLadder.id).rank}` : `#${standings.get(meOnLadder.id)?.rank ?? meOnLadder.rank}`) : '—'], ['Total won', myTeamData?.total || '$0.00'], ['Members', activeCount || '—']].map(([l, v]) => (
              <div key={l} className="min-w-0">
                <p className="text-[11px] uppercase tracking-wider font-bold text-brand-200">{l}</p>
                <p className="font-display text-2xl font-bold leading-tight tabular-nums truncate">{v}</p>
              </div>
            ))}
          </div>
        </div>

        <JackpotCard comp={comp} className="mb-4" />

        <div className="grid md:grid-cols-2 gap-4 mb-4">
          {/* Ladder snapshot */}
          <Card className="p-5">
            <CardTitle icon={<Trophy className="w-4 h-4" />} right={<button onClick={() => navigateTo('leaderboard')} className="text-sm font-semibold text-brand-700 hover:text-brand-900 flex items-center gap-1">Full ladder <ArrowRight className="w-3.5 h-3.5" /></button>}>Ladder</CardTitle>
            {ladder.length === 0 ? (
              <p className="text-slate-500 text-sm py-6 text-center">The ladder fills in once teams have joined.</p>
            ) : (
              <div className="divide-y divide-gray-100">
                {ladder.map(t => {
                  const isMe = t.team === myTeamName;
                  return (
                    <div key={t.id || t.team} className={`flex items-center gap-3 py-2.5 ${isMe ? 'bg-[#FBF6E6] -mx-5 px-5' : ''}`}>
                      <RankBadge rank={standings.get(t.id)?.rank ?? t.rank} tied={!!standings.get(t.id)?.tied} />
                      <span className="flex-1 min-w-0 truncate font-semibold text-sm text-slate-900">{t.team}</span>
                      {isMe && <span className="text-[10px] font-bold uppercase bg-gold-500 text-brand-950 rounded-full px-1.5 py-0.5">You</span>}
                      <span className="font-display text-lg font-bold tabular-nums text-slate-900">{t.total}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Latest match report */}
          {featuredComp ? (
            <div>
              <WeeklyRecapCard key={featuredComp.id} competitionId={featuredComp.id} />
            </div>
          ) : <div />}
        </div>

        {/* Shortcuts */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { icon: <BookOpen className="w-5 h-5" />, label: 'Rules', onClick: () => navigateTo('competition') },
            { icon: <HelpCircle className="w-5 h-5" />, label: 'FAQ', onClick: () => navigateTo('faq') },
            { icon: <PlusCircle className="w-5 h-5" />, label: viewedRole === 'captain' ? 'Enter another competition' : 'Join another team', onClick: openCompetitionModal },
            { icon: <Building2 className="w-5 h-5" />, label: 'Run a comp at your pub', onClick: openRequestComp },
          ].map(x => (
            <button key={x.label} onClick={x.onClick} className="bg-white border border-gray-200 hover:border-brand-300 rounded-2xl p-4 text-left flex flex-col gap-2 transition-colors">
              <span className="text-brand-600">{x.icon}</span>
              <span className="text-sm font-semibold text-slate-800 leading-snug">{x.label}</span>
            </button>
          ))}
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
