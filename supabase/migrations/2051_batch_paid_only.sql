-- Batch create is paid credits only (Owner 2026-12-01: 「批量创作只能使用付费积分。」, ARCHITECTURE
-- §6.1 「扣费规则」, §6.5 「出图用哪个池」). Replaces, for batch cells only, both 2042 (a batch cell
-- that sent pool_choice 'free' / 'promo' was paid from the free pool at any tier) and 2036 (an
-- affiliate seat's 1K cell drew the org's promotion share).
--
-- Every batch cell, at every tier the template sells (1K included), is reserved from the paid
-- pool: _reserve_pool_for_tier gets pool_choice 'paid' whatever the request sent, so a plain
-- account pays from its own paid credits and a seat follows 2034 for the paid pool (workspace on:
-- the org's paid share only, else ORG_CREDITS_INSUFFICIENT; workspace off: the org's paid share
-- when it covers the price, else the member's own paid credits). Free credits and promotion
-- credits never pay a batch cell. A cell that sends pool_choice 'free' / 'promo' is refused
-- (INVALID_INPUT) before anything is reserved; any other value already fails in
-- _reserve_pool_for_tier. A paid pool that is short is refused as before (CREDITS_INSUFFICIENT /
-- ORG_CREDITS_INSUFFICIENT), never paid from the other pool. 2042's "one pool per batch" check
-- goes: every new cell is paid, so a batch can no longer mix pools.
--
-- Expand-only: reserve_batch_cell is re-created from its 2042 body with the same signature,
-- grants and return type; reserve_credits and _reserve_pool_for_tier are not touched (single
-- photo, poster, home and again keep 2042's choice). _batch_promo_allowed (2036) stays, unused.
-- Code in production before the deploy keeps working: its batch pages send no choice and offer
-- 1K only to an affiliate seat, so their 2K / 4K cells stay paid exactly as before; a 1K cell from
-- such a page is now paid from paid credits (the old promotion-share 1K path is gone, by the
-- Owner's rule). A replay of a cell reserved before the deploy returns that job unchanged.

create or replace function public.reserve_batch_cell(
  p_job_id uuid, p_user_id uuid, p_module text, p_template_id text,
  p_credits_cost integer, p_inputs jsonb, p_provider text, p_visibility text
) returns public.generation_jobs language plpgsql security definer set search_path = '' as $$
declare
  job public.generation_jobs;
  batch uuid := (p_inputs->>'batch_id')::uuid;
  position_in_batch integer := (p_inputs->>'batch_position')::integer;
  replay boolean;
begin
  if p_inputs ? 'pool_choice' and p_inputs->>'pool_choice' is distinct from 'paid' then
    raise exception 'INVALID_INPUT' using detail = 'a batch is paid credits only';
  end if;
  replay := exists (select 1 from public.generation_jobs j where j.id = p_job_id);
  job := public.reserve_credits(p_job_id,p_user_id,p_module,p_template_id,p_credits_cost,'web',
    p_inputs || jsonb_build_object('pool_choice', 'paid'),p_provider,null,p_visibility,null);
  if job.inputs->>'attempt_id' is distinct from p_inputs->>'attempt_id' then return job; end if;
  -- Never reached while _reserve_pool_for_tier honours the choice; kept so a later change there
  -- cannot let a free pool pay a new batch cell. The raise rolls back the reservation above.
  if not replay and job.credit_pool <> 'paid' then raise exception 'CREDITS_INSUFFICIENT'; end if;
  -- Legacy single-template batch clients do not have a preflight ID.
  if batch is null then return job; end if;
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
