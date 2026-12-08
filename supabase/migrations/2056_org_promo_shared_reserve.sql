-- 推广积分共享池 (ARCHITECTURE §6.5 企业推广积分池, the Owner 2026-12-08): partners found handing promotion
-- credits to every member by hand a chore. Now every active member of an org whose workspace is on
-- (owner included) spends straight from the org's promotion pool, within an optional monthly cap
-- per member (2055). Paid credits are unchanged: the owner still allocates them per member.
--
-- How a promotion reserve works for such a seat (draw through the member, so every existing rule
-- for free-pool jobs holds: watermark, org work stamp, refund pairing, month-end expiry):
--  1. reserve_credits / start_poster_photo lock the seat's org row before the profile (the order
--     every org function uses: org -> profile -> member), so promotion reserves of one org run one
--     at a time: neither the pool nor a member's cap can be overspent by concurrent jobs.
--  2. Pool choice (_reserve_pool, _reserve_pool_for_tier) counts as the promotion share what the
--     member still holds of earlier hand-outs plus the live pool, capped by what is left of their
--     monthly cap. Short only because of the cap: ORG_PROMO_LIMIT, detail = credits left this
--     month (the page says so); short in the pool: ORG_CREDITS_INSUFFICIENT as before.
--  3. _org_promo_cover moves from the pool into the member's share exactly what the held share
--     lacks for this job (org_credit_ledger promo_allocate, request org_promo_draw:<debit key>);
--     the reserve then spends it at once, so the promotion share trigger draws the whole price and
--     the work is an org work, as before. Nothing is left with the member.
--  4. A failed job's refund gives the usage back (org_promo_draws.restored, as before) and, while
--     the org's workspace is on, sends the credits back to the pool (the queue org_pool_returns
--     already used for members who left; settled under the org lock, by the next reserve of that
--     org or any owner action). Workspace off: unchanged (back to the member's share).
-- Credits members already hold from earlier hand-outs are spent first and expire at month end as
-- before; nothing is moved at deploy. The promotion allowance hand-out (_org_promo_topup) stops:
-- the pool is shared, so no credits leave it except for a job. org_allocate_promo and the promo
-- kind of org_bulk_grant keep working for code still in production (a later [contract] change
-- removes them); the new console no longer offers them.
-- Workspace off (2034): unchanged; the pool is not shared there, only shares already handed out.
--
-- Expand-only: new private helpers; the other functions are re-created from their current bodies
-- (1996, 1897, 2034, 2042, 1892) with the same signatures, grants and return types.

-- The seat's org row, locked before the caller locks the profile, and its refunds waiting to go
-- back to the pools settled. Null for an account that is not an active member of any org.
create function public._org_lock_seat(p_user uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select m.org_id into v_org from public.org_members m where m.user_id = p_user and m.status = 'active';
  if v_org is null then return null; end if;
  perform 1 from public.orgs where id = v_org for no key update;
  perform public._org_settle_returns(v_org);
  return v_org;
end;
$$;
revoke all on function public._org_lock_seat(uuid) from public, anon, authenticated, service_role;

-- The promotion credits a seat of an active org can spend now. share: what the member holds of
-- earlier hand-outs (min(held, balance)); pool: the org's live pool; whole = share + pool;
-- cap_left: what the member may still spend this promotion month (null: no cap); usable = whole
-- capped by cap_left. All 0 outside a live promotion month. No row for anyone else (workspace off
-- or no seat). Reads the org row as it is: callers that spend hold its lock (_org_lock_seat).
create function public._org_seat_promo(p_profile public.profiles)
returns table(org_id uuid, share bigint, pool bigint, whole bigint, cap_left bigint, usable bigint, cap integer, used bigint)
language sql stable security definer set search_path = '' as $$
  select x.org_id, x.share, x.pool, x.share + x.pool,
         case when x.cap is null then null else greatest(x.cap - x.used, 0) end,
         case when x.cap is null then x.share + x.pool else least(x.share + x.pool, greatest(x.cap - x.used, 0)) end,
         x.cap, x.used
    from (
      select o.id as org_id,
             case when o.promo_expires_at > now() then least(m.held_promo_credits, p_profile.free_credits) else 0 end::bigint as share,
             case when o.promo_expires_at > now() then o.promo_pool_credits else 0 end::bigint as pool,
             case when m.promo_limit_custom then m.promo_limit else o.default_promo_limit end as cap,
             -- The promotion month the draws are recorded under (_org_promo_follows_ledger).
             coalesce((select sum(d.drawn - d.restored) from public.org_promo_draws d
                        where d.org_id = o.id and d.user_id = m.user_id
                          and d.period = public._utc_period(coalesce(o.promo_expires_at - interval '1 second', now()))), 0)::bigint as used
        from public.org_members m join public.orgs o on o.id = m.org_id
       where m.user_id = p_profile.id and m.status = 'active' and o.status = 'active'
    ) x
$$;
revoke all on function public._org_seat_promo(public.profiles) from public, anon, authenticated, service_role;

-- The answer when the promotion share cannot pay p_cost: the cap (with what is left) when the pool
-- alone would have covered it, else the org is short.
create function public._org_promo_short(p_whole bigint, p_cap_left bigint, p_cost integer) returns void
language plpgsql set search_path = '' as $$
begin
  if p_whole >= p_cost and p_cap_left is not null then
    raise exception 'ORG_PROMO_LIMIT' using detail = p_cap_left::text;
  end if;
  raise exception 'ORG_CREDITS_INSUFFICIENT';
end;
$$;
revoke all on function public._org_promo_short(bigint, bigint, integer) from public, anon, authenticated, service_role;

-- Before a free-pool reserve of p_cost by p_profile (already locked): for a seat of an active org,
-- check the pool and cap again under the org lock and move from the pool what the held share
-- lacks. Anyone else: nothing to do (their own free credits or a workspace-off share pay).
create function public._org_promo_cover(p_profile public.profiles, p_cost integer, p_debit_key text) returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  select * into r from public._org_seat_promo(p_profile);
  if not found then return; end if;
  -- Normally already held since _org_lock_seat; taken here too for a seat that joined meanwhile.
  perform 1 from public.orgs where id = r.org_id for no key update;
  select * into r from public._org_seat_promo(p_profile);
  if r.usable < p_cost then perform public._org_promo_short(r.whole, r.cap_left, p_cost); end if;
  if r.share < p_cost then
    perform public._org_allocate_promo(r.org_id, p_profile.id, (p_cost - r.share)::integer, 'org_promo_draw:' || p_debit_key, null);
  end if;
end;
$$;
revoke all on function public._org_promo_cover(public.profiles, integer, text) from public, anon, authenticated, service_role;

-- 1897 / 2034, with the shared pool and cap for a seat of an active org.
create or replace function public._reserve_pool(p_profile public.profiles, p_cost integer, p_source text, p_choice text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  s record;
  r record;
  v_pool text;
begin
  if p_choice is not null and p_choice not in ('paid', 'promo') then
    raise exception 'INVALID_INPUT' using detail = 'pool_choice must be paid or promo';
  end if;
  select * into s from public._org_seat_shares(p_profile);
  if not found then
    if p_profile.credits >= p_cost then return 'paid'; end if;
    if p_profile.free_credits >= p_cost then return 'free'; end if;
    raise exception 'CREDITS_INSUFFICIENT';
  end if;
  if not s.active_org then
    -- 2034: the workspace is off; the org's shares first (paid, then this month's promotion,
    -- which expires), then the member's own (paid, then free); each wholly from one of them.
    if s.org_paid >= p_cost then return 'paid'; end if;
    if s.org_promo >= p_cost then return 'free'; end if;
    if s.own_paid >= p_cost then return 'paid'; end if;
    if s.own_free >= p_cost then return 'free'; end if;
    raise exception 'CREDITS_INSUFFICIENT';
  end if;
  select * into r from public._org_seat_promo(p_profile);
  if p_choice is not null and p_source = 'web' and s.org_paid > 0 and r.usable > 0 then
    v_pool := case p_choice when 'paid' then 'paid' else 'free' end;
    if (case when v_pool = 'paid' then s.org_paid else r.usable end) < p_cost then
      raise exception 'POOL_CHOICE_INSUFFICIENT';
    end if;
    if p_profile.org_pool_choice is distinct from p_choice then
      update public.profiles set org_pool_choice = p_choice where id = p_profile.id;
    end if;
    return v_pool;
  end if;
  if s.org_paid >= p_cost then return 'paid'; end if;
  if r.usable >= p_cost then return 'free'; end if;
  perform public._org_promo_short(r.whole, r.cap_left, p_cost);
end;
$$;
revoke all on function public._reserve_pool(public.profiles, integer, text, text) from public, anon, authenticated, service_role;

-- 2042, with the shared pool and cap for a seat of an active org.
create or replace function public._reserve_pool_for_tier(p_profile public.profiles, p_cost integer, p_source text, p_choice text, p_resolution text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_pool text;
  s record;
  r record;
begin
  if p_source <> 'web' then
    return public._reserve_pool(p_profile, p_cost, p_source, p_choice);
  end if;
  if p_choice is not null and p_choice not in ('paid', 'free', 'promo') then
    raise exception 'INVALID_INPUT' using detail = 'pool_choice must be paid or free';
  end if;
  v_pool := case
    when p_choice = 'paid' then 'paid'
    when p_choice in ('free', 'promo') then 'free'
    when p_resolution = '1k' then 'free'
    else 'paid' end;
  select * into s from public._org_seat_shares(p_profile);
  if not found then
    if (case when v_pool = 'paid' then p_profile.credits else p_profile.free_credits end) >= p_cost then return v_pool; end if;
    raise exception 'CREDITS_INSUFFICIENT';
  end if;
  if not s.active_org then
    -- 2034: the workspace is off; wholly from the org's share of the pool or the member's own.
    if (case when v_pool = 'paid' then greatest(s.org_paid, s.own_paid) else greatest(s.org_promo, s.own_free) end) >= p_cost then return v_pool; end if;
    raise exception 'CREDITS_INSUFFICIENT';
  end if;
  if v_pool = 'paid' then
    if s.org_paid >= p_cost then return v_pool; end if;
    raise exception 'ORG_CREDITS_INSUFFICIENT';
  end if;
  select * into r from public._org_seat_promo(p_profile);
  if r.usable >= p_cost then return v_pool; end if;
  perform public._org_promo_short(r.whole, r.cap_left, p_cost);
end;
$$;
revoke all on function public._reserve_pool_for_tier(public.profiles, integer, text, text, text) from public, anon, authenticated, service_role;

-- 1996: the seat's org is locked before the profile, and a free-pool reserve of a seat of an
-- active org is covered from the shared pool first.
create or replace function public.reserve_credits(
  p_job_id uuid, p_user_id uuid, p_module text, p_template_id text, p_credits_cost integer, p_source text,
  p_inputs jsonb default '{}'::jsonb, p_provider text default null, p_idempotency_key text default null,
  p_visibility text default null, p_parent_job_id uuid default null
) returns public.generation_jobs
language plpgsql security definer set search_path = '' as $$
declare
  v_profile public.profiles;
  v_job public.generation_jobs;
  v_pool text;
  -- The old name 3k (callers before PR-2) is the same tier as 4k; it is stored and priced as 4k.
  v_resolution text := public.canonical_resolution(coalesce(p_inputs ->> 'resolution', '1k'));
  v_cost integer;
  v_v2 boolean;
  v_template public.templates;
begin
  perform pg_advisory_xact_lock_shared(hashtextextended('shotviva.template_catalog',0));
  if v_resolution not in ('1k', '2k', '4k') then
    raise exception 'INVALID_INPUT' using detail = 'resolution must be 1k, 2k or 4k';
  end if;
  -- The `edit` template is only for edits, and an edit only runs on it.
  if (p_template_id = 'edit') <> (p_parent_job_id is not null) then
    raise exception 'INVALID_INPUT' using detail = 'an edit runs on the edit template with a parent job';
  end if;

  -- 2056: an org seat's org first (org -> profile), so the shared promotion pool and the
  -- member's cap are checked and spent one reserve at a time per org.
  perform public._org_lock_seat(p_user_id);
  -- Lock the profile first so concurrent reserves for one user run one at a time: the pool
  -- choice below always sees the balances the previous reserve left.
  select * into v_profile from public.profiles where id = p_user_id for update;
  if not found then
    raise exception 'PROFILE_NOT_FOUND';
  end if;

  select * into v_job from public.generation_jobs where id = p_job_id;
  if found then
    if v_job.user_id <> p_user_id then
      raise exception 'IDEMPOTENCY_CONFLICT';
    end if;
    return v_job;
  end if;

  if p_idempotency_key is not null then
    select * into v_job from public.generation_jobs
     where user_id = p_user_id and idempotency_key = p_idempotency_key;
    if found then
      return v_job;
    end if;
  end if;

  if v_profile.banned_at is not null then
    raise exception 'USER_BANNED';
  end if;

  -- Someone else's work, a failed, running or deleted one, or a missing one all look the same.
  if p_parent_job_id is not null then
    perform 1 from public.generation_jobs
     where id = p_parent_job_id and user_id = p_user_id and status = 'succeeded' and deleted_at is null;
    if not found then
      raise exception 'PARENT_JOB_NOT_FOUND';
    end if;
  end if;

  v_v2 := admin.is_template_catalog_v2();
  select t.* into v_template from public.templates t where t.id=p_template_id for share;
  v_cost := (v_template.credits_cost->>v_resolution)::integer;
  if not found then
    raise exception 'TEMPLATE_NOT_FOUND';
  end if;

  if v_v2 then
    if not v_template.is_active or (p_template_id<>'edit' and not
        (case when p_source='graylum' then 'partner' else 'web' end=any(v_template.visible_in))) then
      raise exception 'TEMPLATE_NOT_FOUND';
    end if;
    if p_credits_cost is distinct from v_cost then raise exception 'TEMPLATE_QUOTE_CHANGED'; end if;
  end if;
  -- Price the route selected by the server against the locked template before any debit.
  -- Check the persisted binding as well, covering older callers and concurrent rebinding.
  if p_inputs ? 'quality' and p_inputs->>'quality' is distinct from v_template.quality then
    raise exception 'TEMPLATE_QUOTE_CHANGED';
  end if;
  if not admin.reservation_route_allowed(v_template,p_provider,v_resolution,v_cost,
      coalesce(p_inputs->>'fallback_route'='true',false),v_v2) then
    raise exception 'TEMPLATE_UNAVAILABLE';
  end if;
  -- The tier decides the pool (1996): 1K from free credits only, 2K/4K from paid credits only.
  -- An edit keeps the 1897 rule (paid first, then free; org members from org shares only).
  v_pool := case when p_template_id = 'edit'
    then public._reserve_pool(v_profile, v_cost, p_source, p_inputs->>'pool_choice')
    else public._reserve_pool_for_tier(v_profile, v_cost, p_source, p_inputs->>'pool_choice', v_resolution) end;
  if v_pool = 'free' then
    perform public._org_promo_cover(v_profile, v_cost, 'job:' || p_job_id::text || ':reserve');
  end if;

  perform public._apply_credit_change(
    p_user_id, v_pool, 'reserve', -v_cost, 'generation reserve',
    'job:' || p_job_id::text || ':reserve', p_job_id
  );

  insert into public.generation_jobs
    (id, user_id, module, template_id, inputs, provider, source, idempotency_key,
     credit_pool, visibility, credits_cost, parent_job_id)
  values
    (p_job_id, p_user_id, p_module, p_template_id,
     (coalesce(p_inputs, '{}'::jsonb)-'pricing_catalog_version') || jsonb_build_object('resolution',v_resolution)
       || case when v_v2 then '{"pricing_catalog_version":"v2"}'::jsonb else '{}'::jsonb end,
     p_provider, p_source,
     p_idempotency_key,
     v_pool,
     -- Free works are always public (ARCHITECTURE §9); paid works default to private.
     case when v_pool = 'paid' then coalesce(p_visibility, 'private') else 'public' end,
     v_cost,
     p_parent_job_id)
  returning * into v_job;

  return v_job;
end;
$$;

-- 1897: the same org-first lock and shared-pool cover for the 1-credit photo extraction.
create or replace function public.start_poster_photo(p_user_id uuid, p_provider text, p_per_hour integer)
returns table(extraction_id bigint, credits integer)
language plpgsql security definer set search_path = '' as $_$
declare
  v_profile public.profiles;
  v_price integer;
  v_pool text;
  v_id bigint;
begin
  perform public._org_lock_seat(p_user_id);
  select * into v_profile from public.profiles where id = p_user_id for update;
  if not found then raise exception 'PROFILE_NOT_FOUND'; end if;
  if v_profile.banned_at is not null then raise exception 'USER_BANNED'; end if;

  select (s.value #>> '{}')::integer into v_price from public.system_settings s
   where s.key = 'poster_photo_credits' and jsonb_typeof(s.value) = 'number' and (s.value #>> '{}') ~ '^[1-9][0-9]*$';
  if v_price is null then raise exception 'PRICE_UNSET'; end if;

  if (select count(*) from public.poster_extractions e
       where e.user_id = p_user_id and e.created_at >= now() - interval '1 hour') >= p_per_hour then
    raise exception 'RATE_LIMITED';
  end if;

  -- Paid first, then free; org members from org shares only (1897).
  v_pool := public._reserve_pool(v_profile, v_price, 'web', null);

  insert into public.poster_extractions (user_id, source, input_chars, status, provider, credits, credit_pool)
  values (p_user_id, 'photo', 0, 'pending', p_provider, v_price, v_pool)
  returning id into v_id;

  if v_pool = 'free' then
    perform public._org_promo_cover(v_profile, v_price, 'poster_photo:' || v_id::text || ':reserve');
  end if;
  perform public._apply_credit_change(p_user_id, v_pool, 'reserve', -v_price, 'poster photo',
    'poster_photo:' || v_id::text || ':reserve');
  return query select v_id, v_price;
end;
$_$;

-- 2034: a refund of a promotion draw goes back to the shared pool while the org's workspace is on
-- (queued in org_pool_returns, settled under the org lock), instead of back to the member.
create or replace function public._org_promo_follows_ledger() returns trigger
language plpgsql security definer set search_path = '' as $_$
declare
  m public.org_members;
  d public.org_promo_draws;
  o public.orgs;
  v_draw integer;
  back integer;
begin
  if new.delta < 0 then
    select * into m from public.org_members where user_id = new.user_id and status = 'active' for update;
    if not found or m.held_promo_credits = 0 then return new; end if;
    -- Only a generation reserve spends the org's share first; any other free-pool debit (an admin
    -- adjustment, an old grant's expiry) only keeps the share within the balance.
    select * into o from public.orgs where id = m.org_id;
    v_draw := case when new.kind <> 'reserve' then 0
                   when o.status = 'active' then least(m.held_promo_credits, -new.delta)
                   when m.held_promo_credits >= -new.delta and o.promo_expires_at > now() then -new.delta
                   else 0 end;
    update public.org_members set held_promo_credits = least(held_promo_credits - v_draw, new.balance_after)
     where org_id = m.org_id and user_id = m.user_id;
    if v_draw > 0 then
      insert into public.org_promo_draws(debit_key, org_id, user_id, period, drawn)
        values (new.idempotency_key, m.org_id, m.user_id,
          -- The month the share was funded for (the org's promotion month), not the debit's: a job
          -- reserved after month end but before the expiry pass still spends last month's credits.
          coalesce(public._utc_period(o.promo_expires_at - interval '1 second'), public._utc_period(new.created_at)), v_draw);
    end if;
  elsif new.kind = 'refund' then
    select * into d from public.org_promo_draws
     where debit_key = regexp_replace(new.idempotency_key, ':[^:]+$', ':reserve') and user_id = new.user_id for update;
    if not found or d.restored >= d.drawn then return new; end if;
    back := least(new.delta, d.drawn - d.restored);
    -- The member's month usage comes back whatever happens to the credits (the cap, 2056).
    update public.org_promo_draws set restored = restored + back where debit_key = d.debit_key;
    -- Only while that month is still the org's live promotion month; otherwise it has expired.
    select * into o from public.orgs where id = d.org_id;
    if d.period is distinct from (case when o.promo_expires_at > now() then public._utc_period(o.promo_expires_at - interval '1 second') end) then
      perform public._apply_credit_change(new.user_id, 'free', 'org_promo_expire', -back,
        'org promotion credits expired ' || d.period, 'org_promo_return:' || new.idempotency_key);
      return new;
    end if;
    select * into m from public.org_members where org_id = d.org_id and user_id = d.user_id and status = 'active' for update;
    -- The member left, or (2056) the pool is shared: back to the org's promotion pool.
    if not found or o.status = 'active' then
      perform public._apply_credit_change(new.user_id, 'free', 'org_promo_reclaim', -back, 'org:' || d.org_id::text,
        'org_promo_return:' || new.idempotency_key);
      insert into public.org_pool_returns(refund_key, org_id, user_id, credits, pool, period)
        values (new.idempotency_key, d.org_id, d.user_id, back, 'promo', d.period);
      return new;
    end if;
    update public.org_members set held_promo_credits = least(held_promo_credits + back, new.balance_after)
     where org_id = m.org_id and user_id = m.user_id;
  end if;
  return new;
end;
$_$;
revoke all on function public._org_promo_follows_ledger() from public, anon, authenticated, service_role;

-- 1892: the note of a promotion refund says why it came back (a member who left, or a failed job
-- of the shared pool).
create or replace function public._org_settle_returns(p_org uuid) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_after bigint;
  total bigint := 0;
  v_live text;
begin
  select case when promo_expires_at > now() then public._utc_period(now()) end into v_live from public.orgs where id = p_org;
  for r in update public.org_pool_returns set settled_at = now() where org_id = p_org and settled_at is null
      returning org_pool_returns.refund_key, org_pool_returns.user_id, org_pool_returns.credits, org_pool_returns.pool as kind, org_pool_returns.period loop
    if r.kind = 'promo' then
      continue when r.period is distinct from v_live;
      update public.orgs set promo_pool_credits = promo_pool_credits + r.credits, updated_at = now() where id = p_org
      returning promo_pool_credits into v_after;
      insert into public.org_credit_ledger(org_id, kind, delta, pool_after, member_user_id, request_id, note)
        values (p_org, 'promo_reclaim', r.credits, v_after, r.user_id, 'org_return:' || r.refund_key,
          case when exists (select from public.org_members m where m.org_id = p_org and m.user_id = r.user_id and m.status = 'active')
            then 'refunded generation back to the shared pool' else 'refunded after the member left' end);
    else
      update public.orgs set pool_credits = pool_credits + r.credits, updated_at = now() where id = p_org returning pool_credits into v_after;
      insert into public.org_credit_ledger(org_id, kind, delta, pool_after, member_user_id, request_id, note)
        values (p_org, 'reclaim', r.credits, v_after, r.user_id, 'org_return:' || r.refund_key, 'refunded after the member left');
    end if;
    total := total + r.credits;
  end loop;
  return total;
end;
$$;
revoke all on function public._org_settle_returns(uuid) from public, anon, authenticated, service_role;

-- 1892: the promotion allowance hand-out stops (the pool is shared). Kept as a function: the
-- grant, allowance and default functions still call it.
create or replace function public._org_promo_topup(p_org uuid) returns bigint
language plpgsql security definer set search_path = '' as $$
begin
  return 0;
end;
$$;
revoke all on function public._org_promo_topup(uuid) from public, anon, authenticated, service_role;
