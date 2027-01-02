// The end-of-season winners: champion, 2nd and 3rd with their prizes, and the
// season's biggest collect. Shown on the Ladder and Home once a season is over.
import React from 'react';
import { Trophy } from 'lucide-react';
import { seasonPodium, biggestCollect } from '../lib/winners.js';
import { formatDollars } from '../lib/jackpot.js';

const money = (cents) => `$${(cents / 100).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const PLACE = { 1: '1st', 2: '2nd', 3: '3rd' };
const placeLabel = (r) => `${r.tied ? '=' : ''}${PLACE[r.rank] || `${r.rank}th`}`;

const WinnersCard = ({ comp, teams, className = '' }) => {
  const podium = seasonPodium(teams, comp);
  if (!podium.length || podium[0].cents <= 0) return null;
  const champs = podium.filter(r => r.rank === 1);
  const others = podium.filter(r => r.rank !== 1);
  const best = biggestCollect(teams);
  const champ = champs[0];

  return (
    <section aria-label="Season winners" className={`rounded-2xl bg-brand-950 text-white p-5 sm:p-6 overflow-hidden ${className}`}>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-[0.2em] font-bold text-gold-400">{champs.length > 1 ? 'Joint champions' : 'Season champions'}</p>
          <h2 className="font-display text-4xl sm:text-5xl font-bold uppercase leading-none mt-2 break-words">
            {champs.map(c => c.team.team).join(' & ')}
          </h2>
          <p className="text-brand-200 text-sm mt-2">
            {money(champ.cents)} won over the season
            {champ.prize != null ? ` · ${formatDollars(champ.prize)} prize${champs.length > 1 ? ' each' : ''}` : ''}
          </p>
        </div>
        <div className="w-14 h-14 rounded-full bg-gold-500/15 text-gold-400 flex items-center justify-center flex-shrink-0">
          <Trophy className="w-7 h-7" aria-hidden="true" />
        </div>
      </div>

      {others.length > 0 && (
        <div className="grid grid-cols-2 gap-2 mt-5">
          {others.map(r => (
            <div key={r.team.id} className="rounded-xl bg-white/5 px-3 py-2.5 min-w-0">
              <p className="text-[11px] uppercase tracking-wider font-bold text-brand-300">{placeLabel(r)}</p>
              <p className="font-bold truncate">{r.team.team}</p>
              <p className="text-sm text-brand-200 tabular-nums">
                {money(r.cents)}{r.prize != null ? <span className="text-gold-400 font-bold"> · {formatDollars(r.prize)}</span> : null}
              </p>
            </div>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-brand-300">
        {best && <span>Biggest collect: <span className="text-gold-400 font-bold">{best.team.team} · {money(best.returnCents)}</span></span>}
        {champ.prize == null && <span>Your host confirms the prize split.</span>}
      </div>
    </section>
  );
};

export default WinnersCard;
