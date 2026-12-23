# Implementation Plan: Idées de projet (024)

**Spec**: [spec.md](spec.md) · **Tasks**: [tasks.md](tasks.md) · **Created**: 2026-12-17

## Summary

A code project gets an ordered list of ideas. They are 021 `idea` items with three new fields: `projectId`, `projectRank` and `realizedOn`.

Realizing an idea adds its day to the project's days of progress. No progress row is written: a project's days are **the union** of 020's progress rows (days the owner recorded) and the realization days of its ideas. Everything that counts days reads that union through one function, so a day held only by ideas stops counting by itself once no realized idea remains on it.

The feature ships in **two releases**, like 022:

| Release | Content | Why |
|---|---|---|
| **1 — tolerant item reader** | Item rows with unknown keys or unknown field stamps are read without error. The unknown keys are dropped locally, and the server keeps them. | The item wire schema is strict (`itemSchema` is a `strictObject`). A tab from before 024 that pulls an idea with `project_id` throws in `wireToItem`, and its items sync stays stuck on that page until it reloads. |
| **Gate** | Release 1 is deployed and serving, and the owner has reloaded each device once (T2405) | Same rule as 022 T2211 |
| **2 — the feature** | The migration, the fields, the use cases and the UI | — |

## Technical context

- Items (001, 021): `src/domain/item.ts`, with `FIELDS_BY_TYPE.idea = ["notes", "status", "resurfacedOn", "snoozedUntil"]`, the strict `itemSchema`, and `wireToItem`/`itemToWire` (017's `OMITTED_WHILE_NULL`). The items HLC lives in `src/application/items.ts`. Idea use cases are in `src/application/ideas/idea-use-cases.ts`, resurfacing in `src/domain/ideas/resurfacing.ts`, and the récap in `src/domain/ideas/ideas-recap.ts` and `src/application/ideas/ideas-recap-query.ts`.
- Code projects (020): `src/domain/code-project.ts` and `code-progress.ts` (progress id derived from project and day), and the use cases in `src/application/code-projects/`:
  - `derived.ts`: `lastProgressOn`, `summarizeProjects`;
  - `history.ts`;
  - `today-projects.ts`;
  - `activity-line.ts`;
  - `code-recap-query.ts`, the single source for Récap, Fil de vie, Réalisations and « Ta semaine ».

  UI: `src/components/code-projects/` (`project-page.tsx`, `project-row.tsx`, `project-list.tsx`, `today-projects-block.tsx`, `day-picker-sheet.tsx`).
- Shared tolerance helpers: `src/domain/wire-tolerance.ts` (`knownFieldStamps`, 022 release 1).
- No drag-and-drop library exists. Lists reorder with « Monter » / « Descendre » (fitness sessions, DJ setlists).

## Release 1 — tolerant item reader

- `wireToItem` reads a wire row through a **tolerant** step before the strict schema:
  - keys not in the item shape are dropped;
  - `fields_updated_at` keeps only known fields (`knownFieldStamps`).

  The strict schema still guards local writes (`itemSchema` on `applyItemPatch` and `newItem`).
- Pushes stay strict on the server; only reading is tolerant.
- An old tab that edits a project idea pushes the row without the new keys. The server's per-field merge keeps its own value for every field the push lacks a stamp for, as 017 relied on. Prove it with an integration test: push a row without `project_id` over a row that has one, and the value stays.
- Tests: a pulled row with an unknown key and stamp is applied, and its known fields merge as before. Every item type's round trip is unchanged.

## Release 2 — data

### Item fields (ideas only)

| Field (camel / snake) | Type | Rule |
|---|---|---|
| `projectId` / `project_id` | uuid \| null | the code project it belongs to. Not checked against `code_project` on the server: different sync groups, no foreign key (023 assumption) |
| `projectRank` / `project_rank` | text \| null | order key among the project's open ideas, `^[0-9A-Za-z]{1,64}$` |
| `realizedOn` / `realized_on` | date \| null | the realization day, `YYYY-MM-DD`. Client: not after today. Server: ≤ server UTC date + 1, as 020 |

- `FIELDS_BY_TYPE.idea` gains the three. `TYPE_SPECIFIC_FIELDS` keeps them off every other type, and the server check does too.
- All three join `OMITTED_WHILE_NULL`.
- A row stored before 024 reads them as null (a `withProjectIdeaDefaults`, as 017's `withPeopleFieldDefaults`).
- **One stamp per gesture.** Every gesture that changes the status writes `status` and `realizedOn` together with one stamp:
  - realize: `realized` + day;
  - reopen: `open` + null, plus a new `projectRank` at the end;
  - archive: `archived` + null.

  Changing the day writes `status: realized` + the new day. Two devices therefore converge on the later choice as one unit (US2-7).
- **Effective realization day**: `realizedOn` when set. Otherwise, for a realized idea an older tab wrote, the local day of its `status` stamp. Only realized ideas have one.

### Migration (`NNNN_project_ideas`, NNNN = next free number at merge, 0031 today)

- `ALTER TABLE items ADD COLUMN project_id uuid, ADD COLUMN project_rank text, ADD COLUMN realized_on date`.
- Replace the items type-fields check as 0027 and 0029 did:
  - the three columns are null on every non-idea type;
  - the idea branch allows them;
  - `project_rank` matches its pattern.
- `down` restores the 0029 check and drops the columns.
- It's additive: existing rows stay null.
- Add no index: the server never queries ideas by project.
- **No IndexedDB version change**: ideas are read from the items store, filtered by type, as 021 does.

### Order keys

`src/domain/ideas/project-rank.ts`:
- `rankBetween(before?: string, after?: string): string` returns base-62 fractional keys, always strictly between, growing by at most one character per insertion at the same spot;
- `compareProjectIdeas(a, b)` compares by rank, then by id, so concurrent writes of the same key still give one order everywhere.

Behaviour:
- appending uses `rankBetween(lastOpen, undefined)`;
- « Mettre en haut » uses `rankBetween(undefined, firstOpen)`;
- « Monter » and « Descendre » use the neighbours' keys;
- a drag uses the keys of its drop neighbours;
- each move writes only the moved idea's `projectRank`.

Property tests: 10 000 random insertions keep a strict order, and key length stays ≤ 64 for any realistic sequence. Rebalancing is out of scope; document the bound.

## Release 2 — days of progress

`src/application/code-projects/project-days.ts`:

```ts
type ProjectDay = { day: string; progress?: CodeProgress; ideas: Item[] }; // ideas realized on that day
projectDays(progress: readonly CodeProgress[], ideas: readonly Item[]): Map<string, ProjectDay>
```

- It takes the live progress rows of the project and its live realized ideas, keyed by effective realization day.
- Every reader of « days » switches to it:
  - `lastProgressOn` and `summarizeProjects` (`recordedToday`, `daysTotal`, `daysThisMonth`) in `derived.ts`;
  - `projectHistory` in `history.ts`, whose rows gain `ideas`;
  - `selectTodayProjects`;
  - `codeProjectsActivity`, the Pratiques line;
  - `createCodeProjectsRecapQuery`.
- **The récap query** returns one row per project day. A day with a progress row keeps that row's id. A day held only by ideas gets the deterministic id `codeProgressId(projectId, day)`, the id the row would have. Fil de vie, Réalisations (`code_progress_days`, distinct days) and « Ta semaine » then count each day once, and a later manual record of the same day keeps the same source id.
- **A deleted project's** idea-only days follow the same `parentDeleted` rule as its rows.

## Release 2 — use cases

`src/application/project-ideas/project-idea-use-cases.ts` composes the items use cases with the code-project use cases. It depends on ports only.

| Use case | Writes |
|---|---|
| `addProjectIdea(projectId, text)` | `createIdea` + `projectId` + rank at the end |
| `attachIdea(id, projectId)`, `moveIdea(id, projectId)` | `projectId` + rank at the end (open ideas); a realized idea keeps its day (spec Interpretation) |
| `detachIdea(id)` | `projectId: null`, `projectRank: null` |
| `reorderIdea(id, { before?, after? })`, `moveToTop`, `moveUp`, `moveDown` | `projectRank` |
| `realizeIdea(id, day = today)`, `changeRealizedDay(id, day)` | `status` + `realizedOn` (one stamp); refuses a future day |
| `reopenIdea(id)`, `archiveProjectIdea(id)` | `status` + `realizedOn: null` (+ rank at the end on reopen) |
| `undo(token)` | restores the idea's previous status, day and rank exactly (FR-017) |
| `listProjectIdeas(projectId)` | `{ open (ordered), realized (newest day first), archived }` |
| `projectIdeaGlance(projectId)` | `{ openCount, next }` for the list row and the Aujourd'hui block |
| `deleteProjectWithIdeas(projectId)` / `restoreProjectWithIdeas(token)` | the project's soft delete, plus each of its live ideas' soft delete (items); undo restores both |

- **021's status actions** on a project idea (the read view, swipes) go through these use cases, so the day and the rank are always written. A free idea keeps 021's `setIdeaStatus`.
- **`isFreeIdea(idea, liveProjectIds)`**: true when `projectId` is null or names a project that isn't live. It filters:
  - the Idées list and its Bibliothèque count (FR-010);
  - resurfacing (FR-011);
  - the ideas récap and the `ideas_realized` rule (FR-021).

  This also makes orphans (an idea added elsewhere to a project deleted here) behave as free ideas.
- **Cross-domain writes**: deleting a project writes the project (code-projects store) then its ideas (items store). They are not atomic: if it is interrupted, the ideas briefly show as free (orphan rule), and the next attempt or the undo settles them.

### As built (foundation T2406–T2417, 2026-12-17)

- **Migration `0031_project_ideas`** adds the three columns and a **separate check**, `items_project_idea_fields`: the three columns are null outside ideas, and `project_rank` matches `^[0-9A-Za-z]{1,64}$`. It sits beside 0029's `items_type_fields`, as 0027's `items_idea_fields` and 0029's `items_people_fields` do, instead of replacing the big per-type check. `down` drops the check and the columns. The push validation refuses a `realized_on` after tomorrow UTC, with the same rule as `finished_on`.
- **No IndexedDB version change**: ideas are read from the `items` store by its `type` index. Stored rows get the new fields as null through `withStoredItemDefaults` (017's people defaults plus `withProjectIdeaDefaults`).
- **`effectiveRealizedOn(item)`** (`src/domain/item.ts`) returns `realizedOn` when its stamp is not older than the `status` stamp. Otherwise, for example when an older tab realized the idea again after a 024 write, it returns the local day of the `status` stamp, and without any stamp the creation day. Only realized ideas have a day.
- **Order keys** (`src/domain/ideas/project-rank.ts`) are fractional keys with a variable-length integer part (Greenspan's scheme), not a bare fraction. Appending or « Mettre en haut » adds a character only every 62, then every 3 844 moves. 300 drags to the same spot stay within 64 characters. `rankForSlot(ranks, slot, keep)` handles two ideas that share a key (two devices appended at once). A move up goes before the tie group (`keepAfter`), a move down after it (`keepBefore`).
- **Realizing keeps `projectRank`**. Reopening writes a new rank at the end. Archiving writes `archived` and no day. Attaching a realized idea writes no day: its day stays its status stamp's day.
- **`projectHistory` rows** are `HistoryDay` (`id`, `progressOn`, `note`, `progress | null`, `ideas`). A day held only by ideas has the id `ideas:{day}`, a list key only. The récap rows gain `realizedIdeas` (`{ id, title }[]`). An idea-only day takes `codeProgressId(project, day)` there. The récap skips an idea whose project is unknown on the device (orphan rule).
- **Readers fed with ideas**: Aujourd'hui (`selectTodayProjects`), the Pratiques line (`readCodeProjectsActivity` gets an `ideas` reader), the links' « Dernière avancée », the récap query (`createClientCodeProjectsRecap` reads the items store) and `useCodeProjects`. The hook now also holds `ideas` (live ideas with a project) and refreshes on item writes. The project page still passes only progress rows to `projectHistory` and `progressSummary`, so it is unchanged until US2.
- **Routing**: `getIdeaUseCases().setIdeaStatus` is `projectIdeaUseCases.setIdeaStatus`. A free idea keeps 021's plain write. A project idea is realized today, reopened at the end, or archived. The read view's undo still calls `setIdeaStatus(previous)`, so undoing a realization there puts the idea back at the end of the open ideas, not at its old place. T2424 should switch the read view to the `undo` token. The Idées list's swipe still writes `status` alone (`statusChangePatch`) until T2422 filters project ideas out of that list. Such a write is read like an older tab's: its day is the status stamp's.

## Release 2 — UI

- **Project page** (`project-page.tsx`): a new « Idées » section between the header actions and the history.
  - « Ajouter une idée » is a one-line field that grows. Return saves, Shift + Return inserts a line break, and the field keeps focus.
  - The open ideas list. Each row has:
    - a check (realize today, with an undo toast);
    - the title;
    - a « Prochaine » mark on the first;
    - a drag handle;
    - a menu: « Réalisée un autre jour », « Mettre en haut », « Monter », « Descendre », « Changer de projet », « Détacher du projet », « Archiver », « Supprimer ».
  - Collapsed « Réalisées · {n} » (« le 12 déc. ») and « Archivées · {n} ».
- **Drag**: no new dependency. Write a small pointer-events reorder in `src/components/ui/` that works for touch (long-press 300 ms) and mouse (the handle). It auto-scrolls near the edges, announces positions through a `role="status"` line, and respects reduced motion. The menu actions are the accessible path (FR-006).
- **History rows**: under the note, « Réalisé : {titre}, {titre} », each opening the idea. A day held only by ideas shows its ideas, plus « Ajouter une note ».
- **Projects list rows and the Aujourd'hui « Projets » block**: « {n} idée(s) · Prochaine : {titre} » and « Prochaine : {titre} », one line, cut with « … ».
- **Quick add**: the « Idée » chip gains an optional « Projet » choice, styled as 017's « Avec qui ? ». It lists live, non-archived projects, and is preset on `/projects/{id}` (a path rule, as `item-type-from-path.ts` does). It can be cleared.
- **The idea's read view** (`item-detail-screen.tsx` / `idea-detail-model.ts`): « Projet : {nom} » linking to the project; « Réalisée le {jour} » with « Changer la date »; the project actions.
  *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: « Changer la date » is gone from this page. « Réalisée le {jour} » is touched, and opens the small day sheet (« Aujourd'hui », « Hier », « Autre jour… »). The project page's menu keeps « Changer la date ».*
  - *As built (owner follow-up, 2026-12-17)*: the back link goes to the project, named, archived included, and so does « Supprimer »; a free or orphan idea keeps « Idées » (`detailBackTarget`; the screen reads the project once with `useIdeaProject` and passes it to the project line).
- **Search**: ideas with a project show its name in their subtitle.
- **Récap**: `code-recap-summary-line.tsx` shows « {n} jours de code, {m} idées réalisées »; `m` counts project ideas by effective day in the period, archived projects included.

## Celebrations

A realization goes through the item status write that 016 and 021 already celebrate (« Idée réalisée »). A day added by ideas can also reach a `code_progress_days` milestone, evaluated on the same write. Rule: **one toast per gesture**. When the gesture's achievement evaluation yields a celebration, drop the « Idée réalisée » toast. Find the joining point in `src/application/celebrations/*` and `src/composition/client-celebrations.ts`, test it, and make sure the toggle realized → open → realized never celebrates twice (021).

## Testing strategy

- **Unit**:
  - release 1 tolerance;
  - the domain fields and the cross-type checks;
  - `project-rank` (properties);
  - `projectDays` and every reader switched to it;
  - each use case, with fakes;
  - the one-stamp rule;
  - `isFreeIdea`;
  - the récap counts;
  - the celebration de-duplication;
  - a **property test for SC-004** over realize, reopen, change day, detach, delete, note and manual record across two merged replicas.
- **Integration** (`tests/integration/project-ideas-sync.test.ts`):
  - a two-device round trip of the three fields;
  - concurrent reorders converge;
  - concurrent realize and change-day converge as one unit;
  - an old-tab push without the new keys keeps them on the server;
  - the server check refuses the fields on other types and a bad rank;
  - the migration `up` / `down` / `up` leaves pre-024 rows untouched.
- **E2E**:
  - `project-ideas.spec.ts` (US1);
  - `project-ideas-realize.spec.ts` (US2);
  - `project-ideas-glance.spec.ts` (US3);
  - `project-ideas-recap.spec.ts` (US4: récap, search, delete with undo, archived project);
  - `project-ideas-two-devices.spec.ts`;
  - a perf check `project-ideas-perf.spec.ts` (`@perf`, SC-006: a 200-idea project page at 4× CPU).

  Use the shared helpers of 020 and 021 (`code-projects-helpers.ts`, `ideas-helpers.ts`). Additive edits only.

## Risks

| Risk | Mitigation |
|---|---|
| An old tab breaks on project ideas | Release 1 and the gate (T2405) |
| Days counted twice, or not at all, in récap, réalisations and « Ta semaine » | One `projectDays` source and the deterministic id for idea-only days; unit tests on each reader |
| A hand-recorded day removed by an idea correction | By construction: ideas never write progress rows (SC-004 property test) |
| Order keys growing without bound | Bound test; rebalancing documented as a follow-up if ever needed |
| Drag fiddly on touch | The long-press threshold, plus the menu actions as the reliable path; e2e drives the menu, and a component test covers the drag |

## Build order

1. Release 1 (T2401–T2404) merges alone. It can merge now: it touches only the item reader.
2. Gate T2405.
3. Release 2: foundational work first (fields, migration, order keys, `projectDays`), then US1 → US2 → US3 → US4. The UI stories can split across two agents once the foundation is on `main` (US1 and US3 on the project page and the glances; US2 and US4 on realization, récap, search and deletion).
