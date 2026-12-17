# Tasks: Idées de projet (024)

**Input**: `/specs/024-idees-projets/`

**Prerequisites**: 020 and 021 on `main` (they are). Design docs: [spec.md](spec.md), [plan.md](plan.md).

**Task IDs**: **T2401–T2499** (the feature 024 band).
- `[P]` = can run in parallel (different files, no dependency).
- `[USn]` = user story.
- **Tests come first** and must fail before the task they cover.

**Two releases**:
1. Release 1 (T2401–T2404) merges alone.
2. **Nothing from release 2 merges before the gate T2405.**

**E2E rules**: the same as 020–023.
- Run through `scripts/dev/e2e.sh <port> <spec…>` (production build, its own database), viewport **390 × 844**.
- Seeding through the sync API needs a `page.reload()` before the device sees the data.
- Wait for the stored write (IndexedDB or outbox) before navigating, reloading or checking a second device.
- Drive reordering through the menu actions in e2e; the drag gets a component test.
- Edits to the shared helpers (`code-projects-helpers.ts`, `ideas-helpers.ts`, `list-helpers.ts`) are small and additive.

**Integration rules**: `eval "$(scripts/dev/test-db.sh project-ideas)"` for an isolated database. A file that fails once is rerun alone before concluding.

---

## Release 1 — tolerant item reader

- [x] T2401 [P] Write unit tests in `tests/unit/item-wire-tolerance.test.ts` (failing first):
  - `wireToItem` applies a row with an unknown key and an unknown `fields_updated_at` stamp, dropping both;
  - known fields still merge as before;
  - every item type's wire round trip is unchanged;
  - local writes (`newItem`, `applyItemPatch`) still refuse unknown keys;
  - `applyRemoteRows` with such a row doesn't throw.
