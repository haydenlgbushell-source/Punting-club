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

// How the jackpot is split, by competitions.payout_structure. Keep the keys in
// step with PAYOUT_STRUCTURES in netlify/functions/data.js and the migration.
export const PAYOUT_SPLITS = {
  winner_takes_all: [100],
  top2: [70, 30],
  top3: [60, 25, 15],
};

// Whole-dollar prize for each paid place, or null when the host hasn't set a
// split. Any rounding remainder goes to 1st so the places add up to the total.
export function payoutsFor(comp) {
  const jp = jackpotFor(comp);
  const split = PAYOUT_SPLITS[comp?.payout_structure];
  if (!jp || !split) return null;
  const amounts = split.map(pct => Math.floor((jp.total * pct) / 100));
  amounts[0] += jp.total - amounts.reduce((a, b) => a + b, 0);
  return amounts;
}
