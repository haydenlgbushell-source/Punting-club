// Password reset emails. Members log in with a mobile number, and Supabase Auth
// holds a made-up address for them (04xxxxxxxx@puntingclub.app) that can't get
// mail. So Supabase's own "forgot password" email can't reach anyone. Instead we
// ask Supabase for a one-time recovery token (auth.admin.generateLink, which
// sends nothing) and email a link to the member's real address from users.email
// ourselves, through Resend (https://resend.com).
//
// Needs two Netlify environment variables. Until both are set, the reset form
// keeps the old behaviour (ask the club admin).
//   RESEND_API_KEY    the Resend API key
//   RESET_EMAIL_FROM  the sender, e.g. "Punting Club <no-reply@yourdomain>"
// Optional: PUBLIC_SITE_URL to override the link's site (defaults to Netlify's URL).
'use strict';

const emailConfigured = (env = process.env) => !!(env.RESEND_API_KEY && env.RESET_EMAIL_FROM);

const siteUrl = (env = process.env) =>
  String(env.PUBLIC_SITE_URL || env.URL || 'https://puntingclub.app').replace(/\/+$/, '');

// 0412345678 -> 0412 *** 678, so a shared inbox can tell whose link it is
// without the whole number sitting in an email.
const maskPhone = (phone) => {
  const d = String(phone || '').replace(/\D/g, '');
  return d.length === 10 ? `${d.slice(0, 4)} *** ${d.slice(7)}` : '';
};

const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

const resetLink = (tokenHash, env = process.env) =>
  `${siteUrl(env)}/?reset=${encodeURIComponent(tokenHash)}`;

const buildResetEmail = ({ firstName, phone, link }) => {
  const name = String(firstName || '').trim() || 'there';
  const masked = maskPhone(phone);
  const forWho = masked ? ` for the account on mobile ${masked}` : '';
  const subject = 'Reset your Punting Club password';
  const text = [
    `Hi ${name},`,
    '',
    `Someone asked to reset the Punting Club password${forWho}.`,
    'Open this link to choose a new password. It works once and runs out in 1 hour:',
    link,
    '',
    'If you didn’t ask for this, ignore this email. Your password stays the same.',
    '',
    'Punting Club',
  ].join('\n');
  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f5f7;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px">
<p style="margin:0 0 4px;font-weight:800;letter-spacing:1px;color:#1e3a8a">PUNTING CLUB</p>
<h1 style="font-size:20px;margin:16px 0 12px">Reset your password</h1>
<p style="margin:0 0 12px">Hi ${escapeHtml(name)},</p>
<p style="margin:0 0 20px">Someone asked to reset the Punting Club password${escapeHtml(forWho)}. Tap the button to choose a new one.</p>
<p style="margin:0 0 20px"><a href="${escapeHtml(link)}" style="display:inline-block;background:#f5b301;color:#0b1220;font-weight:700;text-decoration:none;padding:12px 20px;border-radius:8px">Choose a new password</a></p>
<p style="margin:0 0 12px;font-size:13px;color:#475569">The link works once and runs out in 1 hour. If you didn’t ask for this, ignore this email and your password stays the same.</p>
<p style="margin:0;font-size:12px;color:#94a3b8;word-break:break-all">${escapeHtml(link)}</p>
</div></body></html>`;
  return { subject, text, html };
};

// Send through Resend's HTTP API. Returns { ok } or { ok:false, error }.
const sendEmail = async ({ to, subject, text, html }, env = process.env, fetchImpl = fetch) => {
  const res = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.RESET_EMAIL_FROM, to: [to], subject, text, html }),
  });
  if (res.ok) return { ok: true };
  let detail = '';
  try { detail = (await res.text()).slice(0, 300); } catch (_) { /* ignore */ }
  return { ok: false, error: `Resend ${res.status} ${detail}` };
};

module.exports = { emailConfigured, siteUrl, maskPhone, resetLink, buildResetEmail, sendEmail };
