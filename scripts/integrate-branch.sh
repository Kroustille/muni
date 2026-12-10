#!/usr/bin/env bash
# Integrates an agent's worktree branch into main (fast-forward, else cherry-pick its own
# commits), runs the checks with short verdicts, then pushes main and removes the worktree.
set -euo pipefail

usage() {
  cat <<'EOF'
Usage:
  scripts/integrate-branch.sh <branch> [--no-push] [--keep-worktree]
  scripts/integrate-branch.sh --continue
  scripts/integrate-branch.sh --checks-only [--base <rev>]

Run from the main checkout, on main, with no tracked changes (untracked files are fine).
1. merge: `git merge --ff-only` when main is an ancestor of <branch>, else cherry-pick the
   branch's own commits (merge-base..branch, skipping ones main already has). On a conflict
   it stops and leaves the repo conflicted: resolve, `git add`, then run --continue.
2. checks, one log each: typecheck, eslint (`yarn lint`, as CI: a warning fails it), prettier
   (files the merge changed), vitest (host zone forced to Pacific/Auckland) and TZ=UTC vitest
   with a dedicated database (muni_test_integrate_<checkout>); a failing test file is rerun
   alone up to twice (passes → FLAKY, not a failure); yarn build.
3. all green: git fetch origin, git push origin main (never forced), then remove the branch's
   worktree and delete the branch (unless --keep-worktree).

  --no-push        stop after the checks (no push, no cleanup)
  --keep-worktree  push but keep the branch and its worktree
  --continue       resume after a conflict (runs `git cherry-pick --continue` once the files
                   are resolved and added) or after fixing a failed check on main
  --checks-only    only run the checks on the current tree (no merge/push); prettier checks
                   files changed since --base (default: merge-base with origin/main or main)

Exit: 0 green, 1 a check failed, 2 usage/precondition, 3 conflict, 4 push rejected.
Logs: ${TMPDIR:-/tmp}/muni-integrate-<branch>-<time>/
EOF
}

# shellcheck source=scripts/dev/lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/dev/lib.sh"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

branch="" no_push=0 keep_worktree=0 checks_only=0 continue_run=0 base_opt=""
while (($#)); do
  case "$1" in
    -h | --help) usage; exit 0 ;;
    --no-push) no_push=1 ;;
    --keep-worktree) keep_worktree=1 ;;
    --checks-only) checks_only=1 ;;
    --continue) continue_run=1 ;;
    --base) base_opt="${2:?--base needs a revision}"; shift ;;
    -*) muni_die "unknown option: $1 (see --help)" ;;
    *) [[ -z "$branch" ]] || muni_die "one branch only"; branch="$1" ;;
  esac
  shift
done

root="$(muni_repo_root)"
cd "$root"
git_dir="$(git rev-parse --path-format=absolute --git-dir)"
state_file="$git_dir/muni-integrate.state"

state_get() { if [[ -f "$state_file" ]]; then sed -n "s/^$1=//p" "$state_file" | head -n1; fi; }

cherry_pick_in_progress() {
  [[ -f "$git_dir/CHERRY_PICK_HEAD" || -d "$git_dir/sequencer" ]]
}

report_conflict() {
  local current
  current="$(git log -1 --format='%h %s' CHERRY_PICK_HEAD 2>/dev/null || echo '?')"
  echo "CONFLICT while cherry-picking $(state_get branch): $current"
  echo "conflicting files:"
  git diff --name-only --diff-filter=U | sed 's/^/  /'
  echo "resolve them, \`git add\` them, then: scripts/integrate-branch.sh --continue"
  echo "(give up: git cherry-pick --abort && git reset --hard $(state_get orig_head))"
  exit 3
}

# --- checks -------------------------------------------------------------------------------

log_dir=""
summary=()
failed=0

record() { # name verdict detail log
  summary+=("$(printf '  %-11s %-5s %s' "$1" "$2" "$3")${4:+  ($4)}")
  [[ "$2" == FAIL ]] && failed=1
  return 0
}

