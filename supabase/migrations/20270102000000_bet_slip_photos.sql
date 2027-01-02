-- Keep the bet slip photo and the bookmaker's reference with each bet, so a
-- disputed result can be checked against the real slip.
--
-- Slips can show a member's account name or number, so the photos live in a
-- PRIVATE storage bucket with no access policies: only the Netlify functions
-- (service role) can read or write them. Members and admins see a photo
-- through a short-lived signed link that netlify/functions/data.js hands out
-- only to that team's members and to the owner / campaign-manager admins.

alter table public.bets
  add column if not exists bookmaker      text,
  add column if not exists bet_reference  text,
  add column if not exists slip_paths     text[] not null default '{}';

comment on column public.bets.bookmaker     is 'Bookmaker named on the slip (e.g. TAB, Sportsbet), read from the photo; member can correct it.';
comment on column public.bets.bet_reference is 'Bookmaker''s bet / ticket reference from the slip.';
comment on column public.bets.slip_paths    is 'Object paths of the slip photos in the private bet-slips bucket.';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bet-slips', 'bet-slips', false, 2097152, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
