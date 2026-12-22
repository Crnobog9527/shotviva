-- Waffo chargebacks (ARCHITECTURE §6.3 「Waffo 拒付」) share payment_disputes with Stripe's, so the
-- clawback, the ban, commission holds, the attention list and the admin page treat both alike. The
-- two id columns keep their Stripe names: for Waffo they hold the case (CHB_…) and the payment
-- (PAY_…). Both checks only widen, and code that knows only Stripe never writes the new columns.
alter table public.payment_disputes
  drop constraint payment_disputes_stripe_dispute_id_check,
  add constraint payment_disputes_stripe_dispute_id_check check (stripe_dispute_id ~ '^(dp|du|CHB)_');

alter table public.payment_disputes
  drop constraint payment_disputes_stripe_charge_id_check,
  add constraint payment_disputes_stripe_charge_id_check check (stripe_charge_id ~ '^(ch|py|PAY)_');

-- Waffo's own status and cycle (open strings, passed through from the provider) and the time of
-- the last event applied: its deliveries are not ordered, so an older one must not win.
alter table public.payment_disputes
  add column waffo_status text check (length(waffo_status) between 1 and 64),
  add column waffo_cycle text check (length(waffo_cycle) between 1 and 64),
  add column waffo_event_at timestamptz;
