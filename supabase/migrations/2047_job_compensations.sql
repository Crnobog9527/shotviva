-- 「补偿这一单」 on the job itself (ARCHITECTURE §10「卡住任务和单张补偿」). Until now a
-- compensation was only a credit_ledger row keyed 'comp:<job id>': the jobs lists could not show it
-- and nobody recorded which admin paid it. job_compensations is one row per compensated job (the
-- primary key is the job, so a job is paid at most once), written by admin_compensate_job in the
-- same transaction as the ledger row.
-- Expand-only: a new table and a new function. The deployed code keeps calling
-- admin_adjust_credits with the same 'comp:<job>' key; the new function treats such a ledger row as
-- the compensation (no second payout) and records it without an admin.

create table public.job_compensations (
  job_id uuid primary key references public.generation_jobs (id) on delete cascade,
  user_id uuid not null,
  credits integer not null check (credits > 0),
  pool text not null check (pool in ('free', 'paid')),
  ledger_id bigint not null references public.credit_ledger (id),
  -- null: paid before this table, or by the previous code; who did it was never recorded.
  admin_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

comment on table public.job_compensations is
  'One row per job an admin compensated (补偿这一单). Written only by admin_compensate_job; private.';

alter table public.job_compensations enable row level security;
revoke all on table public.job_compensations from anon, authenticated;
-- The admin lists read it (embedded in the jobs read); only admin_compensate_job writes it.
grant select on table public.job_compensations to service_role;

-- Every compensation made so far: its ledger row's key is exactly 'comp:' || job id (compensate.ts,
-- T25), and the job must still exist. The key is unique, so this matches each job at most once.
insert into public.job_compensations (job_id, user_id, credits, pool, ledger_id, admin_id, created_at)
select g.id, l.user_id, l.delta, l.pool, l.id, null, l.created_at
  from public.credit_ledger l
  join public.generation_jobs g on g.id::text = substr(l.idempotency_key, 6)
 where l.idempotency_key ~ '^comp:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   and l.kind = 'admin_adjust'
   and l.delta > 0
   and l.user_id = g.user_id
on conflict (job_id) do nothing;

-- Pays a succeeded job's cost back into the pool it was charged from, once. The job row is locked,
-- so two admins (or a double click) queue here: the second finds the compensation and pays nothing.
-- A job the org paid for, in whole or in part, is refused: crediting the member's own balance would
-- hand them credits the org spent. What decides is the reserve debit's own org draw (org_held_draws
-- or org_promo_draws under 'job:<id>:reserve'), not org_id: an edit, again or redraw of an org work
-- inherits org_id (1970) even when the member paid with personal credits, and stays compensable. Returns {applied, credits, pool}; applied=false when it was already paid.
create function public.admin_compensate_job(p_actor uuid, p_job_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_job public.generation_jobs;
  v_key text := 'comp:' || p_job_id::text;
  v_done public.job_compensations;
  v_change public.credit_change;
  v_ledger public.credit_ledger;
begin
  perform admin.require_admin(p_actor);
  select * into v_job from public.generation_jobs where id = p_job_id for update;
  if not found then raise exception 'JOB_NOT_FOUND'; end if;
  select * into v_done from public.job_compensations where job_id = p_job_id;
  if found then
    return jsonb_build_object('applied', false, 'credits', v_done.credits, 'pool', v_done.pool);
  end if;
  if v_job.status <> 'succeeded' then raise exception 'JOB_NOT_SUCCEEDED'; end if;
  if v_job.org_id is not null and (
       exists (select 1 from public.org_held_draws d where d.debit_key = 'job:' || p_job_id::text || ':reserve')
    or exists (select 1 from public.org_promo_draws d where d.debit_key = 'job:' || p_job_id::text || ':reserve')) then
    raise exception 'JOB_ORG_PAID';
  end if;
  v_change := public._apply_credit_change(
    v_job.user_id, v_job.credit_pool, 'admin_adjust', v_job.credits_cost,
    '补偿 job ' || p_job_id::text, v_key, p_job_id
  );
  select * into v_ledger from public.credit_ledger where idempotency_key = v_key;
  insert into public.job_compensations (job_id, user_id, credits, pool, ledger_id, admin_id, created_at)
  values (p_job_id, v_job.user_id, v_ledger.delta, v_ledger.pool, v_ledger.id,
          case when v_change.applied then p_actor end, v_ledger.created_at);
  return jsonb_build_object('applied', v_change.applied, 'credits', v_ledger.delta, 'pool', v_ledger.pool);
end $$;

revoke all on function public.admin_compensate_job(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_compensate_job(uuid, uuid) to service_role;
