-- 2074: campaign codes discount Waffo checkouts too (Owner 2026-12-20, option A; ARCHITECTURE §6.4).
--
-- The Waffo session carries our own Waffo coupon (`couponId`, found or created by the app per code
-- and billing rule) and the code's attribution in its metadata; the database keeps deciding who
-- may use which code, with the same per-attempt reservation as Stripe. Waffo drops the fraction
-- of a cent from a percentage discount (measured in its test mode), Stripe rounds it half up, so
-- the discounted net is checked with each channel's own rounding.
--
-- Expand-only: three functions replaced with the same signatures.
--  * checkout_discount also returns the code's duration and months (the Waffo coupon depends on
--    them); callers read named keys, so the extra keys change nothing for them.
--  * admin.catalog_buyer_terms checks a Waffo attempt's discount only when the attempt names a
--    percent. Code live before the deploy never sends one on Waffo and keeps paying the member or
--    list price exactly as before.
--  * apply_payment_code_effects accepts a code on a Waffo payment. Code live before the deploy
--    never passes one.

create or replace function public.checkout_discount(p_user uuid, p_product_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz := clock_timestamp();
begin
  -- 2032 (Owner 2026-11-28): an active org member, the primary admin included, uses no discount
  -- code while a member, not even one redeemed before joining.
  if public._in_active_org(p_user) then return null; end if;
  return (
    select jsonb_build_object('code_id', c.id, 'code', c.code, 'stripe_coupon_id', c.stripe_coupon_id,
                              'percent', c.discount_percent, 'redemption_id', r.id,
                              'duration', c.discount_duration, 'months', c.discount_months)
      from public.code_redemptions r
      join public.codes c on c.id = r.code_id
     where r.user_id = p_user and r.status = 'ok'
       and r.discount_used_payment_id is null and r.discount_void_at is null
       and (r.discount_expires_at is null or r.discount_expires_at > v_now)
       and c.active and (c.starts_at is null or c.starts_at <= v_now)
       and (c.expires_at is null or c.expires_at > v_now)
       and c.stripe_coupon_id is not null and p_product_id = any(c.discount_products)
  );
end;
$$;

create or replace function admin.catalog_buyer_terms(p_user uuid, p_product text, p_list integer, p_token uuid, p_channel text,
  p_unit integer, p_net integer, p_percent integer, p_params jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  tier text;
  member_cents integer := p_list;
  coupon_cents integer;
  discount jsonb;
  product_tier text;
  pay_pct smallint[];
  plan_rank integer := admin.catalog_membership_rank(p_product);
  tiers text[] := array['starter','pro','max'];
begin
  perform 1 from public.profiles where id=p_user and banned_at is null for share;
  if not found then raise exception 'USER_BANNED'; end if;
  tier := public.current_tier(p_user);
  select c.tier,v.pack_member_pay_pct into strict product_tier,pay_pct from admin.catalog_products c
    join admin.catalog_product_versions v on (v.product_id,v.revision)=(c.product_id,c.published_revision)
    where c.product_id=p_product;
  if plan_rank>0 and (array_position(tiers,tier)>array_position(tiers,product_tier)
      or exists(select from public.subscriptions where user_id=p_user and status in ('active','trialing','past_due','unpaid','paused')
        and admin.catalog_membership_rank(product_id)>=plan_rank)) then raise exception 'DOWNGRADE_NOT_ALLOWED'; end if;
  if p_product in ('pack_m','pack_l') and array_position(tiers,tier) is not null then
    member_cents := ((p_list::bigint * pay_pct[array_position(tiers,tier)] +50)/100)::integer;
  end if;
  -- 2074: a Waffo attempt that names a percent is held to the code like a Stripe one.
  if p_channel='stripe' or (p_channel='waffo' and p_percent is not null) then
    discount := public.checkout_discount(p_user,p_product);
  end if;
  coupon_cents := p_list-((p_list::bigint*(discount->>'percent')::int
    + case when p_channel='waffo' then 0 else 50 end)/100)::integer;
  if discount is not null and (plan_rank>0 or coupon_cents<member_cents) then
    if (p_list,coupon_cents,(discount->>'percent')::int,discount->>'code_id') is distinct from
       (p_unit,p_net,p_percent,p_params#>>'{metadata,code_id}')
       or (p_channel='stripe' and discount->>'stripe_coupon_id' is distinct from p_params#>>'{discounts,0,coupon}')
       or (p_channel='waffo' and (coalesce(p_params->>'couponId','') !~ '^CPN_[A-Za-z0-9]+$'
         or p_params ? 'allowPromotionCodes' or p_params#>>'{metadata,quoted_net_cents}' is distinct from p_net::text))
       or not exists(
         select from public.code_redemptions where id=(discount->>'redemption_id')::uuid and checkout_token=p_token
           and checkout_prepared and checkout_expires_at>now()) then raise exception 'CODE_CHECKOUT_OFFER_CHANGED'; end if;
  elsif p_percent is not null or (p_unit,p_net) is distinct from (member_cents,member_cents)
     or (p_channel='waffo' and p_params ? 'couponId') then
    raise exception 'CODE_CHECKOUT_OFFER_CHANGED';
  end if;
end $$;

create or replace function public.apply_payment_code_effects(p_user uuid, p_payment_id bigint, p_code_id uuid,
  p_amount_discount integer, p_inviter_credits integer, p_inviter_cap integer, p_reward_window_days integer)
returns jsonb language plpgsql security definer set search_path = '' as $$

declare
  v_payment record;
  v_invite record;
  v_discount record;
  v_conflict boolean := false;
  v_rewarded boolean := false;
  v_reward_time timestamptz;
  reward_credits integer;
begin
  if p_amount_discount is null or p_amount_discount < 0 or (p_code_id is null and p_amount_discount <> 0)
     or p_inviter_cap is null or p_inviter_cap <= 0
     or p_reward_window_days is null or p_reward_window_days <= 0 then
    raise exception 'INVALID_INPUT';
  end if;

  -- T71 takes the payment lock before any balance locks. Keep that order for refund races.
  select product_id, channel, stripe_session_id, code_id, amount_discount, code_effects_applied_at,
         code_discount_conflict into v_payment
    from public.payments where id = p_payment_id and user_id = p_user for no key update;
  if not found then raise exception 'PAYMENT_NOT_FOUND'; end if;
  if v_payment.code_effects_applied_at is not null then
    if v_payment.code_id is distinct from p_code_id or v_payment.amount_discount <> p_amount_discount then
      raise exception 'IDEMPOTENCY_CONFLICT';
    end if;
    return jsonb_build_object('applied', false, 'rewarded', false, 'conflict', v_payment.code_discount_conflict);
  end if;
  -- 2074: a Waffo payment may carry a code too (its session's metadata, read by the webhook).
  if v_payment.channel = 'stripe' and v_payment.stripe_session_id is null then
    raise exception 'INVALID_INPUT';
  end if;

  -- A user cannot acquire a new invitation after payment. Lock both profiles in canonical
  -- order for reciprocal invites and serialize all rewards for a given inviter.
  select id, inviter_user_id, inviter_rewarded_at, org_invite into v_invite from public.code_redemptions
    where user_id = p_user and kind = 'invite' and status = 'ok';
  perform 1 from public.profiles where id in (p_user, v_invite.inviter_user_id)
    order by id for no key update;

  if p_code_id is not null then
    select r.id, r.discount_used_payment_id into v_discount from public.code_redemptions r
      join public.codes c on c.id = r.code_id
     where r.code_id = p_code_id and r.user_id = p_user and r.status = 'ok'
       and v_payment.product_id = any(c.discount_products);
    if not found then raise exception 'PAYMENT_CODE_MISMATCH'; end if;
    v_conflict := v_discount.discount_used_payment_id is not null and v_discount.discount_used_payment_id <> p_payment_id;
    if not v_conflict then
      update public.code_redemptions set discount_used_payment_id = p_payment_id,
             checkout_token = null, checkout_expires_at = null, checkout_prepared = false where id = v_discount.id;
    end if;
  end if;

  v_reward_time := clock_timestamp();
  if v_invite.inviter_user_id is not null then
    select (value->>'inviterCredits')::integer into strict reward_credits from public.system_settings where key = 'code_invite_rewards';
  end if;
  if reward_credits > 0 and v_invite.inviter_rewarded_at is null
     -- 2032: no personal inviter reward for an org staff member's code: the org earns through
     -- commissions. Marked at redemption since 2032; an earlier one is known by its org_l1
     -- binding to that staff member.
     and not coalesce(v_invite.org_invite, false)
     and not public._in_active_org(v_invite.inviter_user_id)
     and not exists (select 1 from public.profiles c where c.id = p_user
                      and c.referred_source = 'org_l1' and c.referred_member = v_invite.inviter_user_id)
     and not exists (select 1 from public.payments where user_id = p_user and id < p_payment_id)
     and exists (select 1 from public.profiles where id = v_invite.inviter_user_id and banned_at is null)
     -- Rewards survive the invitee deleting their profile and redemption.
     and (select count(*) from public.credit_ledger where user_id = v_invite.inviter_user_id
           and kind = 'invite_reward' and created_at > v_reward_time - make_interval(days => p_reward_window_days)) < p_inviter_cap then
    -- The reward has no membership product/days and never changes current_tier.
    v_rewarded := (public._apply_credit_change(v_invite.inviter_user_id, 'paid', 'invite_reward',
                    reward_credits, '邀请首付奖励', 'invite:' || v_invite.id)).applied;
    update public.code_redemptions set inviter_rewarded_at = v_reward_time, inviter_reward_payment_id = p_payment_id
      where id = v_invite.id;
  end if;
  update public.payments set code_id = p_code_id, amount_discount = p_amount_discount,
         code_discount_conflict = v_conflict, code_effects_applied_at = clock_timestamp()
    where id = p_payment_id;
  return jsonb_build_object('applied', true, 'rewarded', v_rewarded, 'conflict', v_conflict)
    || case when v_rewarded then jsonb_build_object('reward_credits', reward_credits, 'inviter_id', v_invite.inviter_user_id) else '{}'::jsonb end;
end;
$$;