- [x] T2402 Read item rows tolerantly in `src/domain/item.ts`: drop unknown keys and `knownFieldStamps` (`src/domain/wire-tolerance.ts`) before the strict schema, in `wireToItem` only ([plan § Release 1](plan.md#release-1--tolerant-item-reader)). Depends on T2401.
- [x] T2403 Write an integration test in `tests/integration/items-sync.test.ts` (new file): a push that lacks a field's key and stamp keeps the server's value for it. Use 017's `links` on a book today; release 2 adds the same case for `project_id`.
- [x] T2404 Run `scripts/integrate-branch.sh`, then confirm CI is green on `main` and the deploy done. **Release 1 is live.** (CI and deploy green at abe46b4, 2026-12-17.)
- [x] T2405 **Release gate** (owner or orchestrator): release 1 is deployed and serving, and the owner has reloaded Muni once on each device. Record the date here before any release 2 task merges. **Passed 2026-12-17**: the owner reloaded Muni on every device that day.

---

## Release 2 — Phase 1: Setup

- [x] T2406 [P] Add the i18n keys in `src/i18n/fr.json` (additive, « tu », real plurals):
  - the « Idées » section, « Ajouter une idée », « Prochaine »;
  - the menu labels: « Réalisée un autre jour », « Mettre en haut », « Monter », « Descendre », « Changer de projet », « Détacher du projet », « Rattacher à un projet »;
  - « Réalisées · {n} », « Archivées · {n} », « Réalisé : {titres} »;
  - quick add « Projet », the read view « Projet : {nom} » and « Réalisée le {jour} »;
  - the glance lines « {n} idée(s) · Prochaine : {titre} » and « Prochaine : {titre} »;
  - the récap « {n} idée(s) réalisée(s) »;
  - the drag announcements.
- [x] T2407 [P] Write the fixtures `tests/unit/project-ideas/fixtures.ts`: projects (live, archived, deleted); ideas in every state with and without a project; realized with and without `realizedOn` (an older tab's); progress rows with and without notes; a fixed clock.

---

## Release 2 — Phase 2: Foundational (blocks every story)

- [x] T2408 [P] Write unit tests for the item fields (failing first):
  - `projectId`, `projectRank` and `realizedOn` are accepted on ideas and refused on every other type (loop over `TYPE_SPECIFIC_FIELDS`);
  - a bad rank or a bad date is refused;
  - the keys are omitted from the wire while null;
  - a stored pre-024 row reads them as null;
  - the effective realization day falls back to the status stamp's local day.
- [x] T2409 Implement the fields in `src/domain/item.ts` per [plan § Item fields](plan.md#item-fields-ideas-only): `FIELDS_BY_TYPE.idea`, `TYPE_SPECIFIC_FIELDS`, `SNAKE`, `OMITTED_WHILE_NULL`, defaults, the wire keys and `effectiveRealizedOn`. Depends on T2408.
- [x] T2410 [P] Write the tests (failing first):
  - extend `tests/unit/migration-item-type-fields-check.test.ts` to read `NNNN_project_ideas.ts` as the latest items check;
  - `tests/integration/project-ideas-sync.test.ts` per [plan § Testing](plan.md#testing-strategy): a two-device round trip, concurrent reorders, concurrent realize and change-day as one unit, an old-tab push keeping `project_id`, the server refusing the fields on other types or a bad rank, and the migration `up` / `down` / `up`.
- [x] T2411 Write migration `db/migrations/NNNN_project_ideas.ts`, numbered with the next free number at merge, plus `db/migrations/index.ts`. Then regenerate `src/adapters/postgres/db-types.ts` and map the three columns in `src/adapters/postgres/item-repository.ts` (`toWire`, `toRow`, `doUpdateSet`). Depends on T2409 and T2410.
- [x] T2412 [P] Write property tests for `src/domain/ideas/project-rank.ts` (failing first): `rankBetween` stays strictly between its bounds; 10 000 random insertions keep a strict order; key length stays bounded; `compareProjectIdeas` breaks ties by id.
- [x] T2413 Implement `src/domain/ideas/project-rank.ts`. Depends on T2412.
- [x] T2414 [P] Write unit tests for `projectDays` and every reader switched to it (failing first): `lastProgressOn`, `summarizeProjects`, `projectHistory` (rows with `ideas`), `selectTodayProjects`, `codeProjectsActivity` and `createCodeProjectsRecapQuery`. Cover a day counted once when it has a row and ideas, the deterministic id for idea-only days, and a deleted project's days.
- [x] T2415 Implement `src/application/code-projects/project-days.ts` and switch the readers ([plan § Days of progress](plan.md#release-2--days-of-progress)). The récap query reads the ideas from the items store. Depends on T2409 and T2414.
- [x] T2416 [P] Write unit tests for `src/application/project-ideas/project-idea-use-cases.ts` (failing first):
  - every use case in the plan's table;
  - one stamp on `status` and `realizedOn`;
  - undo restores status, day and rank exactly;
  - a future day is refused;
  - `isFreeIdea`, orphans included;
  - delete and restore of a project with its ideas;
  - the **SC-004 property test** over two merged replicas.
- [x] T2417 Implement the use cases and wire them in `src/composition/client.ts` (a small additive edit). Route 021's status actions on project ideas through them. Depends on T2409, T2413, T2415 and T2416.

---

## Release 2 — Phase 3: User Story 1 — Note the next things to build (P1) 🎯 MVP

**Independent test**: `project-ideas.spec.ts`.

- [x] T2418 [US1] Write e2e `tests/e2e/project-ideas.spec.ts` (failing first), covering US1 scenarios 1–6:
  - add two ideas on the page, the second typed without a tap;
  - « Mettre en haut », « Monter » and « Descendre », with the order kept after a reload;
  - quick add with a project, the preset on `/projects/{id}`, cleared → a free idea;
  - attach, move and detach from the read view;
  - the Idées list and its count show only free ideas;
  - two devices reordering offline converge.
- [x] T2419 [US1] Build the project page's « Idées » section (`src/components/code-projects/project-ideas-section.tsx`): the add field, the ordered open ideas with « Prochaine », the row menu's order and project actions, and the collapsed « Réalisées » and « Archivées ». Depends on T2417 and T2418.
- [x] T2420 [P] [US1] Build the drag reorder in `src/components/ui/`:
  - pointer events, a long-press on touch and the handle with a mouse;
  - auto-scroll near the edges;
  - `role="status"` announcements;
  - reduced motion;
  - no new dependency.

  Add a component test, then use it in the section.
- [x] T2421 [US1] Add quick add's « Projet » field on the « Idée » chip (017's « Avec qui ? » style), with the preset on `/projects/{id}` and clearing. Saving with the text alone stays one gesture.
- [x] T2422 [US1] Change three things:
  - the idea's read view: « Projet : {nom} », plus « Rattacher à un projet », « Changer de projet » and « Détacher du projet »;
  - the Idées list and its Bibliothèque count, filtered with `isFreeIdea`;
  - resurfacing, which excludes project ideas.

---

## Release 2 — Phase 4: User Story 2 — Realize an idea, and the project moves on (P1)

**Independent test**: `project-ideas-realize.spec.ts`.

- [x] T2423 [US2] Write e2e `tests/e2e/project-ideas-realize.spec.ts` (failing first), covering US2 scenarios 1–6:
  - the check realizes today, with « ✓ Avancé aujourd'hui », the history row listing the idea, and the undo restoring all of it;
  - two ideas on one day count once;
  - « Réalisée un autre jour » → « Hier »;
  - change the day and reopen: an idea-only day disappears, a hand-recorded day stays;
  - a note on an idea-only day keeps it.
- [x] T2424 [US2] Add to the section the realize check with its undo toast, « Réalisée un autre jour » (reusing `day-picker-sheet.tsx`, no future day) and reopening. Add « Réalisée le {jour} » with « Changer la date » to the read view. Depends on T2419 and T2423.
- [x] T2425 [US2] History rows list « Réalisé : {titres} », each opening its idea. On an idea-only day, the row offers « Ajouter une note », and « Avancé aujourd'hui » opens the note sheet (FR-014).
- [x] T2426 [US2] Write e2e `tests/e2e/project-ideas-two-devices.spec.ts`: realize on one device and change the day on the other while offline; both converge on the later choice, and the days match.

---

## Release 2 — Phase 5: User Story 3 — The next idea at a glance (P2)

- [x] T2427 [US3] Write e2e `tests/e2e/project-ideas-glance.spec.ts` (failing first), covering US3 scenarios 1–3: the list rows, the Aujourd'hui block, and how reordering updates both.
- [x] T2428 [US3] Add the glance lines to `project-row.tsx` and `today-projects-block.tsx` through `projectIdeaGlance`: one line, cut with « … », real plurals. Depends on T2417 and T2427.

---

## Release 2 — Phase 6: User Story 4 — Récap, celebration, search, deletion (P3)

- [x] T2429 [US4] Write e2e `tests/e2e/project-ideas-recap.spec.ts` (failing first), covering US4 scenarios 1–5:
  - the récap's code line, with the Idées section counting free ideas only;
  - one celebration per gesture;
  - search shows the project's name;
  - deleting a project, then « Annuler »;
  - an archived project's ideas show only on its page and in search.
- [x] T2430 [US4] Récap and rules:
  - the code summary line « {n} jours de code, {m} idées réalisées » (`code-recap-summary-line.tsx` and the contributor);
  - the Idées récap and the `ideas_realized` rule count free ideas only (FR-021).
- [x] T2431 [US4] Write unit tests, then the de-duplication: one celebration per realization gesture, the milestone winning over « Idée réalisée » (FR-022).
- [x] T2432 [P] [US4] In search, ideas with a project show its name in their subtitle (FR-023).
- [x] T2433 [US4] Project deletion and undo go through `deleteProjectWithIdeas` and `restoreProjectWithIdeas`. Archived projects' ideas stay off the list, Aujourd'hui and resurfacing (FR-020, US4-5).

---

## Release 2 — Phase 7: Polish and rollout

- [x] T2434 [P] Check accessibility: axe on the project page with ideas (open, realized, archived), the menu path for every action, the drag announcements, 320 px and 200 % text.
- [x] T2435 Write `tests/e2e/project-ideas-perf.spec.ts`, tagged `@perf` (SC-006: a 200-idea project page at 4× CPU, one write per move), and rerun SC-010 (Aujourd'hui under 1 000 ms). Add it only once it passes.
- [x] T2436 [P] Add amendment notes to 020 (spec FR-012, FR-017 and FR-024; data model « days of progress ») and to 021 (Clarifications 5 and 6, resurfacing, récap, `ideas_realized`). Update the 024 spec status.
- [x] T2437 Take and review screenshots (mobile light, mobile dark, desktop):
  - the project page with ideas, with the menu open and the realized section open;
  - quick add with « Projet »;
  - the read view;
  - the projects list and Aujourd'hui with « Prochaine »;
  - the récap line.
- [x] T2438 Run `scripts/integrate-branch.sh --checks-only --base main` and the full e2e suite, then confirm full CI (including e2e) is green on `main`. (2026-12-17: full CI with e2e green at d50f750; the full suite runs in CI only.)
- [x] T2439 Do the rollout check after the deploy (owner or orchestrator, with the private operations notes; nothing server-specific in the repo): (2026-12-17: 0031 applied, app healthy at d50f750; the owner added, reordered and realized ideas on the phone and saw them on the computer after its sync.)
  - the migration is applied;
  - no 4xx or 5xx on `/api/sync/pull` or push;
  - the owner adds, reorders and realizes an idea on their phone and sees it on their computer.

---

## Dependencies and order

- **Release 1**: T2401 → T2402; then T2403; then T2404 → **T2405 (gate)**.
- **Release 2, foundation**:
  - T2406 and T2407 come first;
  - T2408 → T2409 → T2411 (with T2410);
  - T2412 → T2413;
  - T2414 → T2415;
  - T2416 → T2417.
- **Stories**: US1 (T2418–T2422) → US2 (T2423–T2426); US3 (T2427–T2428) and US4 (T2429–T2433) can follow US1 in parallel with US2.
- **Phase 7**: after the stories. T2439 after the deploy.

## Parallel opportunities

- T2401 and T2403.
- T2406, T2407, T2408, T2410, T2412, T2414 and T2416, as their files are distinct.
- T2420 alongside T2419.
- Once T2417 is on `main`: US3 and US4 can run in their own worktree while US1 and US2 go on.
