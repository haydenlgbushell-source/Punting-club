// Is a competition's season still running? One rule for the app and the server.
//
// A season is over when an admin has closed it, or when the current betting
// week is past the competition's last week (weeks roll over every Wednesday
// midday Sydney time, see auTime.js).

import { weekAt, zonedToUtcMs, weekStartDate } from './auTime.js';

const OPEN_STATUSES = ['active'];

// When betting opens: midnight Sydney time on the start date (null if no date).
export function seasonStartMs(comp) {
  const d = comp?.start_date && String(comp.start_date).slice(0, 10);
  return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? zonedToUtcMs(d, '00:00') : null;
}

// { week, over, notStarted }: week is the current week, held at the last week
// once the season is over. notStarted: the start date hasn't come yet, so no bets.
export function seasonState(comp, now = Date.now()) {
  if (!comp) return { week: null, over: false, notStarted: false };
  const closed = !!comp.status && !OPEN_STATUSES.includes(comp.status);
  const week = comp.start_date ? weekAt(now, comp.start_date) : null;
  const pastLastWeek = !!(comp.weeks && week && week > comp.weeks);
  const over = closed || pastLastWeek;
  const startMs = seasonStartMs(comp);
  const notStarted = !over && startMs != null && now < startMs;
  return { week: over && comp.weeks ? comp.weeks : week, over, notStarted };
}

// "Sat 10 Jan": the day betting opens.
export const seasonStartLabel = (comp) => (comp?.start_date ? weekStartDate(comp.start_date, 1) : null);

// "Week 6 of 32", "Season finished", or null when the competition has no dates.
export function seasonLabel(comp, now = Date.now()) {
  if (!comp) return null;
  const { week, over } = seasonState(comp, now);
  if (over) return 'Season finished';
  if (seasonState(comp, now).notStarted) return `Starts ${seasonStartLabel(comp)}`;
  if (!week) return null;
  return comp.weeks ? `Week ${week} of ${comp.weeks}` : `Week ${week}`;
}

// Competitions people can still enter or bet in, for sign-up lists and the home page.
export const openCompetitions = (comps, now = Date.now()) => (comps || []).filter(c => !seasonState(c, now).over);
