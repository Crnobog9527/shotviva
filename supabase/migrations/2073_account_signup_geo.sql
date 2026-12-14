-- Where an account signed up from (Owner 2026-12-14): the country, region and city Vercel's edge
-- derived from the sign-up IP (x-vercel-ip-country / -country-region / -city), written once at the
-- first verified sign-in next to profiles.signup_ip, so the admin can see 「归属地」 without sending
-- IPs to a lookup service. Approximate by nature; VPNs and privacy relays show the relay's place.
-- New table only (not new profiles columns: functions return the profiles row type), so nothing
-- the deployed code reads changes.

create table public.account_signup_geo (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  -- ISO 3166-1 alpha-2, as Vercel sends it.
  country text check (country ~ '^[A-Z]{2}$'),
  -- ISO 3166-2 subdivision code without the country part (CA, GD, 11 …).
  region text check (region ~ '^[A-Z0-9]{1,3}$'),
  -- Decoded city name.
  city text check (char_length(city) between 1 and 80),
  recorded_at timestamptz not null default now()
);

alter table public.account_signup_geo enable row level security;
revoke all on table public.account_signup_geo from public, anon, authenticated;
-- Admin reads and the sign-in path writes, both with the service role; no client access.
grant select, insert on table public.account_signup_geo to service_role;