bg_check() { # name command... → $log_dir/<name>.log and .rc
  local name="$1" rc=0
  shift
  "$@" >"$log_dir/$name.log" 2>&1 || rc=$?
  echo "$rc" >"$log_dir/$name.rc"
}

# One line for a failed `yarn lint`: ESLint's totals and its first problem, e.g.
# "2 problems (0 errors, 2 warnings), first src/x.tsx:12 react-hooks/exhaustive-deps";
# without totals (bad config, crash), the log's first error line.
eslint_failure() { # log
  local log="$1" counts first
  counts="$(grep -m1 -oE '[0-9]+ problems? \([0-9]+ errors?, [0-9]+ warnings?\)' "$log" || true)"
  first="$(awk -v root="$root/" '
    /^\// { file = index($0, root) == 1 ? substr($0, length(root) + 1) : $0; next }
    file != "" && $1 ~ /^[0-9]+:[0-9]+$/ { split($1, at, ":"); print file ":" at[1] " " $NF; exit }
  ' "$log")"
  if [[ -n "$counts" ]]; then
    echo "$counts${first:+, first $first}"
  else
    grep -m1 -iE 'error' "$log" | cut -c1-120 || true
  fi
}

changed_files() { # base
  {
    git diff --name-only --diff-filter=ACMR "$1" --
    git ls-files -o --exclude-standard
  } | sort -u | while IFS= read -r f; do [[ -f "$f" ]] && printf '%s\n' "$f"; done
}

