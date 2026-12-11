# Developer tooling

Scripts that replace the mechanical steps every agent and every merge used to redo by hand.
Each prints a short verdict plus where the full log is, so reading the result takes five
lines, not five hundred. All of them answer `--help`.

| Task | Command | yarn alias |
| --- | --- | --- |
| Merge an agent branch into main, check, push | `scripts/integrate-branch.sh <branch>` | `yarn integrate <branch>` |
| Run the app on a port | `scripts/dev/serve.sh start <port>` | `yarn serve start <port>` |
| Run e2e specs | `scripts/dev/e2e.sh <port> <spec…>` | `yarn e2e <port> <spec…>` |
| Screenshot routes | `node scripts/dev/shoot.mjs --port <p> --out <dir> <route…>` | `yarn shoot …` |
| Own test database | `eval "$(scripts/dev/test-db.sh <name>)"` | |
| Chromium without sudo | `source scripts/dev/pw-env.sh` | |
| New use case + failing test | `node scripts/dev/scaffold.mjs use-case <area> <name>` | `yarn scaffold …` |

## Rules for parallel agents

- **Own port.** Each agent gets a port from the orchestrator (3501, 3502, …). **Never use
  3000**: it is the owner's own dev server. The scripts refuse it unless `--allow-3000`.
- **Own databases.** `e2e.sh` serves from `muni_app_e2e_<port>` (created and migrated on
  demand); unit/integration runs use `eval "$(scripts/dev/test-db.sh <agent>)"`
  (`muni_test_<agent>`). Integration tests create a fresh schema per test, so a new test
  database needs no migration.
- **Covers.** e2e servers always run with `COVER_FETCHER=fixture` (offline PNGs) unless
  `--real-covers`. The cover cache lives in the app database: never let fixture and real
  covers share one (`covers.spec` asserts `image/png`), which is why e2e keeps its own
  database. `--shared-db` exists but shares that cache with every dev server.
- **Share links (018).** e2e servers always get `--env SHARE_LINK_SECRET=<fixed value>`, a
  test-only key (never production) also set in `playwright.config.ts` for CI, so wishlist links
  work and keep the same signature across runs. Any other `serve.sh` server has sharing off
  (the app says so) unless you pass that `--env` yourself; `scripts/smoke-compose.sh` stays
  without it on purpose, proving the stack starts green with sharing off.
- **Mailpit is shared.** Never `DELETE /api/v1/messages`: it wipes other runs' magic links
  ("No magic link received"). Use `signIn` / `requestMagicLink` / `clearMailFor` from
  `tests/e2e/list-helpers.ts`; they delete and read only one unique recipient's mail, sent
  at or after the request.
- **Kill by PID, never by pattern.** No `pkill -f next`. `serve.sh stop <port>` kills only the
  PID it started (checked against the process listening on the port) and refuses otherwise.
- **Test emails** use the `.test` domain.

## integrate-branch.sh

```
scripts/integrate-branch.sh <branch> [--no-push] [--keep-worktree]
scripts/integrate-branch.sh --continue
scripts/integrate-branch.sh --checks-only [--base <rev>]
```

Run from the main checkout on `main` with no tracked changes (untracked `AGENTS.md`,
`.claude/` are fine).

1. **Merge.** Fast-forward when main is an ancestor of the branch, otherwise cherry-pick the
   branch's own commits (`merge-base..branch`, skipping commits main already has). On a
   conflict it stops, leaves the repo conflicted and lists the files: resolve, `git add`,
   then `--continue` (it runs `git cherry-pick --continue` for you, as often as needed).
   Before merging it fetches origin and refuses when local main is behind `origin/main`.
