-- One chargeback.filed / chargeback.updated event (ARCHITECTURE §6.3 「Waffo 拒付」), in one
-- transaction. p_outcome is the caller's reading of Waffo's status: open, won (Won, Withdrawn,
-- Settled) or lost (Lost, Accepted, Expired). Opening and closing are Stripe's functions, so the
-- credits, the ban and the commissions follow the same rules.
--   - Deliveries repeat and arrive in any order: an event older than the last one applied (or that
--     one again) answers stale and changes nothing. An update whose filing never came opens the case.
--   - The second cycle is a case of its own on the same payment. It takes over from the first, which
--     is closed as warning_closed: close_payment_dispute then moves the credits it holds to the open
--     case, and the second cycle alone decides.
--   - A lost case Waffo reopens is opened again in place (nothing had been given back). A won case
--     that turns is only reported (reversed): its credits went back to the buyer, the Owner decides.
create function public.record_waffo_chargeback(
  p_case_id text, p_payment_ref text, p_cycle text, p_status text, p_outcome text, p_event_at timestamptz,
  p_amount integer, p_currency text, p_reason text, p_due_by timestamptz
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.payment_disputes;
  v_payment public.payments;
  v_other public.payment_disputes;
  v_opened jsonb;
  v_closed jsonb;
  v_created boolean := false;
  v_reversed boolean := false;
  v_superseded boolean := false;
  v_second_cycle boolean := false;
  v_known boolean;
  v_facts jsonb;
begin
  if p_case_id is null or p_case_id !~ '^CHB_' or p_payment_ref is null or p_payment_ref !~ '^PAY_'
     or p_status is null or p_event_at is null or p_reason is null
     or p_outcome is null or p_outcome not in ('open', 'won', 'lost') or p_amount < 0 then
    raise exception 'INVALID_INPUT' using detail = 'case, payment, status, outcome, event time and reason are required';
  end if;

  -- Events of one payment's cases run one at a time. Only this function takes this lock, first.
  perform pg_advisory_xact_lock(hashtextextended('waffo_chargeback:' || p_payment_ref, 2082));

  select * into v_payment from public.payments where waffo_payment_id = p_payment_ref;
  select * into v_row from public.payment_disputes where stripe_dispute_id = p_case_id;
  v_known := found;
  if v_known and v_row.stripe_charge_id <> p_payment_ref then
    raise exception 'INVALID_INPUT' using detail = 'the case belongs to another payment';
  end if;
  v_facts := jsonb_build_object('user_id', v_payment.user_id, 'payment_id', v_payment.id, 'product_id', v_payment.product_id,
    'waffo_order_id', v_payment.waffo_order_id);

  if v_known and (p_event_at < v_row.waffo_event_at or (p_event_at = v_row.waffo_event_at and p_status = v_row.waffo_status)) then
    return v_facts || jsonb_build_object('stale', true, 'created', false, 'closed', false, 'superseded', false, 'reversed', false, 'second_cycle', false,
      'amount', v_row.amount, 'currency', v_row.currency);
  end if;

  -- Waffo may move the same case into its second cycle instead of filing another one.
  v_second_cycle := p_cycle = 'SECOND_CYCLE' and v_row.waffo_cycle is distinct from 'SECOND_CYCLE';
  if not v_known then
    v_opened := public.open_payment_dispute(p_case_id, p_payment_ref,
      coalesce(p_amount, v_payment.amount_total, 0), coalesce(p_currency, v_payment.currency, 'usd'), p_reason, p_due_by, false);
    v_created := true;
  end if;

  update public.payment_disputes
     set waffo_status = p_status,
         waffo_cycle = coalesce(p_cycle, waffo_cycle),
         waffo_event_at = p_event_at,
         -- A new deadline is a new thing to answer: it is reminded about again.
         reminded_at = case when p_due_by is distinct from due_by and p_due_by is not null then null else reminded_at end,
         due_by = coalesce(p_due_by, due_by)
   where stripe_dispute_id = p_case_id
  returning * into v_row;

  if v_row.waffo_cycle = 'SECOND_CYCLE' then
    for v_other in select * from public.payment_disputes
      where stripe_charge_id = p_payment_ref and stripe_dispute_id <> p_case_id
        and waffo_cycle is distinct from 'SECOND_CYCLE' and coalesce(closed_status, 'open') not in ('won', 'warning_closed')
      order by created_at, stripe_dispute_id
    loop
      update public.payment_disputes set closed_at = null, closed_status = null
       where stripe_dispute_id = v_other.stripe_dispute_id and closed_at is not null;
      perform public.close_payment_dispute(v_other.stripe_dispute_id, 'warning_closed');
    end loop;
  elsif exists (select 1 from public.payment_disputes
      where stripe_charge_id = p_payment_ref and stripe_dispute_id <> p_case_id and waffo_cycle = 'SECOND_CYCLE') then
    v_superseded := true;
    if v_row.closed_at is null then
      perform public.close_payment_dispute(p_case_id, 'warning_closed');
    end if;
  end if;

  if not v_superseded then
    if v_row.closed_status in ('won', 'warning_closed') then
      v_reversed := p_outcome <> 'won';
    else
      if v_row.closed_status is not null and p_outcome <> 'lost' then
        update public.payment_disputes set closed_at = null, closed_status = null where stripe_dispute_id = p_case_id;
      end if;
      if p_outcome <> 'open' then
        v_closed := public.close_payment_dispute(p_case_id, p_outcome);
      end if;
    end if;
  end if;

  return v_facts || jsonb_build_object(
    'stale', false,
    'created', v_created,
    -- Closed by this event (a repeated final status is not a second close).
    'closed', coalesce((v_closed ->> 'first_close')::boolean, false),
    'superseded', v_superseded,
    'reversed', v_reversed,
    'second_cycle', coalesce(v_second_cycle, false),
    'auto_banned', coalesce((v_opened ->> 'auto_banned')::boolean, false),
    -- What the payment has given up once this case opened, before any close gave it back.
    'credits_clawed_back', (v_opened ->> 'credits_clawed_back')::integer,
    'clawback_shortfall', (v_opened ->> 'clawback_shortfall')::integer,
    'credits_restored', coalesce((v_closed ->> 'credits_restored')::integer, 0),
    'amount', v_row.amount,
    'currency', v_row.currency
  );
end;
$$;
revoke all on function public.record_waffo_chargeback(text, text, text, text, text, timestamptz, integer, text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.record_waffo_chargeback(text, text, text, text, text, timestamptz, integer, text, text, timestamptz)
  to service_role;
