import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check } from 'lucide-react';

// One line showing "Competition · Team". When there is more than one of
// either, tapping it opens a menu to switch competition or team.
const TeamSwitcher = ({
  competitions = [], selectedCode, onSelectCompetition,
  teams = [], selectedTeamId, onSelectTeam,
  compName, teamName,
}) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const canSwitch = competitions.length > 1 || teams.length > 1;

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  const label = (
    <>
      <span className="truncate text-slate-500">{compName}</span>
      {teamName && <><span aria-hidden="true" className="text-slate-300">·</span><span className="truncate font-semibold text-slate-900">{teamName}</span></>}
    </>
  );

  if (!canSwitch) {
    return <p className="flex items-center gap-2 min-w-0 text-sm mb-3">{label}</p>;
  }

  const Option = ({ selected, onClick, children }) => (
    <button
      type="button"
      onClick={() => { onClick(); setOpen(false); }}
      className={`w-full flex items-center gap-2 text-left px-4 py-3 text-sm ${selected ? 'text-brand-800 font-semibold bg-brand-50' : 'text-slate-700 hover:bg-gray-50'}`}
    >
      <span className="truncate flex-1">{children}</span>
      {selected && <Check className="w-4 h-4 flex-shrink-0" />}
    </button>
  );

  return (
    <div ref={ref} className="relative mb-3">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        aria-haspopup="true"
        className="w-full sm:w-auto sm:min-w-[320px] flex items-center gap-2 min-w-0 h-11 px-4 rounded-xl bg-white border border-gray-200 hover:border-gray-300 text-sm"
      >
        {label}
        <ChevronDown className={`w-4 h-4 ml-auto flex-shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute z-50 mt-1 left-0 right-0 sm:right-auto sm:min-w-[320px] bg-white border border-gray-200 rounded-xl shadow-lg overflow-hidden">
          {competitions.length > 1 && (
            <div className="py-1">
              <p className="px-4 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">Competition</p>
              {competitions.map(c => (
                <Option key={c.code} selected={c.code === selectedCode} onClick={() => onSelectCompetition(c.code)}>{c.name || c.code}</Option>
              ))}
            </div>
          )}
          {teams.length > 1 && (
            <div className={`py-1 ${competitions.length > 1 ? 'border-t border-gray-100' : ''}`}>
              <p className="px-4 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">Team</p>
              {teams.map(t => (
                <Option key={t.id} selected={t.id === selectedTeamId} onClick={() => onSelectTeam(t.id)}>{t.team_name}</Option>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default TeamSwitcher;
