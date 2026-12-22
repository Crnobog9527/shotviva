-- The dispute functions find a Waffo payment too (ARCHITECTURE §6.3 「Waffo 拒付」): a reference that
-- starts with PAY_ is payments.waffo_payment_id, anything else a Stripe charge as before. Bodies are
-- otherwise unchanged. We answer Waffo's cases ourselves (its Dashboard), so responder is shotviva.
create or replace function public.open_payment_dispute(p_dispute_id text, p_charge_id text, p_amount integer, p_currency text, p_reason text, p_due_by timestamp with time zone, p_managed_default boolean) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    as $$
declare
  v_row public.payment_disputes;
  v_payment public.payments;
  v_managed boolean;
  v_profile public.profiles;
  v_claw jsonb;
begin
  if p_dispute_id is null or p_charge_id is null or p_amount is null or p_currency is null
     or p_reason is null or p_managed_default is null then
    raise exception 'INVALID_INPUT' using detail = 'dispute id, charge id, amount, currency, reason and the default are required';
  end if;

  select * into v_row from public.payment_disputes where stripe_dispute_id = p_dispute_id;
  if found then
    return public._payment_dispute_answer(v_row, false);
  end if;

  -- Locked first: every T71 path locks the payment before the profile (and before other
  -- disputes of it), so a refund and a dispute arriving together cannot deadlock.
  if p_charge_id like 'PAY\_%' then
    select * into v_payment from public.payments where waffo_payment_id = p_charge_id for update;
  else
    select * into v_payment from public.payments where stripe_charge_id = p_charge_id for update;
  end if;
  -- 2033: credits that went to an org pool are clawed back from it; its row before the profile.
  if v_payment.id is not null then
    perform 1 from public.orgs where id = public._payment_credits_org(v_payment) for no key update;
  end if;
  v_managed := case
    when p_charge_id like 'PAY\_%' then false
    when v_payment.id is null then p_managed_default
    when v_payment.method = 'cn_card' then false
    when v_payment.method = 'card' then coalesce(
      v_payment.managed_payments,
      (select p.managed_payments from public.payments p
        where p.user_id = v_payment.user_id and p.product_id = v_payment.product_id
          and p.channel = 'stripe' and p.stripe_session_id is not null
          and p.created_at <= v_payment.created_at
        order by p.created_at desc limit 1),
      p_managed_default)
    else p_managed_default
  end;

  insert into public.payment_disputes
    (stripe_dispute_id, stripe_charge_id, payment_id, user_id, amount, currency, reason, responder, due_by)
  values
    (p_dispute_id, p_charge_id, v_payment.id, v_payment.user_id, p_amount, lower(p_currency), p_reason,
     case when v_managed then 'stripe' else 'shotviva' end, p_due_by)
  on conflict (stripe_dispute_id) do nothing
  returning * into v_row;
  if not found then
    -- A concurrent delivery inserted it first; that one bans and claws back.
    select * into v_row from public.payment_disputes where stripe_dispute_id = p_dispute_id;
    return public._payment_dispute_answer(v_row, false);
  end if;

  if v_row.user_id is not null then
    select * into v_profile from public.profiles where id = v_row.user_id for update;
    if found and v_profile.role <> 'admin' and v_profile.banned_at is null then
      perform public.admin_ban_user(v_row.user_id, '拒付');
      update public.payment_disputes set auto_banned_at = now()
       where stripe_dispute_id = p_dispute_id
      returning * into v_row;
    end if;
  end if;

  if v_row.payment_id is not null then
    -- record_payment_issue marks it first; set here too so the clawback asks for everything.
    update public.payments set status = 'disputed' where id = v_row.payment_id and status <> 'disputed';
    v_claw := public.clawback_payment_credits(v_row.payment_id, 'dispute:' || p_dispute_id, '拒付扣回 ' || p_dispute_id);
    update public.payment_disputes
       set credits_clawed_back = (v_claw ->> 'taken')::integer,
           clawback_shortfall = (v_claw ->> 'written_off')::integer
     where stripe_dispute_id = p_dispute_id
    returning * into v_row;
  end if;

  return public._payment_dispute_answer(v_row, true);
end;
$$;

create or replace function public._match_dispute_before_insert() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.stripe_charge_id, 914));
  if new.stripe_charge_id like 'PAY\_%' then
    select p.id, p.user_id into new.payment_id, new.user_id from public.payments p
     where p.waffo_payment_id = new.stripe_charge_id for update;
  else
    select p.id, p.user_id into new.payment_id, new.user_id from public.payments p
     where p.stripe_charge_id = new.stripe_charge_id for update;
  end if;
  return new;
end;
$$;

-- A chargeback on a payment whose grant had failed: settling it later pairs the two, as for Stripe.
create or replace function public._link_early_payment_disputes() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO ''
    as $$
declare
  d public.payment_disputes;
  claw jsonb;
  v_ref text := coalesce(new.stripe_charge_id, new.waffo_payment_id);
  closed_rows public.payment_disputes[] := '{}';
begin
  perform pg_advisory_xact_lock(hashtextextended(v_ref, 914));
  for d in select * from public.payment_disputes
            where stripe_charge_id = v_ref and payment_id is null
            order by created_at, stripe_dispute_id for update
  loop
    -- Replay the open and (if present) close within this subtransaction. T71
    -- applies closing effects only on the first transition from an open row.
    update public.payment_disputes set payment_id = new.id, user_id = new.user_id,
                                      closed_at = null, closed_status = null
     where stripe_dispute_id = d.stripe_dispute_id;
    update public.payments set status = 'disputed' where id = new.id and status <> 'disputed';
    claw := public.clawback_payment_credits(new.id, 'dispute:' || d.stripe_dispute_id, '拒付扣回 ' || d.stripe_dispute_id);
    update public.payment_disputes set credits_clawed_back = (claw ->> 'taken')::integer,
                                      clawback_shortfall = (claw ->> 'written_off')::integer
     where stripe_dispute_id = d.stripe_dispute_id;
    if d.closed_at is not null then
      closed_rows := array_append(closed_rows, d);
    end if;
  end loop;
  -- An unrelated charge or a payment with no early dispute resolves nothing.
  if not found then return null; end if;
  -- Attach every case before closing any: T71 transfers the held share to a
  -- sibling open case and restores it only when the last eligible case closes.
  for d in select * from unnest(closed_rows) order by closed_at, stripe_dispute_id loop
    perform public.close_payment_dispute(d.stripe_dispute_id, d.closed_status);
    update public.payment_disputes set closed_at = d.closed_at where stripe_dispute_id = d.stripe_dispute_id;
  end loop;
  update public.payment_dispute_link_errors set resolved_at = now()
   where payment_id = new.id and resolved_at is null;
  return null;
exception when others or query_canceled or assert_failure then
  -- The subtransaction rolls back the link, debit and related commission changes together.
  begin
    insert into public.payment_dispute_link_errors(payment_id, error_code) values (new.id, sqlstate)
      on conflict (payment_id) do update set error_code = excluded.error_code, occurred_at = now(), resolved_at = null;
  exception when others or query_canceled or assert_failure then
    return null;
  end;
  return null;
end;
$$;

create trigger link_disputes_waffo_payment_insert after insert on public.payments
  for each row when (new.waffo_payment_id is not null and new.stripe_charge_id is null)
  execute function public._link_early_payment_disputes();
