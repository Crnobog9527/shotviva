-- The user picks the pool, at any tier (Owner 2026-11-29, ARCHITECTURE §6.1 「扣费规则」, §6.5
-- 「出图用哪个池」; replaces 1996's "the tier decides the pool" for web jobs that send a choice).
--
-- A web job (single photo, poster, again, home generator, batch cell) may now be paid from either
-- pool at 1K, 2K or 4K, at the tier's price. The web asks the user which credits to use when both
-- pools can pay and sends inputs.pool_choice:
--   'paid'            → the paid pool only (an active member: the org's paid share);
--   'free' / 'promo'  → the free pool only (an active member: this month's org promotion share).
--                       'promo' is the value 1897 introduced; both mean the same.
-- The chosen pool short: refused (CREDITS_INSUFFICIENT; ORG_CREDITS_INSUFFICIENT for a seat of an
-- org whose workspace is on), never the other pool. No choice (pages deployed before this, batch
-- cells, anything else that does not send one): exactly 1996, 1K free and 2K / 4K paid. A seat of
-- an org whose workspace is off keeps 2034: the org's share of the chosen pool when it covers the
-- whole price, else the member's own credits of that pool. Which pool paid decides the work, as
-- before: a free-pool 2K / 4K job is a free work, a paid-pool 1K job a paid work.
--
-- Unchanged: reserve_batch_cell still refuses a free cell except for affiliate org members (2036);
-- 作品编辑, partner calls and poster photo extraction still go through _reserve_pool (paid first),
-- and the web never sends a choice for them.
--
-- Expand-only: _reserve_pool_for_tier is re-created from its 2034 body with the same signature,
-- grants and return type; reserve_credits is not touched. No page in production sends a choice for
-- an image job (1996 removed the picker), so the site behaves exactly as before. POST /api/generate
-- still accepts pool_choice 'paid' / 'promo' for a single web job (generation-request.ts); a
-- hand-made request may now use it at any tier, which is the new rule, paid at the tier's price.

create or replace function public._reserve_pool_for_tier(p_profile public.profiles, p_cost integer, p_source text, p_choice text, p_resolution text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_pool text;
  s record;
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
  if (case when v_pool = 'paid' then s.org_paid else s.org_promo end) >= p_cost then return v_pool; end if;
  raise exception 'ORG_CREDITS_INSUFFICIENT';
end;
$$;
revoke all on function public._reserve_pool_for_tier(public.profiles, integer, text, text, text) from public, anon, authenticated, service_role;
