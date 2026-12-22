# Implementation Plan: Jours de lecture (026)

**Spec**: [spec.md](spec.md) · **Tasks**: [tasks.md](tasks.md) · **Created**: 2026-12-22

## Summary

A reading day becomes a **record of its own**, `reading_day`: one row per (book, Europe/Paris day). Its id is derived from both, as 020 does for `code_progress`. Removing a day is a soft delete, and recording it again restores the row.

- **Own sync group**: `/api/sync/reading-days/{pull,push}`. The items channel does not change.
- **A page change records its day in the same IndexedDB transaction as the item.** This happens in `patchItem` (`src/application/items.ts`), which every page edit already goes through.
- **The past is kept from the item stamps.** Each kept row carries **the stamp of the gesture it comes from**, not a new one. Two devices that keep the same day therefore write the same row, and a removal, whose stamp is later, always wins.
- **One query** (`ReadingDaysQuery`) feeds « Ta semaine », the Fil de vie and, later, 027. Nothing is added to the récap contributors, so no goal or book count can move.

**One release, no gate** ([Older builds](#older-builds-one-release-no-gate)).

## Technical context

Checked in the code on 2026-12-22.

- **The 020 precedent**:
  - `src/domain/code-progress.ts`: `codeProgressId` through `deterministicUuid`, strict wire schema, `mergeLwwWire` over `note` and `deleted_at`.
  - `src/adapters/indexeddb/code-projects-repositories.ts`: one store and one outbox per entity.
  - `src/adapters/indexeddb/remote-row.ts`: `OUTBOX_OF` and `resolveRemoteRow`.
  - `src/application/code-projects/{sync-apply,sync-engine}.ts`, `src/adapters/http/code-projects-remote-store.ts`.
  - `src/application/server/code-projects-sync-service.ts`, `src/adapters/postgres/code-projects-repositories.ts`, `db/migrations/0026_code_projects.ts`.
  - Two limits not to copy. Its engine pushes every queued row in one request, and the route refuses more than 500. After a 422 it stops, so one refused row holds the others back.
- **Sync runs** (023): `src/composition/sync-run.ts`. All groups run at once. `crossGroupReferences` orders a child group after its parent only where the server checks a row across groups.
- **The first pass of 017**: `runSync` in `src/composition/client.ts` awaits `peoplePlaces.idle()` before the engines and calls `peoplePlaces.maintain()` after them. 026 uses the same two places.
- **Page writes**: every write of `pagesRead` goes through `ItemUseCases.updateItem` → `patchItem`, or `createItem` with a page.

  | Caller | File |
  |---|---|
  | − / +, the number field | `PagesStepper` in `src/components/items/item-read-view.tsx`, through `useItem().save` |
  | The edit form | `bookValuesToPatch` in `src/components/items/item-detail-shared.ts` |
  | Status change in the fiche (clears the page) | `statusChangePatch` in `src/components/items/item-read-model.ts` |
  | Status change in a list (clears it), and its « Annuler » (**puts it back**) | `statusChangePatch` in `src/application/lists/list-view.ts`, `src/components/lists/use-list-row-actions.ts` |

  `upsertBookFromCatalog` writes the repository directly, but never touches the page or the status of an existing book.
- **A bug to avoid**: `PagesStepper` shows « 0 » for a book without a page and commits on blur. Its test is `next !== item.pagesRead`, so focusing then leaving the field saves `0` over `null`. Without a guard, that would record a reading day nobody asked for (D6).
- **The old rule**: `src/application/books/reading-activity.ts` derives days from the stamps of `status`, `pagesRead` and `read`, plus `datedFinishDay` (`src/application/shared/finish-day.ts`). Its readers are `reading-insights.ts`, `book-stats.ts` (« Plus longue série »), `src/app/(app)/books/insights/page.tsx` and `bookActivityAnchor` (`src/application/suggestions/contributors/shared.ts`).
- **« Série actuelle »** is computed from the current year's heatmap only, so it restarts at 1 on 1 January.
- **Aujourd'hui**: `src/application/today/today-use-cases.ts` reads the items once and shares them. `use-today.ts` reloads the snapshot 150 ms after a change, which is too slow for SC-001 without an immediate state in the button.
- **Fil de vie**: `src/application/memories-growth/timeline.ts` (`TimelineEntry`, `KIND_RANK`, `listTimelineMonth`), `timeline-format.ts` and `timeline-entry.tsx` (exhaustive switches on `kind`).
- **IndexedDB** is at version 13 (`src/adapters/indexeddb/db.ts`). `pending-write-counter.ts` counts every store whose name ends in `Outbox`, so sign-out covers a new outbox by itself.
- **Shared UI to reuse**: `DoneTodayButton`, `DayPickerSheet` (title, confirm label and test id are already props), `useUndoDelete().showUndo`, `Sheet`, `useTodayGreeting` (the Europe/Paris day, re-read each minute and on return to the foreground).

## Decisions

| # | Decision | Rationale |
|---|---|---|
| D1 | **One row per (book, day)**, id = `deterministicUuid(READING_DAYS_NAMESPACE, "reading_day:{bookId}:{readOn}")`. `bookId` and `readOn` never change. | FR-001, FR-025: two devices marking the same day write one record, and different days never meet. A list of days on the item (`cookedDates`) cannot remove (`GROW_ONLY_FIELDS` in `src/domain/merge.ts`), and would change the items channel older builds read. |
| D2 | **A sync group of its own.** The server does **not** check that the book exists, and there is no foreign key to `items`. | No cross-group order is needed, so the group always runs in parallel (023). With a check, a book the server refused would block every later reading day with 422. Souvenir links to items are not checked either. Readers only show days of live books, so a row whose book is missing or deleted is invisible and comes back with it. |
| D3 | **`patchItem` and `createItem` record the day** of a new page. `ItemRepository.put` accepts reading-day changes and applies them in the item's transaction. | FR-003: one place, atomic. A caller cannot forget it, and a crash cannot leave the page without its day. |
| D4 | **Every write is a merge** of a small row into the stored one, inside the transaction. A write stamps only what it says: a tap stamps `deletedAt` (null); a page stamps `page` and `deletedAt`. | A tap never erases the day's page. « The later gesture wins » holds the same way locally, on the server and between devices. |
| D5 | **A kept day carries the evidence's own stamp** (the page's stamp on the item), and its `createdAt` is that stamp's time. | FR-020, FR-022: keeping is idempotent and gives the same row on every device. A removal is always later than the page change it removes, so keeping can never bring a day back. A page changed after the removal has a later stamp and does bring it back, as the spec's edge case asks. |
| D6 | **What records**: a page that is not null and differs from the previous one, null counting as 0. **What does not**: a clear, `0` over nothing, and the « Annuler » of a status change that puts the old page back. | FR-003. « Annuler » says so with `reading: { kind: "undo" }`. Otherwise its fresh stamp would look like an older build's page change, so it also leaves a **removed** row for that day when no live one exists, stamped **after** the item. |
| D7 | **The first use on the account is a date the server keeps** (`reading_day_start`, the earliest one sent). Status changes count as past activity only up to that date. | FR-020 says « once, when 026 first runs on the account », and FR-021 says a later status change makes no day. An iPad updated a week after the phone holds « En cours » changes made by the 026 phone: without an account-wide date it would keep them as reading. |
| D8 | **`insightsOnly` rows** keep the days the old rule told that are not reading. Merging keeps `false` as soon as one side says `false`. | FR-021, SC-004: they must survive the next stamp, and show only on `/books/insights`. They follow their book like the other days (deleted, restored). |
| D9 | **A tap records no page.** The day's page is set by a page change, or in « Où en es-tu ? ». | The tap says « I read », not where. Copying the book's page would show last week's page on tonight's line. |
| D10 | **The finish day counts as already recorded**: the button is pressed, « Hier » answers « Déjà noté. », and no row is written. A page typed in the sheet does write one. | FR-012, FR-013. « Retirer ce jour » shows only where a recorded row exists and the day is not the finish day. |
| D11 | **No server-side backfill.** | A migration would miss changes not yet synced, freeze its cut at the deploy instead of the first use, and duplicate the rule in SQL. |
| D12 | **IndexedDB version 14**, migration **0033** (both renumbered at merge if taken). | A new store needs a version. |

## Data

### Reading day (`reading_day`), synced

| Field (domain / wire) | Type | Rule |
|---|---|---|
| `id` / `id` | uuid | derived (D1) |
| `bookId` / `book_id` | uuid | identity |
| `readOn` / `read_on` | `YYYY-MM-DD` | identity; the Europe/Paris day; never in the future |
| `page` / `page` | integer ≥ 0 \| null | per-field LWW; same rule as `pages_read` |
| `insightsOnly` / `insights_only` | boolean | D8; merged as « true on both sides » |
| `createdAt` / `created_at` | timestamp | merged as the earliest |
| `deletedAt` / `deleted_at` | timestamp \| null | per-field LWW |
| `fieldsUpdatedAt` / `fields_updated_at` | HLC stamps | only `page` and `deletedAt` / `deleted_at` |

`src/domain/reading-day.ts` holds the type, the schemas, the id, the codec and `mergeReadingDay` (on top of `mergeLwwWire`). It also exports `holdsUnsyncedReadingDay`: `hasFieldsNewerThan`, or a local `insightsOnly: false` that the server does not have. The sync table passes it as `holdsUnsynced`.

### Migration `0033_reading_days`

- `reading_day`: primary key `(user_id, id)`, unique `(user_id, book_id, read_on)`, check `page IS NULL OR page >= 0`, index `(user_id, server_updated_at)`, `user_id` referencing `users` with cascade.
- `reading_day_start`: `user_id` (primary key, cascade), `started_at timestamptz NOT NULL`.
- Additive: the previous release keeps serving while it applies. `down` drops both tables.
- Then `src/adapters/postgres/db-types.ts` is regenerated.

### IndexedDB version 14

- `readingDays` (key `id`, indexes `bookId` and `readOn`) and `readingDayOutbox`.
- `OUTBOX_OF.readingDays = "readingDayOutbox"`.
- New `meta` keys (`MetaValues`):

  | Key | Holds |
  |---|---|
  | `readingDaysPullCursor` | the pull cursor |
  | `readingDaysFirstOpen` | ISO time of the first opening of 026 on this device; written once |
  | `readingDaysStart` | ISO time of the account's first use, as the server answered |
  | `readingDaysSnapshot` | the status evidence this device held at that first opening, until it is settled |

- **Combined write**: `ItemRepository.put(item, { enqueue, readingDays? })` opens its transaction over the two extra stores only when `readingDays` is not empty. The reading-day store and the item repository share their listeners per connection (a `WeakMap` keyed by `MuniDb`), so a page change also wakes the readers of reading days.

## Writing

### Changes (`src/application/reading-days/reading-day-changes.ts`)

A `ReadingDayChange` is an id and a synchronous `apply(stored)` that runs inside the transaction and returns the row to store, or `undefined` to write nothing.

| Builder | Merged row | Used by |
|---|---|---|
| `recordDay({ bookId, readOn, stamp, page? })` | `deletedAt: null`, and `page` when given | taps, past days, page changes |
| `removeDay({ bookId, readOn, stamp })` | `deletedAt` set | « Retirer ce jour », « Annuler » |
| `setDayPage({ bookId, readOn, stamp, page })` | `page` and `deletedAt: null` | « Où en es-tu ? » |
| `declineDay({ bookId, readOn, stamp })` | a removed row, **only when no live row exists** | D6 |
| `keepDay(evidence)` | the evidence's values under its own stamp | keeping the past |

Equal stamps must never decide between a removal and a record: `mergeLwwWire` would pick `null`, that is, « recorded ». `declineDay` therefore takes the stamp after the item's.

### Item writes (`src/application/items.ts`)

`createItemUseCases` gains the optional dependency `recordsReadingDays`. Without it, nothing changes, so this code can merge before the wiring. With it, for a book, `patchItem`:

1. adds `keepDay(pageEvidence(current))` when the patch replaces the page's stamp, so a day not kept yet is not lost;
2. adds `recordDay` with the page and **the patch's stamp** when the page is new (D6). The day is the Europe/Paris day of that stamp, the same rule as the evidence, so both always name the same row;
3. applies `options.reading`:
   - `{ kind: "mark", day }`: records the day with the patch's stamp;
   - `{ kind: "unmark", day }`: removes it;
   - `{ kind: "undo" }`: no `recordDay`; `declineDay` with the next stamp;
4. passes all of it to `repository.put`. When the patch changes nothing on the item but `mark` or `unmark` is asked, the item is put back with `enqueue: false` and only the day is written.

`createItem` records the day when it is given a page above 0. `ItemCelebrations.wrap` already passes `options` through. Moving to « En cours » celebrates nothing.

### Use cases (`src/application/reading-days/reading-day-use-cases.ts`)

- `markDay(bookId, day = today)`:
  - a live row or the finish day → `already_recorded`, nothing written (D10);
  - today on an « À lire » or « En pause » book → `updateItem(id, { status: "reading" }, { reading: { kind: "mark", day } })`, one write and one stamp (FR-004);
  - otherwise the row alone.
- `undoMark(result)` removes the day, and puts the previous status back in the same write when it changed.
- `setTodayPage(bookId, text)` checks the text with `parsePagesReadInput` and the page count. On an « En cours » or « En pause » book it saves the book's page (which records the day). Then, if the day's page still differs, it sets it. An empty text only clears the day's page.
- `removeDay`, `restoreDay`, `listForBook`, `today`, `subscribe`.
- Writes of a row alone schedule a sync. They do not wake goals or réalisations.
- « Today » is the **Europe/Paris** day, unlike 020 (`deviceToday`, the device's day).

## Keeping the past (FR-020 to FR-022)

### Evidence (`reading-evidence.ts`, pure)

| What the stamps tell | Kept as |
|---|---|
| `pagesRead` stamp, page above 0 | a reading day with its page. **No date limit**: this is also how an older build's page change counts (FR-022) |
| `status` stamp, status « En cours » | a reading day without a page, up to the start date (D7) |
| `status` stamp, « À lire » or « En pause » | `insightsOnly`, up to the start date |
| `pagesRead` stamp with no page or 0 | `insightsOnly`, up to the start date |
| `read` stamp, or the `status` stamp of a « Lu » book, when the old rule counted it and it is not the finish day | `insightsOnly`, up to the start date |
| The finish day | nothing: derived (FR-012) |

A property test proves that this evidence plus the finish days equals the old `deriveReadingActivityDays` for any book. A stamp that is not an HLC (an ISO or date-only one) is turned into one first. Evidence dated after today waits.

### Order of things (`reading-history.ts`)

1. **`prepare()`**, once per device. The client context awaits it before it hands out any use case or starts the scheduler. If `readingDaysFirstOpen` is missing, it writes that date and the snapshot of the **status** evidence of every book. This costs one read of the books and one write, once.
2. **`keep()`** at start, before each sync run and after it. It only works when items or days changed since the last pass, joins a pass in progress and never rejects. It writes:
   - the page evidence of every live or deleted book;
   - once the account's start date is known, the status evidence (snapshot and current books) up to that date. Then the snapshot is dropped.

   Before the run matters: the first pull may replace a page stamp that no row holds yet.
3. **The start date**: the push carries `started_at` (this device's first opening) until the server has answered one. The server keeps the earliest and returns it with every push and pull. A device that first opens 026 offline waits for it, and `/books/insights` reads the snapshot meanwhile.

A new device has no snapshot. It pulls the rows other devices kept, and keeps the remaining evidence up to the same date.

**Accepted limits**:
- An older build that changes the page on Monday and Tuesday and syncs only on Wednesday tells Tuesday alone. Its item holds one stamp, and nothing can recover the other day.
- A device still on the older build after the account's first use shows its own later status changes (« En pause ») on `/books/insights`. They go when it updates: FR-021 counts a status change only before the account's update.
- « Annuler » on a status change puts the page back under a new stamp, which looks like an older build's page change. `declineDay` answers with a removal. If the other device holds an unsent gesture for the same book and day, that day can be lost, or a removed one can come back (found by T2640). A cure needs a marker in the sync format; the case is rare and « Autre jour… » or « Retirer ce jour » repairs it.
- On the account's update day, the same « Annuler » can lose or add that one day on `/books/insights`. Marking a day that only `/books/insights` showed, then « Annuler », removes it there too.

## Sync

- **Push** `{ days: ReadingDayWire[], started_at?: string }` → `{ days, started_at }`. At most 500 rows; the client sends **200 per request**, as the first pass can queue one row per book or more.
- **Pull** `?since=&limit=` → `{ days, cursor, hasMore, started_at }`. The group pulls **500 rows a page**, so a new device reads 2 000 days in about five requests.
- **The server** (`reading-days-sync-service.ts`) checks:
  - the shape (`validateRows`, strict);
  - that the id matches the book and the day;
  - that the day is not after the server's UTC date + 1 (020's rule);
  - that a stored row keeps its identity.

  It stores with `resolveRow`, `mergeReadingDay` and `createServerStamps`. `started_at` is capped at the server's time and kept as the earliest.
- **The engine** follows 020's (attempts, time limit, pause on 401), with two differences. On a 422, the rows it names stay queued and out of this run, and the others are pushed again. Pulled stamps advance the device clock (`receiveHlc`, as `items.applyRemote` does), so removing a day another device recorded always gets a later stamp, even with a slow clock.
- The group joins the `engines` list of `runSync`, with **no** `SyncDependency` (D2).

## Older builds: one release, no gate

024 and 025 needed a first tolerant release because they put **new keys on item rows**, which older builds parse, store and push back. 026 does not:

| Risk that forced a gate before | Here |
|---|---|
| An older build pulls a row it cannot parse | It never calls `/api/sync/reading-days/*`. Item rows gain no key and no new stamp name. |
| An older tab on the **same device** rewrites a newer row (025) | The database moves to version 14. The new tab's upgrade fires `blocking` in the older tab, which closes its connection and reloads (`openMuniDb` in `src/composition/client.ts`). Two builds never share the database. 020 and 022 shipped new stores this way. |
| The previous server release meets the new schema | Two new tables that it never names |
| An older build changes a page | An ordinary item change, read as evidence by the next 026 device |

**The owner has nothing to do** beyond reloading when Muni offers it. As with every IndexedDB version, a rollback to an older build cannot open the upgraded database, so a problem is fixed forward.

**What lands when.** `main` deploys by itself. Waves 1 and 2 are inert: nothing calls them, and `recordsReadingDays` is off. The wiring (T2630) and wave 3 go to `main` in **one push**, so the days start being recorded on the same day the owner can see and correct them.

## Reading

### The query, fixed with 027 (`reading-days-query.ts`)

```ts
export type ReadingDayLine = {
  bookId: string; title: string; day: string;        // Europe/Paris YYYY-MM-DD
  page: number | null;
  finished: boolean;                                  // the book's finish day: derived, never stored
};
export type ReadingDaysQuery = {
  /** Live books only, one line per book and day, finish days included. */
  list(range: { startDate: string; endDate: string }): Promise<ReadingDayLine[]>;
  subscribe(listener: () => void): () => void;
};
// Distinct days for « {n} jours de lecture » (FR-016): 0 when the only days are finish days.
export function countReadingDays(lines: readonly ReadingDayLine[]): number;
```

- `list` joins the recorded rows of the range (`readOn` index) with the live books, and adds `datedFinishDay`. A recorded finish day gives one line, `finished: true`, with the row's page. `insightsOnly` rows never show here.
- `countReadingDays`: when no line is `finished: false`, 0. Otherwise every distinct day, finish days included.

### « Ta semaine » and Aujourd'hui

- `WEEK_ACTIVITY_KINDS` gains `"readingDay"` right after `"book"`. `buildWeekSentence(achievements, readingDays = 0)` adds that one count. The three-part rule and « Belle semaine. » then apply as they are. **No récap contributor is added** (FR-018), and `weekActivityKind` never returns the new kind.
- `TodayDeps` gains `readingDays`. **Two small reads** are added:
  - the rows of the current week, by the `readOn` index;
  - the rows of each book « En cours », by the `bookId` index, for the tile's state and FR-010's order.

  The items come from the snapshot already read.
- `InProgressBookCard` gains `readToday` and `todayPage`. `lastTouchedMs` also takes the latest stamp of the book's live rows.
- **Order** (FR-010): `keepShownOrder(shownIds, cards)` keeps the tiles already on screen where they are. The new order comes with the next opening of the screen, or the next day.

### Fil de vie

- `TimelineEntry` gains `{ kind: "reading"; occurredOn: string; bookId: string; title: string; page: number | null }`, from the lines with `finished: false`, when `filter.domains` includes `"book"`.
- `KIND_RANK.reading = 4`: after the day's other lines. The month's « {n} moments » counts the lines shown, these included.
- `timelineEntryVisual`: « Lecture », domain `book`. The href is `/items/{bookId}`.
- `ReadingEntry` in `timeline-entry.tsx`: one line, no cover, no card fill, at least 44 px high: « Lecture · {titre} · p. {page} ». A page of 0 or null is left out.
- Ce jour-là, réalisations and goals read other sources and do not change.

### `/books/insights` (FR-019, FR-021, FR-024)

- `ReadingHistory.insightDays()` returns every live book's rows (`insightsOnly` included) and finish days, plus the evidence that has no row yet, so the page is right from the first opening, even offline. A removed day has a row, so it does not come back.
- `heatmapForDays`, `longestStreakInRange` and `buildYearInReview` take the days instead of the items.
- `currentStreak(days, today)` counts up to today, or up to yesterday while today is not marked. It reads every day, not the current year's only, so a streak goes on over New Year. At 0 the line is absent, as today.

### Suggestions (014, FR-023)

`bookActivityAnchor` measures from the last reading day (rows and finish day). A book without any keeps today's fallback: the status stamp, then the creation day. `SuggestionsDeps` gains `readingDays`.

## UI

### The button

- `DoneTodayButton` gains an optional `wrap` (the label may take two lines). `ReadTodayButton` wraps it with « J'ai lu aujourd'hui » / « Lu aujourd'hui », `aria-pressed` and the name « J'ai lu aujourd'hui : {titre} ». The check icon is the « ✓ ».
- `useReadToday({ book, recorded })` holds the gesture for the tile and the fiche. It shows the pressed state **on the tap**, before the write (SC-001), and takes it back if the write fails. It then shows the toast, and opens « Où en es-tu ? » when the day is already recorded.
- The day comes from `useTodayGreeting().dateKey`, so the button is ready again after midnight (US1-6).

### The tile (FR-006, SC-007)

- A book tile becomes a card holding two siblings: the link (cover, title, page, gauge) and, **under it at full width**, the button. Series and workout tiles do not change.
- The grid goes to **one column when it is narrower than 19 rem**: `@container` on a wrapper, `@max-[19rem]:grid-cols-1` on the list, as 025's `ShoppingRow` does. That covers 320 px (288 px of content, 18 rem) and 200 % text at any phone width. The full-width tiles then need `@max-[19rem]:col-span-1`, because a `col-span-2` would create a second column.

### The fiche (FR-007, FR-008)

- The button sits in `QuickActions`, under the page stepper, for every status.
- « Jours de lecture » comes after the quotes and before « Liés ». It shows « {n} jours de lecture » (`countReadingDays`, nothing at 0), « Hier », « Autre jour… », then the days by month, newest first. The latest 10 show, then « Voir plus ».
- A day reads « mercredi 16 décembre · p. 212 », with a 44 px button « Retirer ce jour : mercredi 16 décembre ». The finish day reads « Terminé » and has none.
- « Déjà noté. » is a `role="status"` line in the section.
- `PagesStepper` commits only when the value differs from `item.pagesRead ?? 0`.

### « Où en es-tu ? »

A `Sheet` with one number field (« Page », « sur {total} » when known), « Enregistrer » and « Retirer ce jour » (D10). The field holds the day's page, else the book's.

### French strings (`src/i18n/fr.json`, additive)

| Key | Text |
|---|---|
| `readingDays.today` / `.todayDone` | J'ai lu aujourd'hui / Lu aujourd'hui |
| `readingDays.todayA11y` | J'ai lu aujourd'hui : {title} |
| `readingDays.toast.today` | Lecture notée pour « {title} ». |
| `readingDays.toast.started` | Lecture notée. « {title} » est en cours. |
| `readingDays.toast.yesterday` / `.day` | Lecture notée pour hier. / Lecture notée pour le {date}. |
| `readingDays.toast.removed` | Jour retiré. |
| `readingDays.already` | Déjà noté. |
| `readingDays.sheet.title` / `.page` / `.total` | Où en es-tu ? / Page / sur {total} |
| `readingDays.sheet.tooHigh` | Ce livre a {total} pages. |
| `readingDays.section` / `.count_one` / `.count_other` | Jours de lecture / {count} jour de lecture / {count} jours de lecture |
| `readingDays.yesterday` / `.otherDay` / `.otherDayConfirm` | Hier / Autre jour… / Noter ce jour |
| `readingDays.remove` / `.removeA11y` | Retirer ce jour / Retirer ce jour : {date} |
| `readingDays.finished` / `.more` | Terminé / Voir plus |
| `today.week.readingDay_one` / `_other` | \*\*{count} jour\*\* de lecture / \*\*{count} jours\*\* de lecture |
| `memories.timeline.kind.reading` | Lecture |

« Annuler », « Enregistrer », « p. {page} » and « Nombre de pages invalide. » exist.

## Performance budgets

| Criterion | How |
|---|---|
| **SC-001**: the new state within 100 ms at 4× CPU | The button's own state, set on the tap. The write and the snapshot follow. |
| **SC-006**: Aujourd'hui under 1 s offline at 4× CPU with 2 000 reading days | Two indexed reads, never the whole store. `keep()` starts after the context is built and is not awaited by any screen. |
| First opening of 026 | `prepare()` adds one read and one write, once per device. The rows are written after the first paint. |
| Fil de vie | One read of the rows up to the month's end per loaded month, as each other source. |

## Testing strategy

- **Unit** (`tests/unit/reading-days/`):
  - id, codec, merge: commutative and idempotent, `insightsOnly`, the earliest `createdAt`;
  - each change builder, equal and later stamps included;
  - the evidence against the old rule (property test; the old function moves to the test fixtures);
  - `patchItem` and `createItem`: every case of D6, one write, one stamp, the list « Annuler », and nothing recorded without `recordsReadingDays`;
  - the use cases, `prepare` and `keep`;
  - the query and `countReadingDays`;
  - **SC-005**: every goal, réalisation and book figure with and without 300 reading days;
  - the week sentence, the thread, the streak over New Year, the suggestion anchor, the tile order.
- **Integration** (`eval "$(scripts/dev/test-db.sh reading-days)"`): the store and the combined write (nothing is written when one half fails), the upgrade from version 13, the sync service, the start date, the migration `up` / `down` / `up`, and the routes.
- **SC-003 property test**: two devices on fake IndexedDB and an in-memory server run random marks, page changes, removals, undos and finishes, offline then synced.
- **E2E** (390 × 844): `reading-days-today`, `reading-days-fiche`, `reading-days-look-back`, `reading-days-history`, `reading-days-two-devices`, `reading-days-a11y`, `reading-days-perf` (`@perf`).
- **Existing specs to rerun**: `today`, `item-detail`, `lists`, `lists-calm`, `books-reading-heatmap`, `books-stats`, `books-pause-lending`, `memories-timeline`, `activity-suggestions`, `sync`, `sync-parallel`, `sign-out-unsynced`, `launch-perf`.

## Risks

| Risk | Mitigation |
|---|---|
| A removed day comes back | D5: kept rows carry old stamps. SC-003's property test covers removals. |
| « Annuler », a clear or a blur records a day | D6 and its unit tests; the `PagesStepper` guard |
| A late device keeps a status change made by 026 as reading | D7 and an integration test with two first openings |
| The first pull overwrites a page stamp before it is kept | `keep()` is awaited before each run; `patchItem` keeps the stamp it replaces |
| `keep()` fails | It never rejects and never blocks a sync. The next pass tries again. |
| The first push is large | 200 rows per request; a refused row never holds the others |
| 027 changes the same files (`timeline.ts`, `timeline-view.tsx`) | The query and the entry kind are fixed above. The second spec to land rebases on them. |

## Build order

1. **Wave 1**, two agents: the pure core, and the presentation pieces.
2. **Wave 2**, three agents: data and sync, writes and history, looking back.
3. **Wiring** (T2630), one agent, on an integration branch.
4. **Wave 3** on that branch, three agents: Aujourd'hui, the fiche, looking back in the app.
5. **Polish**, one push to `main`, and the rollout check.

[tasks.md](tasks.md) fixes each agent's files and the interfaces between them.