check_prettier() { # base
  local files=()
  mapfile -t files < <(changed_files "$1")
  if ((${#files[@]} == 0)); then
    record prettier OK "(no changed files)" ""
    return
  fi
  if npx prettier --check --ignore-unknown -- "${files[@]}" >"$log_dir/prettier.log" 2>&1; then
    record prettier OK "(${#files[@]} changed files)" "$log_dir/prettier.log"
  else
    local bad
    bad="$(sed -n 's/^\[warn\] \(.*[^.]\)$/\1/p' "$log_dir/prettier.log" | grep -v 'Code style issues' | tr '\n' ' ')"
    record prettier FAIL "$bad" "$log_dir/prettier.log"
  fi
}

# Prints "<total> <passed> <failed> <skipped>" then one failing file per line.
vitest_report() {
  node - "$1" "$root" <<'EOF'
const fs = require("node:fs");
const path = require("node:path");
const [file, root] = process.argv.slice(2);
if (!fs.existsSync(file)) process.exit(1);
const r = JSON.parse(fs.readFileSync(file, "utf8"));
console.log(`${r.numTotalTests} ${r.numPassedTests} ${r.numFailedTests} ${r.numPendingTests + r.numTodoTests}`);
for (const t of r.testResults) if (t.status !== "passed") console.log(path.relative(root, t.name));
EOF
}

check_vitest() { # name tz
  local name="$1" tz="$2" json="$log_dir/$1.json" rc=0
  env ${tz:+TZ="$tz"} yarn -s vitest run --reporter=default --reporter=json \
    --outputFile.json="$json" >"$log_dir/$name.log" 2>&1 || rc=$?
  local lines=()
  if ! mapfile -t lines < <(vitest_report "$json") || ((${#lines[@]} == 0)); then
    record "$name" FAIL "no JSON report (vitest exit $rc)" "$log_dir/$name.log"
    return
  fi
  local total passed nfailed skipped
  read -r total passed nfailed skipped <<<"${lines[0]}"
  local failing=("${lines[@]:1}") flaky=() still=() f ok
  for f in "${failing[@]}"; do
    ok=0
    for _ in 1 2; do
      if env ${tz:+TZ="$tz"} yarn -s vitest run "$f" >>"$log_dir/$name-rerun.log" 2>&1; then
        ok=1
        break
      fi
    done
    if ((ok)); then flaky+=("$f"); else still+=("$f"); fi
  done
  local counts="$passed/$total passed, $nfailed failed, $skipped skipped"
  if ((${#still[@]})); then
    record "$name" FAIL "${still[*]}${flaky[*]:+ | FLAKY ${flaky[*]}} [$counts]" "$log_dir/$name.log"
  elif ((${#flaky[@]})); then
    record "$name" FLAKY "${flaky[*]} [$counts]" "$log_dir/$name.log"
  elif ((rc != 0)); then
    record "$name" FAIL "vitest exit $rc with no failing file (unhandled error?) [$counts]" "$log_dir/$name.log"
  else
    record "$name" OK "$counts" "$log_dir/$name.log"
  fi
}

run_checks() { # base label
  local base="$1" label="$2"
  log_dir="$MUNI_TMP/muni-integrate-${label//\//-}-$(date +%Y%m%d-%H%M%S)"
  mkdir -p "$log_dir"
  [[ -d node_modules ]] || yarn install --frozen-lockfile --prefer-offline >"$log_dir/install.log" 2>&1 ||
    muni_die "yarn install failed (log: $log_dir/install.log)"
  # One test database per checkout, so worktrees running checks in parallel never share one.
  local db_name
  db_name="integrate_$(basename "$root" | tr -c 'a-zA-Z0-9\n' '_' | tail -c 28)"
  eval "$("$script_dir/dev/test-db.sh" "$db_name" --quiet)" || muni_die "could not prepare muni_test_$db_name"
  export TEST_DATABASE_URL
  echo "checks running (logs: $log_dir)…" >&2

  # Cheap static checks in parallel (exit codes via files), then the suites one at a time
  # (shared CPU, fewer timing flakes).
  bg_check typecheck yarn -s typecheck &
  # Same command as CI (`eslint . --max-warnings 0`): warnings fail too and stay in the log.
  bg_check eslint yarn -s lint &
  wait
  summary=()
  failed=0
  local name detail
  for name in typecheck eslint; do
    if [[ "$(cat "$log_dir/$name.rc" 2>/dev/null)" == 0 ]]; then
      record "$name" OK "" "$log_dir/$name.log"
    else
      if [[ "$name" == eslint ]]; then
        detail="$(eslint_failure "$log_dir/$name.log")"
      else
        detail="$(grep -m1 -E 'error' "$log_dir/$name.log" | cut -c1-120 || true)"
      fi
      record "$name" FAIL "$detail" "$log_dir/$name.log"
    fi
  done
  check_prettier "$base"
  check_vitest vitest ""
  check_vitest vitest-utc UTC
  if MUNI_FORCE_BUILD=1 muni_build "$root" "$log_dir/build.log"; then
    record build OK "" "$log_dir/build.log"
  else
    record build FAIL "$(grep -m1 -iE 'error|failed' "$log_dir/build.log" | cut -c1-120)" "$log_dir/build.log"
  fi
  printf '%s\n' "${summary[@]}"
}

# --- modes --------------------------------------------------------------------------------

if ((checks_only)); then
  [[ -z "$branch" ]] || muni_die "--checks-only takes no branch"
  base="$base_opt"
  if [[ -z "$base" ]]; then
    upstream="main"
    git rev-parse -q --verify origin/main >/dev/null && upstream="origin/main"
    base="$(git merge-base HEAD "$upstream")"
  fi
  echo "integrate: checks only on $(git rev-parse --abbrev-ref HEAD) @ $(git rev-parse --short HEAD) (prettier base $(git rev-parse --short "$base"))"
  run_checks "$base" "checks-$(git rev-parse --abbrev-ref HEAD)"
  if ((failed)); then echo "verdict: RED"; exit 1; fi
  echo "verdict: GREEN"
  exit 0
fi

[[ "$(git rev-parse --abbrev-ref HEAD)" == main ]] || muni_die "run from the main checkout with main checked out"

if ((continue_run)); then
  [[ -z "$branch" ]] || muni_die "--continue takes no branch"
  [[ -f "$state_file" ]] || muni_die "nothing to continue ($state_file missing)"
  branch="$(state_get branch)"
  no_push="$(state_get no_push)"
  keep_worktree="$(state_get keep_worktree)"
  while cherry_pick_in_progress; do
    if [[ -n "$(git diff --name-only --diff-filter=U)" ]]; then report_conflict; fi
    if ! GIT_EDITOR=true git cherry-pick --continue >/dev/null 2>&1; then
      if [[ -n "$(git diff --name-only --diff-filter=U)" ]]; then report_conflict; fi
      # The resolution made the commit empty (main already had it): drop it.
      if [[ -f "$git_dir/CHERRY_PICK_HEAD" ]] && git diff --cached --quiet; then
        git cherry-pick --skip >/dev/null 2>&1 || report_conflict
      else
        muni_die "git cherry-pick --continue failed; see git status"
      fi
    fi
  done
  if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
    muni_die "main has uncommitted tracked changes; commit the fix first (the checks must see what gets pushed)"
  fi
  how="$(state_get how)"
else
  [[ -n "$branch" ]] || { usage >&2; exit 2; }
  [[ "$branch" != main ]] || muni_die "cannot integrate main into itself"
  git rev-parse -q --verify "refs/heads/$branch" >/dev/null || muni_die "no local branch $branch"
  if cherry_pick_in_progress; then muni_die "a cherry-pick is in progress; finish it with --continue or abort it"; fi
  if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
    muni_die "main has tracked changes; commit or discard them first"
  fi
  if ((!no_push)) && git remote get-url origin >/dev/null 2>&1; then
    git fetch -q origin
    if git rev-parse -q --verify origin/main >/dev/null && ! git merge-base --is-ancestor origin/main main; then
      muni_die "local main is behind or diverged from origin/main; run git pull --ff-only first"
    fi
  fi
  orig_head="$(git rev-parse HEAD)"
  if git merge-base --is-ancestor main "$branch"; then
    how="fast-forward"
  else
    how="cherry-pick"
  fi
  {
    echo "branch=$branch"
    echo "orig_head=$orig_head"
    echo "how=$how"
    echo "no_push=$no_push"
    echo "keep_worktree=$keep_worktree"
  } >"$state_file"
  if [[ "$how" == fast-forward ]]; then
    git merge -q --ff-only "$branch"
  else
    mapfile -t commits < <(git rev-list --reverse --no-merges --cherry-pick --right-only "main...$branch")
    if ((${#commits[@]} == 0)); then
      echo "integrate: main already contains every commit of $branch; nothing to merge"
    else
      empty_opt=()
      git cherry-pick -h 2>&1 | grep -q -- '--empty' && empty_opt=(--empty=drop)
      if ! git cherry-pick "${empty_opt[@]}" "${commits[@]}" >/dev/null 2>&1; then
        report_conflict
      fi
    fi
  fi
fi

orig_head="$(state_get orig_head)"
picked="$(git rev-list --count "$orig_head..HEAD")"
echo "integrate: $branch → main ($how, $picked new commit(s) on main)"
run_checks "$orig_head" "$branch"
if ((failed)); then
  echo "verdict: RED — main has the merged commits locally (not pushed)."
  echo "fix on main and rerun: scripts/integrate-branch.sh --continue   (undo: git reset --hard ${orig_head:0:12})"
  exit 1
fi

if ((no_push)); then
  rm -f "$state_file"
  echo "verdict: GREEN (not pushed: --no-push)"
  exit 0
fi

git fetch -q origin
if ! git push -q origin main 2>"$log_dir/push.log"; then
  echo "verdict: GREEN but PUSH REJECTED (origin/main moved?): $(head -n 3 "$log_dir/push.log" | tr '\n' ' ')"
  echo "main is integrated locally: git pull --rebase origin main, then scripts/integrate-branch.sh --continue"
  exit 4
fi
rm -f "$state_file"
done_msg="pushed main $(git rev-parse --short HEAD) to origin"

if ((!keep_worktree)); then
  wt="$(git worktree list --porcelain | awk -v ref="refs/heads/$branch" '
    /^worktree / { path = substr($0, 10) } $0 == "branch " ref { print path }')"
  if [[ -n "$wt" ]]; then
    git worktree remove --force "$wt" && done_msg+="; removed worktree $wt"
  fi
  git branch -D -q "$branch" && done_msg+="; deleted branch $branch"
fi
echo "verdict: GREEN — $done_msg"
