# Feature Specification: Ouverture rapide — tes données tout de suite, la synchro en fond

**Feature directory**: `specs/023-ouverture-rapide/`

**Feature Branch**: `023-ouverture-rapide`

**Created**: 2026-12-17

**Status**: Implemented and live (2026-12-17). The three stories were built and deployed on 2026-12-17, each merged alone with green CI: US1 (local data first), US2 (a parallel, time-limited sync) and US3 (pages from the device, merged at 74c22a5). The owner's rollout check is T2330. The owner asked for these three fixes on **2026-12-17** ([Clarifications](#clarifications)). No open question is left. See the [plan](plan.md) and the [tasks](tasks.md) (T2301–T2330). There is no migration and no IndexedDB version change.

**Input**: The owner, in their words: « J'ai un souci sur la PWA mobile : si je suis en 4G, la synchro initiale au lancement est très longue et j'ai l'impression que l'appli est bugguée. Je pense qu'il faut déjà afficher les données locales avant de faire la synchro, et potentiellement faire en sorte que la synchro soit moins longue si possible. » They then asked to add the three proposed fixes to the specs first.

**Depends on**: 001 foundation (session, offline store, sync engines, the service worker); 016 « Aube » (the sync status line, Aujourd'hui); 017, 019, 020, 021 and 022, which added sync groups.

**Amends**:

| Spec item | What 023 changes |
|---|---|
| 001 [auth-api.md § Session and token rules](../001-typed-lists-companion/contracts/auth-api.md#session-and-token-rules) | The app no longer waits for `GET /api/auth/session` before showing local data when the device already holds the account (FR-001 to FR-005). The non-blocking re-auth prompt is unchanged. |
| 001 FR-015 (sync on app open) | Sync still runs on open. The sync groups now run at the same time, and each request has a time limit (FR-009 to FR-013). |
| Service worker (`src/app/sw.ts`, `src/app/sw-runtime-caching.ts`) | The pages of the current version open from the device without waiting for the network (FR-006 to FR-008). The rules for covers (016) and private APIs (018) are unchanged. |

## Clarifications

### Session 2026-12-17 (the owner)

The owner reported the problem and asked to write the fixes into the specs before building them. The diagnosis, measured on 2026-12-17 on a production build, explains why the app feels broken on 4G:

1. **Blank screen at launch.** `SessionGate` renders nothing until `GET /api/auth/session` answers. That request has no time limit, so on a bad connection the screen stays blank as long as the network takes, even though every piece of data is already on the device.
2. **Pages wait for the network.** Navigations and in-app page loads go through Serwist's default `NetworkFirst` rules, which have no time limit. The pages are prerendered and identical for every account, but the service worker never stores them in advance.
3. **The sync runs one request at a time.** One run calls the sync groups one after another: cookbooks, items, book quotes, film quotes, fitness, music practice, plants, souvenirs and growth, code projects, and people and places. That makes at least 10 round trips in a row, even when nothing changed. Past 1 s, the « Synchronisation… » line appears and stays for the whole run.

Baseline (local production build, fresh account, latency added to every request; the page request itself was not delayed, so real 4G is worse):

| Added latency per request | Screen blank until | Sync finished at |
|---|---|---|
| 0 ms | 0.13 s | 0.2 s |
| 150 ms | 0.33 s | 2.8 s |
| 400 ms | 0.83 s | 4.6 s |

After 023 (T2328, 2026-12-17): the timing specs run in the `perf` project, alone (one worker), on a local production build. Two runs back to back gave the same picture; the machine carried another agent's idle server (load average 3.2–3.6 on 16 cores). « Before » is the baseline above, or the same spec run on the code before the story when the baseline measured something else.

| Criterion | Measure | Budget | Before | After 023 |
|---|---|---|---|---|
| SC-001 | Aujourd'hui's local content after the page loads, every request held 5 s (best of 3) | < 1 s | 5 087 ms (as long as the session request) | **86 ms**, 93 ms |
| SC-002 | One sync run with nothing to send, 400 ms per request (first sync request to last, median of 3) | < 1.5 s | 4.6 s from page load; 4 132 ms for the run | **424 ms**, 423 ms |
| SC-002 | The same, 150 ms per request | < 0.8 s | 2.8 s from page load; 1 610 ms for the run | **175 ms**, 174 ms |
| SC-004 | Cold launch, page requests held 5 s (best of 3) | < 1 s | waited for the network | **114 ms**, 115 ms |
| SC-004 | The four bottom-bar tabs after a tap, page requests held 5 s (best of 3) | < 1 s | up to 10.4 s (each waited for its prefetch) | Aujourd'hui 66 ms, Bibliothèque 64 ms, Souvenirs 62–64 ms, Pratiques 62–63 ms |
| SC-006 (SC-010 of 016) | Aujourd'hui ready offline at 4× CPU, 1 000 items, 200 souvenirs, 200 compositions, 2 000 sessions (best of 3) | < 1 000 ms | the same budget, held since 016 | **752 ms**, 772 ms (single loads 752–1 044 ms) |

| # | Topic | Decision |
|---|---|---|
| 1 | **Show local data first** | When the device already holds the account, Muni opens on local data at once and checks the session in the background. Only a first sign-in, or the launch right after a sign-in, waits for the server. |
| 2 | **Pages without waiting** | A page of the current version opens from the device. The network is never awaited for a page the device has, and only briefly for a page it doesn't have. |
| 3 | **A shorter sync** | The sync groups run at the same time instead of one after another. Every sync request has a time limit, so a stalled connection cannot leave « Synchronisation… » on screen forever. |

### Defaults set by this spec

These are technical parameters, not owner decisions. They can change during the build if a measurement shows a better value.

| ID | Topic | Default |
|---|---|---|
| D1 | Session check time limit | **10 s**. Past it, the check counts as « server unreachable », which today's code already handles. |
| D2 | Page wait for a page the device lacks | **2 s** network wait, then the cached copy if any, else the network answer whenever it comes |
| D3 | Sync request time limit | **20 s** per request (a push, or one pull page) |
| D4 | Pages stored in advance | Every prerendered page of the app shell (the static routes of the build), tied to the build, so a stored page always matches the code it loads ([plan § Pages](plan.md#us3--pages-from-the-device)) |
| D5 | Waiting screen | A first sign-in or a launch right after a sign-in shows the calm app background with the Muni mark after **300 ms**, never a blank page |

## User Scenarios & Testing

### User Story 1 — Open Muni on weak 4G and see my data at once (Priority: P1)

The owner opens the installed app on the bus with a poor 4G signal. Aujourd'hui shows their week, the composition in progress and their ideas straight away, from the device. The sync happens behind and fills in what changed elsewhere.

**Why this priority**: this is the « l'appli est bugguée » moment. Every piece of data is on the device, and nothing justifies a blank screen.

**Independent test**: sign in, let the first sync finish, then reload with every request held for 5 s (or never answered). Aujourd'hui shows the seeded data without waiting for any request.

**Acceptance scenarios**:

1. **Given** a device that holds the account and a network that answers in 5 s, **When** the app opens, **Then** Aujourd'hui shows local data within 1 s of the page loading, and the sync starts once the session answers.
2. **Given** a network that never answers, **When** the app opens, **Then** local data shows as above. After the session check's time limit (D1) the app behaves as offline does today: no error, and data stays usable.
3. **Given** the session expired on the server, **When** the check answers 401, **Then** the existing « Reconnecte-toi » banner appears above the page already on screen, and data stays usable (001 FR-018).
4. **Given** a sign-in with another account on this device without a sign-out, **When** the app opens on the page the sign-in lands on, **Then** it waits for the server as on a first sign-in (D5). The other account's data is never shown and never pushed, and the device is wiped and restarts as today.
5. **Given** a device that has never signed in, **When** the app opens, **Then** it waits for the server as today, but shows the waiting screen (D5) instead of a blank page.
6. **Given** the app is open on local data and the session check has not answered yet, **When** the owner adds or edits something, **Then** the write is saved on the device and leaves with the first sync after the check, as an offline write does today.

---

### User Story 2 — The sync is short and never stuck (Priority: P2)

On the same bus, the sync finishes in about the time of one round trip instead of ten. « Synchronisation… » rarely shows at all. When the connection stalls, the line goes away by itself and the next sync tries again.

**Why this priority**: the owner asked for a shorter sync « si possible ». Once US1 shows the data, the sync is what is left to wait for.

**Independent test**: with 400 ms added to every request, one sync run with nothing to send finishes in under 1.5 s. With one sync group's request held forever, the other groups finish, the status returns to idle within the time limit (D3), and nothing in the outboxes is lost.

**Acceptance scenarios**:

1. **Given** 400 ms per request and nothing to send, **When** a sync runs, **Then** it ends in under 1.5 s (baseline 4.6 s).
2. **Given** writes waiting in several groups' outboxes, **When** a sync runs, **Then** every group pushes and then pulls, as today. Within a group the order is unchanged (a code project before its progress, a goal before its check-ins), and the results are the same as a sequential run.
3. **Given** one group's request never answers, **When** a sync runs, **Then** that group fails after D3, the other groups finish, the status leaves « Synchronisation… », the waiting writes stay in the outbox, and the next sync (interval, back online, or the app shown again) retries them.
4. **Given** the server answers 401 to every group, **When** a sync runs, **Then** sync pauses once with « Synchronisation en pause », as today.
5. **Given** a sign-out, **When** it flushes the outboxes, **Then** it waits for the run in progress and one more run, as today (001), and the waiting writes it counts after are the true ones.

---

### User Story 3 — Pages open without waiting for the network (Priority: P3)

Opening the app and moving between Aujourd'hui, Bibliothèque, Souvenirs and Pratiques never waits for the network for a page the device already has, on 4G as offline. After an app update, the page always matches the new code: never a broken or half-loaded screen.

**Why this priority**: it removes the last wait before US1's data shows. It matters most on a really bad connection, where the page request alone can take seconds.

**Independent test**: with every page request held for 5 s, a cold launch on `/` and a tab switch to each of the four tabs show their page within 1 s. After a new build is served and the update is accepted, every tab opens with the new build's code.

**Acceptance scenarios**:

1. **Given** the current version was installed online once, **When** the app opens with page requests held for 5 s, **Then** the page shows from the device within 1 s of the tap.
2. **Given** a page the device has never stored, such as a stored page with an unknown query (until 2026-12-23, also a composition's page opened for the first time), **When** the network is slow, **Then** the app waits at most D2 for the network before using any stored copy. Without one, it keeps waiting for the network as today.
3. **Given** a new version is deployed, **When** the owner opens the app, **Then** the current version opens from the device and the « Recharger » offer works as today. After the reload, every page is the new version's, and no page from the old version is served with the new code.
4. **Given** the device is offline, **When** the app opens on any page it stored, **Then** it behaves as today: the page opens and its data comes from IndexedDB.
5. **Given** a phone without signal that never opened that page (2026-12-23), **When** the owner opens a detail page, or taps « Commencer » on a séance, **Then** the page opens on its content, the workout is logged and finished, and all of it syncs once back online. Something that isn't on the device shows Muni's own « not found ».

### Edge cases

- **The check answers after the owner has started typing**: an expired session only adds the banner. Another account found this way (a case only a sign-in can create, handled by scenario US1-4) still wipes and restarts. The writes on the device belonged to the previous account and must not reach the new one.
- **The launch right after a sign-in**: the sign-in pages leave a mark on the device that makes the next open wait for the server (US1-4). The mark is cleared once the check answers, whatever it says.
- **The app shown again after hours in the background**: the visibility trigger (and, since 2026-12-17, the window focus trigger on desktop) runs a sync, now parallel and time-limited. No session re-check is added.
- **Pull with many pages (first sync on a new device)**: each group pulls its pages in order, and the groups pull in parallel. The time limit applies to each page, not to the whole group.
- **Requests in flight when the sync scheduler stops (sign-out)**: as today, nothing new starts, and the runner waits for the run in progress.
- **Older open tab during an update**: it keeps the old version's pages until it reloads, as the update flow does today.

## Requirements

### Functional requirements

**Launch (US1)**

- **FR-001**: When the device holds the account (a stored user id) and no sign-in just happened, the app MUST render the requested page on local data without waiting for any network answer.
- **FR-002**: The session check (`GET /api/auth/session`) MUST run in the background on every open, as today. Its answer MUST lead to today's outcomes: same account → start sync; expired (401) → the existing non-blocking re-auth banner, plus sync as today; another account → wipe and restart, and no push of the device's writes; unreachable → offline behaviour.
- **FR-003**: Sync MUST NOT start before the session check has answered or failed. The device's writes never leave before the server confirms the account, or before the check fails as today.
- **FR-004**: The session check MUST give up after D1 (10 s) and count as unreachable.
- **FR-005**: A first sign-in on the device, and the open right after any sign-in, MUST wait for the server as today. They MUST show the waiting screen (D5) after 300 ms instead of a blank page.

**Pages (US3)**

- **FR-006**: The prerendered pages of the current build MUST be stored on the device when the service worker installs, and opened from there without waiting for the network (D4).
- **FR-007**: A page the device does not hold MUST wait for the network at most D2 (2 s) before a stored copy is used. Without a stored copy, it waits for the network as today.
  - **Amended 2026-12-23 (the owner)**: every page with a dynamic segment (a book, a person, a séance, a workout…) MUST open from the device without waiting for the network, **even one never opened there**, offline too, by its address or by a tap in the app. The worker MUST store one shell per such route on install, from its own build only (FR-008), and put the id of the address in it. An id that isn't plainly one of Muni's (letters, digits, `-`, `_`) MUST NOT go in a shell. Whenever the shell can't be used, the rule above applies. The shell holds nothing of an account. A new route of this kind is covered by itself, or fails the build ([plan § Page shells](plan.md#page-shells-2026-12-23)).
- **FR-008**: A page stored for one build MUST NOT be served with another build's code. A new service worker MUST replace the stored pages of the previous build when it activates.

**Sync (US2)**

- **FR-009**: One sync run MUST start every sync group at the same time and wait for all of them. Within a group the order stays push, then pull page by page.
- **FR-010**: Work that today runs before all groups (017's start pass, `peoplePlaces.idle()`) MUST still finish before any group starts. Work that runs after all groups (silent achievement evaluation, 017 maintenance) MUST still run after every group has ended.
- **FR-011**: Each sync request (a push, or one pull page) MUST give up after D3 (20 s). A request that gives up counts as that group's failure for this run. The other groups MUST NOT be affected, the outbox MUST keep its writes, and the next trigger MUST retry.
- **FR-012**: The run's status MUST follow today's rules: « Synchronisation… » shows only past 1 s and for at least 1.5 s (016), pause on 401 once for all groups, and idle or offline after a failure.
- **FR-013**: The sync runner's guarantees MUST hold: one run at a time, triggers join the run in progress, and the sign-out flush waits for it and runs once more.

**Non-regressions**

- **FR-014**: Offline launch, first sign-in, sign-in with another account, expired session, sign-out with and without pending writes, the app update offer, covers offline, and the share-link pages (018) MUST behave as before. Their existing e2e specs MUST pass unchanged, unless a test relied on the blank screen. Such a test MUST then wait for the state it checks rather than for the screen to appear.

### Key entities

- **Sign-in mark**: a device-local flag set by the sign-in pages just before they land on the app, and cleared by the first session check that answers. It is not synced. It lives in the existing meta store, so IndexedDB keeps its version.

## Success Criteria

- **SC-001**: With every request held for 5 s, a launch on a device that holds the account shows Aujourd'hui's local content in **under 1 s** after the page loads (baseline: as long as the session request takes). Measured in e2e on a production build.
- **SC-002**: With 400 ms added to every request and nothing to send, a full sync run ends in **under 1.5 s** (baseline 4.6 s on 2026-12-17). With 150 ms it ends in **under 0.8 s** (baseline 2.8 s).
- **SC-003**: With one group's request never answering, the status leaves « Synchronisation… » within **D3 + 2 s**, and the next run sends the waiting writes once the network answers again. Nothing is lost, nothing is sent twice, and the server ends with the same rows.
- **SC-004**: With page requests held for 5 s, a cold launch and a switch to each of the four bottom-bar tabs show their page in **under 1 s** after the tap, on a device that stored the current version.
- **SC-005**: After a new build is served, no page of the old build is ever served alongside the new code. An e2e spec checks this through the existing update flow (`app-update.spec.ts`).
- **SC-006**: The whole e2e suite passes on CI. SC-010 of the earlier specs (Aujourd'hui under 1 000 ms at 4× CPU) still holds.
- **SC-007**: After the deploy, the owner opens Muni on 4G on their phone and sees their data at once (T2330, rollout check).

## Assumptions

- The pages under `src/app/(app)` are prerendered and the same for every account. A build lists them as static. Any future page that reads cookies or the session on the server would leave the stored set (FR-006) automatically, because only prerendered routes are stored.
- The browser can run 10 requests to one origin at once (HTTP/2 multiplexing, or six HTTP/1.1 connections in two waves). The server's load per device stays tiny (10 small reads per run).
- Three server checks cross sync groups: a recipe's cookbook (items → cookbooks), and a book or movie quote's item (quotes → items). The first draft of this spec said none did; the T2316 audit corrected it on 2026-12-17. Those groups keep their order while both sides have writes waiting ([plan § Audit findings](plan.md#audit-findings-t2316-2026-12-17)). Every other foreign key stays inside one group (`code_progress` → `code_project`, `goal_checkin` → `goal`).

## Out of scope

- One combined sync request for every group, which would need a new endpoint and wire format. It may come later if SC-002 is not enough on the owner's phone.
- Background Sync or periodic sync APIs, push notifications.
- Changing the sync interval (60 s) or the local-write debounce (2 s).
- Prefetch tuning for links (Next's own prefetch stays as it is).
