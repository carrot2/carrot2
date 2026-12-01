#!/usr/bin/env bash
#
# Read-only state probe for the Carrot2 release checklist (see etc/release-workflow.txt).
#
# Usage: release-state.sh <X.Y.Z> [--no-fetch]
#
# Prints one key=value line per probe. Every probe is independent: a failing
# probe prints key=error:<reason> and the script continues. The only network
# writes are `git fetch` (skipped with --no-fetch). Nothing else is modified.
#
set -uo pipefail

VERSION="${1:-}"
FETCH=1
for arg in "${@:2}"; do
  case "$arg" in
    --no-fetch) FETCH=0 ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

if [[ ! "$VERSION" =~ ^([0-9]+)\.([0-9]+)\.([0-9]+)$ ]]; then
  echo "usage: $0 <X.Y.Z> [--no-fetch]" >&2
  exit 2
fi
MAJOR="${BASH_REMATCH[1]}"; MINOR="${BASH_REMATCH[2]}"; PATCH="${BASH_REMATCH[3]}"
NEXT_PATCH="${MAJOR}.${MINOR}.$((PATCH + 1))"

REPO="${C2_REPO:-carrot2/carrot2}"
ROOT="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"

TAG="release/${VERSION}"
NOTES="doc/src/content/v${MAJOR}.${MINOR}.x.html"
DOCS_URL="https://carrot2.github.io/release"
MAVEN_URL="https://repo1.maven.org/maven2/org/carrot2/carrot2-core"

