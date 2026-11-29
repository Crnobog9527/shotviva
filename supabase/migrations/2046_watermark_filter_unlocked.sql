-- Photos' 「带水印」 filter after 解锁原图 (2044): a free work its owner unlocked is clean, so it is no
-- longer listed or counted as watermarked. own_photos_filtered (2041 body) and own_photo_categories
-- (2039 body) are re-created with only that condition added; signatures, return types and grants
-- are unchanged (create or replace keeps them). Expand-only.

create or replace function public.own_photos_filtered(
  p_user uuid,
  p_category text default null,
  p_watermarked boolean default false,
  p_limit integer default 49,
  p_before_at timestamptz default null,
  p_before_id uuid default null,
  p_from_at timestamptz default null,
  p_from_id uuid default null,
  p_batches uuid[] default null
)
returns setof public.generation_jobs
language sql
stable
set search_path = ''
as $$
  (select j.*
     from public.generation_jobs j
     join public.templates t on t.id = j.template_id
    where p_from_at is null and p_batches is null
      and j.user_id = p_user and j.status = 'succeeded'
      and j.deleted_at is null and j.org_access_ended_at is null
      and j.created_at <= coalesce(p_before_at, 'infinity'::timestamptz)
      and (p_before_at is null or (j.created_at, j.id) < (p_before_at, p_before_id))
      and (not coalesce(p_watermarked, false) or (j.credit_pool = 'free' and j.unlocked_at is null))
      and (p_category is null
           or case when j.parent_job_id is null then t.category_key
                   else public.own_photo_edit_root(p_user, j.template_id, j.parent_job_id) end = p_category)
    order by j.created_at desc, (j.id::text collate "C") desc
    limit least(greatest(coalesce(p_limit, 49), 1), 1000))
  union all
  (select j.*
     from public.generation_jobs j
     join public.templates t on t.id = j.template_id
    where p_from_at is not null and p_batches is null
      and j.user_id = p_user and j.status = 'succeeded'
      and j.deleted_at is null and j.org_access_ended_at is null
      and j.created_at >= p_from_at
      and (j.created_at, j.id) >= (p_from_at, p_from_id)
      and (not coalesce(p_watermarked, false) or (j.credit_pool = 'free' and j.unlocked_at is null))
      and (p_category is null
           or case when j.parent_job_id is null then t.category_key
                   else public.own_photo_edit_root(p_user, j.template_id, j.parent_job_id) end = p_category)
    order by j.created_at asc, (j.id::text collate "C") asc
    limit least(greatest(coalesce(p_limit, 49), 1), 1000))
  union all
  (select j.*
     from public.generation_jobs j
     join public.templates t on t.id = j.template_id
    where p_batches is not null
      and j.user_id = p_user and j.batch_id = any (p_batches) and j.status = 'succeeded'
      and j.deleted_at is null and j.org_access_ended_at is null
      and (not coalesce(p_watermarked, false) or (j.credit_pool = 'free' and j.unlocked_at is null))
      and (p_category is null
           or case when j.parent_job_id is null then t.category_key
                   else public.own_photo_edit_root(p_user, j.template_id, j.parent_job_id) end = p_category)
    order by j.created_at desc, j.id desc
    limit least(greatest(coalesce(p_limit, 49), 1), 1000));
$$;

create or replace function public.own_photo_categories(p_user uuid)
returns table (category_key text, name_en text, name_zh text, sort_order integer, is_system boolean,
               works integer, watermarked integer)
language sql
stable
set search_path = ''
as $$
  select c.key, c.name_en, c.name_zh, c.sort_order, c.is_system,
         count(*)::integer, (count(*) filter (where r.credit_pool = 'free' and r.unlocked_at is null))::integer
    from (
      select j.credit_pool, j.unlocked_at,
             case when j.parent_job_id is null then t.category_key
                  else public.own_photo_edit_root(p_user, j.template_id, j.parent_job_id) end as category_key
        from public.generation_jobs j
        join public.templates t on t.id = j.template_id
       where j.user_id = p_user and j.status = 'succeeded'
         and j.deleted_at is null and j.org_access_ended_at is null
    ) r
    join public.template_categories c on c.key = r.category_key
   group by c.key, c.name_en, c.name_zh, c.sort_order, c.is_system
   order by c.sort_order, c.key;
$$;
