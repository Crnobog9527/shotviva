-- 2068 added generation_jobs.provider_attempts, but the service role has only SELECT on
-- generation_jobs (0004: every other write goes through a security-definer RPC), so the
-- best-effort write of the attempts was always refused (control review of #1104, 2026-12-09).
-- A column grant, the same pattern as profiles.signup_ip (0001): the service role may set this
-- one diagnostic column and nothing else; status, credits, usage and cost stay RPC-only.
--
-- Expand-only: a grant; nothing running before this deploy changes.

grant update (provider_attempts) on public.generation_jobs to service_role;
