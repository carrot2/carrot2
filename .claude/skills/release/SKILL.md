---
name: release
description: Walk through a Carrot2 release (/release X.Y.Z) step by step, detecting what is already done and stopping at confirmation gates before every push, workflow dispatch and milestone change. Reference material lives in etc/release-workflow.txt.
argument-hint: "<X.Y.Z> [--dry-run]"
disable-model-invocation: true
---

# Carrot2 release checklist

You are driving a Carrot2 release. `etc/release-workflow.txt` is the short, human-readable
list of the same steps; if the two disagree, say so and ask.

## Hard rules

1. **Gates.** Never `git push`, dispatch a workflow (except the read-only
   `check-release-secrets.yml`), close or create a milestone, edit an
   issue, or delete a release without an `AskUserQuestion` gate in that step that shows the
   exact command. Offer three options at every gate: *run it*, *I'll run it myself* (print the
   command, wait, then verify the result), *stop here*. Approval at one gate never carries over
   to the next.
2. **Detect before acting.** Every phase starts with the state probe, prints a one-line
   status, and skips work that is already done. Re-running `/release X.Y.Z` after an
   interruption must resume, not redo. Announce the resume point ("phases 1-3 done, resuming
   at 4").
3. **`--dry-run`.** Local edits and local commits happen; every push and dispatch is printed
   instead of executed.
4. **Never guess a version.** If `project_version` is neither `X.Y.Z-SNAPSHOT` nor `X.Y.Z`,
   stop and ask.
5. **Long waits run in the background** (`./gradlew ... check`, `run-workflow.sh --watch`).
   Never block on `sleep`.
6. **Maven Central is the maintainer's step.** Never run `publishToMavenCentral` (or
   `uploadMavenCentralBundle`): it needs private credentials and cannot be undone. Print
   the command and wait.
7. Working files (downloaded zips, logs, screenshots) go in the session scratchpad.
8. Commit only the files a step is meant to touch (`git commit -- <paths>`). No force-push,
   no amending pushed commits, no `Co-Authored-By` / Claude attribution trailer.

## Setup

```
SKILL=.claude/skills/release
STATE="bash $SKILL/scripts/release-state.sh"     # read-only probe, prints key=value
RUN="bash $SKILL/scripts/run-workflow.sh"        # dispatch + resolve run id [+ --watch]
```

Parse `$ARGUMENTS`: `VERSION=X.Y.Z` (required), optional `--dry-run`. Run `$STATE $VERSION`
once and keep its output; it also prints the derived values (`tag`, `next_dev_version`,
`next_milestone`, `notes_file`, `previous_tag`). Shorthands used below: `TAG=release/X.Y.Z`,
`BRANCH` = current branch (normally `master`), `NOTES` = the changelog file
(`doc/src/content/vX.Y.x.html`).

## Phase 0: confirm the plan

Print the state table, then ask one `AskUserQuestion` covering: VERSION, BRANCH, release date
(default today), next development version (default `next_dev_version`). Stop if
`project_version` is not `X.Y.Z-SNAPSHOT` or `X.Y.Z`.

## Phase 1: pre-flight

1. `worktree_clean=true`, `ahead=0`, `behind=0`. If not, stop and ask; never stash or reset.
2. `submodules=ok`. The frontend submodules (`dcs/contexts/frontend/ui`, `.../theme`) must be
   at the recorded commits and those commits must be pushed, otherwise CI cannot clone them.
3. CI: `ci_head_sha` must equal `head_sha` with `ci_conclusion=success`. If the run is still
   going, offer to wait (`gh run watch <id>` in the background). If it failed, stop.
4. Publishing token. Run the read-only check (no gate needed, it changes nothing):
   ```
   $RUN carrot2/carrot2 check-release-secrets.yml BRANCH '{}' --watch; echo "exit=$?"
   gh run view <run_id> -R carrot2/carrot2 --log | grep -E 'Z (token_|##\[(error|warning)\])'
   ```
   It must end with `token_ok=true`. On failure stop before anything is tagged: the
   maintainer has to replace the `GH_ACCESS_TOKEN_CARROT2_GITHUB_IO` secret (a token with
   contents read/write on `carrot2/carrot2.github.io`). Report `token_expires` and any
   expiry warning. `GH_ACCESS_TOKEN` needs no separate check: every CI run uses it.
