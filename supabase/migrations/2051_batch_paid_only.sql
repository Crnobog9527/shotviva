-- Batch create takes no personal free credits (Owner 2026-12-01: 「批量创作只能使用付费积分。」 and,
-- the same day, 「企业用户支持使用推广积分或者他们的付费积分来使用批量创作功能。」; ARCHITECTURE §6.1
-- 「扣费规则」, §6.5 「出图用哪个池」). Replaces, for batch cells only, 2042 (any account's free
-- credits paid a batch cell that chose 'free') and 2036 (an affiliate seat's 1K cell, no choice,
-- drew the promotion share).
--
-- At every tier the template sells, 1K included:
--   - not an active org member: paid credits only. pool_choice 'free' / 'promo' → INVALID_INPUT,
--     before anything is reserved. No choice → 'paid' (the 1996 tier rule no longer applies).
--   - an active org member (any org, the affiliate switch does not matter): the org's paid share
--     ('paid', or no choice) or the org's promotion share ('promo' / 'free'), one pool per batch
--     (2042's check stays). Workspace on: the org's shares only, as before (_reserve_pool_for_tier).
--     Workspace off (2034): paid → the org's paid share when it covers the cell, else the member's
--     own paid credits; promo → the org's promotion share only, never the member's own free
--     credits: a promotion cell the share does not wholly cover is refused (CREDITS_INSUFFICIENT;
--     the share trigger draws it only when it covers the whole reserve, so org_promo_draws tells).
-- A pool that is short is refused, never paid from the other one.
--
-- Expand-only: reserve_batch_cell is re-created from its 2042 body with the same signature, grants
-- and return type; reserve_credits and _reserve_pool_for_tier are not touched (single photo,
-- poster, home and again keep 2042's choice). _batch_promo_allowed (2036) stays, unused. Code in
-- production before the deploy keeps working: its batch pages send no choice, so their 2K / 4K
-- cells stay paid exactly as before; a 1K cell from such a page (offered only to affiliate seats)
-- is now paid from the org's paid share instead of the promotion share. Its workspace may send
-- 'free' for a several-photo run: refused for a personal account (the new rule), and for a seat
-- the promotion share as before. A replay of a cell reserved before the deploy returns that job.

create or replace function public.reserve_batch_cell(
  p_job_id uuid, p_user_id uuid, p_module text, p_template_id text,
  p_credits_cost integer, p_inputs jsonb, p_provider text, p_visibility text
) returns public.generation_jobs language plpgsql security definer set search_path = '' as $$
declare
  job public.generation_jobs;
  batch uuid := (p_inputs->>'batch_id')::uuid;
  position_in_batch integer := (p_inputs->>'batch_position')::integer;
  choice text := coalesce(p_inputs->>'pool_choice', 'paid');
  replay boolean;
begin
  if choice in ('free', 'promo') and not exists (
    select 1 from public.org_members m where m.user_id = p_user_id and m.status = 'active'
  ) then raise exception 'INVALID_INPUT' using detail = 'a batch is paid credits only'; end if;
  replay := exists (select 1 from public.generation_jobs j where j.id = p_job_id);
  job := public.reserve_credits(p_job_id,p_user_id,p_module,p_template_id,p_credits_cost,'web',
    p_inputs || jsonb_build_object('pool_choice', choice),p_provider,null,p_visibility,null);
  if job.inputs->>'attempt_id' is distinct from p_inputs->>'attempt_id' then return job; end if;
  -- A new free-pool cell must have come wholly from the org's promotion share: never from a
  -- member's own free credits (workspace off), never from a personal account. The raise rolls back
  -- the reservation above, so a refused cell charges nothing.
  if not replay and job.credit_pool <> 'paid' and not exists (
    select 1 from public.org_promo_draws d
     where d.debit_key = 'job:' || p_job_id::text || ':reserve' and d.drawn >= job.credits_cost
  ) then raise exception 'CREDITS_INSUFFICIENT'; end if;
  -- Legacy single-template batch clients do not have a preflight ID.
  if batch is null then return job; end if;
  -- One pool per batch (2042): a cell paid from another pool than the batch's live cells is
  -- refused; the raise rolls back the reservation above.
  if exists (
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
