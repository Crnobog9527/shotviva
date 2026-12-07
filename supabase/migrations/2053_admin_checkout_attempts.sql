-- 「发起支付未完成」 (ARCHITECTURE §10, Owner 2026-12-07): every checkout a person opened, newest first,
-- so the admin sees who started paying and stopped. Read-only, service_role only (the page calls it
-- after requireAdmin); the attempts table itself keeps RLS on with no policy. Expand-only: a new
-- function.
--
-- Status: paid once settlement stamped settled_at; open while the provider session can still be
-- paid (expires_at in the future); expired otherwise, i.e. the buyer left without paying.
-- later_paid: the person has a payment at or after this attempt (another attempt, another channel),
-- so an expired row is not a lost buyer. p_unfinished keeps only rows not yet paid.
-- Locale and the WeChat in-app browser flag are read from the provider metadata saved with the
-- attempt (checkout.ts); card data never reaches this table, only the hosted page's session id.
-- Admin accounts are left out, as in admin_growth_stats.
-- Indexes: catalog_attempt_created (2052) for the page; profiles by primary key;
-- payments_user_id_created_at_idx and generation_jobs_user_id_created_at_idx per row.
create function public.admin_checkout_attempts(
  p_unfinished boolean default true,
  p_before timestamptz default null,
  p_before_token uuid default null,
  p_limit integer default 30
) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'token', a.token,
      'created_at', a.created_at,
      'user_id', a.user_id,
      'signed_up_at', a.signed_up_at,
      'product_id', a.product_id,
      'unit_cents', a.unit_cents,
      'net_cents', a.net_cents,
      'channel', a.channel,
      'method', a.method,
      'form', a.form,
      'locale', a.params #>> '{metadata,locale}',
      'in_wechat', coalesce(a.params #>> '{metadata,in_wechat}' = 'true', false),
      'session_id', a.session_id,
      'expires_at', a.expires_at,
      'settled_at', a.settled_at,
      'status', case when a.settled_at is not null then 'paid' when a.expires_at > now() then 'open' else 'expired' end,
      'later_paid', exists (select from public.payments pm where pm.user_id = a.user_id and pm.created_at >= a.created_at),
      'images', (select count(*) from public.generation_jobs g where g.user_id = a.user_id and g.status = 'succeeded')
    ) order by a.created_at desc, a.token desc), '[]'::jsonb)
    from (
      select x.*, xp.created_at as signed_up_at from admin.catalog_checkout_attempts x
        join public.profiles xp on xp.id = x.user_id and xp.role <> 'admin'
       where (not p_unfinished or x.settled_at is null)
         and (p_before is null or (x.created_at, x.token) < (p_before, p_before_token))
       order by x.created_at desc, x.token desc
       limit least(greatest(coalesce(p_limit, 30), 1), 100)
    ) a
$$;

revoke execute on function public.admin_checkout_attempts(boolean, timestamptz, uuid, integer) from public, anon, authenticated;
grant execute on function public.admin_checkout_attempts(boolean, timestamptz, uuid, integer) to service_role;
