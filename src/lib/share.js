// Helpers for sharing from the phone: WhatsApp, text message and the
// phone's own share sheet. Phone numbers are Australian mobiles (04xx xxx xxx).

// "0412 345 678" or "+61412345678" -> "61412345678" (no plus), or null.
export function auMobileIntl(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (/^04\d{8}$/.test(digits)) return `61${digits.slice(1)}`;
  if (/^614\d{8}$/.test(digits)) return digits;
  return null;
}

// WhatsApp link: to one person when we have their number, else lets the
// sender pick a chat.
export function whatsappUrl(text, phone) {
  const to = auMobileIntl(phone);
  return `https://wa.me/${to || ''}?text=${encodeURIComponent(text)}`;
}

// Text message link. iPhones and Android both read "?&body=".
export function smsUrl(text, phone) {
  const to = auMobileIntl(phone);
  return `sms:${to ? `+${to}` : ''}?&body=${encodeURIComponent(text)}`;
}

// Opens the phone's share sheet when there is one; otherwise copies the text.
// Returns 'shared', 'copied' or 'cancelled'.
export async function shareOrCopy({ title, text, url }) {
  if (typeof navigator !== 'undefined' && navigator.share) {
    try { await navigator.share({ title, text, url }); return 'shared'; }
    catch (e) { if (e?.name === 'AbortError') return 'cancelled'; }
  }
  await navigator.clipboard?.writeText(url ? `${text}\n${url}` : text);
  return 'copied';
}

// The nudge sent to whoever's turn it is to place the team's bet.
export function remindMessage({ name, teamName, url }) {
  const first = String(name || '').trim().split(/\s+/)[0] || 'Mate';
  return `${first}, you're up for ${teamName || 'the team'} this week. Bets close Wednesday 12 pm (Sydney time). Upload your slip here: ${url}`;
}
