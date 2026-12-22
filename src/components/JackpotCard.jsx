// The season jackpot for a competition: buy-in × teams entered, plus the
// prize places once a split is known.
import React from 'react';
import { Trophy } from 'lucide-react';
import { Card } from './ui.jsx';
import { jackpotFor, formatDollars } from '../lib/jackpot.js';

const PLACE = ['1st', '2nd', '3rd'];

// payouts: optional list of dollar amounts for 1st, 2nd, 3rd…
const JackpotCard = ({ comp, payouts, className = '' }) => {
  const jp = jackpotFor(comp);
  if (!jp) return null;
  const teamsLabel = `${jp.teams} team${jp.teams === 1 ? '' : 's'} × ${formatDollars(jp.buyIn)} buy-in`;

  return (
    <Card className={`p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4 ${className}`}>
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div className="w-11 h-11 rounded-full bg-gold-500/15 text-gold-600 flex items-center justify-center flex-shrink-0">
          <Trophy className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wider font-bold text-slate-500">Season jackpot</p>
          <p className="font-display text-3xl font-bold text-slate-900 tabular-nums leading-tight">{formatDollars(jp.total)}</p>
          <p className="text-xs text-slate-500">{teamsLabel}</p>
        </div>
      </div>
      {payouts?.length ? (
        <div className="grid grid-cols-3 gap-2 sm:flex sm:gap-5 sm:border-l sm:border-gray-100 sm:pl-5">
          {payouts.slice(0, 3).map((amt, i) => (
            <div key={i} className="min-w-0 sm:text-right">
              <p className="text-[11px] uppercase tracking-wider font-bold text-slate-500">{PLACE[i]}</p>
              <p className="font-display text-xl font-bold text-slate-900 tabular-nums">{formatDollars(amt)}</p>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-slate-500 leading-relaxed sm:max-w-[16rem] sm:text-right sm:border-l sm:border-gray-100 sm:pl-5">
          Paid to the top teams at season end. Your competition host confirms the split.
        </p>
      )}
    </Card>
  );
};

export default JackpotCard;
