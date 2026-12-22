#!/usr/bin/env bash
# Runs Playwright specs against this tree's production build on a given port, with an isolated
# app database, and prints one verdict line per spec plus the report path.
set -euo pipefail

usage() {
  cat <<'EOF'
Usage: scripts/dev/e2e.sh <port> <spec…|--all|--affected [--base <rev>]> [--workers N]
                          [--max N] [--perf] [--retries N] [--grep RE] [--shared-db]
                          [--real-covers] [--stop]
                          [-- <extra playwright args>]

<spec>: tests/e2e/navigation.spec.ts, navigation.spec.ts or navigation (file:line works too).
Steps: Chromium env (pw-env.sh) → `yarn build` when sources changed since the last build of
this tree (tests/docs edits never rebuild) → prod server on <port> via serve.sh (reused when
identical, restarted when stale) with APP_URL=http://localhost:<port>, COVER_FETCHER=fixture
and database muni_app_e2e_<port> → playwright test.

  --affected    only the specs this change impacts (scripts/dev/affected-specs.mjs): changed
                specs, specs importing a changed helper or app file, the area of changed app
                code (path segments vs spec names) and tests/e2e/affected-map.json; app code
                that maps to nothing runs the smoke set. Prints each spec and why; nothing to
                run (docs/specs/unit tests only) exits 0 without starting a server. Combines
                with named specs.
  --base <rev>  what --affected compares the working tree with (default: merge-base with main)
  --max N       with --affected, only the N specs with the strongest reasons (default 10;
                changed specs always run). CI runs the whole suite in 5 minutes: the local run is
                a quick look, not a second CI
  --perf        also run the @perf budgets. Off by default: wall-clock figures mean nothing while
                other agents load the machine (naming a *-perf spec turns it on)
  --workers N   Playwright workers (default 4, or 2 when the machine is overloaded)
  --retries N   retries per failing test (default 1); a test that passes on retry is FLAKY
  --grep RE     only tests whose title matches
  --shared-db   use DATABASE_URL (shared dev database) instead of muni_app_e2e_<port>;
                beware: its cover_cache is shared with every dev server (fixture PNGs vs real
                JPEGs poison each other)
  --real-covers COVER_FETCHER=live instead of fixture (always fixture otherwise, whatever the
                environment says: covers.spec expects the fixture PNGs)
  --stop        stop the server afterwards (default: keep it for the next run)
  --allow-3000  permit port 3000 (reserved for the owner's own dev server)

Output: ${TMPDIR:-/tmp}/muni-e2e-<port>/{run.log,report.json,html/,test-results/}
Exit 0 when nothing failed (flaky tests are reported, not failed), 1 otherwise.
EOF
}

# shellcheck source=scripts/dev/lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"
script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

port="" all=0 affected=0 base_rev="" max=10 perf=0 workers="" retries=1 grep_re="" shared_db=0 stop_after=0 allow_3000=0 covers=fixture
specs=() extra=()
while (($#)); do
  case "$1" in
    -h | --help) usage; exit 0 ;;
    --all) all=1 ;;
    --affected) affected=1 ;;
    --base) base_rev="${2:?--base needs a revision}"; shift ;;
    --max) max="${2:?--max needs a number}"; shift ;;
    --perf) perf=1 ;;
    --workers | -j) workers="${2:?--workers needs a number}"; shift ;;
    --retries) retries="${2:?--retries needs a number}"; shift ;;
    --grep | -g) grep_re="${2:?--grep needs a pattern}"; shift ;;
    --shared-db) shared_db=1 ;;
    --real-covers) covers=live ;;
    --stop) stop_after=1 ;;
    --allow-3000) allow_3000=1 ;;
    --) shift; extra=("$@"); break ;;
    -*) muni_die "unknown option: $1 (see --help)" ;;
    *) if [[ -z "$port" ]]; then port="$1"; else specs+=("$1"); fi ;;
  esac
  shift
