# Agent instructions

**This repo is public.** Project rules and architecture live in the private repo
`Crnobog9527/shotviva-docs`, on the Owner's machine at `/Users/simon/Projects/shotviva-docs`
(`git pull --ff-only` there first). Read `规范/AGENTS.md` in it before you change anything; where
code comments say `规范/…`, `seo资料/…` or `docs/…`, or cite `AGENTS §n`, they mean that repo.

- Never copy those documents, prices, costs, prompts or secrets into this repo, a PR or a
  screenshot.
- Merging to main applies new migrations to the production database at once, before the code is
  released. Ask the Owner before merging or releasing anything beyond copy, images and SEO text.

## Review guidelines

For every reviewer. High-risk PRs (`scripts/ci/review-risk.mjs`) need one finished review: request
Codex with `scripts/ci/codex-request.mjs`. While Codex is out of quota Claude reviews instead,
through `scripts/ci/claude-review-post.mjs`, and never from the session that wrote the change (the
check cannot tell them apart). An unresolved thread on current code blocks the merge.

- Report as P0/P1 anything that can lose or create money or credits: a charge, grant, refund or
  clawback that can run twice or not at all (missing idempotency key, retry, race between two
  requests), credits taken from the wrong pool, a failed job that does not refund, prices or
  costs read from the client.
- Also P0/P1: a route, server action or API that skips the sign-in or role check; Supabase tables
  or functions callable by clients that should not be (RLS, `security definer`, grants); secrets
  or private prompts reaching the browser, logs or the public repo.
- Migrations: the code running in production has to keep working on the migrated database. Flag
  any drop, rename or tightened constraint.
- Image providers: requests that send more, larger or different inputs than the provider
  accepts, wrong cost or size tiers, and fallbacks that silently switch to a pricier provider.
- `src/proxy.ts`, `next.config.ts` and CI workflows: anything that disables a check, widens
  what a public route serves, or changes caching of signed-in pages.
- Do not report style, naming, wording or formatting. Docs, copy and image-only changes need no
  findings unless something there is broken.

## Browser validation

Owner's rule, 2026-11-28.

- Use a **headless** browser only. Never open, drive or take over the Owner's own Chrome or any
  other desktop browser, and never bring a window to the foreground.
- Sign test identities in with the one-time link from `pnpm qa:login <persona>` or
  `pnpm qa:login-email <email> --host user|admin|preview` (see `scripts/qa/README.md`). Never paste
  these links into chat or PRs.
- The Waffo test checkout does not complete in headless runs (issue #999). The Owner pays by hand,
  or the step is marked "covered by DB tests".
- Set up test data through the admin and org consoles only, never hand-written SQL, and restore it
  afterwards.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
