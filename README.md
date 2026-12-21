# Shotviva

AI product-photo studio for small restaurants. Also the reusable launch template:
a new site changes `src/site/`, `.env` and `supabase/seed` only.

Rules: [`规范/AGENTS.md`](规范/AGENTS.md) · Architecture: [`规范/ARCHITECTURE.md`](规范/ARCHITECTURE.md)

## Layout

```
src/core     shared by every site; never imports modules/ site/ app/
src/modules  feature modules (image, video); import core only, never each other
src/site     per-site config, content and messages
src/app      Next.js routes; assembly only
supabase/    local config and migrations
tests/db     tests against a real local Supabase
```

## Commands

```bash
pnpm install
pnpm dev
pnpm lint && pnpm typecheck && pnpm test && pnpm build
pnpm db:start && pnpm test:db   # needs Docker
```

## Template batch script

Templates, their categories and series can be created and edited from a local JSON file
instead of the admin pages. Every change goes through the same database functions and checks
the admin uses; nothing is written by hand.

```bash
pnpm templates:apply .local/templates/<batch>.json --dry-run   # check everything, keep nothing
pnpm templates:apply .local/templates/<batch>.json             # apply to the test site
```

- Format: [`scripts/templates.example.json`](scripts/templates.example.json). Batch files hold
  private prompts, so they must live under a gitignored `.local/` folder; the script refuses others.