2. **Checks**, each in its own log under `${TMPDIR:-/tmp}/muni-integrate-<branch>-<time>/`:
   `typecheck` and `yarn lint` (`eslint . --max-warnings 0`, the CI command: a warning fails it) (in parallel), `prettier
   --check` on the files the merge changed, `vitest run` (host zone Pacific/Auckland) and
   `TZ=UTC vitest run` against `muni_test_integrate_<checkout>` (one database per checkout, so parallel worktrees never share it), then `yarn build`. A failing test file
   is rerun alone up to twice: if it then passes it is reported **FLAKY** (not a failure).
3. **Green:** `git fetch origin`, `git push origin main` (never forced), then
   `git worktree remove --force` on the branch's worktree and `git branch -D` (skip both with
   `--keep-worktree`; `--no-push` stops after the checks).

Red: main keeps the merged commits locally (not pushed). Commit a fix on main and run
`--continue` (it reruns the checks, then pushes and cleans up), or undo with the printed
`git reset --hard`. `--continue` refuses uncommitted changes: the checks must see exactly
what gets pushed. Exit codes: 0 green, 1 check failed, 2 usage/precondition, 3 conflict,
4 push rejected (`git pull --rebase origin main`, then `--continue`).

```
integrate: agent-red → main (fast-forward, 1 new commit(s) on main)
checks running (logs: /tmp/muni-integrate-agent-red-20261209-223611)…
  typecheck   OK      (…/typecheck.log)
  eslint      OK      (…/eslint.log)
  prettier    OK    (2 changed files)  (…/prettier.log)
  vitest      FAIL  tests/unit/zz-fail.test.ts | FLAKY tests/unit/zz-flaky.test.ts [1661/1663 passed, 2 failed, 0 skipped]  (…/vitest.log)
  vitest-utc  FAIL  tests/unit/zz-fail.test.ts [1662/1663 passed, 1 failed, 0 skipped]  (…/vitest-utc.log)
  build       OK      (…/build.log)
verdict: RED — main has the merged commits locally (not pushed).
```

A full green run takes about 45 s on the dev machine.

## serve.sh

```
scripts/dev/serve.sh start <port> [--prod|--dev] [--build|--build-if-stale] [--isolated-db]
                                  [--env KEY=VALUE]... [--restart] [--no-migrate] [--timeout SEC]
scripts/dev/serve.sh stop <port>
scripts/dev/serve.sh status <port>      # exit 0 ours, 3 stopped, 4 port used by something else
```

Starts the app from the current working tree in the background with `PORT=<port>` and
`APP_URL=http://localhost:<port>` (otherwise magic links point at :3000). Other variables come
from the environment, then `.env.local` (parsed, never sourced; a worktree without one uses
the main checkout's), then `.env.example`. Runs `yarn migrate:up` first (a failure on the
shared database is a warning, on an isolated one an error), waits until the server answers
and prints the URL.

- `--prod` (default) runs `next start` on the existing `.next` (built when missing; `--build`
  forces a rebuild, `--build-if-stale` rebuilds only when sources changed since the last
  build — tests, docs, specs and scripts are ignored). `next start` works with
  `output: "standalone"` but logs a warning; that is expected. `--dev` runs
  `next dev --webpack`; its first request compiles, so allow time.
- `--isolated-db` serves from `muni_app_e2e_<port>`.
- Idempotent: an identical server already on the port is reused; different settings or an
  older build need `--restart` (or `stop`).
- Files: `${TMPDIR:-/tmp}/muni-serve-<port>.{log,pid,state}`. Stale pid files (reboot) are
  harmless: `status` reports stopped and `start` replaces them.

Do not rebuild a tree (`--build`, `yarn build`) while another of its servers is running: it
serves from the same `.next`.

## e2e.sh

```
scripts/dev/e2e.sh <port> <spec…|--all> [--workers N] [--retries N] [--grep RE]
                   [--shared-db] [--real-covers] [--stop] [-- <extra playwright args>]
```

