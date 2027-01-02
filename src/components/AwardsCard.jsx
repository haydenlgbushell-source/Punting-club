// Season awards on the Ladder: biggest roughie, best multi, most consistent
// team and the wooden spoon. "So far" while the season is running.
import React from 'react';
import { Zap, Layers, Target, Utensils } from 'lucide-react';
import { seasonAwards, oddsLabel } from '../lib/awards.js';
import { Card } from './ui.jsx';

const money = (c) => `$${(c / 100).toLocaleString('en-AU', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

const Award = ({ icon: Icon, label, team, detail, tint }) => (
  <div className="flex items-start gap-3 min-w-0 px-4 py-3">
    <span className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${tint}`}><Icon className="w-4 h-4" aria-hidden="true" /></span>
    <div className="min-w-0">
      <p className="text-[11px] uppercase tracking-wider font-bold text-slate-500">{label}</p>
      <p className="text-[15px] font-bold text-slate-900 truncate">{team}</p>
      <p className="text-xs text-slate-500 truncate">{detail}</p>
    </div>
  </div>
);

const AwardsCard = ({ teams, over, className = '' }) => {
  const a = seasonAwards(teams);
  if (!a.roughie && !a.multi && !a.consistent) return null;
  return (
    <Card className={`overflow-hidden ${className}`} aria-label="Season awards">
      <p className="text-[11px] uppercase tracking-wider font-bold text-slate-500 px-4 pt-4 pb-1">{over ? 'Season awards' : 'Season awards so far'}</p>
      <div className="grid sm:grid-cols-2 divide-y sm:divide-y-0 divide-gray-100">
        {a.roughie && <Award icon={Zap} tint="bg-gold-500/15 text-gold-600" label="Biggest roughie" team={a.roughie.team.team} detail={`${a.roughie.selection} at ${oddsLabel(a.roughie.odds)} · Wk ${a.roughie.week}`} />}
        {a.multi && <Award icon={Layers} tint="bg-brand-50 text-brand-700" label="Best multi" team={a.multi.team.team} detail={`${a.multi.legs} legs at ${oddsLabel(a.multi.odds)} · ${money(a.multi.returnCents)} back`} />}
        {a.consistent && <Award icon={Target} tint="bg-green-50 text-green-700" label="Most consistent" team={a.consistent.team.team} detail={`Winners in ${a.consistent.winWeeks} of ${a.consistent.betWeeks} weeks`} />}
        {a.spoon && <Award icon={Utensils} tint="bg-gray-100 text-slate-500" label={over ? 'Wooden spoon' : 'Holding the spoon'} team={a.spoon.teams.length > 2 ? `${a.spoon.teams.length} teams tied` : a.spoon.teams.map(t => t.team).join(' & ')} detail={`${a.spoon.teams.length > 2 ? 'All on ' : ''}${money(a.spoon.cents)}${a.spoon.teams.length > 2 ? '' : ' won'}`} />}
      </div>
    </Card>
  );
};

export default AwardsCard;
