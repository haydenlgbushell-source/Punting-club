// Betting order for the Team screen: who bets this week, who's next, and
// the date each turn closes. Turns rotate through the order one per
// competition week, and each week closes at the Wednesday-midday cutoff.
//
// Status comes from real bets, not from position in the list:
//   'in'   this week's bettor and a bet is in
//   'up'   this week's bettor, no bet yet
//   'next' next week's bettor
//   'later' everyone after that

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// order: [{ name, user_id }]; weekIdx: 0-based current week;
// cutoff: Date this week's bets close; betIn: a bet is in this week.
// Returns one row per person, starting with this week's bettor.
export function upcomingTurns(order, weekIdx, cutoff, betIn) {
  const list = Array.isArray(order) ? order : [];
  const n = list.length;
  if (!n) return [];
  const start = ((weekIdx % n) + n) % n;
  return list.map((_, k) => {
    const person = list[(start + k) % n];
    const closesAt = cutoff ? new Date(cutoff.getTime() + k * WEEK_MS) : null;
    const status = k === 0 ? (betIn ? 'in' : 'up') : k === 1 ? 'next' : 'later';
    return { ...person, week: weekIdx + 1 + k, closesAt, status };
  });
}

// Short first name, e.g. "Jamie" from "Jamie Crowe".
export const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || '';

// "Jamie", "Jamie and Sam", "Jamie, Sam and Alex".
export function joinNames(names) {
  const list = (names || []).filter(Boolean);
  if (list.length <= 1) return list[0] || '';
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

// 1 → "1st", 2 → "2nd", 11 → "11th", 23 → "23rd".
export function ordinal(n) {
  const v = Math.abs(Math.trunc(Number(n)));
  if (!v) return '–';
  const t = v % 100;
  if (t >= 11 && t <= 13) return `${v}th`;
  return `${v}${({ 1: 'st', 2: 'nd', 3: 'rd' })[v % 10] || 'th'}`;
}
