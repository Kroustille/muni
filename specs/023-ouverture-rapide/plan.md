# Implementation Plan: Ouverture rapide (023)

**Spec**: [spec.md](spec.md) · **Tasks**: [tasks.md](tasks.md) · **Created**: 2026-12-17

## Summary

There are three independent changes. Each can be built, tested and merged on its own:

| Story | Change | Main files |
|---|---|---|
| US1 (P1) | Open on local data, then check the session in the background, with a time limit. A sign-in mark makes the open right after a sign-in wait. | `src/application/session.ts`, `src/components/SessionGate.tsx`, `src/adapters/http/auth-gateway.ts`, the sign-in pages |
| US2 (P2) | The sync groups run at the same time, and every sync request has a time limit. | `src/composition/sync-run.ts`, `src/adapters/http/remote-store.ts` and every sync store's `fetch` |
| US3 (P3) | The current build's pages are stored on the device and opened from it. Page caches are tied to the build. | `src/app/sw.ts`, `src/app/sw-runtime-caching.ts`, `src/composition/service-worker-options.ts`, `next.config.ts` |

**No migration, no IndexedDB version change, no wire change, no server change.** The sign-in mark is one more key in the existing meta store.

## Technical context

- Next.js 16.5 (App Router; pages under `src/app/(app)` are prerendered: `.next/prerender-manifest.json` lists `/`, `/library`, `/souvenirs`, `/pratiques`… as of 2026-12-17). Serwist (`@serwist/next`), whose precache today holds `_next/static` chunks and `public/` files, **no page HTML**.
- Pages and their RSC payloads go to Serwist's `defaultCache` rules: `NetworkFirst` **without** `networkTimeoutSeconds`. Navigation preload is on (`src/app/sw.ts`).
- `SessionGate` renders `null` until `session.open()` resolves. With a stored user id and `navigator.onLine`, `open()` awaits `gateway.currentSession()` (`fetch("/api/auth/session")`, no time limit).
- `runSyncEngines` (`src/composition/sync-run.ts`) awaits each engine in turn. Ten engines (cookbooks, items, book quotes, film quotes, fitness, music practice, plants, memories growth, code projects, people and places): one pull each at least. Push is skipped when the outbox is empty (`engine.ts`).
- Sync stores share `src/adapters/http/remote-store.ts` (one `fetch` call). Check every other `fetch(` under `src/adapters/http/` when adding the time limit.

## US1 — Local data first

### Session use case

Split `open()` into two steps that the gate composes:

- `openLocal(): Promise<{ status: "local"; userId: string } | { status: "needs-server" }>` reads the meta store only. It returns `local` when a stored user id exists and no sign-in mark is set. It returns `needs-server` otherwise: no user id, a blank user id, or the mark set.
- `confirm(): Promise<OpenResult>`: today's `open()` logic, unchanged in outcomes. On every outcome it clears the sign-in mark (`restarting` wipes the meta store anyway).

`SessionGate`:

1. `openLocal()`. On `local`, render the children at once (`reauthRequired: false`), then run `confirm()` in the background:
   - `ready` → `startClientSync()`, then set `reauthRequired` from the result;
   - `restarting` → today's wipe and reload;
   - `sign-in-required` cannot happen with a stored id, so redirect as today if it ever does.
2. On `needs-server`: the waiting screen (D5) after 300 ms, then `confirm()` as today, then render.

FR-003 holds because `startClientSync()` still runs only after `confirm()`. Local writes made meanwhile wait in their outboxes, as offline writes do.

### Time limit on the session check

In `auth-gateway.ts`, `currentSession()` uses `AbortSignal.timeout(10_000)`. A `TimeoutError` or `AbortError` must map to `RemoteStoreError("network")`. Check `isNetworkFailure`, and add the two names if it doesn't cover them. That way `isUnreachable` takes today's offline path.

### Sign-in mark

Meta key `signInPending` (`"1"` or absent):

- **Set** by the client just before it leaves for the app:
  - the code form on `/sign-in`, before it loads `/`;
  - the confirm form on `/auth/verify`, on submit;
  - the Google button, before redirecting to the provider.

  Each sign-in route that ends on `/` must be covered. List them from `src/app/(auth)` and `src/app/auth`.
- **Read** by `openLocal()`.
- **Cleared** by `confirm()`.

