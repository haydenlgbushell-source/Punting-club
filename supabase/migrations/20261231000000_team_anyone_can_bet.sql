-- Lets a team skip the weekly betting rotation. When true, anyone in the
-- team with betting rights can place the week's bet and the app stops
-- showing "X's turn". Default false keeps every existing team on the
-- rotation. The captain changes it from the Betting order sheet
-- (data.js action set_anyone_can_bet).
ALTER TABLE teams
  ADD COLUMN IF NOT EXISTS anyone_can_bet BOOLEAN NOT NULL DEFAULT false;
