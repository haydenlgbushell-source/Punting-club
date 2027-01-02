// The pub TV screen: /?tv=COMPCODE. A big-screen ladder for the venue that
// needs no login and refreshes itself. While the season runs it shows the
// leader, the jackpot and who has bet this week; once the season is over it
// shows the winners. A winning bet that lands while it's on screen gets a
// "Bet landed!" moment.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Trophy, Maximize } from 'lucide-react';
import { apiGetActiveCompetitions, apiGetLeaderboard } from '../../api.js';
import { mapLeaderboardRows } from '../../lib/leaderboardRows.js';
import { rankedTeams, seasonPodium, biggestCollect, newlyWonBets } from '../../lib/winners.js';
import { jackpotFor, payoutsFor, formatDollars } from '../../lib/jackpot.js';
import { seasonState, seasonLabel } from '../../lib/season.js';
import { weekAt, nextCutoff, formatCutoff } from '../../lib/auTime.js';
import { betStatus } from '../../lib/betMath.js';
import { hasBetIn } from '../../lib/ladder.js';

const REFRESH_MS = 60_000;
const CELEBRATE_MS = 9_000;
const money = (cents) => `$${(cents / 100).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const PLACE = { 1: '1st', 2: '2nd', 3: '3rd' };

// Falling coins and notes for a win. Purely decorative; hidden for people who
// ask for reduced motion (see index.css).
const Shower = ({ count = 36 }) => {
  const bits = useMemo(() => Array.from({ length: count }, (_, i) => ({
    left: Math.random() * 100,
    delay: Math.random() * 2.5,
    dur: 3.5 + Math.random() * 3,
    size: 18 + Math.random() * 22,
    char: i % 3 === 0 ? '💵' : '🪙',
  })), [count]);
  return (
    <div className="tv-shower pointer-events-none fixed inset-0 overflow-hidden z-40" aria-hidden="true">
      {bits.map((b, i) => (
        <span key={i} className="tv-bit" style={{ left: `${b.left}%`, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, fontSize: b.size }}>{b.char}</span>
      ))}
    </div>
  );
};

// This week's tag for a team row.
function weekTag(team, week, over) {
  if (over || !week) return null;
  const bets = (team.bets || []).filter(b => b.weekNumber === week && !b.rejected);
  if (!bets.length) return { text: 'No bet yet', cls: 'text-slate-400' };
  const statuses = bets.map(b => betStatus(b.legs, b.overallStatus));
  if (statuses.includes('won')) return { text: 'Won', cls: 'text-green-700 font-bold' };
  if (statuses.every(s => s === 'lost')) return { text: 'Lost', cls: 'text-red-600' };
  return { text: 'Bet in', cls: 'text-brand-700 font-semibold' };
}

const TvView = ({ code }) => {
  const [comp, setComp] = useState(null);
  const [teams, setTeams] = useState(null);
  const [problem, setProblem] = useState(null); // 'missing' | 'offline'
  const [updatedAt, setUpdatedAt] = useState(null);
  const [landed, setLanded] = useState(null);
  const [isFull, setIsFull] = useState(false);
  const prevTeams = useRef(null);

  const load = useCallback(async () => {
    try {
      const comps = await apiGetActiveCompetitions();
      const c = (comps || []).find(x => String(x.code).toUpperCase() === code);
      if (!c) { setProblem('missing'); return; }
      const data = await apiGetLeaderboard(c.id, weekAt(Date.now(), c.start_date), c.start_date);
      const rows = mapLeaderboardRows(data || []);
      const wins = newlyWonBets(prevTeams.current, rows);
      prevTeams.current = rows;
      setComp(c); setTeams(rows); setProblem(null); setUpdatedAt(new Date());
      if (wins.length) setLanded(wins[0]);
    } catch (_) {
      setProblem(p => (p === 'missing' ? p : 'offline'));
    }
  }, [code]);

  useEffect(() => {
    document.title = 'Punt Club · TV';
    load();
    const id = setInterval(load, REFRESH_MS);
    return () => clearInterval(id);
  }, [load]);

  useEffect(() => {
    if (!landed) return undefined;
    const t = setTimeout(() => setLanded(null), CELEBRATE_MS);
    return () => clearTimeout(t);
  }, [landed]);

  useEffect(() => {
    const onChange = () => setIsFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const goFull = () => document.documentElement.requestFullscreen?.().catch(() => {});

  if (problem === 'missing') {
    return (
      <div className="min-h-screen bg-brand-950 text-white flex items-center justify-center p-8 text-center">
        <div>
          <p className="font-display text-4xl font-bold uppercase">Competition not found</p>
          <p className="text-brand-200 mt-2">Check the TV link from the Ladder page. Finished or private competitions can't be shown here.</p>
        </div>
      </div>
    );
  }
  if (!comp || !teams) {
    return (
      <div className="min-h-screen bg-brand-950 text-brand-200 flex items-center justify-center">
        {problem === 'offline' ? "Can't reach Punt Club. Trying again every minute…" : 'Loading the ladder…'}
      </div>
    );
  }

  const season = seasonState(comp);
  const over = season.over;
  const week = season.week;
  const ranked = rankedTeams(teams);
  const podium = seasonPodium(teams, comp);
  const jp = jackpotFor(comp);
  const payouts = payoutsFor(comp);
  const best = over ? biggestCollect(teams) : (week ? (biggestCollect(teams, week) || biggestCollect(teams, week - 1)) : null);
  const teamsIn = teams.filter(t => hasBetIn(t, week)).length;
  const champs = podium.filter(r => r.rank === 1 && r.cents > 0);
  const leader = ranked[0];
  const half = Math.ceil(ranked.length / 2);
  const columns = ranked.length > 10 ? [ranked.slice(0, half), ranked.slice(half)] : [ranked];
  const cutoff = nextCutoff();

  return (
    <div className="h-screen flex flex-col bg-[#EEF1EC] text-slate-900 overflow-hidden">
      {(landed || (over && champs.length)) && <Shower count={landed ? 40 : 28} />}

      <header className="bg-brand-900 text-white px-8 py-4 flex items-center gap-6 flex-shrink-0">
        <div className="min-w-0">
          <h1 className="font-display text-[clamp(1.6rem,2.6vw,2.6rem)] font-bold uppercase leading-none truncate">{comp.pub || comp.name}</h1>
          <p className="text-brand-200 text-[clamp(0.8rem,1vw,1.05rem)] mt-1 truncate">
            {[comp.pub ? comp.name : null, seasonLabel(comp), `${teams.length} teams`].filter(Boolean).join(' · ')}
          </p>
        </div>
        {!isFull && (
          <button onClick={goFull} className="ml-auto inline-flex items-center gap-2 bg-white text-brand-900 font-bold rounded-lg px-4 py-2 text-sm">
            <Maximize className="w-4 h-4" aria-hidden="true" /> Full screen
          </button>
        )}
      </header>

      <main className="flex-1 min-h-0 grid grid-cols-[minmax(0,34%)_minmax(0,1fr)] gap-5 p-5">
        {/* Left: winners, or the leader and the jackpot */}
        <section className="rounded-2xl bg-brand-950 text-white p-[clamp(1rem,2vw,2rem)] flex flex-col justify-center text-center min-h-0">
          {over && champs.length ? (
            <>
              <p className="text-gold-400 font-bold uppercase tracking-[0.3em] text-[clamp(0.8rem,1.1vw,1.1rem)]">{champs.length > 1 ? 'Joint winners' : 'Winner'}</p>
              <Trophy className="w-[clamp(2.5rem,5vw,4.5rem)] h-[clamp(2.5rem,5vw,4.5rem)] text-gold-400 mx-auto my-3" aria-hidden="true" />
              <p className="font-display font-bold uppercase leading-none text-[clamp(2.2rem,5vw,5rem)] break-words">{champs.map(c => c.team.team).join(' & ')}</p>
              <p className="font-display font-bold text-gold-400 leading-none mt-3 text-[clamp(2rem,4.5vw,4.5rem)] tabular-nums">
                {champs[0].prize != null ? formatDollars(champs[0].prize) : money(champs[0].cents)}
              </p>
              <p className="text-brand-200 mt-2 text-[clamp(0.85rem,1.1vw,1.15rem)]">
                {champs[0].prize != null ? `Prize${champs.length > 1 ? ' each' : ''} · ${money(champs[0].cents)} won over the season` : 'won over the season'}
              </p>
              <div className="grid grid-cols-2 gap-3 mt-6">
                {podium.filter(r => r.rank !== 1).slice(0, 2).map(r => (
                  <div key={r.team.id} className="rounded-xl bg-white/5 px-3 py-3 min-w-0">
                    <p className="text-brand-300 text-sm">{r.tied ? '=' : ''}{PLACE[r.rank]}</p>
                    <p className="font-display font-bold text-[clamp(1.1rem,1.8vw,1.8rem)] leading-tight truncate">{r.team.team}</p>
                    <p className="text-brand-200 tabular-nums">{r.prize != null ? formatDollars(r.prize) : money(r.cents)}</p>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <p className="text-gold-400 font-bold uppercase tracking-[0.3em] text-[clamp(0.8rem,1.1vw,1.1rem)]">{over ? 'Final ladder' : 'Leading'}</p>
              <p className="font-display font-bold uppercase leading-none text-[clamp(2rem,4.5vw,4.5rem)] mt-3 break-words">{leader && leader.cents > 0 ? leader.team.team : 'No winners yet'}</p>
              {leader && leader.cents > 0 && <p className="text-brand-200 mt-2 text-[clamp(0.9rem,1.2vw,1.25rem)] tabular-nums">{money(leader.cents)} won this season</p>}
              {jp && (
                <div className="mt-6 rounded-xl bg-white/5 px-4 py-4">
                  <p className="text-brand-300 uppercase tracking-wider text-xs font-bold">Season jackpot</p>
                  <p className="font-display font-bold text-gold-400 text-[clamp(2rem,4vw,4rem)] leading-none mt-1 tabular-nums">{formatDollars(jp.total)}</p>
                  <p className="text-brand-200 text-sm mt-1">
                    {payouts?.length === 1 ? 'Winner takes all' : payouts?.length ? payouts.map((a, i) => `${PLACE[i + 1]} ${formatDollars(a)}`).join(' · ') : `${jp.teams} teams × ${formatDollars(jp.buyIn)}`}
                  </p>
                </div>
              )}
              {!over && week && (
                <p className="mt-5 text-[clamp(0.95rem,1.3vw,1.35rem)]">
                  <span className="font-bold text-white">{teamsIn} of {teams.length}</span>
                  <span className="text-brand-200"> teams have bet this week</span>
                  <span className="block text-brand-300 text-sm mt-1">Bets close {formatCutoff(cutoff)}</span>
                </p>
              )}
            </>
          )}
          {best && (
            <p className="mt-6 text-gold-400 text-[clamp(0.85rem,1.1vw,1.1rem)]">
              {over ? 'Biggest collect' : 'Best collect this week'}: <span className="font-bold">{best.team.team} · {money(best.returnCents)}</span>
            </p>
          )}
        </section>

        {/* Right: every team */}
        <section className={`grid gap-4 min-h-0 ${columns.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`} aria-label="Ladder">
          {columns.map((col, ci) => (
            <ol key={ci} className="rounded-2xl bg-white border border-gray-200 flex flex-col overflow-hidden min-h-0">
              {col.map(r => {
                const tag = weekTag(r.team, week, over);
                const isTop = r.rank === 1 && r.cents > 0;
                return (
                  <li key={r.team.id} className={`flex-1 min-h-0 flex items-center gap-3 px-4 border-b border-gray-100 last:border-b-0 ${isTop ? 'bg-[#FBF3D9]' : ''}`}>
                    <span className={`w-[clamp(1.6rem,2.2vw,2.3rem)] h-[clamp(1.6rem,2.2vw,2.3rem)] rounded-md flex items-center justify-center font-display font-bold flex-shrink-0 text-[clamp(0.85rem,1.1vw,1.15rem)] ${r.rank <= 3 && r.cents > 0 ? (r.rank === 1 ? 'bg-gold-500 text-brand-950' : 'bg-brand-800 text-white') : 'bg-gray-100 text-slate-600'}`}>
                      {r.cents > 0 ? r.rank : '–'}
                    </span>
                    <span className="font-display font-bold text-[clamp(1rem,1.45vw,1.5rem)] truncate min-w-0 flex-1">{r.team.team}</span>
                    {tag && <span className={`text-[clamp(0.7rem,0.9vw,0.95rem)] whitespace-nowrap ${tag.cls}`}>{tag.text}</span>}
                    <span className="font-display font-bold text-[clamp(1rem,1.45vw,1.5rem)] tabular-nums whitespace-nowrap">{money(r.cents)}</span>
                  </li>
                );
              })}
            </ol>
          ))}
        </section>
      </main>

      <footer className="bg-brand-950 text-brand-300 px-8 py-2.5 text-sm flex items-center gap-4 flex-shrink-0">
        <span>{over ? 'Thanks for playing. See you next season.' : 'Follow the ladder on your phone in Punt Club.'}</span>
        <span className="ml-auto">Gamble responsibly · Gambling Help 1800 858 858</span>
        {updatedAt && <span className="text-brand-400">Updated {updatedAt.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' })}</span>}
      </footer>

      {landed && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" role="status" aria-live="polite">
          <div className="tv-pop rounded-3xl bg-brand-950 text-white px-14 py-10 text-center shadow-2xl border-4 border-gold-500">
            <p className="text-gold-400 font-bold uppercase tracking-[0.3em]">Bet landed!</p>
            <p className="font-display font-bold uppercase text-[clamp(2.5rem,6vw,6rem)] leading-none mt-3">{landed.team.team}</p>
            <p className="font-display font-bold text-gold-400 text-[clamp(2rem,4.5vw,4.5rem)] leading-none mt-3 tabular-nums">{money(landed.returnCents)}</p>
            <p className="text-brand-200 mt-2">{landed.bet.type || 'Bet'}{landed.bet.combinedOdds ? ` @ ${Number(landed.bet.combinedOdds).toFixed(2)}` : ''}</p>
          </div>
        </div>
      )}
    </div>
  );
};

export default TvView;
