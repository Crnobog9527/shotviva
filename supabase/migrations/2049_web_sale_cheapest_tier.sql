-- The web catalogue's sale check looks at the cheapest tier a template still sells, not at 1K.
-- Until now admin.web_standard_sale_allowed checked the template's route at 1K with the 1K price
-- (1295, 1980), from when 1K was the standard tier every template sold. Since the bulk edit can
-- close a tier (1560, 「不卖这一档」), a template whose 1K is closed dropped out of web_templates
-- and every page that lists it (home, Create, the workspace) although it still sells 2K / 4K:
-- closing 1K on the test site on 2026-12-01 hid 415 templates. Now the check takes the cheapest
-- tier the template sells (priced, not in unpriced_resolutions, made by its route), cheaper
-- price first and 1K before 2K before 4K on a tie, and a template that sells no tier drops out.
-- admin.sale_floor_hidden (the 「模板不在创作页」 report) explains the same tier: 'unpriced' now
-- means no tier is on sale, and each row also says which tier it checked ('tier').
--
-- Expand-only: no signature, return type or grant changes; a template that sells 1K is checked
-- exactly as before whenever 1K is its cheapest tier (every template in production today).
-- The partner catalogue (admin.partner_image_aspects) keeps its 1K rule: the partner route only
-- makes 1K (ARCHITECTURE §14.6), so a template that no longer sells 1K is rightly not offered there.

-- The tier the web sale check looks at for template `t` sold on provider `p` (null p: no image
-- provider row, the env route): the cheapest sold tier, or null when none is sold.
create or replace function admin.web_standard_tier(t public.templates, p public.ai_providers)
returns text
language sql stable
set search_path to ''
as $$
  select r.tier
  from unnest(array['1k','2k','4k']) with ordinality r(tier, ord)
  left join public.template_sale_approvals s on s.template_id = t.id
  where t.credits_cost ? r.tier
    and not (r.tier = any(coalesce(s.unpriced_resolutions, '{}')))
    and (p.id is null or r.tier = any(admin.sale_route_resolutions(p)))
  order by (t.credits_cost->>r.tier)::int, r.ord
  limit 1
$$;

revoke all on function admin.web_standard_tier(public.templates, public.ai_providers) from public;
grant all on function admin.web_standard_tier(public.templates, public.ai_providers) to service_role;

-- The template's sale route, as web_standard_sale_allowed has always picked it: its bound
-- provider (none for 作品编辑), else the active image provider.
create or replace function admin.web_sale_provider(t public.templates)
returns public.ai_providers
language sql stable
set search_path to ''
as $$
  select p from public.ai_providers p where p.module = 'image' and
    p.id = coalesce((select tp.provider_id from public.template_prompts tp where tp.template_id = t.id and t.id <> 'edit'),
                    (select a.id from public.ai_providers a where a.module = 'image' and a.is_active))
$$;

revoke all on function admin.web_sale_provider(public.templates) from public;
grant all on function admin.web_sale_provider(public.templates) to service_role;

create or replace function admin.web_standard_sale_allowed(template_id text)
returns boolean
language plpgsql stable security definer
set search_path to ''
as $$
declare t public.templates; p public.ai_providers; route text; tier text; price integer;
begin
  select * into t from public.templates where id=template_id and is_active and 'web'=any(visible_in);
  if not found then return false; end if;
  p := admin.web_sale_provider(t);
  tier := admin.web_standard_tier(t, p);
  if tier is null then return false; end if;
  price := (t.credits_cost->>tier)::int;
  if p.id is not null then route := p.id::text||'/'||p.model; end if;
  if route is not null then return admin.template_route_allowed(t,route,tier,price,false); end if;
  if not admin.template_route_allowed(t,'env/unknown',tier,price,false) then return false; end if;
  if not admin.is_template_catalog_v2() then return true; end if;
  return not exists (
    select j.provider from public.generation_jobs j where j.provider like 'env/_%'
      and j.status='succeeded' and j.cost_usd is not null and j.created_at>=now()-interval '30 days'
      and public.canonical_resolution(coalesce(j.inputs->>'resolution','1k'))=tier
      and j.inputs->>'quality'=t.quality and not (j.inputs ? 'input_slots')
      group by j.provider
    having count(*)>=10 and not admin.template_route_allowed(t,j.provider,tier,price,false)
  );
end $$;

create or replace function admin.sale_floor_hidden()
returns jsonb
language plpgsql stable security definer
set search_path to ''
as $$
declare
  m record; t public.templates; sale public.template_sale_approvals; p public.ai_providers;
  route text; tier text; reason text; floor jsonb; result jsonb:='[]'::jsonb;
begin
  for m in select pm.id from admin.published_web_members pm order by pm.id loop
    if admin.web_standard_sale_allowed(m.id) then continue; end if;
    select * into t from public.templates where id=m.id;
    select * into sale from public.template_sale_approvals where template_id=m.id;
    p := admin.web_sale_provider(t);
    route := case when p.id is not null then p.id::text||'/'||p.model end;
    tier := admin.web_standard_tier(t, p);
    floor := null;
    if not coalesce(sale.enabled,false) then reason:='sale_closed';
    elsif route is null then reason:='no_route';
    elsif tier is null and admin.web_standard_tier(t, null) is not null then reason:='route_unsupported';
    elsif tier is null then reason:='unpriced';
    else reason:='below_floor'; floor:=admin.alternate_route_floor(route,tier,t.quality);
      -- A slot template's floor (slot_floor_credits); report the floor its price is held to.
      if admin.slot_floor_factor(t)>1 then
        floor:=floor||jsonb_build_object('slots',admin.slot_floor_factor(t),'credits',admin.slot_floor_credits(t,route,tier,(floor->>'credits')::int));
      end if;
    end if;
    result:=result||jsonb_build_array(jsonb_build_object('template_id',t.id,'quality',t.quality,
      'price',(t.credits_cost->>coalesce(tier,'1k'))::int,'tier',tier,'route',route,'reason',reason,'floor',floor));
  end loop;
  return result;
end $$;
