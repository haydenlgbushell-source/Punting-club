-- How each competition's jackpot is split between the top teams.
-- The admin "Payout Structure" picker already offered these three choices but
-- the choice was never saved. NULL means the host hasn't set it yet, and the
-- app then says the host will confirm the split.
--   winner_takes_all: 1st 100%
--   top2:             1st 70%, 2nd 30%
--   top3:             1st 60%, 2nd 25%, 3rd 15%
-- (percentages live in src/lib/jackpot.js)
ALTER TABLE competitions
  ADD COLUMN IF NOT EXISTS payout_structure TEXT
    CHECK (payout_structure IS NULL OR payout_structure IN ('winner_takes_all', 'top2', 'top3'));
