# Tasks: Jours de lecture (026)

**Input**: `/specs/026-jours-de-lecture/`

**Prerequisites**: 016, 020 and 023 on `main` (they are). Design docs: [spec.md](spec.md), [plan.md](plan.md).

**Task IDs**: **T2601–T2699** (the feature 026 band).
- `[P]` = can run in parallel (different files, no dependency).
- `[USn]` = user story.
- **Tests come first** and must fail before the task they cover.

**One release, no gate** ([plan § Older builds](plan.md#older-builds-one-release-no-gate)):
1. Waves 1 and 2 (T2601–T2629) are inert and may merge to `main` as they finish.
2. **The wiring (T2630) and everything after it go to `main` in one push**, from an integration branch. `main` deploys by itself, and days must not be recorded before the owner can see and correct them.

**E2E rules**: the same as 020–025.
- Run through `scripts/dev/e2e.sh <port> <spec…>` (production build, its own database), viewport **390 × 844**.
- Seeding through the sync API needs a `page.reload()` before the device sees the data.
- Wait for the stored write (IndexedDB or outbox) before navigating, reloading or checking a second device.
- Offline steps use `context.setOffline(true)`, and assert that no request was made.
- Edits to the shared helpers (`today-helpers.ts`, `list-helpers.ts`, `list-row-helpers.ts`) are small and additive.

**Integration rules**: `eval "$(scripts/dev/test-db.sh reading-days)"` for an isolated database. A file that fails once is rerun alone before concluding.

---

## Phase 1: Setup

- [x] T2601 [P] Add the aliases `"reading-days"` and `"reading"` → `["reading-days-*", "today", "item-detail", "books-*"]` to `tests/e2e/affected-map.json` (additive).
- [x] T2602 [P] Write the fixtures `tests/unit/reading-days/fixtures.ts`:
  - books in every status, with a page, without one, with a cleared page, finished on a known, unknown and unrecorded day, deleted;
  - stamps from two devices (HLC), plus one ISO and one date-only stamp;
  - reading days: live, removed, `insightsOnly`;
  - a fixed clock on both sides of midnight in Paris;
  - `legacyReadingActivityDays`: a frozen copy of `deriveReadingActivityDays` as it is today, the reference for SC-004;
  - an in-memory `ReadingDaySyncStore` that applies changes as the real one does.

---

## Phase 2: Core (wave 1; pure code nothing calls yet)

### Domain and evidence

- [x] T2603 [P] Write unit tests in `tests/unit/reading-days/reading-day.test.ts` (failing first):
  - the id: the same on two devices, different per book and per day;
  - the wire codec and the strict schema (an unknown key, a bad day and a negative page are refused);
  - `mergeReadingDay`: commutative, associative, idempotent; `page` and the removal by stamp; `insightsOnly` stays `false` once a side says so; the earliest `createdAt`;
  - `holdsUnsyncedReadingDay`;
  - `validateReadingDay` (invalid, future, any past day accepted).
- [x] T2604 Implement `src/domain/reading-day.ts` ([plan § Reading day](plan.md#reading-day-reading_day-synced)). Depends on T2603.
- [x] T2605 [P] Write unit tests in `tests/unit/reading-days/reading-day-changes.test.ts` and `tests/unit/reading-days/reading-evidence.test.ts` (failing first):
  - each builder on no row, a live row, a removed row, and with earlier and later stamps;
  - a record without a page keeps the stored page;
  - `declineDay` leaves a live row alone, and a kept day with the item's stamp does not bring it back;
  - `keepDay` twice, or on two devices, gives one identical row, and never revives a day removed later;
  - every row of the plan's evidence table;
  - the property « evidence + finish days = `legacyReadingActivityDays` » (SC-004);
  - the start date cuts the status evidence and never the page evidence;
  - a stamp just before and just after midnight in Paris.
- [x] T2606 Implement, depending on T2604 and T2605:
  - `src/application/ports/reading-days-repositories.ts` (the local, sync and server ports);
  - in `src/application/ports/item-repository.ts`: `put`'s optional `readingDays`, and the four `MetaValues` keys;
  - `src/application/reading-days/reading-day-changes.ts` ([plan § Changes](plan.md#changes-srcapplicationreading-daysreading-day-changests));
  - `src/application/reading-days/reading-evidence.ts` ([plan § Evidence](plan.md#evidence-reading-evidencets-pure)).

### Query

- [x] T2607 [P] Write unit tests in `tests/unit/reading-days/reading-days-query.test.ts` (failing first):
  - one line per book and day, inside the range only;
  - finish days, recorded finish days (one line, `finished: true`, with the page), unknown finish days (none);
  - removed, `insightsOnly`, deleted and missing books left out;
  - a finish day that changes;
  - `countReadingDays`: two books on one day → 1; only finish days → 0; three days and a finish day → 4.
- [x] T2608 Implement `src/application/reading-days/reading-days-query.ts` ([plan § The query](plan.md#the-query-fixed-with-027-reading-days-queryts)). Depends on T2606 and T2607.

---

## Phase 3: Presentation pieces (wave 1; props only, nothing mounted)

- [x] T2609 Add the 026 keys to `src/i18n/fr.json` ([plan § French strings](plan.md#french-strings-srci18nfrjson-additive); additive, no reordering). `tests/unit/memories-growth/tone.test.ts` must cover them and stay green (SC-008).
- [x] T2610 [P] Write component tests in `tests/unit/reading-days/reading-days-components.test.ts` (failing first; Vitest runs `*.test.ts` without a DOM, so follow `tests/unit/shopping/quantity-control.test.ts`: static markup plus a pure logic module, and leave the interactions to the e2e):
  - the button: both labels, `aria-pressed`, the name with the title, the label on two lines, 44 px;
  - the sheet: prefilled page, « sur {total} », the calm error, « Retirer ce jour » only when allowed;
  - the section: months, newest first, 10 days then « Voir plus », pages, « Terminé » without a remove button, no « 0 jour », « Déjà noté. » announced.
- [x] T2611 Implement, depending on T2609 and T2610:
  - the optional `wrap` prop in `src/components/progress/done-today-button.tsx` (absent = unchanged);
  - `src/components/reading-days/read-today-button.tsx`;
  - `src/components/reading-days/where-are-you-sheet.tsx`;
  - `src/components/reading-days/reading-days-section.tsx`, with its grouping by month in `src/components/reading-days/reading-days-section-logic.ts`, which opens the existing `DayPickerSheet` for « Autre jour… ».

---

## Phase 4: Data and sync (wave 2, after T2608)

- [x] T2612 [P] Write `tests/integration/indexeddb-reading-days.test.ts` (failing first):
  - the upgrade from version 13 keeps every store and adds the two new ones;
  - `list` by range and `listByBook` through the indexes;
  - `write`: several changes in one transaction, one notification, nothing queued when nothing changed;
  - `ItemRepository.put` with `readingDays`: the item, the day and both outbox entries together, or nothing; it wakes the subscribers of both stores;
  - the pending-write counter counts `readingDayOutbox`.
- [x] T2613 Implement, depending on T2612:
  - version 14 in `src/adapters/indexeddb/db.ts` (the next free one at merge), and `OUTBOX_OF` in `src/adapters/indexeddb/remote-row.ts`;
  - `src/adapters/indexeddb/reading-days-repository.ts`;
  - the combined `put` in `src/adapters/indexeddb/item-repository.ts`;
  - the version in `tests/unit/music-practice/composition-session-idb.test.ts`.
- [x] T2614 [P] Write `tests/integration/reading-days-sync.test.ts` and `tests/integration/reading-days-routes.test.ts` (failing first):
  - a round trip; the same book and day from two devices → one row; different days → both;
  - remove against record: the later stamp wins, in both orders;
  - an identical row pushed again keeps its server stamp;
  - refused with 422: an id that does not match, a day after tomorrow UTC, a `user_id` key, more than 500 rows;
  - a day whose book the server does not have is accepted;
  - `started_at`: the earliest is kept, never in the future, returned by push and pull;
  - paging over 500 rows; accounts kept apart; 401, 403 and 400;
  - the migration `up` / `down` / `up`.
- [x] T2615 Implement the server side, depending on T2614:
  - migration `db/migrations/NNNN_reading_days.ts`, with the next free number at merge (0033 today), plus `db/migrations/index.ts`, then regenerate `src/adapters/postgres/db-types.ts`;
  - `src/adapters/postgres/reading-days-repository.ts`;
  - `src/application/server/reading-days-sync-service.ts`;
  - `src/app/api/sync/reading-days/push/route.ts` and `src/app/api/sync/reading-days/pull/route.ts`;
  - `readingDaysSync` in `src/composition/server.ts`.
- [x] T2616 [P] Write `tests/unit/reading-days/sync-engine.test.ts` (failing first):
  - 450 queued rows leave in three requests;
  - a 422 sets aside the rows it names for this run, still queued, and the others are pushed;
  - `started_at` is sent until the server has answered, and the answer is stored;
  - pulled stamps advance `hlcState`: a removal made after a pull beats the pulled row, even with a slow clock;
  - a row edited during the push stays queued;
  - time limit, 401 pause and resume.

  Add the group to `tests/unit/sync/parallel-groups-shared-state.test.ts` and `tests/unit/sync/sync-request-time-limit.test.ts`.
- [x] T2617 Implement `src/adapters/http/reading-days-remote-store.ts`, `src/application/reading-days/sync-apply.ts` and `src/application/reading-days/sync-engine.ts` ([plan § Sync](plan.md#sync)), plus the test helper `tests/helpers/in-memory-reading-days-server.ts`. Depends on T2613 and T2616.

---

## Phase 5: Writes and history (wave 2, after T2608)

- [x] T2618 [P] Write `tests/unit/reading-days/item-writes.test.ts` (failing first), on `createItemUseCases` with `recordsReadingDays`:
  - a new page, up or down, records the day of the patch's stamp with that page; ten in a row make one day;
  - no day for a cleared page, `0` over nothing, an unchanged page, another field, or another item type;
  - a page changed after its day was removed brings it back;
  - `reading: undo` puts the page back without a day, and an evidence pass afterwards adds none; an existing day stays;
  - `reading: mark` with `status: "reading"` and `unmark` are one write and one stamp each;
  - an old page stamp being replaced is kept first;
  - `createItem` with a page;
  - without `recordsReadingDays`, `put` never receives `readingDays`.
- [x] T2619 Implement [plan § Item writes](plan.md#item-writes-srcapplicationitemsts) in `src/application/items.ts` (`ItemWriteOptions.reading`, `recordsReadingDays`). Depends on T2618.
- [x] T2620 [P] Write `tests/unit/reading-days/reading-day-use-cases.test.ts` with fakes (failing first):
  - `markDay` for every status, today and a past day; a day already recorded; the finish day; a future day refused; a deleted book refused;
  - `undoMark` removes exactly that day and restores the status;
  - `setTodayPage`: « En cours », « En pause », « Lu », above the page count, empty, the same page as the book's;
  - `removeDay` never touches the book, and `restoreDay` brings the page back;
  - `listForBook`: newest first, the finish day, no `insightsOnly`;
  - « today » is the Paris day.
- [x] T2621 Implement `src/application/reading-days/reading-day-use-cases.ts` ([plan § Use cases](plan.md#use-cases-srcapplicationreading-daysreading-day-use-casests)). Depends on T2619 and T2620.
- [x] T2622 [P] Write `tests/unit/reading-days/reading-history.test.ts` (failing first):
  - `prepare` writes the date and the snapshot once, and a second call changes nothing;
  - `keep` writes page evidence at once, and status evidence only once the start date is known, up to it; the snapshot then goes;
  - a second device opened a week later does not keep a status change 026 made in between;
  - a new device keeps what the pulled books still tell;
  - an older build's page change arrives by a pull → its day; after a removal with a later stamp → nothing;
  - `keep` twice, or on two devices, writes nothing more; concurrent calls join; a failure never rejects;
  - `insightDays` equals `legacyReadingActivityDays` right after `prepare`, before any sync (SC-004), and leaves removed days out.
- [x] T2623 Implement `src/application/reading-days/reading-history.ts` ([plan § Order of things](plan.md#order-of-things-reading-historyts)). Depends on T2622.

---

## Phase 6: Looking back, logic (wave 2, after T2608)

- [x] T2624 [P] [US3] Write unit tests (failing first):
  - `tests/unit/today/week-sentence.test.ts`: « 1 livre terminé, 5 jours de lecture et 2 séances de sport », the three-part rule, the part left out at 0, a week with reading days only;
  - `tests/unit/memories-growth/timeline.test.ts`: one entry per book and day, last in the day, under the « Livres » chip, none when finished that day, `earlierMonth` found through a reading day alone;
  - `tests/unit/reading-days/books-unchanged.test.ts`: **SC-005**, every goal, réalisation, year goal and book figure with and without 300 reading days.
- [x] T2625 [US3] Implement the `readingDay` part in `src/application/today/week-sentence.ts` ([plan § Ta semaine](plan.md#-ta-semaine--and-aujourdhui)). Depends on T2624.
- [x] T2626 [US3] Implement the `"reading"` entry in `src/application/memories-growth/timeline.ts`, `src/components/memories/timeline-format.ts` and `src/components/memories/timeline-entry.tsx` ([plan § Fil de vie](plan.md#fil-de-vie)). Depends on T2624.
- [x] T2627 [P] [US4] In `src/application/books/reading-insights.ts` and `src/application/books/book-stats.ts`, with tests first in `tests/unit/reading-insights.test.ts` and `tests/unit/book-stats.test.ts`:
  - `heatmapForDays`, and `currentStreak` (today marked, not marked, ended, over New Year);
  - `buildYearInReview` with an optional set of days.

  The item-based functions stay until T2639.
- [x] T2628 [P] [US4] Measure from the last reading day in `src/application/suggestions/contributors/shared.ts` and `src/application/suggestions/contributors/books-stale-contributor.ts`, through an optional `readingDays` in `src/application/suggestions/build-daily-suggestions.ts`. Tests first in `tests/unit/suggestions/books-stale-contributor.test.ts` (FR-023: 13 and 14 days, a finish day, no reading day at all).
- [x] T2629 [P] [US1] In `src/application/today/in-progress.ts` and `src/application/today/today-use-cases.ts`, with tests first in `tests/unit/today/in-progress.test.ts` and `tests/unit/today/today-use-cases.test.ts`:
  - `readToday` and `todayPage` on book cards;
  - a mark counts as touching the book, and `keepShownOrder` leaves the tiles on screen in place (FR-010);
  - `TodayDeps.readingDays`, with only the two reads of the plan.

---

## Phase 7: Wiring (one agent, on the integration branch, after wave 2)

- [x] T2630 Wire everything ([plan § Order of things](plan.md#order-of-things-reading-historyts)):
  - `src/composition/client-reading-days.ts` (stores, engine, use cases, history, query);
  - in `src/composition/client.ts`: `recordsReadingDays` on; `prepare()` awaited before the context is returned; `keep()` at start, awaited before the engines and called after them; the engine in `runSync` with a pull limit of 500; `getReadingDayUseCases`, `getReadingDaysQuery`, `getReadingInsightDays`;
  - `src/composition/client-today.ts` (the two reads, and `subscribeToday`), `src/composition/client-memories-resurfacing.ts` (the query and its subscription), `src/composition/client-suggestions.ts`;
  - `src/components/reading-days/use-read-today.tsx`: the pressed state on the tap, the toast, the sheet, the day from `useTodayGreeting`;
  - a wiring test in `tests/unit/reading-days/client-wiring.test.ts`: a local page change queues one item and one day; one run pushes both; a failing reading-days group does not hold the items back.

---

## Phase 8: User Story 1 — « J'ai lu aujourd'hui », in one tap (P1) 🎯 MVP

**Independent test**: `reading-days-today.spec.ts`.

- [x] T2631 [US1] Write e2e `tests/e2e/reading-days-today.spec.ts` (failing first), covering US1 scenarios 1, 2, 3 and 6, offline:
  - two books and a series « En cours »: one tap records the day, the tile does not open, no request is made, the toast reads as in the spec;
  - « Annuler » removes that day;
  - a second tap adds nothing and opens « Où en es-tu ? »; « 212 » is saved on the book; « Retirer ce jour » works;
  - the rest of the tile opens the fiche; the series tile has no button;
  - the marked tile stays in place, and comes first at the next opening (FR-010);
  - after midnight in Paris (`page.clock`), the button is ready again.
- [x] T2632 [US1] Change the tile and the grid in `src/components/today/in-progress-section.tsx`, and keep the order in `src/components/today/today-screen.tsx` ([plan § The tile](plan.md#the-tile-fr-006-sc-007)). Depends on T2630 and T2631.
- [x] T2633 [US1] Write e2e `tests/e2e/reading-days-fiche.spec.ts`, first part (failing first), covering US1 scenarios 4 and 5:
  - − / +, typing and the edit form record today without a toast; ten taps make one day;
  - focusing and leaving the empty page field records nothing;
  - « À lire » and « En pause » books move to « En cours », and « Annuler » restores both;
  - a « Lu » book stays « Lu »;
  - « Lu » from a list then « Annuler » puts the page back and records nothing.
- [x] T2634 [US1] Implement, depending on T2630 and T2633:
  - the button in `QuickActions`, and the `PagesStepper` guard, in `src/components/items/item-read-view.tsx`;
  - `reading: { kind: "undo" }` on the list's « Annuler », through an optional `options` on `patchItem`, in `src/components/lists/use-list-items.ts` and `src/components/lists/use-list-row-actions.ts`.

---

## Phase 9: User Story 2 — See and correct my reading days (P1)

**Independent test**: `reading-days-fiche.spec.ts`, second part.

- [x] T2635 [US2] Add the second part of `tests/e2e/reading-days-fiche.spec.ts` (failing first), covering US2 scenarios 1–5 and SC-002:
  - « Hier » in one tap, « Autre jour… » in three, with « Annuler »;
  - tomorrow cannot be picked; a recorded day answers « Déjà noté. »;
  - « Retirer ce jour » leaves the book's page alone, and « Annuler » restores the day with its page;
  - the finish day reads « Terminé » without a remove button, and follows « Terminé quand ? »;
  - a past day changes neither the status nor the page;
  - 12 days show 10, then « Voir plus »; after an offline reload, everything is there.
- [x] T2636 [US2] Mount « Jours de lecture » in `src/components/items/item-read-view.tsx` with the hook `src/components/reading-days/use-book-reading-days.ts` ([plan § The fiche](plan.md#the-fiche-fr-007-fr-008)). Depends on T2634 and T2635.

---

## Phase 10: User Story 3 — My reading shows where I look back (P2)

**Independent test**: `reading-days-look-back.spec.ts`.

- [x] T2637 [US3] Write e2e `tests/e2e/reading-days-look-back.spec.ts`, covering US3 scenarios 1–4 (days seeded through the sync API), then fix what it reveals:
  - « Ta semaine » counts days, not books, and leaves the part out when the week only holds a finish day;
  - one slim line per book in the thread, last in the day, under the « Livres » chip, opening the fiche;
  - a finished book shows « Livre terminé » alone;
  - the goal « Lire 12 livres » and « livres lus » do not move;
  - nothing mentions a day without reading.

---

## Phase 11: User Story 4 — Nothing from before is lost (P2)

**Independent test**: `reading-days-history.spec.ts`.

- [x] T2638 [US4] Write e2e `tests/e2e/reading-days-history.spec.ts` (failing first):
  - books seeded through the sync API with old stamps (page, « En cours », « En pause », « Lu ») light every day of the old rule on `/books/insights`;
  - the « En pause » day has no line in the thread;
  - a page changed today leaves the old page's day lit;
  - an item pushed through the API with a later page stamp only (an older build) gives a reading day after a pull, and none after a later removal;
  - « En pause » set today lights nothing;
  - « Série actuelle » counts up to yesterday before today is marked, and the line is absent when the streak has ended.

  (The device that updates in place is covered by T2622: an e2e cannot run the previous build.)
- [x] T2639 [US4] Switch `src/app/(app)/books/insights/page.tsx` to `getReadingInsightDays()`, `heatmapForDays` and `currentStreak`. Then remove `deriveReadingActivityDays` and the item-based functions of `reading-insights.ts` that nothing calls, and point `tests/unit/reading-activity.test.ts` and `tests/unit/finish-day-consumers.test.ts` to the new rule. `readingActivityFieldStamps` stays: older finish days need the `read` stamp. Depends on T2630 and T2638.

---

## Phase 12: Polish and rollout

- [x] T2640 [P] Write the **SC-003 property test** `tests/unit/reading-days/two-devices-property.test.ts`: two devices with the real stores on fake IndexedDB and the in-memory server; random marks, page changes, removals, undos and finishes, offline then synced. Both end with the same days, none lost or doubled, and no removed day comes back without a new gesture.
- [x] T2641 [P] Write e2e `tests/e2e/reading-days-two-devices.spec.ts`:
  - the same book and day marked offline on both → one day; different days → both;
  - removed on one, recorded later on the other → the day is there; the other way round → it is not;
  - a deleted book takes its days away everywhere, and brings them back.

  Also check that `tests/e2e/sync-parallel.spec.ts` covers the new group.
- [x] T2642 [P] Write `tests/e2e/reading-days-perf.spec.ts`, tagged `@perf`, at 4× CPU and offline:
  - SC-001: the new state within 100 ms of the tap;
  - SC-006: Aujourd'hui ready under 1 s with 2 000 reading days.

  Rerun `launch-perf`. Add the spec only once it passes, and record the measures in its header.
- [x] T2643 [P] Write `tests/e2e/reading-days-a11y.spec.ts` (SC-007), in light and dark, at 390 px, at **320 px** and at **200 % text**:
  - axe on Aujourd'hui, the fiche (section and sheet), the thread and `/books/insights`;
  - every tile shows its whole title area and its whole button, and nothing scrolls sideways;
  - 44 × 44 px targets, the button outside the link, names, `aria-pressed` and announcements.
- [x] T2644 [P] Add the amendment notes listed in the spec, and update the spec's status:
  - **002**: `specs/002-books-library/spec.md` (the « reading activity » answer, FR-D02, US11) and `specs/002-books-library/contracts/book-insights-ui.md`;
  - **011**: `spec.md`, Out of scope;
  - **014**: `spec.md`, « resume_reading »;
  - **015**: `spec.md` FR-007 and `contracts/timeline-and-progress.md`;
  - **016**: `spec.md` US7, FR-041, FR-042, and `contracts/ui-routes.md` (« Aujourd'hui », « Ta semaine », the fiche).
- [x] T2645 Take and review screenshots (mobile light, mobile dark, desktop, plus 320 px and 200 % text for Aujourd'hui):
  - Aujourd'hui with two books and a series, before and after a tap, with each toast;
  - « Où en es-tu ? »;
  - the fiche: no day, several months with the finish day, « Voir plus »;
  - the thread with reading lines, and « Ta semaine »;
  - `/books/insights`.
- [x] T2646 Run `scripts/integrate-branch.sh --checks-only --base main` and the affected e2e. Push the wiring and wave 3 **together**, then confirm full CI (including e2e) is green on `main`.
- [x] T2647 Do the rollout check after the deploy (with the private operations notes; nothing server-specific in the repo). Record the date of each half here.
  - **Server half** (orchestrator): the migration is applied; no error on the reading-days routes in the app log; the days kept from the past have arrived; no other group stopped syncing.
  - **Owner half**: reload Muni on each device, then check that:
    - `/books/insights` still shows the days it showed before;
    - « J'ai lu aujourd'hui » on the phone shows on the computer;
    - a page changed on a device not yet reloaded, if there is one, shows as a reading day;
    - « Lire 12 livres » and « livres lus » have not moved.
  - **Done 2026-12-22** (a77aa4c live). Server half: 0033 applied, app healthy, no error in the app log (the app keeps no request log), the kept and recorded days arrived. Owner half: confirmed the same day, phone → computer.

---

## Dependencies and order

- **Setup**: T2601 and T2602 first; T2602 is used by every unit test below.
- **Wave 1**:
  - core: T2603 → T2604; T2605 → T2606; T2607 → T2608;
  - presentation: T2609; T2610 → T2611.
- **Wave 2**, once T2608 is on `main`:
  - data and sync: T2612 → T2613; T2614 → T2615; T2616 → T2617 (needs T2613);
  - writes: T2618 → T2619; T2620 → T2621 (needs T2619); T2622 → T2623;
  - looking back: T2624 → T2625, T2626; T2627; T2628; T2629.
- **Wiring**: T2630 needs T2611 and all of wave 2.
- **Wave 3**, once T2630 is on the integration branch:
  - Aujourd'hui: T2631 → T2632;
  - fiche: T2633 → T2634 → T2635 → T2636;
  - looking back in the app: T2637; T2638 → T2639; T2640.
- **Polish**: T2641–T2645 after wave 3, then T2646, then T2647 after the deploy.
- **With 027**: neither waits for the other. 027 may start once T2608 is on `main`, using `ReadingDaysQuery` as fixed below. Both edit `src/application/memories-growth/timeline.ts` and the `timeline-*` components: the second to land rebases.

## Parallel areas (agents) and fixed interfaces

Each agent owns the files listed, and touches no other file except the shared ones named, with small additive edits. Signatures are fixed here; an agent that needs a change says so in its report instead of editing another area. Tests belong to the agent of the task that names them.

| Wave | Agent | Tasks | Files it owns |
|---|---|---|---|
| 1 | **reading-core** | T2602–T2608 | `src/domain/reading-day.ts`, `src/application/ports/reading-days-repositories.ts`, `src/application/ports/item-repository.ts`, `src/application/reading-days/{reading-day-changes,reading-evidence,reading-days-query}.ts`, `tests/unit/reading-days/fixtures.ts` |
| 1 | **presentation** | T2601, T2609–T2611 | `src/i18n/fr.json`, `src/components/progress/done-today-button.tsx`, `src/components/reading-days/{read-today-button,where-are-you-sheet,reading-days-section}.tsx`, `src/components/reading-days/reading-days-section-logic.ts`, `tests/e2e/affected-map.json` |
| 2 | **data-sync** | T2612–T2617 | `src/adapters/indexeddb/{db,remote-row,item-repository,reading-days-repository}.ts`, `src/adapters/http/reading-days-remote-store.ts`, `src/adapters/postgres/{reading-days-repository,db-types}.ts`, `src/application/reading-days/{sync-apply,sync-engine}.ts`, `src/application/server/reading-days-sync-service.ts`, `src/app/api/sync/reading-days/**`, `src/composition/server.ts`, `db/migrations/*`, `tests/helpers/in-memory-reading-days-server.ts`, `tests/unit/sync/*` |
| 2 | **writes** | T2618–T2623 | `src/application/items.ts`, `src/application/reading-days/{reading-day-use-cases,reading-history}.ts` |
| 2 | **look-back** | T2624–T2629 | `src/application/today/{week-sentence,in-progress,today-use-cases}.ts`, `src/application/memories-growth/timeline.ts`, `src/components/memories/{timeline-format.ts,timeline-entry.tsx}`, `src/application/books/{reading-insights,book-stats}.ts`, `src/application/suggestions/**` |
| wiring | **wiring** | T2630 | `src/composition/{client-reading-days,client,client-today,client-memories-resurfacing,client-suggestions}.ts`, `src/components/reading-days/use-read-today.tsx` |
| 3 | **today** | T2631, T2632 | `src/components/today/{in-progress-section,today-screen}.tsx`, e2e `reading-days-today`, `today` |
| 3 | **fiche** | T2633–T2636 | `src/components/items/item-read-view.tsx`, `src/components/reading-days/use-book-reading-days.ts`, `src/components/lists/{use-list-items,use-list-row-actions}.ts`, e2e `reading-days-fiche`, `item-detail`, `lists*` |
| 3 | **history** | T2637–T2640 | `src/app/(app)/books/insights/page.tsx`, `src/application/books/{reading-activity,reading-insights,book-stats}.ts`, e2e `reading-days-look-back`, `reading-days-history`, `books-*` |

Polish (T2641–T2647) goes to the orchestrator or to a fresh agent after wave 3.

### Interfaces fixed between areas

```ts
// reading-core → everyone
// src/domain/reading-day.ts
export type ReadingDay = {
  id: string; bookId: string; readOn: string; page: number | null; insightsOnly: boolean;
  createdAt: string; deletedAt: string | null; fieldsUpdatedAt: Record<string, string>;
};
export type ReadingDayWire;  // snake_case, strict; + server_updated_at?
export const readingDayWireSchema: z.ZodType<ReadingDayWire>;
export function readingDayId(bookId: string, readOn: string): Promise<string>;
export function validateReadingDay(day: string, today: string): "invalid_day" | "future_day" | null;
export function readingDayToWire(row: ReadingDay, serverUpdatedAt?: string | null): ReadingDayWire;
export function wireToReadingDay(wire: ReadingDayWire): ReadingDay;
export function mergeReadingDay(local: ReadingDayWire, remote: ReadingDayWire): ReadingDayWire;
export function holdsUnsyncedReadingDay(local: ReadingDayWire, remote: ReadingDayWire): boolean;

// src/application/ports/reading-days-repositories.ts
export type ReadingDayChange = {
  id: string;
  /** Runs inside the transaction: synchronous. undefined = write nothing. */
  apply(stored: ReadingDay | undefined): ReadingDay | undefined;
};
export type ReadingDayStore = {
  list(range?: { startDate: string; endDate: string }, options?: { includeDeleted?: boolean }): Promise<ReadingDay[]>;
  listByBook(bookId: string, options?: { includeDeleted?: boolean }): Promise<ReadingDay[]>;
  /** One transaction over the rows and their outbox; notifies once, only when something changed. */
  write(changes: readonly ReadingDayChange[]): Promise<void>;
  subscribe(listener: () => void): () => void;
};
export type ReadingDaySyncStore = ReadingDayStore & RemoteRowStore<ReadingDay> & {
  get(id: string): Promise<ReadingDay | undefined>;
  outbox(): Promise<string[]>;
};
export type ReadingDaysPush = { days: ReadingDayWire[]; started_at?: string };
export type ReadingDaysPushResult = { days: ReadingDayWire[]; started_at: string | null };
export type ReadingDaysPullResult = ReadingDaysPushResult & { cursor: string; hasMore: boolean };
export type ReadingDaysRemoteStore = {
  push(body: ReadingDaysPush): Promise<ReadingDaysPushResult>;
  pull(since: string | null, limit: number): Promise<ReadingDaysPullResult>;
};
// src/application/ports/item-repository.ts
//   put(item: Item, options: { enqueue: boolean; readingDays?: readonly ReadingDayChange[] }): Promise<void>
//   MetaValues: readingDaysPullCursor, readingDaysFirstOpen, readingDaysStart: string (ISO dates for the last two);
//               readingDaysSnapshot: ReadingEvidence[]

// src/application/reading-days/reading-day-changes.ts
type DayKey = { bookId: string; readOn: string; stamp: string };
export function recordDay(input: DayKey & { page?: number | null }): Promise<ReadingDayChange>;
export function removeDay(input: DayKey): Promise<ReadingDayChange>;
export function setDayPage(input: DayKey & { page: number | null }): Promise<ReadingDayChange>;
export function declineDay(input: DayKey): Promise<ReadingDayChange>;
export function keepDay(evidence: ReadingEvidence): Promise<ReadingDayChange>;
// src/application/reading-days/reading-evidence.ts
export type ReadingEvidence = { bookId: string; readOn: string; stamp: string; page: number | null; insightsOnly: boolean };
export function pageEvidence(book: Item, timeZone?: string): ReadingEvidence | null;
export function statusEvidence(book: Item, timeZone?: string): ReadingEvidence[];
export function evidenceUpTo(evidence: readonly ReadingEvidence[], startedAt: string): ReadingEvidence[];
export function stampDay(stamp: string, timeZone?: string): string | null;   // the Paris day of an HLC

// src/application/reading-days/reading-days-query.ts — also fixed with 027
export type ReadingDayLine = { bookId: string; title: string; day: string; page: number | null; finished: boolean };
export type ReadingDaysQuery = {
  list(range: { startDate: string; endDate: string }): Promise<ReadingDayLine[]>;
  subscribe(listener: () => void): () => void;
};
export function countReadingDays(lines: readonly ReadingDayLine[]): number;
export function createReadingDaysQuery(deps: {
  items: Pick<ItemRepository, "query"> & Partial<Pick<ItemRepository, "subscribe">>;
  days: Pick<ReadingDayStore, "list" | "subscribe">; timeZone?: string;
}): ReadingDaysQuery;

// presentation → wiring, today, fiche (props only)
export type ReadTodayButtonProps = { title: string; pressed: boolean; onPress(): void; fullWidth?: boolean; testId?: string };
export type WhereAreYouSheetProps = {
  open: boolean; title: string; page: number | null; pageCount: number | null; canRemove: boolean;
  onSave(text: string): Promise<"invalid" | "tooHigh" | null>;   // null = saved
  onRemove(): void; onClose(): void;
};
export type ReadingDaysSectionProps = {
  days: readonly BookReadingDay[]; count: number; today: string; notice: string | null;
  onYesterday(): void; onPickDay(day: string): Promise<void>; onRemove(day: string): void;
};
// DoneTodayButtonProps gains wrap?: boolean

// data-sync → wiring
export function createIndexedDbReadingDayStore(db: MuniDb): ReadingDaySyncStore;
export function createHttpReadingDaysRemoteStore(deps: { fetch: typeof fetch; baseUrl: string }): ReadingDaysRemoteStore;
export function createReadingDaysSyncEngine(deps: {
  meta: MetaStore; remote: ReadingDaysRemoteStore; days: ReadingDaySyncStore; idGenerator: IdGenerator;
  pullLimit: number; now: () => number; sleep: (ms: number) => Promise<void>;
}): { run(): Promise<{ quarantined: { id: string; message: string }[] }>; readonly paused: boolean; resume(): void };

// writes → wiring, today, fiche
// src/application/items.ts: ItemUseCasesDeps gains recordsReadingDays?: boolean; ItemWriteOptions gains
//   reading?: { kind: "undo" } | { kind: "mark"; day: string } | { kind: "unmark"; day: string }
// src/application/reading-days/reading-day-use-cases.ts
export type BookReadingDay = { day: string; page: number | null; recorded: boolean; finished: boolean };
export type MarkResult =
  | { kind: "already_recorded"; bookId: string; day: string }
  | { kind: "recorded"; bookId: string; day: string; previousStatus: "to_read" | "paused" | null };
export type ReadingDayUseCases = {
  today(): string;                                                  // Europe/Paris
  markDay(bookId: string, day?: string): Promise<MarkResult>;
  undoMark(result: MarkResult): Promise<void>;
  setTodayPage(bookId: string, text: string): Promise<"invalid" | "tooHigh" | null>;
  removeDay(bookId: string, day: string): Promise<void>;
  restoreDay(bookId: string, day: string): Promise<void>;
  listForBook(bookId: string): Promise<BookReadingDay[]>;           // newest first
  subscribe(listener: () => void): () => void;
};
export function createReadingDayUseCases(deps: {
  items: Pick<ItemUseCases, "getItem" | "updateItem" | "subscribe">; days: ReadingDayStore;
  meta: MetaStore; idGenerator: IdGenerator; now: () => number; timeZone?: string;
}): ReadingDayUseCases;
// src/application/reading-days/reading-history.ts
export type ReadingHistory = { prepare(): Promise<void>; keep(): Promise<void>; insightDays(): Promise<Set<string>> };
export function createReadingHistory(deps: {
  items: Pick<ItemRepository, "query" | "subscribe">; days: ReadingDayStore; meta: MetaStore;
  now: () => number; timeZone?: string;
}): ReadingHistory;

// look-back → wiring, today, history
// timeline.ts: TimelineEntry gains
//   { kind: "reading"; occurredOn: string; bookId: string; title: string; page: number | null }
// TimelineDeps and SuggestionsDeps gain readingDays?: ReadingDaysQuery
// TodayDeps gains readingDays?: Pick<ReadingDayStore, "list" | "listByBook">
// InProgressBookCard gains readToday: boolean; todayPage: number | null
export function keepShownOrder(shownIds: readonly string[], cards: readonly InProgressCard[]): InProgressCard[];
export function buildWeekSentence(achievements: readonly RecapAchievement[], readingDays?: number): WeekSentence | null;
export function loadWeekSentence(deps: RecapDeps, todayKey: string, timeZone?: string,
  readingDays?: Pick<ReadingDaysQuery, "list">): Promise<WeekSentence | null>;
export function heatmapForDays(days: ReadonlySet<string>, year: number): HeatmapCell[];
export function currentStreak(days: ReadonlySet<string>, today: string): number;
export function buildYearInReview(items: readonly Item[], year: number, timeZone?: string, days?: ReadonlySet<string>): YearInReview;

// wiring → today, fiche, history (src/composition/client.ts)
export function getReadingDayUseCases(): Promise<ReadingDayUseCases>;
export function getReadingDaysQuery(): Promise<ReadingDaysQuery>;
export function getReadingInsightDays(): Promise<Set<string>>;
// src/components/reading-days/use-read-today.tsx
export function useReadToday(input: {
  book: Pick<Item, "id" | "title" | "pagesRead" | "pageCount">;
  recorded: boolean; todayPage: number | null; canRemove: boolean;
}): { pressed: boolean; onPress(): void; sheet: ReactNode };
```

`BookReadingDay` is declared by **writes**. In wave 1, **presentation** declares the same type locally in `reading-days-section.tsx`, and the wiring replaces it with the import.

## Parallel opportunities

- Wave 1: core and presentation in two worktrees.
- Wave 2: data-sync, writes and look-back in three worktrees, with no shared file. Writes and look-back test against the in-memory store of T2602.
- Wave 3: today, fiche and history in three worktrees on the integration branch, with no shared file.
- Polish: T2641–T2644 together.
- 027's agents, from T2608 on, except on the timeline files.
