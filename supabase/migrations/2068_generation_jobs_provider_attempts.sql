-- Why a provider call failed, attempt by attempt (Seedream failures of 2026-12-09: 15 of 24 jobs
-- failed as a bare "provider exceeded 240000ms" or "ark returned no image", and nothing said
-- whether the image was cut off on its way back or never started).
--
-- An array of attempts as src/core/jobs/provider-attempt.ts stores them: the reason code
-- (truncated_body, non_json, empty_data, gateway_timeout, deadline_in_body, network…), HTTP status,
-- content type and length, bytes read, time to headers and to the end of the body, the vendor's
-- error code and request ids. No prompt, image, key, vendor message or user data. Written by the
-- service role after the job is settled (best effort); null for jobs before this column and for
-- paths that do not record attempts. The owner can read it like the rest of the row (the
-- table-level select grant of 0004): it holds nothing private.
--
-- Expand-only: a new nullable column; the code running before this deploy never reads it.

alter table public.generation_jobs
  add column provider_attempts jsonb,
  add constraint generation_jobs_provider_attempts_array
    check (provider_attempts is null or jsonb_typeof(provider_attempts) = 'array');

comment on column public.generation_jobs.provider_attempts is
  'Provider attempts of this job (reason, status, bytes, timings, request ids); see src/core/jobs/provider-attempt.ts.';
