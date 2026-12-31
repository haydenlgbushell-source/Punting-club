import React, { useEffect, useState } from 'react';
import { apiWalletAvailable, apiWalletPassLink } from '../api.js';

// "Add to Apple Wallet" for the team's weekly bet card. Shows only on
// iPhone/iPad, and only once Apple Wallet is set up on the server.
// TODO when the Apple account exists: swap this for Apple's official
// "Add to Apple Wallet" badge artwork (required by Apple's guidelines).

let availability = null; // one check per page load
const checkAvailable = () => {
  if (!availability) availability = apiWalletAvailable().then(r => !!r?.available).catch(() => false);
  return availability;
};

const isAppleMobile = () => {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
};

const WalletIcon = () => (
  <svg width="22" height="18" viewBox="0 0 22 18" aria-hidden="true">
    <rect x="1" y="1" width="20" height="16" rx="3.5" fill="#fff" />
    <rect x="1" y="3" width="20" height="3" fill="#3B82F6" />
    <rect x="1" y="6" width="20" height="3" fill="#22C55E" />
    <rect x="1" y="9" width="20" height="3" fill="#F59E0B" />
    <path d="M1 12h6.5a3.5 3.5 0 0 0 7 0H21v1.5A3.5 3.5 0 0 1 17.5 17h-13A3.5 3.5 0 0 1 1 13.5z" fill="#d1d5db" />
  </svg>
);

export default function AddToWalletButton({ teamId }) {
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    if (teamId && isAppleMobile()) checkAvailable().then(ok => { if (alive) setShow(ok); });
    return () => { alive = false; };
  }, [teamId]);

  if (!show) return null;

  const add = async () => {
    setBusy(true); setErr('');
    try {
      const { url } = await apiWalletPassLink(teamId);
      window.location.href = url;
    } catch (e) {
      setErr(e.message || 'Could not get your card. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mb-4">
      <button
        type="button"
        onClick={add}
        disabled={busy}
        className="w-full h-12 rounded-xl bg-black text-white font-semibold text-[15px] inline-flex items-center justify-center gap-2.5 disabled:opacity-60"
      >
        <WalletIcon /> {busy ? 'Getting your card…' : 'Add to Apple Wallet'}
      </button>
      <p className="text-xs text-slate-500 text-center mt-1.5">
        {err || "Your team's bet on your lock screen, updated as each leg runs."}
      </p>
    </div>
  );
}
