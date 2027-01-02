// Turns the server's get_leaderboard rows into the shape every screen uses
// (the Ladder, Home, Results and the pub TV page).
import { formatAuDateTime } from './auTime.js';

const dollars = (cents) => `$${((cents || 0) / 100).toFixed(2)}`;

export function mapLeaderboardRows(data, colors = []) {
  return (data || []).map((t, i) => ({
    rank: t.rank, team: t.team_name, week: t.currentWeekBet?.overall_status === 'won' ? 'W' : t.currentWeekBet?.overall_status === 'lost' ? 'L' : 'P',
    total: t.totalWonFormatted, color: colors.length ? colors[i % colors.length] : undefined, members: t.memberCount,
    weekHistory: t.weekHistory || [], id: t.id, teamCode: t.team_code,
    bets: (t.bets || []).map(b => ({
      id: b.id, type: b.bet_type, stake: dollars(b.stake), combinedOdds: b.combined_odds,
      estimatedReturn: dollars(b.estimated_return), overallStatus: b.overall_status,
      // Actual gross return (reduced for void legs; stake back if all void) from the server's shared rules
      actualReturn: dollars(b.actual_return ?? 0), returnReduced: !!b.return_reduced,
      weekNumber: b.week_number, stakeCents: b.stake || 0, rejected: !!b.rejected, rejectionReason: b.rejection_reason || null,
      submittedAt: formatAuDateTime(b.submitted_at), submittedAtIso: b.submitted_at || null,
      submittedBy: b.submitted_by_name || null,
      legs: (b.bet_legs || []).map(l => ({ id: l.id, legNumber: l.leg_number, selection: l.selection, event: l.event, market: l.market, odds: l.odds, status: l.status, resultNote: l.result_note, eventDate: l.event_date, startTime: l.start_time, resultSourceUrl: l.result_source_url || null, needsReview: !!l.needs_review, settledBy: l.settled_by || null })),
    })),
  }));
}