Under the hood, the meta store is the same IndexedDB the app reads, and the sign-in pages already run client code. A failure to write the mark must not block the sign-in. Without the mark, the worst case is today's behaviour minus the wait: the other account's check still wipes before any push.

### Waiting screen (D5)

A full-height `bg-fond` view with the Muni mark (the app icon SVG) and a visually hidden `role="status"` line « Ouverture de Muni… » (new key `session.opening`). It appears after 300 ms, so a fast answer shows nothing. Respect reduced motion: no animation, or a gentle fade at most.

### As built (US1, 2026-12-17)

- **The mark is cleared once the server answered**, as the spec says. An offline or unreachable check keeps it, so the next open asks the server again. On `restarting`, it leaves with the wiped database. The meta store has no delete, so « cleared » is the value `""`.
- **The mark is set before the sign-in request**, not after it: the code form marks the device before it posts the code, so the session cookie can never change without the mark. A refused code leaves the mark behind, which costs one waiting open.
- **The mark's wait is bounded** at 1 s (`SIGN_IN_MARK_WAIT_MS`, `src/app/(auth)/sign-in/sign-in-mark.ts`). A failed or hung IndexedDB write lets the sign-in go on.
- **Sign-out waits for a check in progress** before it flushes the outboxes (FR-003). If that check finds another account, the sign-out does nothing more, because the device restarts clean.
- **The time limit uses its own timer and `AbortController`** rather than `AbortSignal.timeout`, so fake timers drive it in unit tests. A stalled check aborts with a `TimeoutError`, which maps to `RemoteStoreError("network")`.
- **The waiting screen** uses `bg-brume` (the app ground; there is no `bg-fond` token) and the `sheet-fade-in` keyframes under `motion-safe` only.
- **The gate's steps** live in `src/components/session-gate-flow.ts`, which has unit tests. The repo has no component-test setup.
- **SC-001**: 5 087 ms before, 90 ms after (`launch-perf.spec.ts`).

## US2 — A shorter sync

### Parallel groups

In `runSyncEngines`, run `const results = await Promise.allSettled(engines.map((e) => e.run()))`. `anyFailed` is then true when any result was rejected. The rest is unchanged: `onStatus("syncing")` before, the paused, failed and idle decision after.

In `client.ts`, `runSync` keeps `await peoplePlaces.idle()` before and the `achievementTriggers` and `peoplePlaces.maintain()` calls after.

**Shared state audit** (task T2316): parallel runs are only safe if no two engines read, modify and write the same IndexedDB record or the same in-memory object. Check these and record the result in this section:

- **Pull cursors.** One meta key per group, or one shared record? A shared record needs a per-key write or a lock.
- **Stores written by two engines.** For example, does the people-places engine touch `items` or `souvenirs` during `run()`, beyond `idle()` and `maintain()`?
- **Shared helpers.** The HLC clock is already shared by every local write, so it must stay safe under concurrency. Also check the quarantine lists and the status publisher.

On the server, foreign keys between synced tables stay inside one group (`code_progress` → `code_project` in code projects, `goal_checkin` → `goal` in memories growth). Each engine keeps its own push-then-pull order.

#### Audit findings (T2316, 2026-12-17)

The audit read every engine's `run()`, the stores and meta keys each one touches, and the server's push checks. Each finding has a unit test (`tests/unit/sync/parallel-groups-shared-state.test.ts`, the item repository contract, `tests/unit/sync-run.test.ts`).