out() { printf '%s=%s\n' "$1" "$2"; }
http_code() { curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$1" 2>/dev/null || echo "000"; }

cd "$ROOT" || exit 2

# ---- derived values -------------------------------------------------------
out version "$VERSION"
out tag "$TAG"
out next_dev_version "${NEXT_PATCH}-SNAPSHOT"
out next_milestone "$NEXT_PATCH"
out notes_file "$NOTES"

# ---- git ------------------------------------------------------------------
BRANCH="$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo unknown)"
out branch "$BRANCH"
if [[ $FETCH -eq 1 ]]; then
  git fetch -q origin 2>/dev/null || out fetch "error:git fetch failed"
fi
if [[ -z "$(git status --porcelain 2>/dev/null)" ]]; then out worktree_clean true; else out worktree_clean false; fi
HEAD_SHA="$(git rev-parse HEAD 2>/dev/null)"
out head_sha "$HEAD_SHA"
if git rev-parse -q --verify "origin/${BRANCH}" >/dev/null 2>&1; then
  read -r AHEAD BEHIND < <(git rev-list --left-right --count "HEAD...origin/${BRANCH}" 2>/dev/null || echo "? ?")
  out ahead "$AHEAD"; out behind "$BEHIND"
else
  out ahead "error:no origin/${BRANCH}"; out behind "error:no origin/${BRANCH}"
fi
out previous_tag "$(git tag --list 'release/*' --sort=-v:refname | grep -vx "$TAG" | head -1)"

# Submodules: the commit recorded in the index must be checked out (no '+'/'-'
# prefix in `git submodule status`) and must exist on the submodule's remote.
SUB_STATE=ok
while IFS= read -r line; do
  [[ -z "$line" ]] && continue
  flag="${line:0:1}"
  sha="$(awk '{print $1}' <<<"${line:1}")"
  path="$(awk '{print $2}' <<<"${line:1}")"
  if [[ "$flag" != " " ]]; then
    SUB_STATE="error:${path} not at recorded commit ('${flag}')"
    break
  fi
  if [[ $FETCH -eq 1 ]]; then git -C "$path" fetch -q origin 2>/dev/null; fi
  if [[ -z "$(git -C "$path" branch -r --contains "$sha" 2>/dev/null)" ]]; then
    SUB_STATE="error:${path} commit ${sha:0:9} is not pushed"
    break
  fi
done < <(git submodule status --recursive 2>/dev/null)
out submodules "$SUB_STATE"

out project_version "$(sed -n 's/^carrot2 *= *"\(.*\)"/\1/p' gradle/libs.versions.toml | head -1)"

# ---- CI on this branch ----------------------------------------------------
CI="$(gh run list -R "$REPO" --branch "$BRANCH" --workflow build-on-commit.yml --limit 1 \
      --json headSha,status,conclusion,url 2>/dev/null)"
if [[ -n "$CI" && "$CI" != "[]" ]]; then
  out ci_head_sha "$(jq -r '.[0].headSha' <<<"$CI")"
  out ci_status "$(jq -r '.[0].status' <<<"$CI")"
  out ci_conclusion "$(jq -r '.[0].conclusion' <<<"$CI")"
  out ci_url "$(jq -r '.[0].url' <<<"$CI")"
else
  out ci_status "error:no build-on-commit runs for ${BRANCH}"
fi
out open_prs "$(gh pr list -R "$REPO" --state open --json number --jq 'length' 2>/dev/null || echo "error:gh pr list failed")"

# ---- changelog ------------------------------------------------------------
if [[ -f "$NOTES" ]]; then
  out notes_exists true
  if grep -q "<section id=\"v${VERSION}\"" "$NOTES"; then
    out notes_section true
    # The <time> element that follows the version heading; commented out until release.
    TIME_LINE="$(awk -v v="v${VERSION}" '
      index($0, "<section id=\"" v "\"") { insec = 1 }
      insec && /<time/ { print; exit }' "$NOTES")"
    if [[ "$TIME_LINE" == *"<!--"* ]]; then
      out notes_time unreleased
    elif [[ "$TIME_LINE" =~ datetime=\"([0-9]{4}-[0-9]{2}-[0-9]{2})\" ]]; then
      out notes_time "${BASH_REMATCH[1]}"
    elif [[ -n "$TIME_LINE" ]]; then
      out notes_time unreleased
    else
      out notes_time missing
    fi
  else
    out notes_section false
  fi
else
  out notes_exists false
fi

# ---- tag / GitHub release / workflow runs ---------------------------------
TAG_SHA="$(git ls-remote --tags origin "refs/tags/${TAG}" 2>/dev/null | cut -f1)"
out tag_remote "${TAG_SHA:-none}"

REL="$(gh release view "$TAG" -R "$REPO" --json createdAt,url,assets 2>/dev/null)"
if [[ -n "$REL" ]]; then
  out gh_release "$(jq -r '.url' <<<"$REL")"
  out gh_release_created "$(jq -r '.createdAt' <<<"$REL")"
  out gh_release_assets "$(jq -r '[.assets[].name] | join(",")' <<<"$REL")"
else
  out gh_release none
fi

probe_run() { # <prefix> <workflow> <displayTitle prefix>
  local run
  run="$(gh run list -R "$REPO" --workflow "$2" --limit 20 \
         --json databaseId,displayTitle,status,conclusion,headBranch,headSha,url 2>/dev/null \
         | jq -c --arg t "$3" 'map(select(.displayTitle | startswith($t))) | .[0] // empty')"
  if [[ -n "$run" ]]; then
    out "$1_run_id" "$(jq -r '.databaseId' <<<"$run")"
    out "$1_run_status" "$(jq -r '.status' <<<"$run")"
    out "$1_run_conclusion" "$(jq -r '.conclusion' <<<"$run")"
    out "$1_run_sha" "$(jq -r '.headSha' <<<"$run")"
    out "$1_run_url" "$(jq -r '.url' <<<"$run")"
  else
    out "$1_run_id" none
  fi
}
probe_run prepare prepare-release.yml "Prepare release: ${TAG}"
probe_run publish publish-release.yml "Published release: tags/${TAG},"
# Earlier releases were published with the default input ("latest"), which leaves no tag in
# the run title. Heuristic for those: a successful publish run created after the release.
if [[ -n "$REL" ]]; then
  out publish_run_after_release "$(gh run list -R "$REPO" --workflow publish-release.yml --limit 10 \
      --json createdAt,conclusion,url 2>/dev/null \
      | jq -r --arg at "$(jq -r '.createdAt' <<<"$REL")" \
          'map(select(.conclusion == "success" and .createdAt >= $at)) | last | .url // "none"')"
fi

# ---- published documentation and Maven Central ----------------------------
out docs_published "$(http_code "${DOCS_URL}/${VERSION}/doc/")"
out docs_latest "$(curl -s --max-time 10 "${DOCS_URL}/latest/" 2>/dev/null | sed -n 's/.*URL=\.\.\/\([0-9.]*\)\/doc\/.*/\1/p' | head -1)"
out maven_central "$(http_code "${MAVEN_URL}/${VERSION}/carrot2-core-${VERSION}.pom")"

# ---- milestones -----------------------------------------------------------
MS="$(gh api "repos/${REPO}/milestones?state=all&per_page=100" 2>/dev/null)"
if [[ -n "$MS" ]]; then
  CUR="$(jq -c --arg t "$VERSION" 'map(select(.title == $t)) | .[0] // empty' <<<"$MS")"
  if [[ -n "$CUR" ]]; then
    out milestone_number "$(jq -r '.number' <<<"$CUR")"
    out milestone_state "$(jq -r '.state' <<<"$CUR")"
    out milestone_open_issues "$(jq -r '.open_issues' <<<"$CUR")"
    out milestone_closed_issues "$(jq -r '.closed_issues' <<<"$CUR")"
  else
    out milestone_number none
  fi
  NXT="$(jq -c --arg t "$NEXT_PATCH" 'map(select(.title == $t)) | .[0] // empty' <<<"$MS")"
  if [[ -n "$NXT" ]]; then
    out next_milestone_number "$(jq -r '.number' <<<"$NXT")"
    out next_milestone_state "$(jq -r '.state' <<<"$NXT")"
  else
    out next_milestone_number none
  fi
else
  out milestone_number "error:gh api milestones failed"
fi
