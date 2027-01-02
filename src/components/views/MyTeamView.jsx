import React, { useState } from 'react';
import { betStatus } from '../../lib/betMath.js';
import { CheckCircle, AlertCircle, AlertTriangle, Clock, Users, Edit3, Share2, User, ChevronLeft, ChevronDown, Crown, DollarSign, BarChart3, History, Target, Sparkles, MessageCircle } from 'lucide-react';
import { whatsappUrl, remindMessage } from '../../lib/share.js';
import BetSlipCard from '../BetSlipCard.jsx';
import SlipPhotos from '../SlipPhotos.jsx';
import PermissionBadge from '../PermissionBadge.jsx';
import TeamSwitcher from '../TeamSwitcher.jsx';
import { useApp } from '../../context/AppContext.jsx';
import { formatAuDate, formatAuDateTime } from '../../lib/auTime.js';
import { upcomingTurns, firstName, joinNames, ordinal } from '../../lib/bettingOrder.js';
import { useCountdown } from '../ui.jsx';
import Modal from '../Modal.jsx';
import { budgetHeadline } from '../BetBudget.jsx';

const MyTeamView = ({
  teamFinalised, depositPerMember,
  bettingOrder,
  pendingMembers,
  setShowInviteModal, setShowOrderModal, setShowFinaliseModal,
}) => {
  const {
    isLoggedIn, currentUser, viewedRole, navHistory, goBack,
    activeCompetitions, effectiveViewedCode, switchViewedCompetition,
    teamsInViewedComp, viewedMyTeam, switchViewedTeam, userCompetitions,
    teamMembers, myTeamName, myTeamData, myBetBudget, allDepositsConfirmed,
    currentWeekNum, currentWeekBettorIdx, anyoneCanBet, seasonOver, nextWedCutoff, seasonNotStarted, seasonStartsOn,
    setShowBetAnalyzer, setShowLoginModal,
    approveMember, rejectMember, toggleDepositPaid, updateMemberRole, makeCaptain, removeMember, leaveTeam,
    unfinaliseTeam, shareBet,
  } = useApp();

  const [expandedPastBet, setExpandedPastBet] = useState(null);
  const [openMember, setOpenMember] = useState(null); // member whose captain actions are showing
  const [confirm, setConfirm] = useState(null); // { kind: 'captain' | 'remove' | 'leave', member? }
  const [busy, setBusy] = useState(false);
  const runConfirm = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      if (confirm.kind === 'captain') await makeCaptain(confirm.member.user_id);
      if (confirm.kind === 'remove') await removeMember(confirm.member.user_id);
      if (confirm.kind === 'leave') await leaveTeam();
    } finally { setBusy(false); setConfirm(null); setOpenMember(null); }
  };

  // People waiting for approval aren't on the team yet: leave them out of
  // the member list, the member count and the deposit maths.
  const activeMembers = teamMembers.filter(m => m.role !== 'pending');
  const weekBets = (myTeamData?.bets || []).filter(b => b.weekNumber === currentWeekNum + 1);
  // Rejected bets stay listed but don't count as "the bet is in".
  const thisWeekBets = weekBets.filter(b => !b.rejected);
  const closesIn = useCountdown(nextWedCutoff);
  const compName = activeCompetitions.find(c => c.code === effectiveViewedCode)?.name || effectiveViewedCode || '';

  // This week's turn and the rest of the order, from real bets.
  // With "anyone can bet" there are no turns: everyone with betting rights is up.
  const turns = anyoneCanBet || seasonOver ? [] : upcomingTurns(bettingOrder, currentWeekBettorIdx, nextWedCutoff, thisWeekBets.length > 0);
  const bettor = seasonOver ? null : anyoneCanBet ? { name: '', week: currentWeekBettorIdx + 1, anyone: true } : (turns[0] || null);
  const bettorMember = bettor ? teamMembers.find(m => m.user_id === bettor.user_id) : null;
  const me = teamMembers.find(m => m.user_id === currentUser?.id);
  const iCanBet = !!me && me.role !== 'pending' && me.role !== 'view-only' && (me.can_bet || me.canBet);
  const bettorIsMe = !!bettor && (bettor.anyone ? iCanBet : bettor.user_id === currentUser?.id);
  const betIn = thisWeekBets.length > 0;
  const limitUsed = myBetBudget && myBetBudget.leftCents <= 0;
  const remindHref = bettor && !bettor.anyone && !bettorIsMe && !betIn && closesIn
    ? whatsappUrl(remindMessage({ name: bettor.name, teamName: myTeamName, url: `${window.location.origin}/?nav=team` }), bettorMember?.users?.phone)
    : null;
  const shortDate = (d) => (d ? formatAuDate(d) : '');

  // Deposits: who still owes, in plain words.
  const showMoney = teamFinalised && depositPerMember;
  const unpaidMembers = activeMembers.filter(m => !m.depositPaid);
  const iOwe = unpaidMembers.some(m => m.user_id === currentUser?.id);
  const othersOwing = unpaidMembers.filter(m => m.user_id !== currentUser?.id);

  return (
    <section className="pt-8 sm:pt-10 pb-16 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto">
        {navHistory.length > 0 && (
          <button onClick={goBack} className="flex items-center gap-1.5 text-slate-500 hover:text-brand-700 text-sm font-semibold mb-6 transition-colors group">
            <ChevronLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" /> Back
          </button>
        )}
        {!isLoggedIn && (
          <div className="bg-brand-500/10 border border-brand-200 rounded-xl p-4 mb-6 text-center">
            <p className="text-brand-700 text-sm">You're not logged in. <button onClick={() => setShowLoginModal(true)} className="underline font-semibold">Log in</button> to see your team.</p>
          </div>
        )}

        {/* Competition and team, one line: tap to switch */}
        {isLoggedIn && compName && (
          <TeamSwitcher
            competitions={userCompetitions}
            selectedCode={effectiveViewedCode}
            onSelectCompetition={switchViewedCompetition}
            teams={teamsInViewedComp}
            selectedTeamId={viewedMyTeam?.id}
            onSelectTeam={switchViewedTeam}
            compName={compName}
            teamName={myTeamName}
          />
        )}

        {/* Team header */}
        <div className="flex items-end justify-between mb-4 gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-4xl sm:text-5xl font-extrabold text-slate-900 leading-[1.15] pb-0.5 truncate">{myTeamName}</h1>
            <div className="flex items-center gap-2 text-sm text-slate-500 mt-0.5">
              <span>{activeMembers.length} member{activeMembers.length === 1 ? '' : 's'}</span>
              <span aria-hidden="true">·</span>
              <PermissionBadge role={viewedRole} />
            </div>
          </div>
          {isLoggedIn && (
            <button onClick={() => setShowInviteModal(true)} className="flex-shrink-0 bg-white border border-gray-200 hover:bg-brand-50 text-brand-800 h-10 px-4 rounded-full text-sm font-semibold flex items-center gap-1.5"><Share2 className="w-4 h-4" /> Invite</button>
          )}
        </div>

        {/* Captain to-do: everything waiting on the captain, at the top */}
        {viewedRole === 'captain' && (() => {
          const unpaid = teamFinalised && depositPerMember ? activeMembers.filter(m => !m.depositPaid) : [];
          const count = pendingMembers.length + (unpaid.length ? 1 : 0);
          if (!count) return null;
          const firstNames = (list) => list.map(m => (m.name || '').split(/\s+/)[0]).filter(Boolean).join(', ');
          return (
            <section aria-labelledby="needs-you" className="bg-white border border-gray-200 rounded-2xl mb-5 overflow-hidden">
              <div className="flex items-center justify-between px-4 sm:px-5 pt-4 pb-2">
                <h2 id="needs-you" className="font-bold text-slate-900">Needs you</h2>
                <span className="text-xs font-bold bg-red-700 text-white rounded-full px-2 py-0.5" aria-label={`${count} to do`}>{count}</span>
              </div>
              <ul className="divide-y divide-gray-100">
                {pendingMembers.map(m => (
                  <li key={m.user_id || m.phone} className="px-4 sm:px-5 py-3 sm:flex sm:items-center sm:gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm text-slate-900 truncate">{m.name} wants to join</p>
                      {m.users?.phone && <p className="text-xs text-slate-500">{m.users.phone}</p>}
                    </div>
                    <div className="grid grid-cols-2 gap-2 mt-2 sm:mt-0 sm:flex">
                      <button type="button" onClick={() => approveMember(m.user_id)} className="h-11 px-4 rounded-xl bg-brand-800 hover:bg-brand-700 text-white text-sm font-bold">Approve</button>
                      <button type="button" onClick={() => rejectMember(m.user_id)} className="h-11 px-4 rounded-xl border border-gray-300 text-slate-700 hover:bg-gray-50 text-sm font-semibold">Decline</button>
                    </div>
                  </li>
                ))}
                {unpaid.length > 0 && (
                  <li className="px-4 sm:px-5 py-3 flex items-center gap-4">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm text-slate-900">{unpaid.length} deposit{unpaid.length === 1 ? '' : 's'} unpaid · ${(unpaid.length * depositPerMember).toLocaleString('en-AU')}</p>
                      <p className="text-xs text-slate-500 truncate">{firstNames(unpaid)}</p>
                    </div>
                    <a href="#team-members" className="h-11 px-4 inline-flex items-center rounded-xl border border-gray-300 text-brand-800 hover:bg-gray-50 text-sm font-bold whitespace-nowrap">Review</a>
                  </li>
                )}
              </ul>
            </section>
          );
        })()}

        {/* Captain tip */}
        {viewedRole === 'captain' && activeMembers.length <= 1 && !teamFinalised && (
          <div className="bg-brand-50 border border-brand-200 rounded-2xl p-4 mb-5 sm:flex sm:items-center sm:gap-4">
            <div className="flex items-start gap-3 flex-1 min-w-0">
              <Crown className="w-5 h-5 text-brand-600 flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-brand-800 text-sm mb-1">Invite your team</p>
                <p className="text-slate-600 text-xs leading-relaxed">Send your mates the invite link. You approve each person before they're in.</p>
              </div>
            </div>
            <button type="button" onClick={() => setShowInviteModal(true)} className="mt-3 sm:mt-0 w-full sm:w-auto h-11 px-5 rounded-xl bg-gold-500 hover:bg-gold-400 text-brand-950 text-sm font-bold flex items-center justify-center gap-2 whitespace-nowrap">
              <Share2 className="w-4 h-4" /> Share invite link
            </button>
          </div>
        )}

        {/* This week: whose turn, money left, and the one bet button */}
        {bettor && (
          <section aria-labelledby="this-week" className="relative overflow-hidden bg-brand-800 text-white rounded-2xl p-5 mb-4">
            <div aria-hidden="true" className="absolute -right-8 -top-8 w-32 h-32 rounded-full bg-white/[0.04]" />
            <p className="relative font-display text-xs font-bold uppercase tracking-[0.14em] text-gold-400">
              Week {bettor.week}{nextWedCutoff ? ` · closes ${formatAuDateTime(nextWedCutoff).replace(':00', '').replace(' pm', 'pm').replace(' am', 'am')}` : ''}
            </p>
            <h2 id="this-week" className="relative font-display text-3xl font-extrabold leading-tight mt-1.5">
              {betIn ? "This week's bet is in" : bettor.anyone ? 'Anyone can bet this week' : bettorIsMe ? 'Your turn to bet' : `${firstName(bettor.name)}'s turn to bet`}
            </h2>
            <p className="relative text-sm text-brand-100 mt-0.5">
              {[myBetBudget ? budgetHeadline(myBetBudget) : null, betIn ? `${thisWeekBets.length} bet${thisWeekBets.length === 1 ? '' : 's'} placed` : closesIn ? `closes in ${closesIn}` : 'bets are closed'].filter(Boolean).join(' · ')}
            </p>
            {!betIn && (bettorIsMe || !remindHref) && !limitUsed && (
              <button type="button" onClick={() => setShowBetAnalyzer(true)} className="relative mt-4 w-full h-12 rounded-xl bg-gold-500 hover:bg-gold-400 text-brand-950 font-bold">Place this week's bet</button>
            )}
            {!betIn && !bettorIsMe && remindHref && (
              <div className="relative mt-4 grid grid-cols-[1fr_auto] gap-2">
                <a href={remindHref} target="_blank" rel="noopener noreferrer" className="h-12 rounded-xl bg-gold-500 hover:bg-gold-400 text-brand-950 font-bold inline-flex items-center justify-center gap-2">
                  <MessageCircle className="w-4 h-4" /> Remind {firstName(bettor.name)}
                </a>
                {!limitUsed && <button type="button" onClick={() => setShowBetAnalyzer(true)} className="h-12 px-4 rounded-xl border border-white/25 text-white text-sm font-semibold hover:bg-white/10">Bet instead</button>}
              </div>
            )}
            {betIn && !limitUsed && (
              <button type="button" onClick={() => setShowBetAnalyzer(true)} className="relative mt-4 h-10 px-4 rounded-xl border border-white/25 text-white text-sm font-semibold hover:bg-white/10">Add another bet</button>
            )}
          </section>
        )}

        {/* Season over: no turns and no bet button */}
        {seasonNotStarted && (
          <p className="bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-3 mb-4 text-sm">
            <b>The season starts {seasonStartsOn}.</b> Betting opens then, so use the time to get everyone joined and deposits paid.
          </p>
        )}

        {seasonOver && (
          <section className="bg-brand-800 text-white rounded-2xl p-5 mb-4">
            <p className="font-display text-xs font-bold uppercase tracking-[0.14em] text-gold-400">Season finished</p>
            <h2 className="font-display text-3xl font-extrabold leading-tight mt-1.5">
              {myTeamData?.rank ? `${myTeamName} finished ${ordinal(myTeamData.rank)}` : 'Thanks for playing'}
            </h2>
            <p className="text-sm text-brand-100 mt-0.5">This competition isn’t taking bets any more.</p>
          </section>
        )}

        {/* This week's slips */}
        {weekBets.length > 0 && (
          <div className="space-y-3 mb-4">
            {weekBets.map((bet, i) => (
              <div key={bet.id || i}>
                {bet.rejected && (
                  <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl px-3 py-2 mb-2">
                    <b>Rejected by the club.</b> {bet.rejectionReason ? `“${bet.rejectionReason}”` : 'No reason was given.'} It doesn’t count, so the stake is free to bet again.
                  </p>
                )}
                <BetSlipCard bet={bet} />
                <div className="flex flex-wrap items-start justify-end gap-2 mt-1.5">
                  <SlipPhotos betId={bet.id} className="flex-1 min-w-0" />
                  <button type="button" onClick={() => shareBet(bet)} className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-brand-700 border border-gray-300 bg-white px-3 py-1.5 rounded-lg">
                    <Share2 className="w-3 h-3" /> Share bet
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Season so far */}
        <div className="grid grid-cols-2 divide-x divide-gray-200 bg-white border border-gray-200 rounded-2xl py-3 mb-4 text-center">
          {[['Ladder', ordinal(myTeamData?.rank)], ['Total won', myTeamData?.total || '$0']].map(([l, v]) => (
            <div key={l} className="min-w-0 px-2">
              <p className="font-display text-xs font-bold uppercase tracking-[0.12em] text-slate-500">{l}</p>
              <p className="font-display text-3xl font-extrabold text-brand-800 leading-tight tabular-nums truncate">{v}</p>
            </div>
          ))}
        </div>

        {/* Deposits: who owes what. The captain sees this in "Needs you" instead. */}
        {unpaidMembers.length > 0 && !(viewedRole === 'captain' && showMoney) && (
          <a href="#team-members" className="flex items-center gap-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-4 py-3 mb-4 text-sm">
            <AlertTriangle className="w-4 h-4 flex-shrink-0 text-amber-600" />
            <span className="min-w-0 flex-1">
              {othersOwing.length > 0 && (
                <><strong>{joinNames(othersOwing.map(m => firstName(m.name)))} {othersOwing.length === 1 ? 'owes' : 'owe'}{showMoney ? ` $${depositPerMember.toLocaleString('en-AU')}` : ''}</strong>{othersOwing.length > 1 && showMoney ? ' each' : ''} deposit. </>
              )}
              {iOwe
                ? <strong>{showMoney ? `You owe $${depositPerMember.toLocaleString('en-AU')}.` : "Your deposit isn't marked paid yet."}</strong>
                : othersOwing.length > 0 && activeMembers.some(m => m.user_id === currentUser?.id) ? 'Your share is paid.' : null}
            </span>
            <span className="font-bold whitespace-nowrap text-amber-800">Details</span>
          </a>
        )}

        {/* Deposit banner */}
        {viewedRole === 'captain' && !teamFinalised && (
          <div className="bg-brand-50 border border-brand-200 rounded-xl p-4 mb-5 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <DollarSign className="w-5 h-5 text-brand-600 flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-brand-600 text-sm mb-1">Buy-In Not Yet Calculated</p>
                <p className="text-slate-500 text-xs leading-relaxed">Once you've confirmed all members have joined, click <strong className="text-brand-700">Finalise Team</strong> to lock in the roster and automatically calculate each member's deposit amount.</p>
              </div>
            </div>
            <button onClick={() => setShowFinaliseModal(true)} className="flex-shrink-0 bg-brand-700 hover:bg-brand-600 text-white px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap">Finalise Team</button>
          </div>
        )}

        {/* No rotation: say so, and let the captain switch back */}
        {anyoneCanBet && (
          <div className="flex items-center gap-3 bg-white border border-gray-200 rounded-2xl px-4 sm:px-5 py-3.5 mb-4">
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-slate-500">How we bet</h3>
              <p className="text-sm text-slate-900 font-semibold mt-0.5">Anyone in the team can bet, no turns</p>
            </div>
            {viewedRole === 'captain' && <button onClick={() => setShowOrderModal(true)} className="text-slate-500 hover:text-brand-700 text-xs font-semibold flex items-center gap-1"><Edit3 className="w-3 h-3" />Change</button>}
          </div>
        )}

        {/* Betting order: up now, next, then the rest, with real dates */}
        {turns.length > 0 && (
          <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-5 mb-4">
            <div className="flex items-center justify-between mb-1">
              <h3 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-slate-500">Betting order</h3>
              {viewedRole === 'captain' && <button onClick={() => setShowOrderModal(true)} className="text-slate-500 hover:text-brand-700 text-xs font-semibold flex items-center gap-1"><Edit3 className="w-3 h-3" />Edit</button>}
            </div>
            <ul className="divide-y divide-gray-100">
              {turns.map(t => {
                const me = t.user_id === currentUser?.id;
                const initials = (t.name || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
                const tag = t.status === 'in' ? ['Bet in', 'bg-green-50 text-green-700']
                  : t.status === 'up' ? ['Up now', 'bg-amber-100 text-amber-800']
                  : t.status === 'next' ? ['Next', 'bg-brand-50 text-brand-700']
                  : null;
                return (
                  <li key={`${t.user_id || t.name}-${t.week}`} className="flex items-center gap-3 py-3">
                    <span className={`w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 ${t.status === 'up' || t.status === 'in' ? 'bg-brand-800 text-white' : 'bg-brand-100 text-brand-800'}`}>{initials}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900 truncate">{t.name}{me && <span className="font-normal text-slate-500"> · you</span>}</p>
                      <p className="text-xs text-slate-500">Week {t.week}{t.closesAt ? ` · closes ${shortDate(t.closesAt)}` : ''}</p>
                    </div>
                    {tag && <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${tag[1]}`}>{tag[0]}</span>}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* Previous weeks bet history — one line per bet, tap to see the legs */}
        {(() => {
          const pastBets = (myTeamData?.bets || [])
            .filter(b => (seasonOver || b.weekNumber < currentWeekNum + 1) && b.weekNumber > 0)
            .sort((a, b) => b.weekNumber - a.weekNumber);
          if (!pastBets.length) return null;
          return (
            <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-5 mb-5">
              <h3 className="font-bold text-slate-900 mb-1 flex items-center gap-1.5"><History className="w-4 h-4 text-brand-600" /> Bet history</h3>
              <ul className="divide-y divide-gray-100">
                {pastBets.map((bet, i) => {
                  const status = betStatus(bet.legs, bet.overallStatus);
                  const key = bet.id || i;
                  const isExpanded = expandedPastBet === key;
                  const date = bet.submittedAtIso ? formatAuDate(bet.submittedAtIso) : '';
                  const result = status === 'won'
                    ? { amount: `+${bet.actualReturn || bet.estimatedReturn}`, label: 'Won', cls: 'text-green-700' }
                    : status === 'lost'
                    ? { amount: `−${bet.stake}`, label: 'Lost', cls: 'text-red-700' }
                    : status === 'void'
                    ? { amount: bet.stake, label: 'Refunded', cls: 'text-slate-500' }
                    : status === 'rejected'
                    ? { amount: '$0', label: 'Rejected', cls: 'text-red-700', note: bet.rejectionReason }
                    : { amount: bet.stake, label: status === 'in_progress' ? 'Live' : 'Pending', cls: 'text-slate-500' };
                  return (
                    <li key={key}>
                      <button
                        type="button"
                        onClick={() => setExpandedPastBet(isExpanded ? null : key)}
                        aria-expanded={isExpanded}
                        className="w-full grid grid-cols-[2.25rem_minmax(0,1fr)_auto_1rem] items-center gap-3 py-3 text-left"
                      >
                        <span className="w-9 h-9 rounded-lg bg-gray-100 flex items-center justify-center text-slate-900 font-black text-xs">W{bet.weekNumber}</span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-slate-900 truncate">{bet.type || 'Multi'}{bet.submittedBy ? ` · ${bet.submittedBy}` : ''}</span>
                          <span className="block text-xs text-slate-500 truncate">{[date, `${bet.stake} stake`].filter(Boolean).join(' · ')}</span>
                        </span>
                        <span className={`text-right tabular-nums ${result.cls}`}>
                          <span className="block text-sm font-extrabold">{result.amount}</span>
                          <span className="block text-[10px] font-bold uppercase tracking-wide">{result.label}</span>
                        </span>
                        <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                      </button>
                      {isExpanded && (
                        <div className="pb-3">
                          {status === 'rejected' && (
                            <p className="text-sm text-red-800 bg-red-50 rounded-xl px-3 py-2 mb-2">{result.note ? <><b>Reason from the club:</b> “{result.note}”</> : 'Rejected by the club. No reason was given.'}</p>
                          )}
                          <div className="border border-gray-200 rounded-2xl overflow-hidden">
                            <BetSlipCard bet={bet} compact onCheckBet={null} />
                          </div>
                          <div className="flex flex-wrap items-start justify-end gap-2 mt-2">
                            <SlipPhotos betId={bet.id} className="flex-1 min-w-0" />
                            <button
                              type="button"
                              onClick={() => shareBet(bet)}
                              className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-brand-700 border border-gray-300 px-3 py-1.5 rounded-lg"
                            >
                              <Share2 className="w-3 h-3" /> Share bet
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })()}

        {/* Team members */}
        {(() => {
          const paidCount = activeMembers.filter(m => m.depositPaid).length;
          const owingCount = activeMembers.length - paidCount;
          const showMoney = teamFinalised && depositPerMember;
          return (
            <div id="team-members" className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-5 scroll-mt-20">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-bold text-slate-900 flex items-center gap-1.5"><Users className="w-4 h-4 text-brand-600" /> Members</h3>
                <div className="flex items-center gap-2">
                  {showMoney && <span className="text-xs text-slate-500 whitespace-nowrap">${depositPerMember.toLocaleString('en-AU')} each</span>}
                  {teamFinalised && viewedRole === 'captain' && (
                    <button type="button" onClick={unfinaliseTeam} className="text-slate-500 hover:text-slate-700 text-xs border border-gray-300 px-2 py-1 rounded-lg whitespace-nowrap">Re-open</button>
                  )}
                </div>
              </div>

              {showMoney && activeMembers.length > 0 && (
                <div className="mt-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600">{paidCount} of {activeMembers.length} paid · ${(paidCount * depositPerMember).toLocaleString('en-AU')} collected</span>
                    {owingCount === 0
                      ? <span className="text-green-700 font-bold flex items-center gap-1"><Sparkles className="w-3 h-3" /> All paid</span>
                      : <span className="text-amber-700 font-bold whitespace-nowrap">${(owingCount * depositPerMember).toLocaleString('en-AU')} owing</span>}
                  </div>
                  <div className="h-1.5 rounded-full bg-gray-100 mt-1.5 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={activeMembers.length} aria-valuenow={paidCount} aria-label="Members paid">
                    <div className="h-full bg-gold-500 rounded-full" style={{ width: `${(paidCount / activeMembers.length) * 100}%` }} />
                  </div>
                </div>
              )}

              <ul className="divide-y divide-gray-100 mt-2">
                {activeMembers.map(m => {
                  const id = m.user_id || m.phone;
                  const canManage = viewedRole === 'captain' && m.role !== 'captain';
                  const isOpen = openMember === id;
                  const initials = (m.name || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
                  return (
                    <li key={id} className="py-3">
                      <div className="grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-3">
                        <span className="w-9 h-9 rounded-full bg-brand-100 text-brand-800 flex items-center justify-center font-bold text-xs">{initials}</span>
                        <div className="min-w-0">
                          <p className="font-semibold text-sm text-slate-900 flex items-center gap-1.5">
                            <span className="truncate">{m.name}</span>
                            {m.role === 'captain' && <Crown className="w-3.5 h-3.5 text-gold-600 flex-shrink-0" aria-label="Captain" />}
                          </p>
                          <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                            <PermissionBadge role={m.role} />
                            {m.depositPaid
                              ? <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-green-50 text-green-700">Paid</span>
                              : <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">{showMoney ? `$${depositPerMember.toLocaleString('en-AU')} owing` : 'Not paid'}</span>}
                          </div>
                        </div>
                        {canManage ? (
                          <button
                            type="button"
                            onClick={() => setOpenMember(isOpen ? null : id)}
                            aria-expanded={isOpen}
                            aria-label={`Manage ${m.name}`}
                            className="w-9 h-9 rounded-lg border border-gray-200 text-slate-600 hover:bg-gray-50 font-black tracking-widest"
                          >⋯</button>
                        ) : <span />}
                      </div>
                      {canManage && isOpen && (
                        <div className="mt-3 ml-12 flex flex-wrap items-center gap-2">
                          <label className="text-xs text-slate-500" htmlFor={`role-${id}`}>Role</label>
                          <select
                            id={`role-${id}`}
                            value={m.role}
                            onChange={e => updateMemberRole(m.user_id, e.target.value)}
                            className="bg-white border border-gray-300 text-slate-700 text-sm rounded-lg px-2 py-1.5 focus:outline-none focus:border-brand-500"
                          >
                            <option value="member">Member (can bet)</option>
                            <option value="view-only">View only</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => toggleDepositPaid(m.user_id)}
                            className={`text-sm font-semibold px-3 py-1.5 rounded-lg border ${m.depositPaid ? 'border-gray-300 text-slate-600 hover:bg-gray-50' : 'border-green-600 bg-green-600 text-white hover:bg-green-700'}`}
                          >
                            {m.depositPaid ? 'Mark as not paid' : 'Mark as paid'}
                          </button>
                          <div className="basis-full flex flex-wrap gap-2 pt-1">
                            <button type="button" onClick={() => setConfirm({ kind: 'captain', member: m })}
                              className="text-sm font-semibold px-3 py-1.5 rounded-lg border border-gold-500 text-brand-900 bg-amber-50 hover:bg-amber-100 flex items-center gap-1.5">
                              <Crown className="w-3.5 h-3.5 text-gold-600" /> Make {firstName(m.name)} captain
                            </button>
                            <button type="button" onClick={() => setConfirm({ kind: 'remove', member: m })}
                              className="text-sm font-semibold px-3 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50">
                              Remove from team
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>

              {/* Leaving: members can go; a captain hands over first. */}
              {me && me.role !== 'pending' && (
                <div className="border-t border-gray-100 mt-2 pt-3">
                  {viewedRole === 'captain'
                    ? <p className="text-xs text-slate-500">To leave this team, make someone else captain first.</p>
                    : <button type="button" onClick={() => setConfirm({ kind: 'leave' })} className="text-sm font-semibold text-red-700 hover:text-red-800">Leave team</button>}
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {confirm && (() => {
        const who = confirm.member ? firstName(confirm.member.name) : '';
        const myDeposit = me?.depositPaid && depositPerMember ? `$${depositPerMember.toLocaleString('en-AU')} deposit` : null;
        const captainName = firstName(teamMembers.find(m => m.role === 'captain')?.name || '') || 'your captain';
        const copy = {
          captain: {
            title: `Hand over to ${who}?`,
            body: <p className="text-sm text-slate-700 leading-relaxed">{who} becomes captain of <b>{myTeamName}</b>. They'll approve joiners, set the betting order and finalise deposits. You'll stay on the team as a member and can still bet.</p>,
            cta: `Make ${who} captain`, danger: false,
          },
          remove: {
            title: `Remove ${who}?`,
            body: <p className="text-sm text-slate-700 leading-relaxed">{who} comes off <b>{myTeamName}</b> and out of the betting order. Bets they've placed stay on the team's record. They can ask to join again with the invite code.</p>,
            cta: 'Remove from team', danger: true,
          },
          leave: {
            title: `Leave ${myTeamName}?`,
            body: (
              <>
                {myDeposit && <p className="text-sm bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5 mb-3 leading-relaxed">Your <b>{myDeposit}</b> stays with the team. Sort out any refund with {captainName}.</p>}
                <p className="text-sm text-slate-600 leading-relaxed">Bets you've placed stay on the team's record. You can join again later with the team's invite code.</p>
              </>
            ),
            cta: 'Leave team', danger: true,
          },
        }[confirm.kind];
        return (
          <Modal onClose={() => !busy && setConfirm(null)} title={copy.title}>
            <div className="px-5 py-4">
              {copy.body}
              <div className="flex flex-col gap-2 mt-5">
                <button type="button" disabled={busy} onClick={runConfirm}
                  className={`h-12 rounded-xl font-bold text-base disabled:opacity-60 ${copy.danger ? 'bg-red-700 hover:bg-red-800 text-white' : 'bg-gold-500 hover:bg-gold-400 text-brand-950'}`}>
                  {busy ? 'Working…' : copy.cta}
                </button>
                <button type="button" disabled={busy} onClick={() => setConfirm(null)}
                  className="h-12 rounded-xl border border-gray-300 font-semibold text-slate-700 hover:bg-gray-50">
                  {confirm.kind === 'leave' ? 'Stay' : 'Cancel'}
                </button>
              </div>
            </div>
          </Modal>
        );
      })()}
    </section>
  );
};

export default MyTeamView;