5. `open_prs`: list them (`gh pr list`) and ask whether any should land first.
6. `milestone_open_issues` must be 0, or ask per issue whether to move it or wait.

## Phase 2: changelog

Skip to Phase 3 when `notes_time` is already a date.

1. Require `notes_exists=true` and `notes_section=true`. If the section is missing, add
   `<section id="vX.Y.Z">` at the top of NOTES, shaped like the previous one.
2. Completeness. Compare the section with
   `gh issue list --milestone X.Y.Z --state closed --limit 200 --json number,title,labels` and
   `git log --oneline <previous_tag>..HEAD`. List what is not reflected and ask which to add.
   User-facing changes only: no build infrastructure, CI or tooling entries. Dependency
   updates go in the single "Dependency updates: ..." paragraph. Commit additions as
   `Additional X.Y.Z changelog entries.`
3. Date. Replace `<!-- <time datetime=""></time> -->` under `<h2>Version X.Y.Z</h2>` with
   `<time datetime="YYYY-MM-DD"></time>`. It is committed together with the version number in
   Phase 3.

## Phase 3: version number, local check, push

1. If `project_version=X.Y.Z-SNAPSHOT`: set `carrot2 = "X.Y.Z"` in `gradle/libs.versions.toml`
   (keep the `# @keep` line).
2. Local gate, in the background (10-15 minutes): `./gradlew clean assemble check`, output to
   a scratchpad log. On failure stop and report; do not commit.
3. Smoke test the built distribution (see "Smoke test" below).
4. Commit both files: `git commit -m "Bump version to X.Y.Z." -- gradle/libs.versions.toml NOTES`.
5. Show `git log origin/BRANCH..HEAD --oneline`.
6. **GATE push**: `git push origin BRANCH`. Afterwards `$STATE` must show `ahead=0`. Wait for
   the commit's "Build and test" run (`ci_head_sha` = `head_sha`, `ci_conclusion=success`).

## Phase 4: prepare release (tag + GitHub release)

1. Detect from `tag_remote`, `gh_release`, `prepare_run_*`:
   - release exists and `tag_remote` equals `head_sha`: done, go to Phase 5;
   - release exists on another commit: **GATE respin** with
     `"removeExistingReleaseAndTag": true`;
   - run `in_progress`/`queued`: attach `gh run watch <prepare_run_id>` in the background;
   - run failed: `gh run view <id> --log-failed | tail -100`, fix, return to Phase 1.
2. **GATE dispatch** (`--ref` must be BRANCH because the tag lands on `github.ref`):
   ```
   $RUN carrot2/carrot2 prepare-release.yml BRANCH \
     '{"tag":"release/X.Y.Z","name":"","removeExistingReleaseAndTag":false,"run-tests":true,"jdk-version":"21"}' --watch
   ```
   Run it in the background.
3. On success `gh_release_assets` must list `build.properties` and `carrot2-X.Y.Z.zip`.

## Phase 5: download and check the release

```
gh release download release/X.Y.Z -R carrot2/carrot2 -D <scratch>/X.Y.Z
cd <scratch>/X.Y.Z && grep product.version build.properties && unzip -q carrot2-X.Y.Z.zip
```
Run the smoke test against the unpacked distribution (same as Phase 3, step 3).
**GATE**: release content OK, proceed to publishing?

## Phase 6: publish documentation

1. `docs_published=200` and `docs_latest=X.Y.Z` means done.
2. **GATE dispatch** (say explicitly that this is public and moves the `latest` redirect):
   ```
   $RUN carrot2/carrot2 publish-release.yml BRANCH \
     '{"release":"tags/release/X.Y.Z","updateLatestSymlink":true,"dry-run":false,"publish-docs":true}' --watch
   ```
   (With `--dry-run`, pass `"dry-run":true`.) The job uses the `production` environment and
   may wait for approval in the GitHub UI.
   If the checkout of `carrot2.github.io` fails with "could not read Username for
   'https://github.com'", the `GH_ACCESS_TOKEN_CARROT2_GITHUB_IO` secret is expired or
   revoked; Phase 1 step 4 is meant to catch this. Once the maintainer has replaced it,
   re-run the check, then repeat the same dispatch (nothing was published).
3. Checks (GitHub Pages can lag a few minutes): `docs_published=200`, `docs_latest=X.Y.Z`,
   and `https://carrot2.github.io/release/X.Y.Z/doc/` shows the X.Y.Z changelog with its date.

