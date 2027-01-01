// Google / Apple sign-in via Supabase Auth.
//
// The browser only uses Supabase for the sign-in hand-off (OAuth with PKCE).
// All data still goes through the Netlify functions; the public key here can't
// read any tables because Row Level Security denies everything to it
// (see supabase/migrations/20261108020000_lock_down_rls.sql).
//
// Enable by setting these in Netlify (they are public values):
//   VITE_SUPABASE_URL        https://<project>.supabase.co
//   VITE_SUPABASE_ANON_KEY   the project's anon / publishable key
//   VITE_AUTH_PROVIDERS      google,apple   (whichever are set up in Supabase)
//   VITE_PASSKEYS            on   (after Authentication > Passkeys is switched on in Supabase)

import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
const STORAGE_KEY = 'pc_oauth';

export const oauthProviders = String(import.meta.env.VITE_AUTH_PROVIDERS || '')
  .split(',').map(s => s.trim().toLowerCase())
  .filter(p => p === 'google' || p === 'apple');

const supabase = url && key
  ? createClient(url, key, {
      auth: {
        flowType: 'pkce',
        detectSessionInUrl: false, // we exchange the code ourselves
        autoRefreshToken: false,   // the app refreshes tokens itself (api.js)
        persistSession: true,      // needed to keep the PKCE verifier across the redirect
        storageKey: STORAGE_KEY,
        experimental: { passkey: true },
      },
    })
  : null;

export const oauthEnabled = !!supabase && oauthProviders.length > 0;

const clearSupabaseStorage = () => {
  try {
    Object.keys(localStorage).filter(k => k.startsWith(STORAGE_KEY)).forEach(k => localStorage.removeItem(k));
  } catch { /* ignore */ }
};

// Send the browser to Google / Apple. It comes back to /?oauth=1&code=…
export async function startOAuth(provider) {
  if (!supabase) throw new Error('Google/Apple sign-in is not configured.');
  const { error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: `${window.location.origin}/?oauth=1` },
  });
  if (error) throw error;
}

export const isOAuthReturn = () => {
  try { return new URLSearchParams(window.location.search).has('oauth'); } catch { return false; }
};

// On return from Google / Apple: swap the one-time code for tokens and tidy the
// address bar. Returns { accessToken, refreshToken }.
export async function finishOAuthFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const providerError = params.get('error_description') || params.get('error');
  window.history.replaceState(null, '', window.location.pathname + window.location.hash);
  if (providerError) throw new Error(providerError.replace(/\+/g, ' '));
  if (!code) throw new Error('Sign-in was cancelled.');
  if (!supabase) throw new Error('Google/Apple sign-in is not configured.');
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  clearSupabaseStorage(); // tokens now live in the app's own session store
  if (error || !data?.session) throw error || new Error('Sign-in failed. Please try again.');
  return { accessToken: data.session.access_token, refreshToken: data.session.refresh_token };
}

// ── Passkeys (Face ID / Touch ID / phone screen lock) ──────────────────────
// A member logs in once with mobile + password, then adds a passkey from
// My Profile. After that they can sign in with Face ID. Password login stays.
export const passkeyEnabled = !!supabase && String(import.meta.env.VITE_PASSKEYS || '').toLowerCase() === 'on';
export const passkeySupported = () => {
  try { return typeof window !== 'undefined' && !!window.PublicKeyCredential && !!navigator.credentials; } catch { return false; }
};

const friendlyPasskeyError = (error) => {
  const code = error?.code || error?.error_code || '';
  const msg = String(error?.message || '');
  if (/NotAllowed|cancel|abort/i.test(error?.name || '') || /cancel|not allowed|timed out|abort/i.test(msg)) return 'Face ID was cancelled. Please try again.';
  if (code === 'webauthn_credential_exists' || /credential_exists/.test(msg)) return 'This device already has a passkey for your account.';
  if (code === 'webauthn_credential_not_found' || /credential_not_found/.test(msg)) return "That passkey isn't linked to a Punting Club account any more. Log in with your mobile and password, then set up Face ID again in My Profile.";
  if (code === 'passkey_disabled' || /passkey_disabled/.test(msg)) return "Face ID sign-in isn't switched on yet. Please use your mobile and password.";
  if (code === 'too_many_passkeys') return 'You have the most passkeys allowed. Remove one in your device settings first.';
  return msg || 'Face ID sign-in failed. Please use your mobile and password.';
};

// Sign in with a passkey. Returns { accessToken, refreshToken }.
export async function signInWithPasskeyTokens() {
  if (!supabase) throw new Error('Face ID sign-in is not configured.');
  const { data, error } = await supabase.auth.signInWithPasskey();
  clearSupabaseStorage();
  if (error || !data?.session) throw new Error(friendlyPasskeyError(error));
  return { accessToken: data.session.access_token, refreshToken: data.session.refresh_token };
}

// Add a passkey for the member who is logged in. Takes the app's tokens and
// returns the tokens to keep (they change if Supabase had to refresh them).
export async function registerPasskeyWithTokens({ accessToken, refreshToken }) {
  if (!supabase) throw new Error('Face ID sign-in is not configured.');
  if (!accessToken || !refreshToken) throw new Error('Please log out and back in, then try again.');
  try {
    const { data: sess, error: sessErr } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
    if (sessErr || !sess?.session) throw new Error('Please log out and back in, then try again.');
    const { error } = await supabase.auth.registerPasskey();
    const { data: now } = await supabase.auth.getSession();
    const tokens = now?.session
      ? { accessToken: now.session.access_token, refreshToken: now.session.refresh_token }
      : { accessToken, refreshToken };
    if (error) { const e = new Error(friendlyPasskeyError(error)); e.tokens = tokens; throw e; }
    return tokens;
  } finally {
    clearSupabaseStorage(); // the app keeps its own session; don't leave a second copy
  }
}