| Shared record | Finding | What makes it safe |
|---|---|---|
| **Pull cursors** | One meta key per group (`pullCursor`, `cookbookPullCursor`, `quotePullCursor`, `movieQuotePullCursor`, `fitnessPullCursor`, `musicPracticePullCursor`, `plantsGardenPullCursor`, `memoriesGrowthPullCursor`, `codeProjectsPullCursor`, `peoplePlacesPullCursor`). The meta store keeps one record per key. | Nothing to change. A test runs the ten groups at once on one database: each key holds its own group's cursor, written once. |
| **Outboxes and data stores** | Each group pushes from, and pulls into, its own object stores (`outbox`/`items`, `cookbookOutbox`/`cookbooks`, `quoteOutbox`/`bookQuotes`…). People and places touch `items`, `souvenirs` and `achievements` only in `idle()` and `maintain()`, which stay before and after the run. | Nothing to change. |
| **The HLC clock (`hlcState`)** | **Unsafe in parallel.** Four groups apply pulled rows through use cases that read the clock, apply their rows, then write the clock they computed (items, cookbooks, book quotes, movie quotes). Two of them at once: the one that ends last wrote over the other's advance. A later local edit could then get a stamp lower than a field it overwrites, and lose to it. Reproduced in a test before the fix. | The IndexedDB meta adapter writes `hlcState` in one transaction that keeps the later clock (`compareHlc`), so the clock never moves back, whoever writes last. |
| **The device id (`deviceId`)** | Read-or-create by the same use cases. On a fresh device, two groups could each create one, the last write winning. Harmless (the id only breaks ties between HLC stamps), but unstable. | The adapter writes `deviceId` once: a later write keeps the stored id. |
| **Quarantine lists** | Local to each engine's run; nothing reads them across groups. | Nothing to change. |
| **Status publisher** | Only `runSyncEngines` publishes during a run: « syncing » once before the groups, one final state after them all. | Nothing to change (test: one `syncing`, one final state, one scheduler pause on 401). |
| **Server references across groups** | **The assumption above is wrong.** Three server checks cross groups: a recipe's `cookbook_id` (items → cookbooks, `assertRecipeCookbookRefs`), a book quote's `book_item_id` and a movie quote's `movie_item_id` (→ items). A row whose parent the server lacks gets 422. In parallel, a recipe could leave before its new cookbook and be **quarantined** (dropped from the outbox), and a quote before its book made the quote engine **push again in a loop** (its row error names the book, not the quote). | `crossGroupReferences` in `sync-run.ts`: items after cookbooks, book and movie quotes after items. The child waits only when both groups have writes waiting, and runs only once the parent has none left (else it waits for the next run). With nothing to send, all ten groups start at once. The items and quote engines also stop for the run, rows kept, on a row error that names none of the rows sent (the loop above, which could already happen before 023 with a book deleted elsewhere). |

Requests out of time: a push or pull page past 20 s is a `RequestTimeoutError` (a network error, so outboxes keep their rows). It ends its group's run without the in-run retry, so a stalled push shows « Synchronisation… » for 20 s, not 41 s (FR-011, SC-003).

### Time limits on sync requests

In `remote-store.ts`, add `signal: AbortSignal.timeout(SYNC_REQUEST_TIMEOUT_MS)` (20 000 ms) to the shared request. Merge it with any caller's signal through `AbortSignal.any`. The abort maps to the existing network error, so the engine keeps its outbox, as it does for an offline failure today. Give the same limit to any sync `fetch` outside the shared helper.

The limit applies to each request: a push, or one pull page. A long first sync with many pages is never cut as a whole.

### Status line

There's nothing to change in `sync-status-display.ts` (016: shown past 1 s, at least 1.5 s). A faster run simply shows it less often. The e2e specs that wait for `data-state="syncing"` may stop seeing it. They must wait for the outcome they check, such as a row arriving or the outbox emptying.

## US3 — Pages from the device

### Precache the build's pages (D4)

- **The list of pages.** A build-time helper `src/composition/static-app-routes.ts` lists the static pages from the file system:
  - it walks `src/app/(app)/**/page.tsx` and also the root pages that load the app shell;
  - it strips route groups `(…)`;
  - it skips any path with a dynamic segment `[…]`.

  Unit-test it against the 2026-12-17 list from `prerender-manifest.json`. The prerender manifest isn't ready when the service worker is bundled, which is why the helper reads the file system.
- **The precache entries.** `service-worker-options.ts` passes `additionalPrecacheEntries: routes.map((url) => ({ url, revision: BUILD_ID }))`.
- **The build id.** `next.config.ts` sets `generateBuildId` to the same `BUILD_ID`: the commit sha when CI provides it, else a random UUID per build. One value then names both the Next build and the page revisions.
- **Serving.** Serwist's precache route then answers those navigations cache-first, ahead of the runtime rules.
- **Check before settling on this.** Confirm that a precached `/` answers a navigation to `/`, and that `?…` queries such as `/?from=…` still reach the network. Serwist's `ignoreURLParametersMatching` only strips `utm_*` and `fbclid`.

### Pages the device lacks, and RSC payloads

