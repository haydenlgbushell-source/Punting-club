-- Weekly stake limit, checked and saved in one locked step (logic check gap 6).
-- Two bets sent for the same team at the same moment used to both pass the
-- limit check because the check and the save were separate calls. This takes
-- a per-team lock, adds up the team's live bets in the week window, and only
-- inserts the new bet if it fits. Called by netlify/functions/data.js submit_bet
-- with the service role; nobody else may run it.
create or replace function public.insert_bet_within_weekly_limit(
  p_team_id uuid,
  p_week_start timestamptz,   -- null for week 1 (no lower bound)
  p_week_end timestamptz,
  p_limit_cents integer,
  p_bet jsonb
) returns public.bets
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_used bigint;
  v_stake integer := (p_bet->>'stake')::integer;
  v_row public.bets;
begin
  perform pg_advisory_xact_lock(hashtextextended('bet_limit:' || p_team_id::text, 0));

  select coalesce(sum(b.stake), 0) into v_used
  from public.bets b
  where b.team_id = p_team_id
    and coalesce(b.overall_status, 'pending') <> 'rejected'
    and (p_week_start is null or b.submitted_at >= p_week_start)
    and b.submitted_at < p_week_end;

  if v_used + v_stake > p_limit_cents then
    raise exception 'weekly_limit_exceeded:%', greatest(p_limit_cents - v_used, 0)
      using errcode = 'P0001';
  end if;

  insert into public.bets (team_id, week_number, bet_type, stake, combined_odds, estimated_return,
                           overall_status, submission_valid, ai_confidence, submitted_by, flagged)
  values (p_team_id,
          nullif(p_bet->>'week_number', '')::integer,
          p_bet->>'bet_type',
          v_stake,
          nullif(p_bet->>'combined_odds', '')::numeric,
          nullif(p_bet->>'estimated_return', '')::integer,
          'pending',
          coalesce((p_bet->>'submission_valid')::boolean, true),
          round(nullif(p_bet->>'ai_confidence', '')::numeric)::integer,
          nullif(p_bet->>'submitted_by', '')::uuid,
          coalesce((p_bet->>'flagged')::boolean, false))
  returning * into v_row;
  return v_row;
end;
$$;

revoke all on function public.insert_bet_within_weekly_limit(uuid, timestamptz, timestamptz, integer, jsonb) from public, anon, authenticated;
grant execute on function public.insert_bet_within_weekly_limit(uuid, timestamptz, timestamptz, integer, jsonb) to service_role;
