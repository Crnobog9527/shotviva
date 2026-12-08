-- 微信「在浏览器打开」免登录交接 (ARCHITECTURE §7「微信交接登录」, Owner 2026-12-08). Inside WeChat no
-- payment can finish, so a signed-in buyer is sent to the phone's own browser. The link carries a
-- one-time reference (in the URL fragment, never sent to a server by the browser); the other browser
-- then signs in with the account's own phone number, shown masked, and an SMS code. The reference
-- never signs anyone in by itself.
--
-- Only the sha256 hex of the reference is kept, never the reference. A row lives 10 minutes and is
-- spent by the first successful code check. Rows are only needed for a day; login_handoff_mint
-- (2066) sweeps older ones. Private: RLS on with no policy, reached only through the 2066 functions.

create table public.login_handoffs (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz
);

-- The per-user mint limit (login_handoff_mint) and the sweep.
create index login_handoffs_user_created_idx on public.login_handoffs (user_id, created_at desc);
create index login_handoffs_created_idx on public.login_handoffs (created_at);

alter table public.login_handoffs enable row level security;

revoke all on public.login_handoffs from public, anon, authenticated;
grant select, insert, update, delete on public.login_handoffs to service_role;
