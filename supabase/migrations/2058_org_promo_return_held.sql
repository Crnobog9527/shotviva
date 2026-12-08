-- 已划给成员的推广积分退回企业推广池 (the Owner 2026-12-08: 「退回企业推广池」): with the shared pool
-- (2056) nothing is handed to members any more, so the promotion credits members still hold from
-- the old per-member allocation go back to their org's promotion pool, once per org, through the
-- same ledger a leaving member's share takes (_org_release, 1892): credit ledger org_promo_reclaim
-- on the member, org ledger promo_reclaim on the pool. They keep the pool's month and expire with it.
--
-- Run only by scripts/org-promo-return-held.ts, dry run first: an admin reviews the per-org and
-- per-member amounts, and --apply passes the reviewed org total, so a member who spent or was given
-- credits in between makes the apply answer 'changed' and write nothing. Nothing here runs on deploy.

do $$
declare v_actions text[];
begin
  select array_agg(t.m[1] order by t.ord) into v_actions
    from pg_constraint c,
         regexp_matches(pg_get_constraintdef(c.oid), '''([a-z0-9_]+)''', 'g') with ordinality as t(m, ord)
   where c.conrelid = 'public.admin_audit_log'::regclass and c.conname = 'admin_audit_log_action_check';
  if v_actions is null or cardinality(v_actions) < 10 or not 'partner_promo_void' = any(v_actions) then
    raise exception 'admin_audit_log_action_check not found or unreadable';
  end if;
  if not 'org_promo_return_held' = any(v_actions) then v_actions := array_append(v_actions, 'org_promo_return_held'); end if;
  execute 'alter table public.admin_audit_log drop constraint admin_audit_log_action_check';
  execute 'alter table public.admin_audit_log add constraint admin_audit_log_action_check check (action in ('
    || (select string_agg(quote_literal(a), ',' order by o) from unnest(v_actions) with ordinality u(a, o)) || '))';
end;
$$;

-- What each active member of the org could give back now: min(held_promo_credits, own free
-- balance), as _org_release and _org_promo_expire_due count it. The caller holds the org row.
create function public._org_promo_held_rows(p_org uuid)
returns table (user_id uuid, held integer, free integer, back integer)
language sql stable security definer set search_path = '' as $$
  select m.user_id, m.held_promo_credits, coalesce(p.free_credits, 0),
         greatest(0, least(m.held_promo_credits, coalesce(p.free_credits, 0)))::integer
    from public.org_members m join public.profiles p on p.id = m.user_id
   where m.org_id = p_org and m.status = 'active' and m.held_promo_credits > 0
   order by m.user_id;
$$;
revoke all on function public._org_promo_held_rows(uuid) from public, anon, authenticated, service_role;

