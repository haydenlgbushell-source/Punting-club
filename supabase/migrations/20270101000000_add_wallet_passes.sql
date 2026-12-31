-- Apple Wallet bet cards. NOT applied yet: needs Hayden's approval.
--
-- wallet_passes: one card per person per team. The serial number is what
-- Apple uses to ask for the latest card; the card's auth token is derived
-- from it with a server secret (WALLET_AUTH_SECRET), so no token is stored.
-- content_hash lets us skip pushes when nothing on the card changed.
--
-- wallet_registrations: one row per iPhone/Apple Watch that holds a card,
-- with the push token Apple gave it. Apple adds and removes these itself
-- through the web service in netlify/functions/wallet.js.
--
-- Written and read only by the Netlify functions (service-role key), so RLS
-- is on with no policies, the same as push_subscriptions.

CREATE TABLE IF NOT EXISTS public.wallet_passes (
  serial_number UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  team_id       UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  content_hash  TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, team_id)
);

CREATE INDEX IF NOT EXISTS idx_wallet_passes_team ON public.wallet_passes(team_id);

CREATE TABLE IF NOT EXISTS public.wallet_registrations (
  device_library_id TEXT NOT NULL,
  serial_number     UUID NOT NULL REFERENCES public.wallet_passes(serial_number) ON DELETE CASCADE,
  push_token        TEXT NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (device_library_id, serial_number)
);

CREATE INDEX IF NOT EXISTS idx_wallet_registrations_serial ON public.wallet_registrations(serial_number);

ALTER TABLE public.wallet_passes        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallet_registrations ENABLE ROW LEVEL SECURITY;