- **Dynamic pages** (`/music-practice/compositions/[id]`, `/people/[id]`…): add a rule after the private API rule and before `defaultCache`. It uses `NetworkFirst` with `networkTimeoutSeconds: 2` (D2) and a cache named `pages-${BUILD_ID}`.
- **RSC requests** (`RSC: 1`, in-app navigations). This needs a measurement before settling (task T2324), because the payload depends on the router state (`_rsc` query, `Vary` headers), so a cached copy only fits the exact same request. Candidates:
  - **(a)** `NetworkFirst` with a 2 s timeout and a per-build cache. A miss keeps waiting for the network.
  - **(b)** The same, but on a timeout without a cached answer, the worker answers with a network error. Next's router then falls back to a full navigation, which opens from the precached HTML.

  Pick the option that meets SC-004 on the four bottom-bar tabs. Record the choice and its measurement here.
- **Navigation preload**: turn it off if every launch page is precached. It sends a network request on each navigation, which wastes 4G bandwidth during the sync, and Playwright routes can't see or delay it, which hides slow pages in tests. Keep it only if a measurement shows a gain for dynamic pages.

### Decisions (T2324, measured 2026-12-17)

Local production builds, Playwright Chromium at 390 × 844, page requests (documents and RSC, not `/_next/` nor `/api/`) held 5 s unless stated. "Tabs" are the switches Bibliothèque → Souvenirs → Pratiques (→ Aujourd'hui), timed from the tap to the page's heading.

| Build | Launch `/` | Tabs | Note |
|---|---|---|---|
| Before 023 (main 030b342) | 77–92 ms with requests held, **1.09–1.12 s** at 1 s latency | **10.4 s / 4.9 s** / 0.05 s | The launch waits for navigation preload, which Playwright can't hold; the tabs wait for their prefetch |
| (a), cold prefetch cache | — | 5.3–9.9 s / 0.05–4.9 s / 0.07 s | A missing payload keeps waiting for the network |
| (b), cold prefetch cache, prefetches `CacheFirst` | — | 0.07–2.35 s / 2.35–4.9 s / 0.06–2.38 s | The router waits for a pending prefetch at the tap |
| **Chosen**, cold prefetch cache | 93–117 ms | **2.35–2.37 s** each | First launch of a new build only |
| **Chosen**, prefetches stored | **86–149 ms** (114–127 ms at 1 s latency) | **62–93 ms** | SC-004 (`pages-perf.spec.ts`, best of 3) |

- **RSC: option (b), plus a cap on prefetches.** In Next 16 a tab switch fetches nothing at the tap: it uses the router's per-segment prefetches (`Next-Router-Segment-Prefetch`), and it waits for one that is still pending. So there are three rules, each in a cache named after the build and holding only answers of that build (`x-muni-build` header, below):
  - **Prefetches** (`pages-rsc-prefetch-${BUILD_ID}`): cache-first, since a prefetch of a static page of one build never changes. A miss asks the network for 2 s at most, then fails; the router then navigates in full and the precache answers. A late answer is still stored. Before this cap a tab waited up to 4.9 s.
  - **RSC navigation to a precached page** (`pages-rsc-${BUILD_ID}`): network for 2 s, then the stored payload, then a failure (option (b)).
  - **Other RSC navigations** (dynamic pages, queries): network for 2 s, then the stored payload, else keep waiting for the network (option (a)): a page the device lacks waits as today (FR-007).
- **Documents** the precache lacks (dynamic pages): Serwist `NetworkFirst`, 2 s, `pages-${BUILD_ID}` (as planned).
- **Navigation preload: off.** With 1 s latency, the launch showed Aujourd'hui after 1.09–1.12 s with preload on (response start ~1 s: Serwist's precache answers with the preload response when there is one) and after 114–127 ms with it off (response start 1–2 ms). The state lives on the registration and the worker before 023 turned it on, so the new worker turns it off when it activates.

Deviations from the steps above:

