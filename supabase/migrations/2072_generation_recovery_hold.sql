-- Seedream recovery D (Owner 2026-12-09: 「先等几分钟再退」). A user's job whose provider call
-- may have been billed (an Ark answer lost on the way back) is not refunded at once: it stays
-- 'running' with its credits reserved while a cron (/api/cron/ark-recovery) looks the image up in
-- Ark's call log by our client request id. Found → delivered and confirmed through confirm_job
-- (charged once); not found by recovery_until → refund_job, exactly once. No new job status: the
-- job ends through confirm_job or refund_job alone, whose row lock and mutual
-- JOB_ALREADY_SETTLED keep one outcome, and the stale sweep (1760, 15 minutes) stays the backstop.
-- Expand only: code without this feature never reads the new columns.

alter table public.generation_jobs
  add column recovery_until timestamptz,
  -- { error_code, input_keys, keep_alpha }: what the cron needs to finish the job as settlement
  -- would have. Keys of the job's own uploads only, never bytes or text.
  add column recovery jsonb,
  add column recovery_claimed_until timestamptz;

create index generation_jobs_held on public.generation_jobs (recovery_until)
  where status = 'running' and recovery_until is not null;

-- Holds a running job for recovery: at most p_hold, and never past 13 minutes after it was created
-- so the window always closes before the 15-minute stale sweep. Records its attempts and what its
-- failed tries already cost. false (nothing changed) when the job is not running, already held,
-- or too little of the window is left to be worth it; the caller then refunds as before.
create function public.hold_generation_job(
  p_job_id uuid,
  p_hold interval,
  p_recovery jsonb,
  p_attempts jsonb,
  p_provider_usage jsonb default null,
  p_cost_usd numeric default null
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_job public.generation_jobs;
  v_until timestamptz;
begin
  if p_hold <= interval '0' or p_hold > interval '10 minutes' then raise exception 'INVALID_INPUT'; end if;
  if jsonb_typeof(p_recovery) is distinct from 'object' or coalesce(p_recovery ->> 'error_code', '') = '' then
    raise exception 'INVALID_INPUT';
  end if;
  select * into v_job from public.generation_jobs where id = p_job_id for update;
  if not found or v_job.status <> 'running' or v_job.recovery_until is not null then return false; end if;
  v_until := least(now() + p_hold, v_job.created_at + interval '13 minutes');
  if v_until < now() + interval '2 minutes' then return false; end if;
  update public.generation_jobs
     set recovery_until = v_until, recovery = p_recovery, provider_attempts = p_attempts,
         provider_usage = p_provider_usage, cost_usd = p_cost_usd
   where id = p_job_id;
  return true;
end;
$$;

-- The cron's batch: held jobs still running whose lease is free, leased for p_lease so a second
-- cron run at the same time skips them (skip locked). The lease only saves duplicate work; money
-- is safe without it (confirm_job / refund_job).
create function public.claim_held_generation_jobs(p_limit integer, p_lease interval)
returns setof public.generation_jobs language sql security definer set search_path = '' as $$
  update public.generation_jobs j
     set recovery_claimed_until = now() + least(greatest(p_lease, interval '10 seconds'), interval '5 minutes')
   where j.id in (
     select h.id from public.generation_jobs h
      where h.status = 'running' and h.recovery_until is not null
        and (h.recovery_claimed_until is null or h.recovery_claimed_until < now())
      order by h.recovery_until
      limit least(greatest(p_limit, 1), 50)
      for update skip locked
   )
  returning j.*;
$$;

revoke all on function public.hold_generation_job(uuid, interval, jsonb, jsonb, jsonb, numeric),
  public.claim_held_generation_jobs(integer, interval)
  from public, anon, authenticated;
grant execute on function public.hold_generation_job(uuid, interval, jsonb, jsonb, jsonb, numeric),
  public.claim_held_generation_jobs(integer, interval)
  to service_role;
