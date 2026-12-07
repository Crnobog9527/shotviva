-- 「发起支付未完成」 (Owner 2026-12-07): when each checkout attempt was opened. Every v2 checkout,
-- Stripe and Waffo, already writes one admin.catalog_checkout_attempts row before the buyer is sent
-- to the provider (lock_catalog_checkout), and settlement stamps settled_at; only the start time was
-- missing. Expand-only: a nullable column with a default, so the deployed lock_catalog_checkout (which
-- never names it) fills it on insert.
alter table admin.catalog_checkout_attempts add column created_at timestamptz;

-- Rows from before this column: the start is the expiry minus the session's life, which the code
-- set at lock time: Waffo 30 minutes (lock_catalog_checkout), a discounted Stripe session 1805
-- seconds (checkout-discount.ts), any other Stripe session 24 hours (catalog-checkout.ts).
update admin.catalog_checkout_attempts set created_at = expires_at - case
    when channel = 'waffo' then interval '30 minutes'
    when params #>> '{metadata,code_id}' is not null then interval '1805 seconds'
    else interval '24 hours' end;

alter table admin.catalog_checkout_attempts alter column created_at set default now();
alter table admin.catalog_checkout_attempts alter column created_at set not null;

-- The admin list pages newest first with a (created_at, token) cursor.
create index catalog_attempt_created on admin.catalog_checkout_attempts (created_at desc, token desc);