- `@serwist/next`'s `additionalPrecacheEntries` replaces its default list of `public/` files instead of adding to it, so the pages are added by a `manifestTransforms` entry (`appShellPagesTransform`, which fails the build when it finds no page).
- **Typed lists (fix, 2026-12-17).** The owner, on 4G right after a deploy: a tap on Idées from Bibliothèque seemed to wait for « une longue synchronisation ». `/lists/[type]` was one dynamic page, never stored on install: with page requests held, the tap never showed Idées (and after one visit, 2.3 s: the D2 wait, then the copy), while the data itself came from the device in 86 ms. Each list (`/lists/books`, `movies`, `recipes`, `shopping`, `ideas`) is now a static page of its own, stored with the others (39 pages); Bibliothèque → Idées shows in 65–97 ms with page and API requests held (`pages-perf.spec.ts`). Still open: on the first launch of a new build, before the router's prefetches are stored, a tap waits for the pending prefetch, and Bibliothèque queues about a dozen of them (four at a time, each up to D2 when the network stalls).
- The route lister lists the static pages under `(app)` only (34 on 2026-12-17, 39 with the typed lists). `/sign-in` and the other root pages read the request, so they are dynamic. `/more` is a static redirect page and is kept.
- **Build id.** `src/composition/build-id.ts`: `MUNI_BUILD_ID`, else `GITHUB_SHA`, else a random UUID. `next.config.ts` resolves it once and uses it for `generateBuildId`, the page revisions, `process.env.MUNI_BUILD_ID` in the worker bundle, and an `x-muni-build` response header. The CI `build` job has `GITHUB_SHA`; the image gets `--build-arg MUNI_BUILD_ID=${{ github.sha }}` (the Docker context has no `.git`).
- **Old builds are never stored.** A page or payload is stored only when its `x-muni-build` header is the worker's own build (and it is a 200 without redirect). During a deploy, the old worker can't store the new server's pages under its own build's name.
- Serwist's `defaultCache` rules for `pages`, `pages-rsc` and `pages-rsc-prefetch` are dropped: they cached pages of any build under shared names. The cleanup deletes those caches too.

### Page shells (2026-12-23)

**The defect.** Offline, a detail page this device had never opened ended on the browser's own error page: « Commencer » (a brand-new `/fitness/workout/{id}`), a plant opened from its list. Its data was in IndexedDB; only its document was missing.

**The fact it rests on.** The 16 routes of `(app)` with a dynamic segment are client pages that read their id with `useParams()`. The server's documents for two ids are the same, byte for byte, but for the id (3 places: the inlined RSC payload).

- **The build** lists these routes next to the static ones (`listDynamicAppRoutes`) and adds one shell each to the precache: the page of `SHELL_ID`, a constant UUID (`src/composition/page-shells.ts`). A route with a catch-all, or with two dynamic segments, fails the build.
- **Opening one** (`shellFirst`): the worker reads the shell of the address's route, replaces `SHELL_ID` with the id, and answers at once. The worker knows its shells from its own precache manifest: one source.
- **The query** plays no part in choosing the shell: these pages read it in the browser (`useSearchParams`, `location`), as the static pages do. Next takes the address from `location` when it hydrates. A static page beside the route is never taken for an id (`/progression/objectifs/nouveau?x=1`).
- **A tap in the app** asks the network for the RSC payload for at most D2, then fails; the router then opens the page in full, from the shell. Offline it fails at once. The payload itself isn't answered from the device: it depends on the router's state, which the worker would have to imitate.
- **Security.** The id goes into scripts, so only `[A-Za-z0-9][A-Za-z0-9_-]{0,63}` (as written in the address, never decoded) uses a shell. Anything else is left to the server, which escapes it. The CSP has neither nonce nor hash; the shell keeps the server's headers.
- **One build.** A shell is stored only as a 200 of this very build, never a redirect (`shellsOfBuild`); otherwise the install fails and the browser tries again later. While a newer worker waits, the network goes first, then the shell, as for static pages.
- **Always a way to the network.** No shell, one without its id, Cache Storage failing: the rule of before (network for D2, then the copy of an earlier visit).
- **Cost.** 16 requests more at install, 234 KB (55 KB gzipped), beside 220 files and 4.5 MB (1.7 MB gzipped). Launch and tabs unchanged (`launch-perf` 90–95 ms, `pages-perf` launch 114–120 ms, tabs 60–78 ms).
- **Tests.** `page-shells.test.ts`, `sw-runtime-caching.test.ts`, `static-app-routes.test.ts` (each dynamic page draws in the browser and takes nothing else of the request). `offline-details.spec.ts` walks the routes listed from the file system, by address and by tap, « Commencer » to « Terminer » offline, and compares each shell with the server's page. `app-update.spec.ts` covers a newer build that waits.
- **The real upgrade**, run by hand on two builds served in turn (main before the shells, then this one), the browser closed and reopened between them: the new worker stored its 16 shells beside the old build's pages, those went when it took over, and a book opened offline.
- **Undone with it**: « Créer » a project offline opens its page (020 US1-1); it stayed on the list because of this defect.
- **Limits.** A tap offline is a full page load, so a message shown right after it (« Séance supprimée · Annuler ») goes with the old page, as already for static pages. Not run on iOS Safari: WebKit doesn't launch on the build machine; the worker uses only `Response`, `Headers` and Cache Storage, which it used before.

