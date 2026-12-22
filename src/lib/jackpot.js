// Jackpot maths, shared by Home and the Ladder.
//
// The buy-in is set once per competition and is owed by each team (members
// split it on My Team). So the jackpot is buy-in × teams entered. It counts
// teams whose deposits are still unpaid, because every entered team owes it.

const toDollars = (v) => {
  const n = parseInt(String(v ?? '').replace(/[^0-9]/g, ''), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export function jackpotFor(comp) {
  if (!comp) return null;
  const buyIn = toDollars(comp.buy_in);
  if (!buyIn) return null;
  const teams = Number.isFinite(comp.team_count) ? comp.team_count
    : Array.isArray(comp.teams) ? comp.teams.length : 0;
  return { buyIn, teams, total: buyIn * teams };
}

export const formatDollars = (n) => `$${Math.round(n).toLocaleString('en-AU')}`;
