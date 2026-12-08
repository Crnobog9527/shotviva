-- The three steps of a WeChat sign-in hand-off (2065, ARCHITECTURE §7「微信交接登录」). Service role
-- only; the app hashes the reference (sha256 hex) before any call, so the reference itself never
-- reaches the database.
--
-- mint and peek read auth.users, which service_role cannot: they are security definer (like
-- session_identity), with an empty search_path and execute for service_role only.
--
-- Who can hand off: a verified phone account (the other browser signs in with an SMS code to that
-- number), not an admin (Owner 2026-12-08: paid checkout only), not banned (profile or Auth).

-- Step 1, the signed-in WeChat page asks for a reference (POST /api/auth/handoff).
--   'ok' | 'not_eligible' | 'rate_limited' (20 per user per hour; the guide asks again when the
--   buyer changes plan or method, so a few per visit is normal).
create function public.login_handoff_mint(p_user_id uuid, p_token_hash text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'INVALID_INPUT' using detail = 'user id and a sha256 hex digest are required';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('login_handoff:' || p_user_id::text, 0));

  if not exists (
    select 1 from auth.users u join public.profiles p on p.id = u.id
     where u.id = p_user_id
       and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
       and coalesce(u.phone, '') <> '' and u.phone_confirmed_at is not null
       and p.role <> 'admin' and p.banned_at is null
  ) then
    return 'not_eligible';
  end if;
  if (select count(*) from public.login_handoffs h
       where h.user_id = p_user_id and h.created_at > now() - interval '1 hour') >= 20 then
    return 'rate_limited';
  end if;

  insert into public.login_handoffs (token_hash, user_id, expires_at)
  values (p_token_hash, p_user_id, now() + interval '10 minutes');
  -- Spent or expired rows have no use after a day; let them go a few at a time.
  delete from public.login_handoffs h
   where h.token_hash in (select o.token_hash from public.login_handoffs o
                           where o.created_at < now() - interval '1 day'
                           order by o.created_at
                           limit 200);
  return 'ok';
end;
$$;

-- Step 2, the other browser (sign-in page, then the send and verify actions): the account behind a
-- live reference. `phone` is E.164 digits for the server only (the page gets it masked);
-- `consented`: the account recorded the phone-number consent at sign-up (phone_consent_at in its
-- metadata, sendPhoneCode), so the hand-off page shows one line instead of the box. No row: unknown,
-- expired, spent, or the account can no longer hand off.
create function public.login_handoff_peek(p_token_hash text)
returns table (user_id uuid, phone text, consented boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, u.phone, coalesce(u.raw_user_meta_data ? 'phone_consent_at', false)
    from public.login_handoffs h
    join auth.users u on u.id = h.user_id
    join public.profiles p on p.id = u.id
   where h.token_hash = p_token_hash
     and h.used_at is null and h.expires_at > now()
     and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
     and coalesce(u.phone, '') <> '' and u.phone_confirmed_at is not null
     and p.role <> 'admin' and p.banned_at is null
$$;

-- Step 3, after the SMS code checked out: spend the reference, only for the account the code signed
-- in. One statement, so two checks at once cannot both spend it. false: unknown, expired, already
-- spent, or another account (the caller then signs that session out again).
create function public.login_handoff_consume(p_token_hash text, p_user_id uuid)
returns boolean
language sql
set search_path = ''
as $$
  with spent as (
    update public.login_handoffs h
       set used_at = now()
     where h.token_hash = p_token_hash and h.user_id = p_user_id
       and h.used_at is null and h.expires_at > now()
    returning 1
  )
  select exists (select 1 from spent)
$$;

revoke execute on function public.login_handoff_mint(uuid, text) from public, anon, authenticated;
revoke execute on function public.login_handoff_peek(text) from public, anon, authenticated;
revoke execute on function public.login_handoff_consume(text, uuid) from public, anon, authenticated;
grant execute on function public.login_handoff_mint(uuid, text) to service_role;
grant execute on function public.login_handoff_peek(text) to service_role;
grant execute on function public.login_handoff_consume(text, uuid) to service_role;