- Needs `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `SHOTVIVA_IMPORT_ADMIN_ID`
  (your admin user id on that site) in `.env.local`. Uploading covers and style references also
  needs `TEMPLATE_TOOLS_R2_*` (see below); the buckets and the cover address are fixed in the script, and a
  `.env.local` set up for another site stops it. `TEMPLATE_SYNC_REVALIDATE_SECRET` (optional)
  refreshes the test site's catalogue right after a run; without it the site catches up within the hour.
- The script writes only to the test site or a local stack. It first runs the whole batch and
  rolls it back, uploads files only if that passed, then writes. A batch is all or nothing: every
  item is listed with its result, and if any item fails nothing is kept and the exit code is 1.
  `--dry-run` stops after the check. At most 300 items per batch (a series counts twice).
- Re-running a file is safe: unchanged items are reported as unchanged.
- `pnpm templates:trial <batch>.json [--dry-run] [--only a,b] [--n 3] [--budget 2] [--concurrency 2]`
  runs each template's `trial` inputs through the admin's own trial run (same prompt assembly,
  provider, face-swap screen, daily budget and ledger). Results already in the database are reused
  (run ids come from the content: prompt version, model, fields, input and photo), provider hiccups
  are retried, and new runs stop at `--budget` (USD, default 2) or the daily trial budget. Results
  and a review page land in `.local/trials/` (`index.html`: benchmarks, inputs and every result by
  prompt version; no prompt text). Needs `TEMPLATE_TOOLS_R2_ACCOUNT_ID`,
  `TEMPLATE_TOOLS_R2_ACCESS_KEY_ID` and `TEMPLATE_TOOLS_R2_SECRET_ACCESS_KEY` for the test site's
  buckets (the same keys let templates:apply upload covers and style references).
  After each run it also removes trial runs older than 30 days (covers kept) and test photos
  unused for 30 days, with their files in the test bucket, like the trial panel's cleanup (which
  also keeps only a template's newest 50; the script leaves that to the panel). A cell whose result
  was removed is made again (and paid for) if it is rerun; the copies in `.local/trials/` stay.
  A template with image slots takes `"slots": { "<slot key>": "<image path>" }` in an input set
  instead of `"photo"`; only the slots listed are sent.
- Image slots: a template's `fields.images` may carry `"slots": [{ "key", "label", "help"?,
  "required"?, "note"? }]` (1–4, the order the model gets them). With slots, `images.max` must be
  the number of slots and `images.min` the number of required ones; `note` names a text field shown
  under that box; such a template must be `visibleIn: ["web"]` only.
- `pnpm templates:judge <batch>.json [--dry-run] [--only a,b] [--budget 0.2] [--concurrency 2] [--effort medium] [--rejudge-failed]`
  is the automatic image judge. It looks at every result of the current prompt version that
  `templates:trial` downloaded, together with the test image(s) it was made from, the template's
  cover and its style references, and answers the batch file's checklist with a yes/no and a short
  reason per item. The checklist is local, like the prompts: the family's items in the file's
  top-level `"judge": { "bar": ["…"] }`, a template's own in its `"judge": { "bar": [...] }`, and
  an input set's own (a toggle's promise) in that set's `"judge": ["…"]` (which does not change
  the trial's run ids). Write each item so that "yes" means good. Pixel checks need no model:
  `"alpha": "opaque" | "transparent" | "any"` (default: what the template asks the model for) and
  `"qr": { "text": "…" }` or `{ "slot": "<slot key>" }`; `"expectText": true` turns each copy field
  of the input set into an item ("shows this text exactly"). The model is the admin's judge line
  (the active 判断 provider, key read from the database). Each look holds its estimate against
  `--budget` (USD, default 0.2) before it is made; a look costs well under $0.002. Verdicts and
  spend go to `.local/trials/judge.json`, keyed by a content hash (the images, the checklist, the
  judge model and effort), so an unchanged result is never judged twice. `--rejudge-failed` gives a result
  whose verdict has a ✗ from the model one second look (once per result, ever; both verdicts are
  kept): it counts as failed only if both fail, and the page and status say "两次都不过" or "复判通过". The review page shows each
  item with its reason under the result, and `templates:status` gets a judge column.
- Review and finish: write each template's verdict into the file as
  `"review": { "status": "pass" | "fail", "version": <prompt version>, "pick": "<trial run id>", "notes": "…" }`
  (a pass needs `pick`, the result that becomes the cover; a review of an older prompt version no
  longer counts). Then:

  ```bash
  pnpm templates:review   .local/templates/<batch>.json             # refresh the review page, list verdicts
  pnpm templates:finalize .local/templates/<batch>.json [--dry-run] # passed: picked cover, open sale, publish
  pnpm templates:status   .local/templates/<batch>.json             # stage, prompt version, trials, spend
  ```

  `finalize` goes through the same path as `templates:apply` (the admin's 「设为封面」, sale switch
  and 上架 rules, all or nothing); a file's explicit `"openSale": false` or `"publish": false` wins.
  It first checks the picked result is still in the bucket. Publication follows the test site, so a
  template finalized as published goes live on production with the next T93 sync; finalize lists
  those ids and never starts a sync itself. `status` shows each template's production sync state
  (not synced / synced / changed since): it takes the last successful "Sync preview templates to
  production" run on GitHub whose title names the template id or its series slug, and compares its
  time with the template's or prompt's last change on the test site. It never reads production
  (the sync's own history lives there). The column errs towards "changed since": any change to the
  row counts (an order or category tweak too), so it may ask for a sync that would change nothing.
- R2 keys for the tools, in `.env.local` (fill in your own; never paste them anywhere):

  ```bash
  # A Cloudflare R2 API token limited to the test site's buckets shotviva-preview and
  # shotviva-assets-preview (Object Read & Write). Not the shell's R2_* variables.
  TEMPLATE_TOOLS_R2_ACCOUNT_ID=<Cloudflare account id>
  TEMPLATE_TOOLS_R2_ACCESS_KEY_ID=<the token's Access Key ID>
  TEMPLATE_TOOLS_R2_SECRET_ACCESS_KEY=<the token's Secret Access Key>
  ```

  At start the tools check the token cannot reach the production bucket `shotviva-assets`; if it
  can, they stop. `pnpm templates:trial` runs with `NODE_USE_ENV_PROXY=1`, so on a machine that
  reaches the model provider through `HTTPS_PROXY` its calls use that proxy too.
- Production is never written by this script: templates, categories and series reach
  production through the "Sync preview templates to production" workflow (Owner approval).

## License

Proprietary. The source is public to read, but it is not open source: using, copying, modifying or hosting it needs a written commercial license from Grayscale Luminary LLC. See [LICENSE](LICENSE).
