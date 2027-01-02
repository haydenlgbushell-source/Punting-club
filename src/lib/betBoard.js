// Who has bet this week, and who still needs to. One rule for the admin
// "Still to bet" list and the cutoff reminders (netlify/functions/lib/betBoard.js).
//
// A team is "in" once it has a bet this competition week that the club hasn't
// rejected. Weeks close at the Wednesday-midday cutoff, Sydney time (auTime.js).

import { weekBoundsMs, APP_TZ } from './auTime.js';
import { seasonState, seasonStartMs } from './season.js';

// This week's window for a competition, or null when nobody can bet
// (season not started, finished, or no start date).
export function betWeek(comp, now = Date.now()) {
  if (!comp?.start_date) return null;
  const s = seasonState(comp, now);
  if (s.over || s.notStarted || !s.week) return null;
  const { startMs, endMs } = weekBoundsMs(s.week, comp.start_date);
  return { week: s.week, startMs: startMs ?? seasonStartMs(comp) ?? 0, endMs };
}

const fullName = (u) => [u?.first_name, u?.last_name].filter(Boolean).join(' ').trim();

// Members who take turns, in betting order (same rule as the Team screen).
// members: team_members rows with users(first_name, last_name).
export function rotation(members) {
  return (members || [])
    .filter(m => m.user_id && m.role !== 'pending' && m.role !== 'view-only' && m.can_bet !== false)
    .map((m, i) => ({ user_id: m.user_id, name: fullName(m.users) || 'Member', pos: m.betting_order ?? 1e6 + i }))
    .sort((a, b) => a.pos - b.pos)
    .map(({ user_id, name }) => ({ user_id, name }));
}

// One team's week: is a bet in, and whose turn is it?
// bets: this team's bets (any week); win: from betWeek().
export function teamWeek(team, members, bets, win) {
  const live = (bets || []).filter(b => {
    if (b.overall_status === 'rejected') return false;
    const t = new Date(b.submitted_at).getTime();
    return t >= win.startMs && t < win.endMs;
  }).sort((a, b) => String(a.submitted_at).localeCompare(String(b.submitted_at)));
  const order = rotation(members);
  const anyoneCanBet = !!team.anyone_can_bet;
  const bettor = anyoneCanBet || !order.length ? null : order[(win.week - 1) % order.length];
  return { betIn: live.length > 0, bet: live[0] || null, anyoneCanBet, bettor, bettors: order };
}

// Which reminder is due now, from the Sydney clock:
// 'evening' on Tuesday 7 pm, 'morning' on Wednesday 9 am (3 hours before the cutoff).
export const REMINDER_TIMES = { evening: { weekday: 'Tue', hour: 19 }, morning: { weekday: 'Wed', hour: 9 } };
export function reminderSlot(now = new Date(), timeZone = APP_TZ) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short', hour: 'numeric', hourCycle: 'h23' })
    .formatToParts(now).map(x => [x.type, x.value]));
  const hour = Number(p.hour);
  for (const [slot, t] of Object.entries(REMINDER_TIMES)) if (p.weekday === t.weekday && hour === t.hour) return slot;
  return null;
}
