// Is a competition's season still running? One rule for the app and the server.
//
// A season is over when an admin has closed it, or when the current betting
// week is past the competition's last week (weeks roll over every Wednesday
// midday Sydney time, see auTime.js).

import { weekAt } from './auTime.js';

const OPEN_STATUSES = ['active'];

// { week, over }: week is the current week, held at the last week once the season is over.
export function seasonState(comp, now = Date.now()) {
  if (!comp) return { week: null, over: false };
  const closed = !!comp.status && !OPEN_STATUSES.includes(comp.status);
  const week = comp.start_date ? weekAt(now, comp.start_date) : null;
  const pastLastWeek = !!(comp.weeks && week && week > comp.weeks);
  const over = closed || pastLastWeek;
  return { week: over && comp.weeks ? comp.weeks : week, over };
}

// "Week 6 of 32", "Season finished", or null when the competition has no dates.
export function seasonLabel(comp, now = Date.now()) {
  if (!comp) return null;
  const { week, over } = seasonState(comp, now);
  if (over) return 'Season finished';
  if (!week) return null;
  return comp.weeks ? `Week ${week} of ${comp.weeks}` : `Week ${week}`;
}

// Competitions people can still enter or bet in, for sign-up lists and the home page.
export const openCompetitions = (comps, now = Date.now()) => (comps || []).filter(c => !seasonState(c, now).over);
