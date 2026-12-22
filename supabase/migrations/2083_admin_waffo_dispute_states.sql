-- Waffo's status for the cases on one page of /admin/disputes (primary key lookups). Stripe's live
-- status comes from Stripe; Waffo's is the last event's, kept on the row.
create function public.admin_waffo_dispute_states(p_ids text[])
returns table (id text, status text, cycle text, closed_status text, due_by timestamptz)
language sql stable security definer set search_path = '' as $$
  select d.stripe_dispute_id, d.waffo_status, d.waffo_cycle, d.closed_status, d.due_by
    from public.payment_disputes d
   where d.stripe_dispute_id = any (p_ids[1:100]) and d.waffo_status is not null;
$$;
revoke all on function public.admin_waffo_dispute_states(text[]) from public, anon, authenticated;
grant execute on function public.admin_waffo_dispute_states(text[]) to service_role;
