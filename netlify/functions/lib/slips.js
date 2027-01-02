// Bet slip photos: kept in the PRIVATE "bet-slips" storage bucket so a disputed
// result can be checked against the real slip (migration 20270102000000).
// Only these functions (service role) touch the bucket. People see a photo
// through a signed link that lasts a few minutes.
'use strict';

const BUCKET = 'bet-slips';
const MAX_PHOTOS = 5;
const MAX_BYTES = 2 * 1024 * 1024;   // the app sends ~1568px JPEGs, usually 200-600 KB
const SIGNED_SECONDS = 10 * 60;
const UPLOAD_WINDOW_MS = 2 * 60 * 60 * 1000; // photos are attached right after the bet is saved

const slipPath = (teamId, betId, index) => `${teamId}/${betId}/${index + 1}.jpg`;

// Base64 (optionally a data: URL) → JPEG bytes, or an error string.
const decodeJpeg = (data) => {
  const b64 = String(data || '').replace(/^data:image\/jpeg;base64,/, '');
  if (!b64 || !/^[A-Za-z0-9+/=_-]+$/.test(b64)) return { err: 'The photo wasn’t a valid image.' };
  if (b64.length > Math.ceil(MAX_BYTES / 3) * 4 + 4) return { err: 'That photo is too big to keep.' };
  const bytes = Buffer.from(b64, 'base64');
  if (bytes.length > MAX_BYTES) return { err: 'That photo is too big to keep.' };
  // JPEG files start FF D8 FF: refuse anything else, whatever it claims to be.
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return { err: 'The photo must be a JPEG.' };
  return { bytes };
};

// Clean up the bookmaker name and reference read from the slip (or typed by the member).
const cleanText = (v, max) => {
  if (typeof v !== 'string') return null;
  const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  return s && !/^(null|none|n\/a|unknown)$/i.test(s) ? s : null;
};

const missingColumn = (e) => /column|schema cache|slip_paths|bookmaker|bet_reference/i.test(e?.message || '');

// Remove the photos of these bets from storage (used when bets are deleted).
const removeSlipsForBets = async (supabase, betIds) => {
  if (!betIds?.length || !supabase.storage) return;
  try {
    const { data, error } = await supabase.from('bets').select('id, slip_paths').in('id', betIds);
    if (error) return;
    const paths = (data || []).flatMap(b => b.slip_paths || []);
    for (let i = 0; i < paths.length; i += 100) await supabase.storage.from(BUCKET).remove(paths.slice(i, i + 100));
  } catch (_) { /* never block a delete on photo clean-up */ }
};

// Short-lived links for a bet's photos.
const signedSlipUrls = async (supabase, paths) => {
  if (!paths?.length || !supabase.storage) return [];
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, SIGNED_SECONDS);
  if (error) throw new Error(error.message);
  return (data || []).map(d => d.signedUrl).filter(Boolean);
};

module.exports = { BUCKET, MAX_PHOTOS, MAX_BYTES, UPLOAD_WINDOW_MS, slipPath, decodeJpeg, cleanText, missingColumn, removeSlipsForBets, signedSlipUrls };
