-- The tier partner (Graylum) calls generate at is an admin setting, no longer a hardcoded 1K
-- (Owner 2026-12-01: 「不要默认用某个分辨率。而是应该由管理员在后台设置，改成哪个就用哪个」).
-- system_settings key 'partner_resolution' holds '1k', '2k' or '4k'; no row means '1k', which is
-- how the partner route has always worked, so nothing changes until an admin saves another tier.
-- public.partner_resolution() is the one read: the partner catalogue (admin.partner_image_aspects)
-- and the partner routes (src/core/partner) read it on every call, never from a build constant or
-- a long cache. A template that does not sell the configured tier (unpriced, or its route does
-- not make it) is simply unavailable to the partner; there is no fallback to another tier.
-- Changing it goes through admin_set_partner_resolution only: admin check, the value the admin
-- saw (another admin's save in between is refused), and an admin_audit_log row with before/after.
--
-- Expand only: a new read function, a new admin function, one audit action widened, and
-- create or replace of admin.partner_image_aspects with '1k' replaced by the setting. With no row
-- (production until an admin saves) every answer is the same as before.

create or replace function public.partner_resolution()
returns text
language sql stable security definer
set search_path to ''
as $$
  select coalesce((select s.value #>> '{}' from public.system_settings s
                   where s.key = 'partner_resolution' and s.value #>> '{}' in ('1k', '2k', '4k')), '1k')
$$;

revoke all on function public.partner_resolution() from public;
grant execute on function public.partner_resolution() to service_role;

-- The partner catalogue: the template's ratios the partner may ask for, at the configured tier.
-- Empty (the partner list leaves the template out, generate refuses it) when the tier is not sold
-- or the active route does not make it. Same as 1100 otherwise, with '1k' read from the setting.
create or replace function admin.partner_image_aspects(public.templates)
returns text[]
language sql stable security definer
set search_path to ''
as $_$
  select array(select r.ratio from public.templates t
    cross join (select public.partner_resolution() tier) pt
    left join public.template_sale_approvals s on s.template_id=t.id
    left join public.ai_providers p on p.module='image' and p.is_active
    cross join lateral jsonb_array_elements_text(t.fields->'aspectRatios') with ordinality r(ratio, ord)
    where t.id=$1.id and t.is_active and t.visible_in @> array['partner']
      and not(pt.tier=any(coalesce(s.unpriced_resolutions,'{}')))
      and (p.id is null or pt.tier=any(p.resolutions)) and (p.adapter is distinct from 'openrouter_images'
        or ((p.capabilities->'resolutions') ? pt.tier and coalesce(p.capabilities->'providerAspectRatios',p.capabilities->'aspectRatios') ? r.ratio))
    order by r.ord)
$_$;

do $$
declare
  v_actions text[];
begin
  select array_agg(t.m[1] order by t.ord) into v_actions
    from pg_constraint c,
         regexp_matches(pg_get_constraintdef(c.oid), '''([a-z0-9_]+)''', 'g') with ordinality as t(m, ord)
   where c.conrelid = 'public.admin_audit_log'::regclass and c.conname = 'admin_audit_log_action_check';
  if v_actions is null or cardinality(v_actions) < 10 or not 'partner_promo_void' = any(v_actions) then
    raise exception 'admin_audit_log_action_check not found or unreadable';
  end if;
  if not 'partner_resolution' = any(v_actions) then v_actions := array_append(v_actions, 'partner_resolution'); end if;
  execute 'alter table public.admin_audit_log drop constraint admin_audit_log_action_check';
  execute 'alter table public.admin_audit_log add constraint admin_audit_log_action_check check (action in ('
    || (select string_agg(quote_literal(a), ',' order by o) from unnest(v_actions) with ordinality u(a, o)) || '))';
end;
$$;

-- Sets the partner tier. p_expected: the tier the admin's page showed (public.partner_resolution()
-- as read then); another value now means someone saved in between: PARTNER_TIER_CHANGED, nothing
-- written. Saving the same tier writes nothing. Returns the tier now in force.
create or replace function public.admin_set_partner_resolution(p_actor uuid, p_resolution text, p_expected text)
returns text
language plpgsql security definer
set search_path to ''
as $$
declare
  previous text;
begin
  if not exists (select 1 from public.profiles where id = p_actor and role = 'admin' and banned_at is null) then
    raise exception 'NOT_ADMIN';
  end if;
  if p_resolution is null or p_resolution not in ('1k', '2k', '4k') then
    raise exception 'INVALID_INPUT' using detail = 'partner_resolution must be 1k, 2k or 4k';
  end if;
  -- One save at a time: the row may not exist yet, so lock on the key, not the row.
  perform pg_advisory_xact_lock(hashtextextended('shotviva.partner_resolution', 0));
  previous := public.partner_resolution();
  if previous is distinct from p_expected then raise exception 'PARTNER_TIER_CHANGED'; end if;
  if previous = p_resolution then return previous; end if;
  insert into public.system_settings(key, value, updated_at, updated_by)
    values ('partner_resolution', to_jsonb(p_resolution), now(), p_actor)
    on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  insert into public.admin_audit_log(action, user_id, target_id, reason)
    values ('partner_resolution', p_actor, 'partner_resolution', jsonb_build_object('before', previous, 'after', p_resolution)::text);
  return p_resolution;
end;
$$;

revoke all on function public.admin_set_partner_resolution(uuid, text, text) from public;
grant execute on function public.admin_set_partner_resolution(uuid, text, text) to service_role;
