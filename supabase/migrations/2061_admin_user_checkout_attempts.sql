-- One person's checkouts for the user dialog's 「付款与订阅」 tab and the 概览 payment summary
-- (Owner 2026-12-08). Read-only, service_role only (the dialog's server action reads it after
-- requireAdmin); the attempts table keeps RLS on with no policy. Expand-only: a new function,
-- admin_checkout_attempts (2053) is unchanged.
--
-- Each row has the same keys and the same status rules as admin_checkout_attempts, so the dialog
-- and 「发起支付未完成」 read alike (tests/db/admin-checkout-attempts.test.ts compares the two).
-- Unlike the list, an admin account's own attempts are shown: the dialog is about that one person.
-- Summary: payments = every payments row of the person (paid, refunded or disputed: each was a
-- successful payment); unfinished = attempts never settled (open or expired); last_at = the newest
-- attempt. Indexes: catalog_attempt_user for the attempts; profiles by primary key;
-- payments_user_id_created_at_idx and generation_jobs_user_id_created_at_idx.
create function public.admin_user_checkout_attempts(
  p_user uuid,
  p_limit integer default 20
) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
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
        ) order by a.created_at desc, a.token desc)
        from (
          select x.*, xp.created_at as signed_up_at from admin.catalog_checkout_attempts x
            join public.profiles xp on xp.id = x.user_id
           where x.user_id = p_user
           order by x.created_at desc, x.token desc
           limit least(greatest(coalesce(p_limit, 20), 1), 100)
        ) a
    ), '[]'::jsonb),
    'payments', (select count(*) from public.payments pm where pm.user_id = p_user),
    'unfinished', (select count(*) from admin.catalog_checkout_attempts x where x.user_id = p_user and x.settled_at is null),
    'last_at', (select max(x.created_at) from admin.catalog_checkout_attempts x where x.user_id = p_user)
  )
$$;

revoke execute on function public.admin_user_checkout_attempts(uuid, integer) from public, anon, authenticated;
grant execute on function public.admin_user_checkout_attempts(uuid, integer) to service_role;