Sets up Chromium (`pw-env.sh`), rebuilds when the sources changed since this tree's last
build, ensures a prod server on the port (`serve.sh --isolated-db --env COVER_FETCHER=fixture
--env SHARE_LINK_SECRET=<test-only key>`, restarted when stale), then runs Playwright with `PLAYWRIGHT_SKIP_WEBSERVER_BUILD=1`.
Specs may be given as `navigation`, `navigation.spec.ts` or a path (`file:line` works). Defaults:
2 workers (the machine is shared) and 1 retry, so a test passing on retry is reported FLAKY.
The server stays up for the next run unless `--stop`.

```
PASS  tests/e2e/auth.spec.ts  (7 passed)
FAIL  tests/e2e/lists.spec.ts  (4 passed, 1 failed)
        failed: edits a recipe and persists … — Error: No magic link received for …
e2e: 35 passed, 1 failed, 0 flaky, 0 skipped in 56s
report: /tmp/muni-e2e-3501/html/index.html  (log: /tmp/muni-e2e-3501/run.log, server log: …)
```

Output lives in `${TMPDIR:-/tmp}/muni-e2e-<port>/` (`run.log`, `report.json`, `html/`,
`test-results/` with traces), so two runs in one tree never clobber each other.

## shoot.mjs

```
node scripts/dev/shoot.mjs --port <p> --out <dir> [--email designer-demo@muni.test]
     [--variants mobile-light,mobile-dark,desktop-light] [--steps <module.mjs>] <route…>
```

Signs in through the magic link (Mailpit search by recipient and send time; it never deletes
mail), then captures each route in each variant: `mobile-*` 390×844 @3x with touch,
`desktop-*` 1440×900 @1x; `*-dark` sets `prefers-color-scheme` and the app's own theme
(`localStorage["muni-theme"]`, applied before the page scripts run). The viewport grows to
the document height (and to viewport-tall panes that scroll on their own, like the desktop
sidebar) so the fixed bottom nav sits at the real bottom. The Next dev overlay is hidden,
service workers are blocked (`--allow-sw` to keep them), it waits for network idle, fonts and
images, and disables animations. Files: `<NN>-<route-slug>-<variant>.png`, listed on stdout.

The demo account's data lives in the shared dev database, so start the server without
`--isolated-db` (`serve.sh start 3501`). A `--steps` module runs after each navigation:

```js
// open-quick-add.mjs
export default async (page, { route, variant }) => {
  if (route === "/") await page.getByTestId("nav-quick-add").click();
};
```

## test-db.sh

`eval "$(scripts/dev/test-db.sh <name>)"` creates `muni_test_<name>` when missing (node + pg
from `node_modules`, `psql` as fallback; no docker exec needed) and exports
`TEST_DATABASE_URL`. `--app` creates and migrates `muni_app_<name>` and exports
`DATABASE_URL` instead.

## pw-env.sh / playwright-libs.sh

`source scripts/dev/pw-env.sh` (bash or zsh) exports `LD_LIBRARY_PATH` for Playwright's
Chromium. `playwright-libs.sh` installs the browser when missing (`npx playwright install
chromium`), runs `ldd` on the Chromium binaries and, for each missing library (on this
WSL/Debian machine: libnspr4, libnss3), extracts its Debian package without sudo
(`apt-get download` + `dpkg -x`) into `${XDG_CACHE_HOME:-$HOME/.cache}/muni/playwright-libs`.
`--probe` launches headless Chromium once to prove it works. `e2e.sh` and `shoot.mjs` call it
themselves.

## scaffold.mjs

`node scripts/dev/scaffold.mjs use-case books archive-book` writes
`src/application/books/archive-book.ts` (`ArchiveBookInput`, a discriminated
`ArchiveBookResult`, `ArchiveBookDeps` with injected ports, `createArchiveBook(deps)`) and
`tests/unit/books/archive-book.test.ts`, whose first test fails until the use case is
implemented. It never overwrites files.

## Worktree setup

A fresh worktree has no `node_modules` and no `.env.local`: run
`yarn install --frozen-lockfile --prefer-offline` (about 8 s from the yarn cache). The scripts
read the main checkout's `.env.local` themselves.