done
[[ -n "$port" ]] || { usage >&2; exit 2; }
muni_check_port "$port" "$allow_3000"
((${#specs[@]} > 0 || all || affected)) || muni_die "name at least one spec (or --affected, or --all for the whole suite)"
((all && affected)) && muni_die "--all and --affected exclude each other"
[[ -z "$base_rev" ]] || ((affected)) || muni_die "--base only goes with --affected"

root="$(muni_repo_root)"
cd "$root"

if ((affected)); then
  affected_args=(--paths --max "$max")
  [[ -n "$base_rev" ]] && affected_args+=(--base "$base_rev")
  affected_out="$(node "$script_dir/affected-specs.mjs" "${affected_args[@]}")" ||
    muni_die "could not select the affected specs"
  [[ -n "$affected_out" ]] && mapfile -t affected_specs <<<"$affected_out" && specs+=("${affected_specs[@]}")
  if ((${#specs[@]} == 0)); then
    echo "e2e: nothing to run"
    if ((stop_after)); then "$script_dir/serve.sh" stop "$port" >&2 || true; fi
    exit 0
  fi
fi

resolved=()
for spec in "${specs[@]}"; do
  file="${spec%%:*}" suffix=""
  [[ "$spec" == *:* ]] && suffix=":${spec#*:}"
  for candidate in "$file" "tests/e2e/$file" "tests/e2e/$file.spec.ts"; do
    if [[ -f "$candidate" ]]; then file="$candidate"; break; fi
  done
  resolved+=("$file$suffix")
done

eval "$("$script_dir/playwright-libs.sh" --print-env --quiet)"

# Wishlist share links (018) need a key: a fixed one, test only, never production. Must match
# E2E_SHARE_LINK_SECRET in playwright.config.ts (CI starts its server from there).
e2e_share_link_secret="e2e-only-never-production-0123456789abcdefg"
serve_args=(start "$port" --prod --build-if-stale --restart --env "COVER_FETCHER=$covers"
  --env "SHARE_LINK_SECRET=$e2e_share_link_secret")
((shared_db)) || serve_args+=(--isolated-db)
((allow_3000)) && serve_args+=(--allow-3000)
"$script_dir/serve.sh" "${serve_args[@]}" >&2 || muni_die "could not start the server on $port"

# Four workers took 55 s where two took 77 s, with other agents running (2026-12-22).
if [[ -z "$workers" ]]; then
  cores="$(nproc)"
  load="$(cut -d. -f1 /proc/loadavg 2>/dev/null || echo "$cores")"
  workers=2
  ((cores >= 8 && load < cores * 5 / 4)) && workers=4
fi
[[ " ${specs[*]} " == *-perf[.\ ]* ]] && ((!affected)) && perf=1

out="$MUNI_TMP/muni-e2e-$port"
mkdir -p "$out"
rm -rf "$out/html" "$out/report.json"
pw_args=(test "${resolved[@]}" --workers "$workers" --retries "$retries" --output "$out/test-results"
  "--reporter=line,json,html")
((perf)) || pw_args+=(--project=chromium)
[[ -n "$grep_re" ]] && pw_args+=(--grep "$grep_re")
((${#extra[@]} == 0)) || pw_args+=("${extra[@]}")

echo "e2e: running ${resolved[*]:-all specs} on http://localhost:$port (workers $workers, retries $retries)…" >&2
started=$SECONDS
rc=0
env -u CI \
  PLAYWRIGHT_SKIP_WEBSERVER_BUILD=1 PORT="$port" APP_URL="http://localhost:$port" \
  PLAYWRIGHT_JSON_OUTPUT_NAME="$out/report.json" PLAYWRIGHT_HTML_OUTPUT_DIR="$out/html" \
  PLAYWRIGHT_HTML_OPEN=never \
  npx playwright "${pw_args[@]}" >"$out/run.log" 2>&1 || rc=$?

summary_rc=0
node - "$out/report.json" "$root" "$((SECONDS - started))" <<'EOF' || summary_rc=$?
const fs = require("node:fs");
const path = require("node:path");
const [reportPath, root, seconds] = process.argv.slice(2);
if (!fs.existsSync(reportPath)) {
  console.log("e2e: no JSON report (Playwright failed before running tests)");
  process.exit(1);
}
const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
const files = new Map();
const firstLine = (s) => (s ?? "").replace(/\u001b\[[0-9;]*m/g, "").split("\n").find((l) => l.trim()) ?? "";
function walk(suite, file) {
  const f = suite.file ?? file;
  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests ?? []) {
      const entry = files.get(f) ?? { passed: 0, failed: 0, flaky: 0, skipped: 0, failures: [] };
      const status = test.status;
      if (status === "expected") entry.passed++;
      else if (status === "flaky") { entry.flaky++; entry.failures.push(`flaky: ${spec.title}`); }
      else if (status === "skipped") entry.skipped++;
      else {
        entry.failed++;
        const last = test.results?.[test.results.length - 1];
        entry.failures.push(`failed: ${spec.title} — ${firstLine(last?.error?.message)}`.slice(0, 220));
      }
      files.set(f, entry);
    }
  }
  for (const child of suite.suites ?? []) walk(child, f);
}
for (const suite of report.suites ?? []) walk(suite, suite.file);
const totals = { passed: 0, failed: 0, flaky: 0, skipped: 0 };
for (const [file, e] of [...files.entries()].sort()) {
  for (const k of Object.keys(totals)) totals[k] += e[k];
  const verdict = e.failed ? "FAIL " : e.flaky ? "FLAKY" : "PASS ";
  const parts = [`${e.passed} passed`];
  if (e.failed) parts.push(`${e.failed} failed`);
  if (e.flaky) parts.push(`${e.flaky} flaky`);
  if (e.skipped) parts.push(`${e.skipped} skipped`);
  console.log(`${verdict} ${path.join("tests/e2e", file)}  (${parts.join(", ")})`);
  for (const line of e.failures.slice(0, 5)) console.log(`        ${line}`);
}
for (const error of report.errors ?? []) console.log(`ERROR ${firstLine(error.message)}`.slice(0, 220));
console.log(
  `e2e: ${totals.passed} passed, ${totals.failed} failed, ${totals.flaky} flaky, ${totals.skipped} skipped in ${seconds}s`,
);
if (files.size === 0) console.log("e2e: no test ran (check the spec names)");
process.exit(totals.failed || (report.errors ?? []).length || files.size === 0 ? 1 : 0);
EOF

echo "report: $out/html/index.html  (log: $out/run.log, server log: $MUNI_TMP/muni-serve-$port.log)"
if ((stop_after)); then "$script_dir/serve.sh" stop "$port" >&2 || true; fi
if ((rc != 0 || summary_rc != 0)); then exit 1; fi
