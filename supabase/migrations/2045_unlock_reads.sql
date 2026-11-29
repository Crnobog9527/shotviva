-- 解锁原图, app part (Owner 2026-11-29, ARCHITECTURE §6.2「解锁原图」, after 2044):
--  - read_work_share also returns each item's unlocked_at, so a shared free work that its owner
--    unlocked is served clean on the share pages (server-side only; the page gets the mark).
--  - admin_dashboard_stats counts an unlock as credits spent (paid_credits_used), like a reserve.
--  - org_work_archive.unlocked_at: an org work the org paid to unlock stays clean once its maker's
--    account is deleted (or the job is deleted) and the work lives on in the archive. Filled by a
--    trigger from the job row as the archive row is written, so the archive functions (1971, 1973)
--    are not touched; the app reads it for an archived work's file.
-- Expand-only: both functions re-created from their current bodies (2043, 0864) with one change
-- each, same signatures, return types and grants; one nullable column and one trigger. Code in
-- production ignores the extra key and column.

create or replace function public.read_work_share(p_share_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', s.id,
    'user_id', s.user_id,
    'title', s.title,
    'note', s.note,
    'show_before', s.show_before,
    'created_at', s.created_at,
    'ref', (select a.slug from public.affiliates a where a.user_id = s.user_id and a.status = 'active'),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'job_id', j.id,
               'template_id', j.template_id,
               'credit_pool', j.credit_pool,
               'org_id', j.org_id,
               'unlocked_at', j.unlocked_at,
               'output_key', j.output_key,
               'aspect_ratio', j.inputs ->> 'aspect_ratio'
             ) order by k.ord)
        from unnest(s.job_ids) with ordinality as k(job_id, ord)
        join public.generation_jobs j on j.id = k.job_id
       where j.user_id = s.user_id and j.status = 'succeeded' and j.deleted_at is null and j.moderation_status <> 'rejected'
         and j.org_access_ended_at is null
    ), '[]'::jsonb)
  )
    from public.work_shares s
    join public.profiles p on p.id = s.user_id
   where s.id = p_share_id and s.revoked_at is null and p.banned_at is null;
$$;

create or replace function public.admin_dashboard_stats(p_days integer)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_tz constant text := 'Asia/Shanghai';
  v_today timestamptz;
  v_start timestamptz;
  v_result jsonb;
