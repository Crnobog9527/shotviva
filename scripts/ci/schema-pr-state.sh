#!/usr/bin/env bash
# Schema-only pushes do not start a workflow. Retry only GitHub still showing the previous head;
# a different title, base or unrelated head invalidates the proof immediately.
set -euo pipefail
for attempt in 1 2 3 4; do
  live=$(gh api "repos/$REPO/pulls/$PR_NUMBER" --jq '{head:.head.sha,title,base:.base.ref}')
  head=$(jq -er --arg title "$PR_TITLE" --arg base "$PR_BASE" '
    select(.title == $title and .base == $base) | .head | strings | select(length > 0)' <<< "$live")
  [[ "$head" != "$1" ]] || exit 0
  [[ -n "${2:-}" && "$head" == "$2" && "$attempt" != 4 ]] || exit 1
  sleep "$attempt"
done
