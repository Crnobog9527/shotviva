#!/usr/bin/env bash
# Schema-only children bypass normal workflow events. Check the live PR before the write and
# again before carrying CI gate. A retarget, title edit, force push or failed read cannot approve it.
set -euo pipefail
gh api "repos/$REPO/pulls/$PR_NUMBER" |
  jq -e --arg head "$1" --arg title "$PR_TITLE" --arg base "$PR_BASE" \
    '.head.sha == $head and .title == $title and .base.ref == $base' > /dev/null