## Phase 7: Maven Central (maintainer)

1. `maven_central=200` means done.
2. The checkout must be clean and at the tagged commit: the upload fails on any modified or
   untracked file (`checkCleanCheckout`). If something is pending, ask whether to stash it
   (`git stash push --include-untracked`) and restore it afterwards.
3. Print, do not run:
   ```
   ./gradlew publishToMavenCentral
   ```
   and the verification page https://central.sonatype.com/publishing/deployments.
   It signs the seven published modules (`published` in `gradle/maven/defaults-maven.gradle`),
   uploads one bundle to Central Portal and waits for validation. To inspect the bundle
   without uploading, `./gradlew prepareMavenCentralBundle` writes it to `build/maven-bundle`
   (this one is safe to run).
4. Wait for the user to confirm, then re-probe `maven_central` (propagation takes 10-30
   minutes; a 404 right after promotion is normal).

## Phase 8: next development version

1. `project_version` equals `next_dev_version`: done. Otherwise set
   `carrot2 = "X.Y.(Z+1)-SNAPSHOT"` and add an empty section at the top of NOTES:
   ```html
   <section id="vX.Y.(Z+1)">
     <h2>Version X.Y.(Z+1)</h2>

     <!-- <time datetime=""></time> -->
   </section>
   ```
   Run `./gradlew :doc:check` (formatting), then commit both files as
   `Bump version to X.Y.(Z+1)-SNAPSHOT.`
2. **GATE push**.

## Phase 9: milestones

1. Detect from `milestone_*` and `next_milestone_*`.
2. **GATE close**: `gh api -X PATCH repos/carrot2/carrot2/milestones/<milestone_number> -f state=closed`
3. **GATE create** the next milestone if `next_milestone_number=none`:
   `gh api -X POST repos/carrot2/carrot2/milestones -f title=X.Y.(Z+1)`

## Phase 10: summary

1. Drift check: compare the `inputs:` keys of `.github/workflows/prepare-release.yml` and
   `.github/workflows/publish-release.yml` with the payloads above, and the steps in
   `etc/release-workflow.txt` with this checklist. Propose edits if they differ (commit only;
   no push without a gate).
2. Print the final summary: tag, GitHub release URL, documentation URL, Maven Central status,
   milestone URLs, commits pushed, anything skipped.
3. Remind the user of the manual follow-ups: the Wikipedia page
   (https://en.wikipedia.org/wiki/Carrot2) and upgrading Carrot2 in dependent projects
   (the `carrot2` submodule pointer in Lingo3G).

## Smoke test

With `distribution/build/dist/dcs` (after `assemble`) or the `dcs` folder of an unpacked
release ZIP:

```
(cd <dist>/dcs && nohup ./dcs --port 8093 > <scratch>/dcs.log 2>&1 &)   # wait for /service/list = 200
node dcs/contexts/frontend/etc/smoke-test.mjs http://localhost:8093/frontend/ <scratch>/shots
pkill -f "port 809[3]"
```

All steps must pass (needs Chrome and `dcs/contexts/frontend/node_modules`, which the build
installs). Also check that `/doc/` and `/javadoc/` return 200 and that
`<dist>/dcs/web/doc/vX.Y.x/index.html` contains `Version X.Y.Z` with
`<time datetime="YYYY-MM-DD">`.

## Gotchas

- The build fails with "Suspicious submodule status" when a submodule is checked out at a
  commit other than the one recorded in the index: commit or stage the pointer first.
- Submodule commits that are not pushed break every GitHub workflow at checkout.
- `pkill -f <pattern>` kills the invoking shell if the pattern matches its own command line;
  use a bracket pattern as above, in a command that contains no other matching text.
- Do not pipe `run-workflow.sh --watch` through `tail`/`grep` without `set -o pipefail`: the
  pipe hides a failed run's exit code. Read `run_conclusion=` in the output or re-probe.
- Do not make the next `-SNAPSHOT` commit before Maven Central publishing is done: the
  maintainer publishes from the working tree, which must still be at the release commit.
- Earlier releases were published with `release=latest`, so their publish runs carry no tag
  in the title; `docs_published` and `docs_latest` are the reliable signals.
- `publish-release.yml` with `release=latest` only works while the new release is the most
  recent GitHub release; always pass `tags/release/X.Y.Z`.
