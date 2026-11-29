-- 解锁原图 (Owner 2026-11-29, ARCHITECTURE §6.2「解锁原图」): the owner of a free work pays paid
-- credits to unlock the SAME picture: from then on it is served clean, at full size, may be made
-- private and may be used commercially, like a paid work. No model call: the stored original is
-- already clean.
--
--  - Price: the work's own credits_cost (what its tier cost when it was made); none (null, or not
--    above 0) → UNLOCK_UNAVAILABLE. The template's current price is never read, so a delisted,
--    repriced or deleted template changes nothing.
--  - Paid credits only, and whoever owns the work pays: an org work (org_id set, 1941) only from
--    that org's paid share held by the seat, whether its workspace is on or off
--    (ORG_CREDITS_INSUFFICIENT otherwise; the held-share trigger draws it, all or nothing when the
--    workspace is off, as for a 'reserve'); a personal work only from its owner's own paid credits,
--    so a seat cannot unlock a personal work while it is a seat (UNLOCK_UNAVAILABLE: the org would
--    pay for a work it does not own, and a seat's own credits are the org's to draw first).
--    credit_pool is not changed (accounting stays as it was).
--  - Once per work: the ledger key unlock:<job_id>; a second call returns the first unlock and
--    charges nothing. One transaction: the charge and unlocked_at land together or not at all.
--
--  - Refunds: an unlock spends credits, so refund_eligibility counts it as credits used, like a
--    generation reserve (re-created from its 2033 body with 'unlock' added to that one list).
--
-- Expand-only: two nullable columns, one ledger kind widened from what it is now, one new function
-- (service_role only), and _org_held_follows_ledger / set_job_visibility re-created from their
-- current bodies (2034, 1942) with the same signatures; set_job_visibility only stops refusing
-- 'private' for an unlocked free work, which only this migration can produce.

alter table public.generation_jobs
  add column unlocked_at timestamptz,
  add column unlock_credits integer;

comment on column public.generation_jobs.unlocked_at is
  'When the owner unlocked this free work with paid credits (2044): served clean from then on.';
comment on column public.generation_jobs.unlock_credits is
  'Paid credits the unlock cost (2044): the work''s credits_cost at that time.';

-- A free work may be private once unlocked (the 1320 check widened).
-- not valid + validate: the table is checked without holding the exclusive lock (as 2033).
alter table public.generation_jobs
  drop constraint generation_jobs_free_work_public,
  add constraint generation_jobs_free_work_public
    check (credit_pool = 'paid' or visibility = 'public' or gallery_excluded or unlocked_at is not null) not valid;
alter table public.generation_jobs validate constraint generation_jobs_free_work_public;

do $$
declare
  v_kinds text[];
begin
  select array_agg(m[1] order by ord) into v_kinds
    from pg_constraint c,
         regexp_matches(pg_get_constraintdef(c.oid), '''([a-z0-9_]+)''', 'g') with ordinality as t(m, ord)
   where c.conrelid = 'public.credit_ledger'::regclass and c.conname = 'credit_ledger_kind_check';
  if v_kinds is null or cardinality(v_kinds) < 10 or not 'reserve' = any(v_kinds) then
    raise exception 'credit_ledger_kind_check not found or unreadable';
  end if;
  if not 'unlock' = any(v_kinds) then v_kinds := array_append(v_kinds, 'unlock'); end if;
  execute 'alter table public.credit_ledger drop constraint credit_ledger_kind_check';
  execute 'alter table public.credit_ledger add constraint credit_ledger_kind_check check (kind in ('
    || (select string_agg(quote_literal(k), ',' order by o) from unnest(v_kinds) with ordinality u(k, o)) || ')) not valid';
end;
$$;
alter table public.credit_ledger validate constraint credit_ledger_kind_check;

create or replace function public._org_held_follows_ledger() returns trigger
language plpgsql security definer set search_path = '' as $_$
declare
  m public.org_members;
  d public.org_held_draws;
  back integer;
  v_draw integer;
  v_active boolean;
begin
  if new.delta < 0 then
    select * into m from public.org_members where user_id = new.user_id and status = 'active' for update;
    if not found then return new; end if;
    -- An unlock (2044) spends the org's paid share first, like a generation reserve.
    if new.kind in ('reserve', 'unlock') then
      select o.status = 'active' into v_active from public.orgs o where o.id = m.org_id;
      v_draw := case when v_active then least(m.held_credits, -new.delta)
                     when m.held_credits >= -new.delta then -new.delta
                     else 0 end;
    else
      v_draw := greatest(0, m.held_credits - new.balance_after);
    end if;
    if v_draw > 0 or m.held_credits > new.balance_after then
      update public.org_members set held_credits = least(held_credits - v_draw, new.balance_after) where org_id = m.org_id and user_id = m.user_id;
    end if;
    if v_draw > 0 then
      insert into public.org_held_draws(debit_key, org_id, user_id, drawn) values (new.idempotency_key, m.org_id, m.user_id, v_draw);
    end if;
  elsif new.kind = 'refund' then
    select * into d from public.org_held_draws
     where debit_key = regexp_replace(new.idempotency_key, ':[^:]+$', ':reserve') and user_id = new.user_id for update;
    if not found or d.restored >= d.drawn then return new; end if;
    back := least(new.delta, d.drawn - d.restored);
    select * into m from public.org_members where org_id = d.org_id and user_id = d.user_id and status = 'active' for update;
    if not found then
      -- Left before the refund: the org's part goes back to the org, not to the member.
      update public.org_held_draws set restored = restored + back where debit_key = d.debit_key;
      perform public._apply_credit_change(new.user_id, 'paid', 'org_reclaim', -back, 'org:' || d.org_id::text,
        'org_return:' || new.idempotency_key);
      insert into public.org_pool_returns(refund_key, org_id, user_id, credits) values (new.idempotency_key, d.org_id, d.user_id, back);
      return new;
    end if;
    update public.org_members set held_credits = least(held_credits + back, new.balance_after)
     where org_id = m.org_id and user_id = m.user_id;
    update public.org_held_draws set restored = restored + back where debit_key = d.debit_key;
  end if;
  return new;
