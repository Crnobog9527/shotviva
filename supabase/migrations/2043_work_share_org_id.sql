-- The share pages tell a promotion sample from a personal free work (Owner 2026-11-29, ARCHITECTURE
-- §6.2「免费作品保护」): a free work paid with an org's promotion credits (org_id set at insert,
-- 1941) is served as the 1600 px sample, a personal one with the corner mark. read_work_share now
-- also returns each item's org_id; it stays server-side (the image routes), never in the page.
--
-- Expand-only: the 1942 body with one more key in each item; same signature, return type and
-- grants. Code in production ignores the extra key.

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
