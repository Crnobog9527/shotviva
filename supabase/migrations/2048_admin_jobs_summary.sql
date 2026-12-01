-- 出图记录's summary of the filtered set (ARCHITECTURE §10「出图记录」, Owner 2026-12-01): how many
-- jobs, credits charged, recorded cost, failures and compensations, for exactly the filters the
-- list applies (core/admin/jobs/repository.ts), so the admin sees the size of what they are about to
-- act on. Read-only, service_role only (costs never reach a client role).
-- Expand-only: a new function.
-- Same predicates as the list: template and failure code are case-insensitive substrings (typed %
-- and _ match themselves), the model is the part after '<source>/', dates are [from, to), a
-- reference number is a range on the primary key, users are the ids the user search resolved.
create function public.admin_jobs_summary(
  p_users uuid[] default null,
  p_status text default null,
  p_template text default null,
  p_source text default null,
  p_model text default null,
  p_pool text default null,
  p_comp text default null,
  p_error text default null,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_id_from uuid default null,
  p_id_to uuid default null
) returns jsonb language sql stable security definer set search_path = '' as $$
  with picked as (
    select g.status, g.credits_cost, g.cost_usd, c.job_id is not null as compensated, coalesce(c.credits, 0) as comp_credits
      from public.generation_jobs g
      left join public.job_compensations c on c.job_id = g.id
     where (p_users is null or g.user_id = any (p_users))
       and (p_status is null or g.status = p_status)
       and (p_template is null or g.template_id ilike '%' || replace(replace(replace(p_template, '\', '\\'), '%', '\%'), '_', '\_') || '%')
       and (p_source is null or g.source = p_source)
       and (p_model is null or g.provider like '%/' || p_model)
       and (p_pool is null or g.credit_pool = p_pool)
       and (p_comp is null or (p_comp = 'yes') = (c.job_id is not null))
       and (p_error is null or g.error_code ilike '%' || replace(replace(replace(p_error, '\', '\\'), '%', '\%'), '_', '\_') || '%')
       and (p_from is null or g.created_at >= p_from)
       and (p_to is null or g.created_at < p_to)
       and (p_id_from is null or g.id >= p_id_from)
       and (p_id_to is null or g.id <= p_id_to)
  )
  select jsonb_build_object(
    'jobs', count(*),
    -- Credits actually kept: failed jobs were refunded, so only succeeded and running count.
    'credits', coalesce(sum(credits_cost) filter (where status <> 'failed'), 0),
    'cost_usd', coalesce(sum(cost_usd), 0),
    'failed', count(*) filter (where status = 'failed'),
    'compensated', count(*) filter (where compensated),
    'compensated_credits', coalesce(sum(comp_credits), 0)
  ) from picked
$$;

revoke all on function public.admin_jobs_summary(uuid[], text, text, text, text, text, text, text, timestamptz, timestamptz, uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_jobs_summary(uuid[], text, text, text, text, text, text, text, timestamptz, timestamptz, uuid, uuid) to service_role;
