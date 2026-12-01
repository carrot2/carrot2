#!/usr/bin/env bash
#
# Dispatch a GitHub Actions workflow with JSON inputs, resolve the run it
# started, and optionally watch it to completion.
#
# Usage: run-workflow.sh <owner/repo> <workflow.yml> <ref> '<json inputs>' [--watch]
#
# Inputs are given as a JSON object for readability. `gh workflow run --json`
# only accepts string values, so every value is stringified before sending;
# GitHub converts each input to the type declared in the workflow file.
#
# Prints:  run_id=<id>  and  run_url=<url>  once the run is found.
# With --watch, exits with the run's conclusion (0 = success) and prints the
# failed-step log tail on failure.
#
set -euo pipefail

if [[ $# -lt 4 ]]; then
  echo "usage: $0 <owner/repo> <workflow.yml> <ref> '<json inputs>' [--watch]" >&2
  exit 2
fi
REPO="$1"; WORKFLOW="$2"; REF="$3"; INPUTS="$4"; WATCH="${5:-}"

if ! jq -e 'type == "object"' <<<"$INPUTS" >/dev/null 2>&1; then
  echo "inputs must be a JSON object, got: $INPUTS" >&2
  exit 2
fi

echo "dispatch: $WORKFLOW on $REPO@$REF"
echo "inputs:   $(jq -c . <<<"$INPUTS")"

# Run ids that exist before the dispatch; the new run is one not in this set.
BEFORE_IDS="$(gh run list -R "$REPO" --workflow "$WORKFLOW" --limit 30 --json databaseId --jq '.[].databaseId')"

jq -c 'with_entries(.value |= tostring)' <<<"$INPUTS" | gh workflow run "$WORKFLOW" -R "$REPO" --ref "$REF" --json

RUN=""
for _ in $(seq 1 30); do
  sleep 3
  RUN="$(gh run list -R "$REPO" --workflow "$WORKFLOW" --limit 30 \
           --json databaseId,displayTitle,status,url,createdAt,headBranch \
         | jq -c --argjson before "[$(paste -sd, - <<<"$BEFORE_IDS")]" \
             '[.[] | select((.databaseId | IN($before[])) | not)]')"
  [[ "$RUN" != "[]" ]] && break
done

if [[ -z "$RUN" || "$RUN" == "[]" ]]; then
  echo "could not find the dispatched run after 90s; check: gh run list -R $REPO --workflow $WORKFLOW" >&2
  exit 1
fi
if [[ "$(jq 'length' <<<"$RUN")" -gt 1 ]]; then
  echo "warning: more than one new run appeared, using the newest:" >&2
  jq -r '.[] | "  \(.databaseId) \(.displayTitle) \(.url)"' <<<"$RUN" >&2
fi
RUN_ID="$(jq -r 'sort_by(.createdAt) | last | .databaseId' <<<"$RUN")"
RUN_URL="$(jq -r 'sort_by(.createdAt) | last | .url' <<<"$RUN")"
echo "run_id=$RUN_ID"
echo "run_url=$RUN_URL"

if [[ "$WATCH" == "--watch" ]]; then
  if gh run watch "$RUN_ID" -R "$REPO" --exit-status --interval 30; then
    echo "run_conclusion=success"
  else
    echo "run_conclusion=failure"
    echo "--- failed step log (tail) ---"
    gh run view "$RUN_ID" -R "$REPO" --log-failed 2>/dev/null | tail -n 100 || true
    exit 1
  fi
fi
