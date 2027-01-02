// Draws the weekly results picture (1080 x 1080, square for WhatsApp) and
// shares it through the phone's share sheet, or downloads it where a browser
// can't share files. Browser only.
import { shortMoney } from './resultsCard.js';

const W = 1080;
const GREEN = '#0B2419';
const GOLD = '#FBBF24';
const PALE = '#BBDAC7';
const DISPLAY = '"Barlow Condensed", Inter, system-ui, sans-serif';
const BODY = 'Inter, system-ui, sans-serif';

// Shrinks a line's font until it fits the width.
function fit(ctx, text, maxWidth, weight, size, family) {
  let s = size;
  do { ctx.font = `${weight} ${s}px ${family}`; s -= 2; } while (ctx.measureText(text).width > maxWidth && s > 20);
}

export function drawResultsImage(canvas, summary, compName) {
  canvas.width = W; canvas.height = W;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = GREEN; ctx.fillRect(0, 0, W, W);
  // Thin gold frame.
  ctx.strokeStyle = 'rgba(251,191,36,0.35)'; ctx.lineWidth = 4; ctx.strokeRect(36, 36, W - 72, W - 72);

  const x = 96;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = GOLD; fit(ctx, (compName || 'Punt Club').toUpperCase(), W - 2 * x, 700, 40, BODY);
  ctx.fillText((compName || 'Punt Club').toUpperCase(), x, 150);
  ctx.fillStyle = '#FFFFFF'; fit(ctx, `WEEK ${summary.week} RESULTS`, W - 2 * x, 800, 132, DISPLAY);
  ctx.fillText(`WEEK ${summary.week} RESULTS`, x, 280);

  let y = 380;
  if (summary.biggestWin) {
    ctx.fillStyle = PALE; ctx.font = `700 34px ${BODY}`; ctx.fillText('BIGGEST WIN', x, y);
    ctx.fillStyle = GOLD; fit(ctx, `${summary.biggestWin.name}  +${shortMoney(summary.biggestWin.cents)}`, W - 2 * x, 800, 84, DISPLAY);
    ctx.fillText(`${summary.biggestWin.name}  +${shortMoney(summary.biggestWin.cents)}`, x, y + 88);
    y += 165;
  } else if (summary.bets) {
    ctx.fillStyle = PALE; ctx.font = `700 40px ${BODY}`; ctx.fillText('No winners this week', x, y + 20);
    y += 110;
  }

  if (summary.top.length) {
    ctx.fillStyle = PALE; ctx.font = `700 34px ${BODY}`; ctx.fillText('LADDER TOP 3', x, y);
    y += 20;
    summary.top.forEach((t) => {
      y += 112;
      ctx.fillStyle = 'rgba(255,255,255,0.06)'; ctx.fillRect(x - 24, y - 80, W - 2 * x + 48, 100);
      ctx.fillStyle = t.rank === 1 ? GOLD : '#FFFFFF'; ctx.font = `800 64px ${DISPLAY}`;
      ctx.fillText(`${t.tied ? '=' : ''}${t.rank}`, x, y);
      const amount = shortMoney(t.cents);
      ctx.font = `800 64px ${DISPLAY}`; const aw = ctx.measureText(amount).width;
      ctx.textAlign = 'right'; ctx.fillText(amount, W - x, y); ctx.textAlign = 'left';
      ctx.fillStyle = '#FFFFFF'; fit(ctx, t.name, W - 2 * x - 110 - aw - 30, 700, 52, BODY);
      ctx.fillText(t.name, x + 110, y - 4);
    });
  }

  ctx.fillStyle = PALE; ctx.font = `500 30px ${BODY}`;
  ctx.fillText(`${summary.winners} of ${summary.bets} bets won · Punt Club`, x, W - 72);
  return canvas;
}

// Returns 'shared', 'downloaded' or 'cancelled'.
export async function shareResultsImage(summary, compName, text) {
  try { await document.fonts?.ready; } catch (_) { /* draw with fallback fonts */ }
  const canvas = drawResultsImage(document.createElement('canvas'), summary, compName);
  const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
  const file = new File([blob], `week-${summary.week}-results.png`, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], text, title: `Week ${summary.week} results` }); return 'shared'; }
    catch (e) { if (e?.name === 'AbortError') return 'cancelled'; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = file.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return 'downloaded';
}