begin
  if p_days is null or p_days < 7 or p_days > 90 then
    raise exception 'INVALID_INPUT' using detail = 'p_days must be between 7 and 90';
  end if;

  v_today := date_trunc('day', now() at time zone v_tz) at time zone v_tz;
  v_start := v_today - make_interval(days => p_days - 1);

  with windows(key, since) as (
    values ('today', v_today), ('7d', v_today - interval '6 days'), ('period', v_start)
  ),
  jobs as (
    select g.created_at,
           g.status,
           -- generation_jobs.provider is '<source>/<model>'; older rows hold a bare name.
           case when position('/' in g.provider) > 0 then split_part(g.provider, '/', 1) else 'legacy' end as provider,
           case when position('/' in g.provider) > 0
                then substr(g.provider, position('/' in g.provider) + 1)
                else coalesce(g.provider, 'unknown') end as model,
           coalesce(g.inputs ->> 'resolution', '1k') as resolution,
           g.cost_usd,
           g.provider_usage is not null and g.cost_usd is null as uncosted,
           g.status = 'succeeded' and g.provider_usage is null and g.cost_usd is null as legacy
      from public.generation_jobs g
     where g.created_at >= v_start
  ),
  -- Net credits spent: generation reserves minus refunds, plus unlocks (2044), per pool.
  spend as (
    select l.created_at, l.pool, -l.delta as used
      from public.credit_ledger l
     where l.created_at >= v_start and l.kind in ('reserve', 'refund', 'unlock')
  ),
  -- A paying user is new on the day of their first purchase ever.
  first_purchases as (
    select l.user_id, min(l.created_at) as first_at
      from public.credit_ledger l
     where l.created_at >= v_start
       and l.kind = 'purchase'
       and not exists (
         select 1 from public.credit_ledger e
          where e.user_id = l.user_id and e.kind = 'purchase' and e.created_at < v_start
       )
     group by l.user_id
  ),
  window_stats as (
    select jsonb_agg(jsonb_build_object(
             'key', w.key,
             'since', w.since,
             'signups', (select count(*) from public.profiles p where p.created_at >= w.since),
             'jobs', (select count(*) from jobs j where j.created_at >= w.since),
             'succeeded', (select count(*) from jobs j where j.created_at >= w.since and j.status = 'succeeded'),
             'failed', (select count(*) from jobs j where j.created_at >= w.since and j.status = 'failed'),
             'free_credits_used', (select coalesce(sum(s.used), 0) from spend s where s.created_at >= w.since and s.pool = 'free'),
             'paid_credits_used', (select coalesce(sum(s.used), 0) from spend s where s.created_at >= w.since and s.pool = 'paid'),
             'new_paying_users', (select count(*) from first_purchases f where f.first_at >= w.since),
             'cost_usd', (select coalesce(sum(j.cost_usd), 0) from jobs j where j.created_at >= w.since),
             'uncosted', (select count(*) from jobs j where j.created_at >= w.since and j.uncosted),
             'legacy', (select coalesce(jsonb_object_agg(r.resolution, r.n), '{}'::jsonb)
                          from (select j.resolution, count(*) as n from jobs j
                                 where j.created_at >= w.since and j.legacy group by j.resolution) r)
           ) order by w.since desc) as value
      from windows w
  ),
  trend as (
    select jsonb_agg(jsonb_build_object(
             'day', to_char(d.day at time zone v_tz, 'YYYY-MM-DD'),
             'jobs', (select count(*) from jobs j where j.created_at >= d.day and j.created_at < d.day + interval '1 day'),
             'succeeded', (select count(*) from jobs j
                            where j.created_at >= d.day and j.created_at < d.day + interval '1 day' and j.status = 'succeeded'),
             'cost_usd', (select coalesce(sum(j.cost_usd), 0) from jobs j
                           where j.created_at >= d.day and j.created_at < d.day + interval '1 day'),
             'legacy', (select coalesce(jsonb_object_agg(r.resolution, r.n), '{}'::jsonb)
                          from (select j.resolution, count(*) as n from jobs j
                                 where j.created_at >= d.day and j.created_at < d.day + interval '1 day' and j.legacy
                                 group by j.resolution) r)
           ) order by d.day) as value
      from generate_series(v_start, v_today, interval '1 day') as d(day)
  ),
  by_model as (
    select jsonb_agg(jsonb_build_object(
             'provider', m.provider, 'model', m.model, 'resolution', m.resolution, 'jobs', m.jobs, 'succeeded', m.succeeded,
             'cost_usd', m.cost_usd, 'uncosted', m.uncosted, 'legacy', m.legacy
           ) order by m.jobs desc, m.provider, m.model, m.resolution) as value
      from (
        select j.provider, j.model, j.resolution, count(*) as jobs, count(*) filter (where j.status = 'succeeded') as succeeded,
               coalesce(sum(j.cost_usd), 0) as cost_usd,
               count(*) filter (where j.uncosted) as uncosted,
               count(*) filter (where j.legacy) as legacy
          from jobs j
         group by j.provider, j.model, j.resolution
      ) m
  )
  select jsonb_build_object(
           'timezone', v_tz,
           'days', p_days,
           'generated_at', now(),
           'windows', (select value from window_stats),
           'trend', coalesce((select value from trend), '[]'::jsonb),
           'by_model', coalesce((select value from by_model), '[]'::jsonb)
         )
    into v_result;
  return v_result;
end;
$$;

alter table public.org_work_archive add column unlocked_at timestamptz;
comment on column public.org_work_archive.unlocked_at is
  'When the org work was unlocked with paid credits (2044, copied from the job as it is archived, 2045): served clean.';

-- The job row still exists when its archive row is written: account deletion archives before it
-- deletes the jobs, and the job-deletion trigger (1971) runs before the row goes.
create function public._org_work_archive_unlocked() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.unlocked_at is null then
    new.unlocked_at := (select j.unlocked_at from public.generation_jobs j where j.id = new.job_id);
  end if;
  return new;
end;
$$;
revoke all on function public._org_work_archive_unlocked() from public, anon, authenticated, service_role;

create trigger org_work_archive_unlocked before insert on public.org_work_archive
  for each row execute function public._org_work_archive_unlocked();

-- An org work archived by an account deletion that stopped half way (its job row still there) and
-- unlocked afterwards: the archive row already exists, so the insert trigger above never sees the
-- unlock. Copy it on the unlock itself, so the archived work is served clean once its maker is gone.
create function public._org_work_archive_follows_unlock() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.org_work_archive a set unlocked_at = new.unlocked_at
   where a.job_id = new.id and a.unlocked_at is null;
  return null;
end;
$$;
revoke all on function public._org_work_archive_follows_unlock() from public, anon, authenticated, service_role;

create trigger org_work_archive_follows_unlock after update of unlocked_at on public.generation_jobs
  for each row when (old.unlocked_at is null and new.unlocked_at is not null)
  execute function public._org_work_archive_follows_unlock();
