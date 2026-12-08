-- 联系邮箱 (ARCHITECTURE §6.3, Owner 2026-12-08): the email a buyer typed on Waffo's checkout
-- page. Most mainland accounts sign in by phone and have no email at all. It is NOT a login
-- identifier and never reaches auth.users.email: nobody verified it. It is used to show the admin,
-- to contact a buyer about an order and to pre-fill the buyer's next Waffo checkout; never for
-- marketing. One row per account, the latest one, gone with the account.
-- Expand-only: a new table and a new function.

create table public.buyer_contact_emails (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  email text not null check (length(email) <= 254 and email ~ '^[^@[:space:][:cntrl:]]+@[^@[:space:][:cntrl:]]+\.[^@[:space:][:cntrl:]]+$'),
  source text not null check (source in ('waffo_checkout')),
  order_id text not null check (order_id ~ '^[A-Za-z0-9_.:-]{1,160}$'),
  -- when the payment that carried it was made, so a late redelivery never overwrites a newer one.
  captured_at timestamptz not null
);

comment on table public.buyer_contact_emails is
  'Unverified contact email typed on the payment page. Never a login identifier, never for marketing. Private.';

alter table public.buyer_contact_emails enable row level security;
revoke all on table public.buyer_contact_emails from public, anon, authenticated, service_role;
-- The admin screens and the checkout pre-fill read it; only record_buyer_contact_email writes it.
grant select on table public.buyer_contact_emails to service_role;

-- Keeps the newest payment's email. p_renewal: an automatic subscription charge repeats the email
-- of the order's first checkout, so it only fills an empty row and never replaces a newer one.
-- An unknown account writes nothing. Returns whether a row was written.
create function public.record_buyer_contact_email(
  p_user_id uuid, p_email text, p_order_id text, p_captured_at timestamptz, p_renewal boolean default false
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  insert into public.buyer_contact_emails as c (user_id, email, source, order_id, captured_at)
  select p.id, p_email, 'waffo_checkout', p_order_id, least(coalesce(p_captured_at, now()), now())
    from public.profiles p
   where p.id = p_user_id
  on conflict (user_id) do update
    set email = excluded.email, source = excluded.source, order_id = excluded.order_id, captured_at = excluded.captured_at
    where not p_renewal and excluded.captured_at > c.captured_at;
  return found;
end;
$$;
revoke all on function public.record_buyer_contact_email(uuid, text, text, timestamptz, boolean) from public, anon, authenticated, service_role;
grant execute on function public.record_buyer_contact_email(uuid, text, text, timestamptz, boolean) to service_role;
