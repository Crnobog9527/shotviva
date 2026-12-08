-- 推广积分共享池 + 成员每月用量上限 (ARCHITECTURE §6.5 企业推广积分池, the Owner 2026-12-08): every
-- active member of an org (owner included) generates straight from the org's promotion pool; the
-- owner may cap what one member spends of it in a promotion month. Columns only (expand): nothing
-- reads them before 2056 / 2057, and the code in production keeps working on them.

-- A member's cap: promo_limit_custom = false follows the org default (orgs.default_promo_limit);
-- true uses promo_limit, where null means no cap. The org default null means no cap either.
alter table public.org_members
  add column promo_limit integer check (promo_limit between 0 and 1000000000),
  add column promo_limit_custom boolean not null default false;
alter table public.orgs
  add column default_promo_limit integer check (default_promo_limit between 0 and 1000000000);

-- What a member spent of the promotion share in a month (sum of drawn - restored): read on every
-- promotion reservation (the cap) and by the console.
create index org_promo_draws_member_period_idx on public.org_promo_draws(org_id, user_id, period);

-- Two more audited owner actions: a cap for chosen members, and the org default cap.
alter table public.org_bulk_actions drop constraint org_bulk_actions_action_check;
alter table public.org_bulk_actions add constraint org_bulk_actions_action_check check (action = any (array[
  'set_allowance', 'grant', 'set_defaults', 'set_promo_limit', 'set_default_promo_limit'])) not valid;
alter table public.org_bulk_actions validate constraint org_bulk_actions_action_check;
