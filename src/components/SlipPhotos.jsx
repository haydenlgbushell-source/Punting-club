import React, { useState } from 'react';
import { Image as ImageIcon, Loader2 } from 'lucide-react';
import { apiGetBetSlip } from '../api.js';

// "See slip" for one bet: the kept photo(s), bookmaker and bet reference.
// Loaded only when tapped. The server shows it to that team's members and
// the owner / campaign-manager admins only (photos can show account details).
const SlipPhotos = ({ betId, adminToken, className = '' }) => {
  const [state, setState] = useState({ open: false, loading: false, data: null, error: null });
  if (!betId) return null;

  const toggle = async () => {
    if (state.open) { setState(s => ({ ...s, open: false })); return; }
    // Signed links last ten minutes, so fetch fresh ones each time it opens.
    setState({ open: true, loading: true, data: null, error: null });
    try {
      const data = await apiGetBetSlip(betId, adminToken || undefined);
      setState({ open: true, loading: false, data, error: null });
    } catch (e) {
      setState({ open: true, loading: false, data: null, error: e.message || 'Couldn’t load the slip.' });
    }
  };

  const d = state.data;
  return (
    <div className={className}>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={state.open}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-brand-700 border border-gray-300 bg-white px-3 py-1.5 rounded-lg"
      >
        <ImageIcon className="w-3 h-3" /> {state.open ? 'Hide slip' : 'See slip'}
      </button>
      {state.open && (
        <div className="mt-2 rounded-xl border border-gray-200 bg-gray-50 p-3 text-sm">
          {state.loading && <p className="text-slate-500 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading slip…</p>}
          {state.error && <p className="text-red-700">{state.error}</p>}
          {d && (
            <>
              {(d.bookmaker || d.reference) && (
                <p className="text-slate-700 mb-2">
                  {d.bookmaker && <span><span className="text-slate-500">Bookmaker:</span> <b>{d.bookmaker}</b></span>}
                  {d.bookmaker && d.reference && <span className="text-slate-400"> · </span>}
                  {d.reference && <span><span className="text-slate-500">Ref:</span> <b className="font-mono">{d.reference}</b></span>}
                </p>
              )}
              {d.photos?.length ? (
                <div className="grid grid-cols-2 gap-2">
                  {d.photos.map((url, i) => (
                    <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="block rounded-lg overflow-hidden border border-gray-200 bg-white">
                      <img src={url} alt={`Bet slip photo ${i + 1}`} className="w-full h-auto" loading="lazy" />
                    </a>
                  ))}
                </div>
              ) : (
                <p className="text-slate-500">No photo was kept for this bet. Photos are kept for bets placed from January 2027.</p>
              )}
              <p className="text-[11px] text-slate-400 mt-2">Only your team and the club can see this slip.</p>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default SlipPhotos;
