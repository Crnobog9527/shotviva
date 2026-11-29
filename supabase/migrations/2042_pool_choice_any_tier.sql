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
-- Batch (Owner 2026-11-29 「批量也放开」): reserve_batch_cell no longer refuses a free cell, so
-- personal free credits and promotion credits make batch cells at any tier like single photos
-- (2036's affiliate-only 1K exception goes; _batch_promo_allowed stays, unused). The web asks
-- once per batch and sends the same pool_choice with every cell; a cell that sent a choice and is
-- paid from another pool than the batch's live cells is refused (INVALID_INPUT), so a batch that
-- chose never mixes pools. Cells without a choice are not checked (older pages, 2036 mixes).
-- Unchanged: 作品编辑, partner calls and poster photo extraction still go through _reserve_pool
-- (paid first), and the web never sends a choice for them.
--
-- Expand-only: _reserve_pool_for_tier is re-created from its 2034 body and reserve_batch_cell
-- from its 2036 body, with the same signatures, grants and return types; reserve_credits is not
-- touched. Batch pages in production refuse a 1K batch before sending it (preflight) and send no
-- choice, so their cells stay paid as before. No page in production sends a choice for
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

create or replace function public.reserve_batch_cell(
  p_job_id uuid, p_user_id uuid, p_module text, p_template_id text,
  p_credits_cost integer, p_inputs jsonb, p_provider text, p_visibility text
) returns public.generation_jobs language plpgsql security definer set search_path = '' as $$
declare
  job public.generation_jobs;
  batch uuid := (p_inputs->>'batch_id')::uuid;
  position_in_batch integer := (p_inputs->>'batch_position')::integer;
begin
  job := public.reserve_credits(p_job_id,p_user_id,p_module,p_template_id,p_credits_cost,'web',
    p_inputs,p_provider,null,p_visibility,null);
  if job.inputs->>'attempt_id' is distinct from p_inputs->>'attempt_id' then return job; end if;
  -- Legacy single-template batch clients do not have a preflight ID.
  if batch is null then return job; end if;
  -- One pool per batch (2042), for batches that chose one: a cell that sent pool_choice and was
  -- paid from the other pool than the batch's live cells is refused; the raise rolls back the
  -- reservation made above, so it charges nothing. Cells without a choice (batch pages already in
  -- production) keep the 1996 tier rule, where an affiliate seat's batch may mix 1K promotion
  -- cells with 2K / 4K paid ones (2036).
  if p_inputs ? 'pool_choice' and exists (
    select 1 from public.generation_jobs j where j.user_id=p_user_id and j.batch_id=batch
      and j.status<>'failed' and j.id<>p_job_id and j.credit_pool<>job.credit_pool
  ) then raise exception 'INVALID_INPUT' using detail = 'one pool per batch'; end if;
  if position_in_batch is null then raise exception 'INVALID_INPUT'; end if;
  if job.credits_cost is distinct from p_credits_cost then raise exception 'TEMPLATE_QUOTE_CHANGED'; end if;
  if (p_inputs->>'batch_templates')::integer > 1
     and (p_inputs->>'batch_templates')::integer > (public.effective_limits(p_user_id)->>'multi_template_max')::integer then
    raise exception 'BATCH_MAX_REQUIRED';
  end if;
  if exists (
    select 1 from public.generation_jobs j where j.user_id=p_user_id and j.batch_id=batch
      and j.status<>'failed' and (j.inputs->>'batch_position')::integer=position_in_batch and j.id<>p_job_id
  ) then raise exception 'IDEMPOTENCY_CONFLICT'; end if;
  update public.generation_jobs set batch_id=batch where id=p_job_id returning * into job;
  return job;
end;
$$;
revoke all on function public.reserve_batch_cell(uuid,uuid,text,text,integer,jsonb,text,text) from public, anon, authenticated;
grant execute on function public.reserve_batch_cell(uuid,uuid,text,text,integer,jsonb,text,text) to service_role;