-- Every active org with members still holding promotion credits, per member, for the dry run.
-- Suspended orgs are left out: their members keep what they hold (a suspended org has no usable
-- shared pool), as the apply below does. Read only; an expiry that is due is not run here, so a
-- past month's credits show until the apply expires them (the apply then answers 'changed').
create function public.admin_org_promo_held(p_actor uuid)
returns table (org_id uuid, org_name text, org_status text, promo_pool_credits bigint, promo_expires_at timestamptz,
               user_id uuid, held integer, free integer, back integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._org_require_admin(p_actor);
  return query
    select o.id, o.name, o.status, o.promo_pool_credits::bigint, o.promo_expires_at, r.user_id, r.held, r.free, r.back
      from public.orgs o cross join lateral public._org_promo_held_rows(o.id) r
     where o.status = 'active'
     order by o.name, o.id, r.user_id;
end;
$$;
revoke all on function public.admin_org_promo_held(uuid) from public, anon, authenticated;
grant execute on function public.admin_org_promo_held(uuid) to service_role;

-- One org's return. p_expected: the org total the admin reviewed (sum of back). Answers
--   {applied: false, reason: 'already', ...}  this org was done before (audit row), nothing written;
--   {applied: false, reason: 'skipped', status} the org is not active (suspended): its members
--                                               keep their shares, nothing written;
--   {applied: false, reason: 'changed', total} the total is not p_expected now, nothing written;
--   {applied: true, total, members: [{user_id, credits}], promo_pool_credits}.
-- Idempotent per org: one audit row per org marks it done, and the per-member ledger keys are
-- fixed, so a rerun or a concurrent run (serialized on the org row) writes nothing twice. A member
-- whose share is above their balance gives back what they have; their share is set to 0 either way.
create function public.admin_org_promo_return_held(p_actor uuid, p_org uuid, p_expected bigint)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.orgs;
  r record;
  v_total bigint;
  v_pool bigint;
  v_members jsonb := '[]'::jsonb;
  v_key text;
begin
  perform public._org_require_admin(p_actor);
  if p_org is null or p_expected is null or p_expected < 0 then raise exception 'INVALID_INPUT'; end if;
  select * into o from public.orgs where id = p_org for no key update;
  if not found then raise exception 'ORG_NOT_FOUND'; end if;
  if exists (select from public.admin_audit_log l where l.action = 'org_promo_return_held' and l.target_id = o.id::text) then
    return jsonb_build_object('applied', false, 'reason', 'already',
      'total', coalesce((select sum(g.delta) from public.org_credit_ledger g
                          where g.org_id = o.id and g.kind = 'promo_reclaim' and starts_with(g.request_id, 'promo_return_held:')), 0));
  end if;
  if o.status <> 'active' then
    return jsonb_build_object('applied', false, 'reason', 'skipped', 'status', o.status);
  end if;
  perform public._org_promo_expire_due(o.id);
  perform public._org_settle_returns(o.id);
  -- Lock order org → profile → member, as everywhere else.
  perform 1 from public.profiles p
   where p.id in (select m.user_id from public.org_members m where m.org_id = o.id and m.status = 'active' and m.held_promo_credits > 0)
   order by p.id for update;
  perform 1 from public.org_members m where m.org_id = o.id and m.status = 'active' and m.held_promo_credits > 0
   order by m.user_id for update;
  select coalesce(sum(h.back), 0) into v_total from public._org_promo_held_rows(o.id) h;
  if v_total <> p_expected then
    return jsonb_build_object('applied', false, 'reason', 'changed', 'total', v_total);
  end if;
  for r in select * from public._org_promo_held_rows(o.id) loop
    if r.back > 0 then
      v_key := 'promo_return_held:' || o.id::text || ':' || r.user_id::text;
      perform public._apply_credit_change(r.user_id, 'free', 'org_promo_reclaim', -r.back, 'org:' || o.id::text, 'org_promo:' || v_key);
      update public.orgs set promo_pool_credits = promo_pool_credits + r.back, updated_at = now() where id = o.id
      returning promo_pool_credits into v_pool;
      insert into public.org_credit_ledger(org_id, kind, delta, pool_after, member_user_id, request_id, actor, note)
        values (o.id, 'promo_reclaim', r.back, v_pool, r.user_id, v_key, p_actor, 'held promotion credits back to the shared pool');
      v_members := v_members || jsonb_build_object('user_id', r.user_id, 'credits', r.back);
    end if;
    update public.org_members set held_promo_credits = 0 where org_id = o.id and user_id = r.user_id;
  end loop;
  select promo_pool_credits into v_pool from public.orgs where id = o.id;
  perform public._org_audit(p_actor, 'org_promo_return_held', o.id::text,
    jsonb_build_object('org_id', o.id, 'total', v_total, 'members', v_members)::text);
  return jsonb_build_object('applied', true, 'total', v_total, 'members', v_members, 'promo_pool_credits', v_pool);
end;
$$;
revoke all on function public.admin_org_promo_return_held(uuid, uuid, bigint) from public, anon, authenticated;
grant execute on function public.admin_org_promo_return_held(uuid, uuid, bigint) to service_role;
