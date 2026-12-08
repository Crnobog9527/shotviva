-- 成员每月推广积分用量上限 (ARCHITECTURE §6.5 企业推广积分池, the Owner 2026-12-08): the owner caps what
-- a member may spend of the shared promotion pool in a promotion month (2056 enforces it). Like
-- the allowances (1899): an org default for everyone without a personal setting, a personal value
-- per member (several at once), and "use default". null = no cap, the default of both.
-- Owner functions take p_owner from the server session, are service_role only, refuse anyone but
-- the org's owner (NOT_ORG_OWNER) or a suspended org (ORG_SUSPENDED), and are idempotent per
-- request id with an org_bulk_actions row (a repeat returns applied = false).

-- A cap value from the form: a whole number 0..1e9, null (no cap) or, where allowed, "default".
create function public._org_promo_limit_input(p_input jsonb, p_allow_default boolean) returns jsonb
language plpgsql immutable set search_path = '' as $_$
declare v jsonb;
begin
  if jsonb_typeof(p_input) is distinct from 'object' or not p_input ? 'limit' then raise exception 'INVALID_INPUT'; end if;
  v := p_input->'limit';
  if v = 'null'::jsonb or (p_allow_default and v = '"default"'::jsonb) then return v; end if;
  if jsonb_typeof(v) <> 'number' or (v #>> '{}') !~ '^[0-9]{1,10}$' or (v #>> '{}')::bigint > 1000000000 then
    raise exception 'INVALID_INPUT';
  end if;
  return v;
end;
$_$;
revoke all on function public._org_promo_limit_input(jsonb, boolean) from public, anon, authenticated, service_role;

-- p_input = {members: [uuid, ...] (1..200 active members), limit: n | null | "default"}.
create function public.org_set_promo_limit(p_owner uuid, p_input jsonb, p_request_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.orgs;
  v_limit jsonb;
  v_ids uuid[];
begin
  v_limit := public._org_promo_limit_input(p_input, true);
  o := public._org_lock_owned(p_owner, false);
  if public._org_bulk_replayed(p_request_id, o.id, 'set_promo_limit') then
    return jsonb_build_object('applied', false, 'members', 0);
  end if;
  v_ids := public._org_bulk_members(o.id, p_input->'members');
  update public.org_members m set
      promo_limit = case when v_limit = '"default"'::jsonb or v_limit = 'null'::jsonb then null else (v_limit #>> '{}')::integer end,
      promo_limit_custom = v_limit <> '"default"'::jsonb
   where m.org_id = o.id and m.user_id = any(v_ids);
  insert into public.org_bulk_actions(request_id, org_id, actor, action, members, payload)
    values (p_request_id, o.id, p_owner, 'set_promo_limit', cardinality(v_ids),
      jsonb_build_object('members', to_jsonb(v_ids), 'limit', v_limit));
  return jsonb_build_object('applied', true, 'members', cardinality(v_ids));
end;
$$;
revoke all on function public.org_set_promo_limit(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.org_set_promo_limit(uuid, jsonb, text) to service_role;

-- p_input = {limit: n | null}: the cap of every member without a personal one, later joiners too.
create function public.org_set_default_promo_limit(p_owner uuid, p_input jsonb, p_request_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.orgs;
  v_limit jsonb;
begin
  v_limit := public._org_promo_limit_input(p_input, false);
  o := public._org_lock_owned(p_owner, false);
  if public._org_bulk_replayed(p_request_id, o.id, 'set_default_promo_limit') then
    return jsonb_build_object('applied', false, 'default_promo_limit', o.default_promo_limit);
  end if;
  update public.orgs set default_promo_limit = (v_limit #>> '{}')::integer, updated_at = now()
   where id = o.id returning * into o;
  insert into public.org_bulk_actions(request_id, org_id, actor, action, members, payload)
    values (p_request_id, o.id, p_owner, 'set_default_promo_limit', 0, jsonb_build_object('limit', v_limit));
  return jsonb_build_object('applied', true, 'default_promo_limit', o.default_promo_limit);
end;
$$;
revoke all on function public.org_set_default_promo_limit(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.org_set_default_promo_limit(uuid, jsonb, text) to service_role;

-- Each member's cap and what they spent of the promotion share in the org's current promotion
-- month (the UTC month while nothing is live): the owner gets every active member, a member only
-- themself, anyone else NOT_ORG_MEMBER. promo_limit is the cap in force (null: none); is_custom
-- says it is the member's own rather than the org default.
create function public.org_member_promo_usage(p_caller uuid, p_org_id uuid)
returns table(member_user_id uuid, promo_limit integer, is_custom boolean, used bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  o public.orgs;
  v_period text;
begin
  select * into o from public.orgs where id = p_org_id;
  if not found then raise exception 'NOT_ORG_MEMBER'; end if;
  if o.owner_user_id is distinct from p_caller and not exists(
    select from public.org_members m where m.org_id = p_org_id and m.user_id = p_caller and m.status = 'active'
  ) then raise exception 'NOT_ORG_MEMBER'; end if;
  v_period := public._utc_period(coalesce(case when o.promo_expires_at > now() then o.promo_expires_at - interval '1 second' end, now()));
  return query
  select m.user_id,
         case when m.promo_limit_custom then m.promo_limit else o.default_promo_limit end,
         m.promo_limit_custom,
         coalesce((select sum(d.drawn - d.restored) from public.org_promo_draws d
                    where d.org_id = p_org_id and d.user_id = m.user_id and d.period = v_period), 0)::bigint
    from public.org_members m
   where m.org_id = p_org_id and m.status = 'active' and (o.owner_user_id = p_caller or m.user_id = p_caller)
   order by m.joined_at, m.user_id;
end;
$$;
revoke all on function public.org_member_promo_usage(uuid, uuid) from public, anon, authenticated;
grant execute on function public.org_member_promo_usage(uuid, uuid) to service_role;

-- What a seat of an active org can spend of the promotion pool right now (the pages' pool choice
-- and batch balance, the staff card): usable (pool + held share, within the cap), available (pool
-- + held share, before the cap), the cap (null: none) and what is left of it, and this month's
-- use. No row for anyone else.
create function public.org_seat_promo(p_user uuid)
returns table(usable bigint, available bigint, promo_limit integer, cap_left bigint, used bigint)
language sql stable security definer set search_path = '' as $$
  select r.usable, r.whole, r.cap, r.cap_left, r.used
    from public.profiles p cross join lateral public._org_seat_promo(p) r
   where p.id = p_user
$$;
revoke all on function public.org_seat_promo(uuid) from public, anon, authenticated;
grant execute on function public.org_seat_promo(uuid) to service_role;

-- 1899: a member who leaves and rejoins also starts over on the cap (follows the org default).
create or replace function public._org_member_rejoin_reset() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status = 'removed' and new.status = 'active' then
    new.promo_allowance := 0;
    new.held_promo_credits := 0;
    new.paid_allowance_custom := null;
    new.promo_allowance_custom := null;
    new.promo_limit := null;
    new.promo_limit_custom := false;
  end if;
  return new;
end;
$$;