end;
$_$;
revoke all on function public._org_held_follows_ledger() from public, anon, authenticated, service_role;

create or replace function public.set_job_visibility(p_job_id uuid, p_user_id uuid, p_visibility text)
returns public.generation_jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.generation_jobs;
begin
  if p_visibility is null or p_visibility not in ('public', 'private') then
    raise exception 'INVALID_INPUT' using detail = 'visibility must be public or private';
  end if;

  select * into v_job from public.generation_jobs
   where id = p_job_id and user_id = p_user_id and deleted_at is null and org_access_ended_at is null
     for update;
  if not found then
    raise exception 'JOB_NOT_FOUND';
  end if;

  -- An org work is gallery-excluded (1941), so it stays private here too.
  if v_job.gallery_excluded then
    if p_visibility = 'public' then
      raise exception 'WORK_PRIVATE_ONLY';
    end if;
    return v_job;
  end if;

  -- An unlocked free work (2044) is treated as a paid one: it may be private.
  if v_job.credit_pool = 'free' and v_job.unlocked_at is null and p_visibility = 'private' then
    raise exception 'FREE_WORK_PUBLIC';
  end if;

  update public.generation_jobs set visibility = p_visibility where id = p_job_id
  returning * into v_job;
  return v_job;
end;
$$;

create function public.unlock_work(p_user_id uuid, p_job_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_profile public.profiles;
  v_job public.generation_jobs;
  s record;
  v_cost integer;
  v_short text;
begin
  select * into v_profile from public.profiles where id = p_user_id for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_profile.banned_at is not null then raise exception 'USER_BANNED'; end if;
  select * into v_job from public.generation_jobs
   where id = p_job_id and user_id = p_user_id and status = 'succeeded' and deleted_at is null
     and org_access_ended_at is null and credit_pool = 'free'
     for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if v_job.unlocked_at is not null then
    return jsonb_build_object('applied', false, 'unlocked_at', v_job.unlocked_at, 'credits', v_job.unlock_credits);
  end if;
  v_cost := v_job.credits_cost;
  if v_cost is null or v_cost <= 0 then raise exception 'UNLOCK_UNAVAILABLE'; end if;
  select * into s from public._org_seat_shares(v_profile);
  if v_job.org_id is not null then
    -- An org work: its maker is still a seat of that org (org_access_ended_at is null), so the
    -- seat found is that org's; only its paid share pays.
    v_short := case when not found or s.org_paid < v_cost then 'ORG_CREDITS_INSUFFICIENT' end;
  elsif found then
    raise exception 'UNLOCK_UNAVAILABLE' using detail = 'a personal work cannot be unlocked while a company seat';
  else
    v_short := case when v_profile.credits < v_cost then 'CREDITS_INSUFFICIENT' end;
  end if;
  if v_short is not null then raise exception '%', v_short; end if;
  perform public._apply_credit_change(p_user_id, 'paid', 'unlock', -v_cost, 'unlock ' || p_job_id::text,
    'unlock:' || p_job_id::text, p_job_id);
  update public.generation_jobs set unlocked_at = now(), unlock_credits = v_cost where id = p_job_id
  returning * into v_job;
  return jsonb_build_object('applied', true, 'unlocked_at', v_job.unlocked_at, 'credits', v_cost);
end;
$$;
revoke all on function public.unlock_work(uuid, uuid) from public, anon, authenticated;
grant execute on function public.unlock_work(uuid, uuid) to service_role;

-- An unlock is a use of the credits, like a reserve (2033 body, one kind added).
create or replace function public.refund_eligibility(p_payment_id bigint, p_asked_at timestamptz)
returns table(first_purchase boolean, within_7_days boolean, no_credits_used boolean, suggested_cents integer)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_payment public.payments;
  v_org uuid;
begin
  select * into v_payment from public.payments p where p.id = p_payment_id;
  if not found then
    raise exception 'PAYMENT_NOT_FOUND';
  end if;
  v_org := public._payment_credits_org(v_payment);

  first_purchase := not exists (
    select 1 from public.payments q
     where q.user_id = v_payment.user_id
       and q.id < v_payment.id
       and (q.product_id like 'pack\_%') = (v_payment.product_id like 'pack\_%')
  );
  within_7_days := coalesce(p_asked_at, now()) - v_payment.created_at <= interval '7 days';
  -- A manual deposit into the org pool counts as using the credits (1630); the automatic deposit
  -- of a purchase (2033, org:pay:…) does not. When this payment's credits went to an org pool,
  -- any allocation from that pool after the payment counts as using them.
  no_credits_used := not exists (
    select 1 from public.credit_ledger l
     where l.user_id = v_payment.user_id and l.kind in ('reserve','org_deposit','unlock') and l.created_at > v_payment.created_at
       and not (l.kind = 'org_deposit' and starts_with(l.idempotency_key, 'org:pay:'))
  ) and (v_org is null or not exists (
    select 1 from public.org_credit_ledger o
     where o.org_id = v_org and o.kind = 'allocate' and o.created_at > v_payment.created_at
  ));
  suggested_cents := greatest(0, least(
    round((v_payment.amount_total - v_payment.amount_tax) * 0.94)::integer + v_payment.amount_tax,
    v_payment.amount_total - v_payment.amount_refunded
  ));
  return next;
end;
$$;

