# Tasks: Ouverture rapide (023)

**Input**: `/specs/023-ouverture-rapide/`

**Prerequisites**: 001–022 on `main` (they are). Design docs: [spec.md](spec.md), [plan.md](plan.md).

**Task IDs**: **T2301–T2399** (the feature 023 band).
- `[P]` = can run in parallel (different files, no dependency).
- `[USn]` = user story.
- **Tests come first** and must fail before the task they cover.

**E2E rules**: the same as 016–022.
- Run through `scripts/dev/e2e.sh <port> <spec…>` (production build, its own database), viewport **390 × 844**.
- Slow networks go through `tests/e2e/slow-network-helpers.ts` (T2302). Never use fixed sleeps.
- Wait for the real signal (a row, an empty outbox, a cached page) before you reload or check.
- Timing thresholds live in the `perf` project. The main suite checks structure only.

**Integration rules**: `scripts/integrate-branch.sh <branch>`. A file that fails once is rerun alone before concluding.

**No migration and no IndexedDB version change** in this feature.

---

## Phase 1: Setup

- [x] T2301 [P] Add the i18n key `session.opening` (« Ouverture de Muni… ») in `src/i18n/fr.json` (a small additive edit).
- [x] T2302 [P] Write the e2e helper `tests/e2e/slow-network-helpers.ts`:
  - `holdRequests(context, { match, delayMs | forever })` holds the matched requests;
  - `recordRequests(context, match)` returns each request's start and end times relative to a mark;
  - a short doc comment covers the navigation-preload caveat ([plan § Testing](plan.md#testing-strategy)).
- [x] T2303 Timing checks, tagged `@perf` so they run in the `perf` project, which CI runs on every push: each story adds its own file **once it passes**, never a failing one. US1 adds `tests/e2e/launch-perf.spec.ts` (SC-001: local content under 1 s with requests held 5 s); US2 adds `tests/e2e/sync-perf.spec.ts` (SC-002: sync under 1.5 s at 400 ms, under 0.8 s at 150 ms); US3 adds `tests/e2e/pages-perf.spec.ts` (SC-004: cold launch and the four tabs under 1 s with page requests held 5 s). Each records the before and after numbers in its commit message (baseline in spec.md). Depends on T2302.
  - US1 done: `launch-perf.spec.ts`, 5 087 ms before, 90 ms after (best of 3, local production build).

---

## Phase 2: User Story 1 — Local data first (P1) 🎯 MVP

**Goal**: a device that holds the account shows its data at once. The session check runs in the background, with a time limit.

**Independent test**: `launch-local-first.spec.ts`.

- [x] T2304 [P] [US1] Write unit tests in `tests/unit/session-open.test.ts` (failing first):
  - `openLocal()`: no id → `needs-server`; blank id → `needs-server`; id plus the sign-in mark → `needs-server`; id → `local`.
  - `confirm()`: same outcomes as today's `open()` in every case (same account, 401, another account → `restarting`, unreachable, offline); it clears the mark on every outcome.
- [x] T2305 [P] [US1] Write unit tests for `auth-gateway.ts` (failing first). A `fetch` that never answers ends after 10 s (fake timers) with `RemoteStoreError("network")`. `TimeoutError` and `AbortError` both map to network.
- [x] T2306 [US1] Split `src/application/session.ts` into `openLocal()` and `confirm()` per [plan § Session use case](plan.md#session-use-case). Keep `open()` as `confirm()` for existing callers until T2311. Depends on T2304.
- [x] T2307 [US1] Add `AbortSignal.timeout(10_000)` to `currentSession()` and extend `isNetworkFailure` if needed. Depends on T2305.
- [x] T2308 [P] [US1] Write tests (failing first) that each sign-in path sets the meta key `signInPending` before it leaves for the app: the code form, the `/auth/verify` confirm and the Google start. Also test that a failing meta write never blocks the sign-in.
- [x] T2309 [US1] Set the sign-in mark on each sign-in path. List the paths from `src/app/(auth)` and `src/app/auth`. Depends on T2308.
- [x] T2310 [US1] Write e2e `tests/e2e/launch-local-first.spec.ts` (failing first), covering US1 scenarios 1–6:
  - local data with requests held 5 s;
  - a hold that never answers, then offline behaviour;
  - 401 → the banner over the page already shown;
  - another account through a real second sign-in → never shown, never pushed, then the wipe;
  - the first sign-in shows the waiting screen, not a blank page;
  - a write before the check answers leaves with the first sync.
- [x] T2311 [US1] Rewrite `src/components/SessionGate.tsx` per [plan § Session use case](plan.md#session-use-case):
  - render at once on `local`;
  - run `confirm()` in the background, then `startClientSync()` only after it;
  - on `needs-server`, show the waiting screen (D5, 300 ms, `role="status"`, reduced motion).

  Remove `open()` once nothing calls it, and add a component test. Depends on T2306, T2307, T2309, T2310.
- [x] T2312 [US1] Rerun the neighbouring specs: auth, sign-out-wipe, sync, sync-status, app-update, and the `*-two-devices` specs. Fix any test that relied on the blank screen so that it waits for the state it checks (FR-014). Then run `integrate-branch`; **US1 merges alone**.

---

## Phase 3: User Story 2 — A shorter sync (P2)

**Goal**: one sync run takes about one round trip, and a stalled request never leaves « Synchronisation… » on screen.

**Independent test**: `sync-parallel.spec.ts`.

- [x] T2313 [P] [US2] Write unit tests for `runSyncEngines` (failing first), with deferred fake engines:
  - every engine starts before any ends;
  - one rejected engine leaves the others to finish, and the status ends `idle` or `offline`;
  - every engine paused → one scheduler pause and `paused`;
  - the status sequence is unchanged;
  - `createSyncRunner` still joins and flushes as before.
- [x] T2314 [P] [US2] Write unit tests for the sync request time limit (failing first). In `remote-store.ts` and in any other sync `fetch` under `src/adapters/http/`, a request that never answers ends after 20 s as a network error, and the caller's signal still aborts.
- [x] T2315 [US2] Write e2e `tests/e2e/sync-parallel.spec.ts` (failing first), covering US2 scenarios 1–5:
  - with 400 ms per request, every group's pull starts before the first one ends;
  - writes waiting in three groups all reach the server, and a second device sees them;
  - one group held forever → the others finish, the status leaves « Synchronisation… », and the write arrives once the hold is lifted, exactly once;
  - 401 everywhere → one « Synchronisation en pause »;
  - sign-out with pending writes still counts right.
- [x] T2316 [US2] Audit shared state between engines per [plan § Parallel groups](plan.md#parallel-groups):
  - pull cursors and meta keys;
  - stores written by two engines;
  - the HLC clock, quarantine and the status publisher.

  Record the findings in the plan, add a unit test for each shared record found, and make it safe.
- [x] T2317 [US2] Run the engines with `Promise.allSettled` in `src/composition/sync-run.ts`. Keep `peoplePlaces.idle()` before and the achievement and `maintain()` calls after in `src/composition/client.ts` (FR-010). Depends on T2313 and T2316.
- [x] T2318 [US2] Add `SYNC_REQUEST_TIMEOUT_MS = 20_000` to every sync request, merged with any caller's signal (FR-011). Depends on T2314.
- [x] T2319 [US2] Rerun the neighbouring specs: sync, sync-status, every `*-two-devices` spec, sign-out-wipe, composition-stages, people-tidy and the 019/020/021/022 sync specs. Fix any test that waited for `data-state="syncing"` so that it waits for its real outcome. Then run `integrate-branch`; **US2 merges alone**.

---

## Phase 4: User Story 3 — Pages from the device (P3)

**Goal**: the current build's pages open from the device, and a page never mixes two builds.

**Independent test**: `launch-pages-from-device.spec.ts` and `app-update.spec.ts`.

- [x] T2320 [US3] Write the e2e specs (failing first):
  - `tests/e2e/launch-pages-from-device.spec.ts` covers US3 scenarios 1, 2 and 4: a cold launch and the four tabs with page requests held 5 s; a dynamic page never stored waits at most 2 s before a stored copy; offline as today;
  - extend `tests/e2e/app-update.spec.ts` for scenario 3 and SC-005: build A installed, build B served, « Recharger », then every tab's chunks belong to B.
- [x] T2321 [P] [US3] Write unit tests for `src/composition/static-app-routes.ts` (failing first):
  - the list from a fixture tree, with route groups stripped and dynamic segments skipped;
  - the real tree gives today's prerendered set: `/`, `/library`, `/souvenirs`, `/pratiques`, … (2026-12-17);
  - a guard that fails when a listed page file uses `cookies()` or `headers()`.
- [x] T2322 [US3] Implement the route lister, `BUILD_ID` (the CI commit sha, else a UUID per build) and `generateBuildId` in `next.config.ts`. Then add `additionalPrecacheEntries` in `src/composition/service-worker-options.ts`, and check that a precached `/` answers a navigation to `/` while `/?…` still reaches the network. Depends on T2321.
- [x] T2323 [P] [US3] Write unit tests for `src/app/sw-runtime-caching.ts` (failing first):
  - the dynamic-page rule uses `NetworkFirst`, a 2 s timeout and the cache `pages-${BUILD_ID}`;
  - the order is covers, private APIs, then 023's page rules, then `defaultCache`;
  - private APIs stay network-only;
  - the cleanup helper deletes `pages-*` and `pages-rsc-*` caches of other builds and keeps its own and the covers cache.
- [x] T2324 [US3] Implement the page rules and the cleanup on `activate` in `src/app/sw.ts` and `src/app/sw-runtime-caching.ts`. Then:
  - measure and choose the RSC approach ((a) or (b) in [plan § Pages the device lacks](plan.md#pages-the-device-lacks-and-rsc-payloads)) against SC-004, and record the choice with its numbers in the plan;
  - decide on navigation preload (off unless a measurement favours it).

  Depends on T2320, T2322 and T2323.
- [x] T2325 [US3] Rerun the neighbouring specs: app-update, covers, wishlist-share-leak, sign-out-wipe, auth, composition-stages, and every spec that reloads offline. Then run `integrate-branch`; **US3 merges alone**. (2026-12-17: neighbours and the 43 offline specs green on Serwist 9.6.0, retries 0; merged at 74c22a5.)

---

## Phase 5: Polish and rollout

- [x] T2326 [P] Add amendment notes to `specs/001-typed-lists-companion/contracts/auth-api.md` (§ Session and token rules: « 023: local data shows before this answer ») and to 001 FR-015 (« 023: groups in parallel, time-limited requests »). Update the 023 spec status.
- [x] T2327 [P] Check the waiting screen for a11y: axe on the waiting screen and on the re-auth banner shown over a page, plus reduced motion. (2026-12-17: `tests/e2e/launch-a11y.spec.ts`. axe found nothing serious in either theme; the fade is off under reduced motion; the banner link takes a visible focus. One fix: the waiting line and the banner now share one polite live region that is on the page before either message, since the banner now arrives over a page already on screen and a region inserted already filled is often not read aloud.)
- [x] T2328 Run `launch-perf.spec.ts` (SC-001, SC-002, SC-004) and the SC-010 Aujourd'hui budget (< 1 000 ms at 4× CPU) in the `perf` project, alone. Record the numbers in the spec's Clarifications table next to the baseline. (2026-12-17: `launch-perf`, `sync-perf`, `pages-perf` and the SC-010 test of `today.spec.ts`, one worker, twice, all within budget, retries 0; numbers in [spec § Clarifications](spec.md#clarifications).)
- [x] T2329 Run `scripts/integrate-branch.sh --checks-only --base main` and the full e2e suite, then confirm full CI (including e2e) is green on `main`. (2026-12-17: full CI with e2e green at d50f750; the full suite runs in CI only.)
- [x] T2330 Do the rollout check after the deploy (owner or orchestrator, with the private operations notes; nothing server-specific in the repo): (2026-12-17: deploy d50f750; the owner saw their data at once on 4G; app healthy, no errors logged. The app keeps no request log, so 4xx/5xx and request rates were not counted.)
  - the owner opens Muni on 4G on their phone and sees their data at once (SC-007);
  - the app logs show no new 4xx or 5xx on `/api/auth/session` or `/api/sync/*`;
  - the request rate per device is unchanged (the same requests, only earlier).

---

## Dependencies and order

- **US1 → US2 → US3.** Each story merges alone with green CI; there is no release gate, since nothing changes in the wire or schema.
- Phase 1 comes before everything else: T2303 needs T2302.
- **Inside US1**: T2304 → T2306; T2305 → T2307; T2308 → T2309; then T2310 → T2311 → T2312.
- **Inside US2**: T2313 and T2316 → T2317; T2314 → T2318; T2315 before both; T2319 last.
- **Inside US3**: T2321 → T2322; T2323 → T2324; T2320 before both; T2325 last.
- **Phase 5**: after the three stories. T2330 after the deploy.

## Parallel opportunities

- T2301 and T2302.
- In US1: T2304, T2305 and T2308.
- In US2: T2313 and T2314.
- In US3: T2321 and T2323.
- US2 can start in its own worktree while US1 is in review: they touch different files, except `client.ts`, which only US2 edits.
