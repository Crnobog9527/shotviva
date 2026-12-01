-- Batch create never takes personal free credits (Owner 2026-12-01: 「批量创作只能使用付费积分。」 and,
-- the same day, 「企业用户支持使用推广积分或者他们的付费积分来使用批量创作功能。」; ARCHITECTURE §6.1
-- 「扣费规则」 「批量」, §6.5). At every tier the template sells, 1K included: a personal account
-- pays from paid credits; an active org member from the org's paid share or its promotion share,
-- one pool per batch (2042); with the workspace off, a promotion batch never falls back to the
-- member's own free credits.
--
-- Phase one of two (expand-only, Owner's control window 2026-12-01). Pages deployed before this
-- still send pool_choice 'free' for a personal several-photo run, so this function keeps accepting
-- an explicit choice exactly as 2042 does. The rule is enforced in the application for every
-- request the new code serves: the batch preflight (readBatchBalance) and runGeneration
-- (batch/cell-pool.ts) refuse a personal 'free' / 'promo' batch cell, set a missing choice to
-- 'paid', and require a member's promotion cell to be covered by the promotion share. The only
-- change here: a personal account's batch cell without a choice is paid ('paid' is written into
-- its inputs), at every tier, instead of 1996's 1K-free rule. A member's cell without a choice
-- keeps 1996 (only pages from before this send none; the new rule allows either org share).
-- A later [contract] migration, once this has shipped and old pages have expired, refuses a
-- personal 'free' / 'promo' cell here and checks the promotion share draw.
--
-- Re-created from the 2042 body with the same signature, grants and return type; reserve_credits
-- and _reserve_pool_for_tier are not touched. _batch_promo_allowed (2036) stays, unused. Code in
-- production before the deploy behaves exactly as before: its personal batch cells without a
-- choice are 2K / 4K (paid either way), its explicit choices take the 2042 path unchanged.

create or replace function public.reserve_batch_cell(
  p_job_id uuid, p_user_id uuid, p_module text, p_template_id text,
  p_credits_cost integer, p_inputs jsonb, p_provider text, p_visibility text
) returns public.generation_jobs language plpgsql security definer set search_path = '' as $$
declare
  job public.generation_jobs;
  batch uuid := (p_inputs->>'batch_id')::uuid;
  position_in_batch integer := (p_inputs->>'batch_position')::integer;
  inputs jsonb := p_inputs;
begin
  if not inputs ? 'pool_choice' and not exists (
    select 1 from public.org_members m where m.user_id = p_user_id and m.status = 'active'
  ) then inputs := inputs || '{"pool_choice":"paid"}'::jsonb; end if;
  job := public.reserve_credits(p_job_id,p_user_id,p_module,p_template_id,p_credits_cost,'web',
    inputs,p_provider,null,p_visibility,null);
  if job.inputs->>'attempt_id' is distinct from p_inputs->>'attempt_id' then return job; end if;
  -- Legacy single-template batch clients do not have a preflight ID.
  if batch is null then return job; end if;
  -- One pool per batch (2042), for cells that carry a choice: a cell paid from another pool than
  -- the batch's live cells is refused; the raise rolls back the reservation above.
  if inputs ? 'pool_choice' and exists (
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