### One build at a time (FR-008)

- **On activate**, the new worker deletes every cache named `pages-*` or `pages-rsc-*` whose suffix isn't its own `BUILD_ID`. Serwist's precache already removes the old build's precached entries.
- **The existing « Recharger » flow** (`app-update-watcher.ts`, `src/adapters/browser/app-updates.ts`) stays as it is. An open tab keeps running the old build's code until it reloads. After the reload, every page comes from the new build's caches.
- **As built: while a newer worker waits** (`newerBuildFirst`, a precache plugin). With `skipWaiting`, the new worker still waits while the old one has a fetch in progress (a slow sync pull, for instance), and the banner can already show. A page opened or reloaded then (« Recharger ») reaches the old worker, whose stored page is the old build. So, while `registration.waiting` is set, a navigation the precache would answer goes to the network instead, which gives the newer build as before 023. Offline, the old build's stored page answers (its own scripts are still in its precache). Scripts and other files are untouched, because the old build's open pages still need them. `app-update.spec.ts` checks both cases, and fails without the plugin.
- **SC-005 check**: an e2e test serves build A, installs it, then serves build B. It accepts « Recharger », then opens each tab and checks that each page's chunk URLs belong to build B. Extend `app-update.spec.ts`, which already swaps service workers.

## Testing strategy

- **Unit (Vitest)**:
  - `openLocal` and `confirm` in every case (no id, blank id, mark set, local, timeout, 401, other account);
  - the gateway timeout mapped to network;
  - `runSyncEngines`: all engines started before any ends, a failure stays isolated, a single pause, the same status sequence;
  - remote-store timeout, with a fake `fetch` that never answers and fake timers;
  - the static route lister;
  - the runtime caching matchers and cache names.
- **E2E (production build, `scripts/dev/e2e.sh`)**:
  - **A shared helper** `tests/e2e/slow-network-helpers.ts`. It holds requests with `context.route`: a fixed delay, or a hold that never answers, matched by path. It also records start and end times.
  - **Caveat**: navigation preload requests bypass `context.route`. Tests of slow pages need preload off (see above), or must delay inside the worker.
  - **Specs**:
    - `launch-local-first.spec.ts` (US1);
    - `sync-parallel.spec.ts` (US2, structural: every pull starts before the first one ends; a hold on one group; the outbox kept);
    - `launch-pages-from-device.spec.ts` (US3);
    - the `app-update.spec.ts` extension (SC-005).
  - **Timing thresholds** (SC-001, SC-002, SC-004) go in the `perf` project, like SC-010, so CI noise can't redden the main suite. The structural checks stay in the main suite.
- **Neighbours to rerun**: auth, sign-out-wipe, sync, sync-status, app-update, the `*-two-devices` specs, covers, wishlist-share-leak, and `composition-stages` (offline reload).

## Constitution check

- Hexagonal boundaries are kept: the timeouts live in the HTTP adapters, the session split in the application layer, and the gate in the UI.
- Offline-first is strengthened: no network answer is needed to show local data.
- Privacy is unchanged:
  - private APIs stay network-only (018);
  - no account data is stored in Cache Storage, because stored pages are the same for every account;
  - the device's writes never leave before the account is confirmed.
- No new dependency.

## Risks

| Risk | Mitigation |
|---|---|
| A page that reads the session on the server is added later and precached | Only pages under `(app)` are listed. A unit test fails when a listed page or a layout above it uses `cookies()`, `headers()`…; since 2026-12-23 also when a page with a dynamic segment isn't a client page |
| Parallel engines race on a shared record | The T2316 audit, with a unit test for each shared key found |
| E2E specs relied on the blank screen or on seeing « Synchronisation… » | Fix them to wait for their real signal (FR-014). Don't add delays |
| Old-build pages served with new code | Per-build cache names, cleanup on activate, and the SC-005 e2e |

## Build order

US1 first: it removes the blank screen on its own. Then US2, then US3. Each story merges alone with green CI. Nothing needs a release gate, because no wire or schema changes.
