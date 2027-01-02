import React, { useState } from 'react';
import { Loader2, MailCheck } from 'lucide-react';
import Modal from './Modal.jsx';
import PasswordInput, { PasswordStrength } from './PasswordInput.jsx';
import { apiResetPassword, apiCompleteReset } from '../api.js';

const INPUT = 'w-full bg-white border border-gray-300 rounded-lg px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-brand-500/50 placeholder-slate-400';
const WHATSAPP = '61419163012';

const whatsappLink = (phone) => `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(`Hi, I've forgotten my Punting Club password. My mobile is ${phone || '[your mobile]'}.`)}`;

// Step 1, inside the Login box: "Forgot password?" asks for the mobile number
// and emails a reset link to the address on that account.
export function ForgotPassword({ initialPhone = '', onBack }) {
  const [phone, setPhone] = useState(initialPhone);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null); // { mode, message }

  const submit = async (e) => {
    e.preventDefault();
    if (!/^(\+?61|0)?4\d{8}$/.test(phone.replace(/\s/g, ''))) { setError('Please enter your mobile number. Example: 0412 345 678'); return; }
    setBusy(true); setError(null);
    try {
      const r = await apiResetPassword(phone);
      setDone({ mode: r.mode, message: r.message });
    } catch (err) {
      setError(err.message || 'Could not send the reset link. Please try again.');
    } finally { setBusy(false); }
  };

  if (done) {
    return (
      <div className="p-5 space-y-4">
        <div className="flex items-start gap-3 bg-green-500/10 border border-green-500/30 rounded-lg px-3 py-3 text-sm text-slate-800">
          <MailCheck className="w-5 h-5 text-green-700 flex-shrink-0 mt-0.5" />
          <p>{done.message}</p>
        </div>
        <p className="text-xs text-slate-500">
          {done.mode === 'email' ? 'No email after a few minutes, or no email on your account? ' : ''}
          <a href={whatsappLink(phone)} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-700 hover:underline">Message the club on WhatsApp</a>
        </p>
        <button type="button" onClick={onBack} className="w-full bg-gold-500 hover:bg-gold-400 text-brand-950 font-bold py-2.5 rounded-lg">Back to log in</button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="p-5 space-y-4">
      <p className="text-sm text-slate-600">Enter the mobile number you log in with. We’ll email a link to the email address on your account so you can choose a new password.</p>
      {error && <div className="bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2.5 text-red-700 text-sm">{error}</div>}
      <div>
        <label className="block text-xs font-semibold text-brand-700 mb-1.5">Mobile Number</label>
        <input type="tel" required value={phone} onChange={e => { setPhone(e.target.value); setError(null); }} className={INPUT} placeholder="0412 345 678" autoComplete="tel" />
      </div>
      <button type="submit" disabled={busy} className="w-full bg-gold-500 hover:bg-gold-400 text-brand-950 font-bold py-2.5 rounded-lg disabled:opacity-60 flex items-center justify-center gap-2">
        {busy ? <><Loader2 className="w-4 h-4 animate-spin" /> Sending…</> : 'Email me a reset link'}
      </button>
      <button type="button" onClick={onBack} className="w-full text-sm font-semibold text-brand-700 hover:text-brand-800">Back to log in</button>
    </form>
  );
}

// Step 2: the emailed link opens /?reset=TOKEN, which shows this box.
export function ResetPasswordModal({ token, onClose, onDone }) {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (e) => {
    e.preventDefault();
    if (pw.length < 8) { setError('Password must be at least 8 characters.'); return; }
    if (pw !== pw2) { setError('The two passwords don’t match.'); return; }
    setBusy(true); setError(null);
    try {
      const r = await apiCompleteReset(token, pw);
      onDone?.(r.phone || '');
    } catch (err) {
      setError(err.message || 'Could not change your password. Please try again.');
    } finally { setBusy(false); }
  };

  return (
    <Modal title="Choose a new password" onClose={onClose}>
      <form onSubmit={submit} className="p-5 space-y-4">
        {error && <div className="bg-red-500/10 border border-red-500/30 rounded-lg px-3 py-2.5 text-red-700 text-sm">{error}</div>}
        <div>
          <label className="block text-xs font-semibold text-brand-700 mb-1.5">New password</label>
          <PasswordInput required minLength={8} value={pw} onChange={e => { setPw(e.target.value); setError(null); }} autoComplete="new-password" className={INPUT} placeholder="Min 8 characters" />
          <PasswordStrength value={pw} />
        </div>
        <div>
          <label className="block text-xs font-semibold text-brand-700 mb-1.5">Type it again</label>
          <PasswordInput required minLength={8} value={pw2} onChange={e => { setPw2(e.target.value); setError(null); }} autoComplete="new-password" className={INPUT} placeholder="Same password" />
        </div>
        <button type="submit" disabled={busy} className="w-full bg-gold-500 hover:bg-gold-400 text-brand-950 font-bold py-2.5 rounded-lg disabled:opacity-60 flex items-center justify-center gap-2">
          {busy ? <><Loader2 className="w-4 h-4 animate-spin" /> Saving…</> : 'Save new password'}
        </button>
      </form>
    </Modal>
  );
}
