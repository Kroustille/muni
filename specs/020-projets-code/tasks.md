# Tasks: Projets de code (020)

**Input**: `/specs/020-projets-code/`

**Prerequisites**:
- 016 (UI kit, ListRow swipes, Sheet, undo toast, Aujourd'hui, `LinkedSection` / `LinkPicker`), 015 (souvenir links, réalisations, fil de vie) and 011 (récap contributors) are on `main`.
- **The « Pratiques » navigation branch** (owner decision 2026-12-10) is on `main` before **Phase 6** (T2040–T2044). Phases 1–5 and 7–9 do not depend on it.
- Design docs: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/).

**Task IDs**: **T2001–T2066** (feature 020 band, room up to T2099).
- `[P]`: can run in parallel (different files, no dependency).
- `[USn]`: the user story.
- **Tests come first and must fail before the task they cover.**

**Owner's decisions (2026-12-10)**:
- Name plus one optional link; plain link; optional hidden note.
- « Hier » and a date picker with no future day; one progress per day per project.
- List only; all four integrations; manual only.
- Projets in the « Pratiques » hub.

See the [spec Clarifications](spec.md#clarifications).

**E2E rules**:
- Use a phone viewport, **390 × 844** with touch, for every 020 spec (`test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })`). T2064 adds one desktop smoke.
- Wait for the local write signal before navigating. Never change routes while offline.
- Seed long histories through the sync push API (`tests/e2e/code-projects-helpers.ts`, `seedCodeProjects()`), not UI loops.
- Run only 020 specs with `scripts/dev/e2e.sh <port> <spec…>`, adding `--stop` on the last run. Report any FLAKY result.

**Merge-time numbers**: migration `0027` and the IndexedDB version (11, or 12 after 017) are fixed when merging (T2063).

---

## Phase 1: Setup

- [x] T2001 [P] Add the i18n keys listed in [contracts/ui-routes.md § i18n](contracts/ui-routes.md#i18n-keys-new-srci18nfrjson-additive) to `src/i18n/fr.json`: additive, « tu », `_one`/`_other` pairs, no reordering
- [x] T2002 [P] Fixture builders `tests/unit/code-projects/fixtures.ts`: projects (with and without link, archived, deleted), progress rows built with `codeProgressId`, histories over several months, two simulated devices' HLC stamps
- [x] T2003 [P] Extend `tests/unit/memories-growth/tone.test.ts` to the `codeProjects.` keys and add « série », « dois », « manqué », « depuis trop » to the deny list for those keys. It must pass on the new copy and fail on a seeded bad string
- [x] T2004 [P] Check `main` and record the result here:
  - does `formatDaysAgoFr` (or an equivalent « il y a N jours » helper) exist?
  - does a « done today » button from the « Pratiqué aujourd'hui » branch exist?
  - is the « Pratiques » hub merged?

  T2009 and T2026 reuse or create accordingly ([research R8](research.md#r8--consistency-with-pratiqué-aujourdhui-and-what-to-share))

  **Result (2026-12-11)**:
  - `formatDaysAgoFr` is on `main` (`src/i18n/format.ts`, tested in `tests/unit/i18n/format.test.ts`) with music's thresholds: « aujourd'hui », « hier », « il y a N jours » up to 6 days, then « le 3 déc. » (« le 24 déc. 2025 » in another year). 020 reuses it unchanged and FR-013 follows it (one helper, one behaviour, R8).
  - The music toggle is on `main`: `PractisedToggle` (`src/components/music-practice/practised-toggle.tsx`). T2026 generalises it as `DoneTodayButton` (`src/components/progress/done-today-button.tsx`); `PractisedToggle` keeps its API and renders it.
  - The « Pratiques » hub is on `main`: `PRACTICE_ENTRIES` in `src/components/nav-config.ts`, rows `practice-entry-<key>`, activity lines through `PracticeActivitySource`.

---

## Phase 2: Foundational (blocks all user stories)

- [x] T2005 [P] Unit tests `tests/unit/code-projects/project-domain.test.ts`:
  - name trimmed 1–100;
  - `url`: `http(s)` only, ≤ 2 048, empty → null, `javascript:` and `forge.example/x` rejected;
  - `links` ≤ 20, unique, kind `item` (and `person`/`place` when 017's kinds exist), uuid ids;
  - wire codec round trip;
  - LWW merge of `name`, `url`, `links`, `archived_at`, `deleted_at`.
- [x] T2006 [P] Unit tests `tests/unit/code-projects/progress-domain.test.ts`:
  - `codeProgressId` fixed vectors from [data-model § Progress id](data-model.md#progress-id);
  - the same inputs give the same id and another day gives another id;
  - `progress_on` is a calendar date not after today;
  - note ≤ 280, trimmed, empty → null;
  - wire round trip;
  - LWW merge of `note` and `deleted_at` (a removal and a note from two devices both survive).
- [x] T2007 [P] Unit tests `tests/unit/i18n/format.test.ts` (extend): `formatDaysAgoFr` boundaries 0, 1, 2, 13, 14, 59, 60, 364, 365 and plurals. Skip any case already covered on `main` (T2004) — skipped: covered on `main` with the music thresholds FR-013 now follows (T2004)
- [x] T2008 Implement `src/domain/code-project.ts` and `src/domain/code-progress.ts` (`CODE_PROJECTS_NAMESPACE`, `codeProgressId`, schemas, codecs, merges, validation) (depends on T2005, T2006)
- [x] T2009 Implement `formatDaysAgoFr` and the `date.daysAgo` / `date.weeksAgo` / `date.monthsAgo` keys in `src/i18n/format.ts` and `fr.json`, or reuse the music branch's helper (depends on T2007, T2004) — reused `formatDaysAgoFr` from `main`
- [x] T2010 Migration `db/migrations/0026_code_projects.ts` per [data-model § Postgres](data-model.md#postgres-0026_code_projectsts), registered in `db/migrations/index.ts`; regenerate `src/adapters/postgres/db-types.ts` (depends on T2008)
- [x] T2011 [P] Ports `src/application/ports/code-projects-repositories.ts` (project and progress stores: `list`, `get`, `listByProject`, `upsert`, `outbox`, `resolveRemote`, `subscribe`), `code-projects-remote-store.ts`, and `codeProjectsPullCursor` in `MetaValues` (`src/application/ports/item-repository.ts`)
- [x] T2012 Postgres adapters `src/adapters/postgres/code-projects-repositories.ts`: user scoping, `pullSince`, `findByIds`, `existingProjectIds`, transaction (depends on T2010, T2011)
- [x] T2013 IndexedDB adapters `src/adapters/indexeddb/code-projects-repositories.ts` (depends on T2011):
  - the next DB version in `src/adapters/indexeddb/db.ts`, with stores `codeProjects` and `codeProgress` (indexes `projectId`, `progressOn`) and their outboxes;
  - `OUTBOX_OF` entries in `remote-row.ts`.
- [x] T2014 Integration tests `tests/integration/code-projects-sync.test.ts`, items 1–8 of [contracts/code-projects-sync-api.md § Tests](contracts/code-projects-sync-api.md#tests-integration-testsintegrationcode-projects-synctestts): round trip, isolation, same-day convergence, rejections, batch order, paging, souvenir `code_project` link, migration round trip (use `eval "$(scripts/dev/test-db.sh code-projects)"`) — item 7 (a souvenir and a manual réalisation linking a project) landed with T2056
- [x] T2015 Server (depends on T2012, T2014):
  - `src/application/server/code-projects-sync-service.ts` (validation table, `pushRows`, orphan check, id check, day bound, immutable identity, `pullCursor`);
  - routes `src/app/api/sync/code-projects/push/route.ts` (session + same-origin, 500-row cap) and `pull/route.ts` (session only, no Origin check);
  - wiring in `src/composition/server.ts` and `src/app/api/_lib/server-container.ts`.
- [x] T2016 [P] Integration tests `tests/integration/indexeddb-code-projects.test.ts` (item 9): an unsynced local note survives an older pull and stays queued; derived-id rows converge across two simulated devices; the pending-write counter includes the new outboxes
- [x] T2017 Client sync: `src/application/code-projects/sync-apply.ts` (two `SyncedTable`s), `sync-engine.ts`, `src/adapters/http/code-projects-remote-store.ts`, `src/composition/client-code-projects.ts`, engine registered in `runSync` in `src/composition/client.ts` (depends on T2013, T2015, T2016)
- [x] T2018 [P] Unit tests `tests/unit/code-projects/use-cases.test.ts` with in-memory repositories:
  - create (name only, with link), rename, set and clear the link;
  - `recordProgress` per the [recording rules table](data-model.md#recording-rules-use-case-recordprogressprojectid-day): create, restore with the note kept, `already_recorded` with no write;
  - undo of each case, `removeProgress` / `restoreProgress`, `setNote`;
  - a future day refused, a deleted project refused, an archived project accepted;
  - every mutation stamps only the fields it changes.
- [x] T2019 Implement `src/application/code-projects/project-use-cases.ts`, `progress-use-cases.ts` and the HLC helper (same shape as `createMusicPracticeHlc`). Wrap mutations with `wrapUseCasesAfterLocalWrite` in `client-code-projects.ts` and expose getters from `src/composition/client.ts` (depends on T2018, T2017)
- [x] T2020 [P] Unit tests `tests/unit/code-projects/derived.test.ts`:
  - `lastProgressOn`, `recordedToday`, `daysTotal` / `daysThisMonth`;
  - `sortKey` (progress, else creation, then `fr` collation);
  - progress of deleted projects excluded;
  - name proposed from a URL (`.git` dropped, trailing slash, encoded segment);
  - benchmark SC-006: 50 projects × 100 entries grouped < 300 ms.
- [x] T2021 Implement `src/application/code-projects/derived.ts` (depends on T2020)
- [x] T2022 [P] Extend `tests/unit/design/tokens-contrast.test.ts` with `--code` on `carte` and `brume` (≥ 3:1, both themes)
- [x] T2023 Add the `--code` token (light and dark, three theme blocks) in `src/app/globals.css`, `DomainId` `"code"` and `DOMAIN_COLOR_TOKEN`, and `FEATURE_VISUAL.code` (`FolderCode`) in `src/components/list-type-visual.ts` (depends on T2022)

**Checkpoint**: the migration applies, the sync integration tests are green, and the use cases work offline in unit tests.

---

## Phase 3: User Story 1 — Note my projects and say « Avancé aujourd'hui » (P1) 🎯 MVP

**Goal**: FR-001–FR-007, FR-012, FR-013, FR-018 (swipe right), FR-022. **Independent test**: spec US1.

- [x] T2024 [P] [US1] E2E `tests/e2e/code-projects-today.spec.ts`:
  - offline: create a name-only project, and one with a link (name proposed from the link);
  - « Avancé aujourd'hui » in 1 tap (SC-001); a second tap opens the note sheet and the summary still says 1 day (SC-003); « Annuler »;
  - swipe right on a row; the « Déjà noté aujourd'hui » swipe;
  - the list sorted with « Dernière avancée : aujourd'hui » and « Ajouté … »; reload;
  - the invalid-link hint;
  - the link opens in a new tab only on tap, and a request guard sees 0 third-party requests (SC-004);
  - creation in 3 taps from the hub, or from `/projects` before the nav branch (SC-002).
- [x] T2025 [P] [US1] E2E `tests/e2e/code-projects-two-devices.spec.ts`: two browser contexts on one account record the same project and day while offline, then sync: exactly one day on both and in the database (SC-003)
- [x] T2026 [US1] `src/components/progress/done-today-button.tsx` per [research R8](research.md#r8--consistency-with-pratiqué-aujourdhui-and-what-to-share) (label, done label, `pressed`, `onPress`, accessible name; secondary style; `aria-pressed`; 44 px). If the music branch's button is on `main`, generalise it to these props instead and keep its callers green
- [x] T2027 [US1] `src/app/(app)/projects/page.tsx` and `src/components/code-projects/project-list.tsx`, `project-row.tsx`, `use-code-projects.ts`:
  - header with count and **Ajouter**;
  - rows with the icon tile, meta and the « Aujourd'hui » indicator;
  - FR-012 sort;
  - swipe right (record today, or « Déjà noté aujourd'hui ») with the undo toast;
  - the empty state.
- [x] T2028 [US1] `src/components/code-projects/project-sheet.tsx`: name (required) and link (validation on blur, name proposal), « Créer », opening the page after creation
- [x] T2029 [US1] `src/app/(app)/projects/[id]/page.tsx` and `project-page.tsx`:
  - top bar;
  - name and link (`safeExternalUrl`, new tab, `rel="noopener noreferrer"`, accessible name);
  - **Avancé aujourd'hui** with `DoneTodayButton`, the « Avancée notée pour « {projet} ». » toast with « Annuler », and a second tap opening the note sheet (stubbed until T2034).

---

## Phase 4: User Story 2 — Past days, notes and history (P1)

**Goal**: FR-008–FR-011, FR-014. **Independent test**: spec US2.

- [x] T2030 [P] [US2] Unit tests `tests/unit/code-projects/history.test.ts`:
  - month grouping and order;
  - date labels (« aujourd'hui », « hier », weekday form, other-year form);
  - pages of 60 with « Voir plus »;
  - summary plurals (« 1 jour d'avancée », « dont 0 » hidden);
  - removed rows excluded.
- [x] T2031 [P] [US2] E2E `tests/e2e/code-projects-history.spec.ts`:
  - « Hier » in 1 tap and its done state;
  - the day picker cannot pick tomorrow; a picked day 10 days ago gets a note;
  - picking yesterday again opens its note;
  - remove with undo, then remove;
  - recording a removed day again brings back its note;
  - everything survives a reload offline (SC-005).
- [x] T2032 [US2] Implement the history grouping and summary in `src/application/code-projects/history.ts` (depends on T2030)
- [x] T2033 [US2] **Hier** and **Autre jour…** on the page; `src/components/code-projects/day-picker-sheet.tsx` (native date input, `max` = today, « Voir la note » for recorded days)
- [x] T2034 [US2] `note-sheet.tsx` (280-character field with a counter from 240, empty clears) and `day-sheet.tsx` (note plus « Retirer cette avancée » with undo); « + note » beside the done state and on rows
- [x] T2035 [US2] « Tes avancées » list and summary on the project page, 60 at a time, with the empty-history line (depends on T2032)

**P1 checkpoint**: projects and progress work end to end, offline and on two devices; `scripts/integrate-branch.sh --checks-only --base main` is green.

---

## Phase 5: User Story 3 — Rename, archive, delete (P2)

**Goal**: FR-005, FR-016–FR-018. **Independent test**: spec US3.

- [x] T2036 [P] [US3] Unit tests `tests/unit/code-projects/list-partition.test.ts`:
  - live versus archived partition and counts;
  - archived projects keep their progress in counts and récap inputs;
  - deleted projects and their progress are hidden and come back on restore;
  - recording on an archived project keeps it archived.
- [x] T2037 [P] [US3] E2E `tests/e2e/code-projects-tidy.spec.ts`:
  - rename and change the link;
  - archive from the menu: the project moves to « Archivés · 1 » and opens with its history; unarchive;
  - swipe left to delete, « Annuler », delete again;
  - the row actions sheet via the **Actions** button (keyboard).
- [x] T2038 [US3] Edit mode of `project-sheet.tsx`; page « ⋯ » menu (Modifier, Archiver / Désarchiver, Supprimer); the « Archivé » chip
- [x] T2039 [US3] The « Archivés · {n} » disclosure on the list; the row actions sheet (« Avancé aujourd'hui », « Avancé hier », « Archiver » / « Désarchiver », « Supprimer »); swipe left to delete with the « Projet supprimé : {nom} » undo toast (depends on T2036)

---

## Phase 6: User Story 4 — Pratiques and Aujourd'hui (P2)

**Goal**: FR-023–FR-025. **Requires the « Pratiques » nav branch on `main`.** **Independent test**: spec US4.

- [x] T2040 [P] [US4] Unit tests:
  - `tests/unit/code-projects/activity-line.test.ts`: the four states and the day rollover;
  - `tests/unit/code-projects/today-projects.test.ts`: the 30-day window, archived and deleted excluded, max 3, order;
  - extend `tests/unit/today/week-sentence.test.ts`: the `codeProject` kind counts distinct projects in its part and in `total`, and its sentence order;
  - extend `tests/unit/today/today-use-cases.test.ts`: `projects` in the snapshot, empty for a new account.
- [x] T2041 [P] [US4] E2E `tests/e2e/code-projects-today-hub.spec.ts`:
  - the Pratiques › Projets line reads « Avancé aujourd'hui », then « Dernière avancée : hier » after undo;
  - the Aujourd'hui block shows 3 recent projects (not the archived one, not the one untouched for 2 months);
  - one tap records with « Annuler » (SC-001);
  - « Ta semaine » shows « 2 projets avancés » (SC-008).
- [x] T2042 [US4] `PROJECTS_HUB_ENTRY` in `src/components/nav-config.ts`, appended to the Pratiques group and its section roots, plus the activity-line registration through `src/application/code-projects/activity-line.ts`, per [contracts/ui-routes.md § Navigation](contracts/ui-routes.md#navigation-the-single-place-in-nav-configts). `tests/unit/navigation/route-map.test.ts` stays green, and `/projects` is added to its top-level list (depends on T2040) — done with the MVP (2026-12-11) so « Projets » is one tap from Pratiques once merged, with `activity-line.test.ts` written first
- [x] T2043 [US4] Aujourd'hui block (depends on T2040):
  - `TodaySnapshot.projects` in `src/application/today/today-use-cases.ts`, with the code-projects deps in `src/composition/client-today.ts`;
  - `src/components/code-projects/today-projects-block.tsx` with `DoneTodayButton` (accessible name with the project);
  - the block inserted after « En cours » in `src/components/today/today-screen.tsx`.
- [x] T2044 [US4] « Ta semaine »: `codeProject` in `WEEK_ACTIVITY_KINDS` and `weekActivityKind`, the distinct-project count in `buildWeekSentence`, and the copy in `src/components/today/week-sentence-text.ts` (depends on T2040, T2049)

---

## Phase 7: User Story 5 — Récap, fil de vie, réalisations (P2)

**Goal**: FR-026–FR-028. **Independent test**: spec US5.

- [x] T2045 [P] [US5] Unit tests:
  - `tests/unit/recap/code-projects-contributor.test.ts`: one line per live progress in range, title, note or `recap.code.line` subtitle, deep link, source ids, deleted projects excluded;
  - `tests/unit/recap/code-recap-summary.test.ts`: distinct days, the period phrase for current and past periods, day granularity counting projects.
- [x] T2046 [P] [US5] Extend `tests/unit/memories-growth/evaluate-achievements.test.ts` and `achievement-titles.test.ts`:
  - `code_projects_added` at 1;
  - `code_progress_days` at 10, 50, 100, 250, 500 distinct days, with back-dated entries counting on their own date and two projects on one day counting once;
  - deleted projects excluded;
  - a second evaluation adds nothing; no link; titles.
- [x] T2047 [P] [US5] Extend `tests/unit/memories-growth/timeline.test.ts`: code lines appear; the « Code » filter; a stored filter equal to the previous full domain list is read as « Tout »
- [x] T2048 [P] [US5] E2E `tests/e2e/code-projects-look-back.spec.ts`:
  - seeded 15 entries on 2 projects over 12 days: the récap month shows « 12 jours de code ce mois-ci » and 15 lines (SC-008);
  - deleting a project removes its lines;
  - the 10th distinct day recorded by a tap shows one réalisation toast, and an ordinary tap none (SC-009);
  - the fil de vie « Code » chip.
- [x] T2049 [US5] Récap domain (depends on T2045):
  - `"code"` in `RECAP_DOMAIN_IDS`, `RECAP_SECTION_LABEL_FR`, the source ids and `recapAchievementKey` (`src/domain/recap.ts`);
  - `src/application/recap/contributors/code-projects-contributor.ts`, registered in `contributors/index.ts`;
  - the `CodeProjectsRecapRepository` port and its IndexedDB adapter;
  - `RecapDeps.codeProjects` and its wiring in `client-recap.ts`, `client-today.ts` and the domain events;
  - `src/application/recap/code-recap-summary.ts`.
- [x] T2050 [US5] Récap UI: the « Code » section key and summary line in `src/components/recap/recap-domain-sections.tsx`, the heatmap label and accent in `recap-activity-heatmap.tsx` and `recap-domain-accents.ts`, and the subtitle in `recap-line-subtitle.ts` — the subtitle needed no change: `recapLineSubtitle` already renders the note (`subtitle`) or « Avancée » (`subtitleKey`)
- [x] T2051 [US5] Fil de vie: the « Code » filter chip, the domain line rendering (« Avancée sur {projet} »), and the stored-filter upgrade in `src/application/memories-growth/timeline.ts` (depends on T2047, T2049) — the line reads like the other domains: kind label « Avancée » (`memories.timeline.codeLine`), the project as title, the note as meta
- [x] T2052 [US5] Réalisation rules: `code_projects_added` and `code_progress_days` in `achievement-rules.ts`; `"code"` in `ACHIEVEMENT_EVENT_DOMAINS`; `codeProjects` in `AchievementRuleInputs` and `evaluate-achievements.ts`; wiring in `src/composition/client-achievements.ts`; local project writes trigger `achievementTriggers.localWrite()` (depends on T2046, T2049)

---

## Phase 8: User Story 6 — Links and search (P3)

**Goal**: FR-029–FR-032. **Independent test**: spec US6.

- [x] T2053 [P] [US6] Unit tests (done as new files `tests/unit/code-projects/project-links.test.ts` and `project-link-actions.test.ts`, to keep the shared link tests untouched):
  - extend `tests/unit/memories-growth/souvenir-domain.test.ts` and `achievement-domain.test.ts`: kind `code_project` accepted;
  - extend `tests/unit/links/link-view.test.ts`: project edge source, resolver, group order, dangling « Élément supprimé »;
  - extend `tests/unit/links/link-search.test.ts`: projects by name, archived marked;
  - new `tests/unit/code-projects/project-link-actions.test.ts`: every project row of the [canonical owner table](data-model.md#where-each-link-lives-canonical-owner), max 20, no duplicates, shopping refused, unlink.
- [x] T2054 [P] [US6] (done as `tests/unit/code-projects/project-search.test.ts`: 017's union is not on `main`) Extend `tests/unit/search-use-case.test.ts`: project hits ignoring case and accents, deleted ones excluded, group order (coordinate with 017's union if it is on `main`)
- [x] T2055 [P] [US6] E2E `tests/e2e/code-projects-links.spec.ts`:
  - link a souvenir to a project from the souvenir;
  - link a book from the project page;
  - both « Liés » sides on reload and on a second context (SC-011);
  - a deleted book shows as « Élément supprimé » in the project's « Liés », removable from the picker (spec US6 scenario 4);
  - search « CARNET » finds the project.
- [x] T2056 [US6] `"code_project"` in `souvenirLinkKinds` (`src/domain/memories-growth-shared.ts`); verify the memories-growth server validation accepts it (contract test 7) (depends on T2053)
- [x] T2057 [US6] Links (depends on T2053, T2056):
  - `code_project` in `LinkedKind` / `LINKED_KINDS`, `codeProjectLinkEdges`, `codeProjectSummary` (`src/application/links/link-view.ts`);
  - project indexing in `link-search.ts`;
  - `src/application/code-projects/project-link-actions.ts`;
  - wiring in `src/composition/client-links.ts`;
  - the « Projets » chip in `src/components/links/link-picker.tsx` and `link-visual.ts`;
  - `LinkedSection` with « Relier à… » on the project page.
- [x] T2058 [US6] Search (no hit union: 017's union is not on `main`, so `src/application/code-projects/project-search.ts` feeds its own group, like souvenirs): the hit union with `code_project` in `src/application/search.ts` and the « Projets » group in `src/app/(app)/search/page.tsx` (or wherever the nav branch moves search) (depends on T2054)

---

## Phase 9: Polish & cross-cutting

- [x] T2059 [P] Privacy (SC-004, SC-007): an e2e request guard over every project flow (no host other than the app origin); review that the integration isolation tests cover read, write and attaching progress to another user's project — `tests/e2e/code-projects-privacy.spec.ts` (days, rename, picker, archive, Aujourd'hui, Récap, fil de vie, search, a second device, delete); the isolation integration test covers read, write (a reused project id) and progress on another user's project
- [x] T2060 [P] Accessibility: axe on `/projects` and `/projects/[id]` in light and dark; `aria-pressed` toggles; focus returns after each sheet; the date input label; the external-link name; 200 % text at 320 px — `tests/e2e/code-projects-a11y.spec.ts`
- [x] T2061 [P] Performance (SC-006): an `@perf` e2e with 50 seeded projects and 5 000 entries (list < 300 ms) and a page with 1 000 entries (< 300 ms); a local write after a tap < 100 ms — `tests/e2e/code-projects-perf.spec.ts` (`perf` project, seeding the device store) reads the measures of `src/components/code-projects/code-projects-marks.ts`, from the first local read to the screen; the unit benchmark is in `derived.test.ts`. Measured: list 40 ms, page 49 ms, write 14 ms
- [x] T2062 [P] Docs:
  - add the `--code` row to `docs/design-specification.md` § 3.2 and Projets to the § 9 hub description;
  - add an « Amended by 020 » line where 015 and 011 list their link kinds and récap domains;
  - set this spec's Status to « Implemented » and tick the tasks.
- [x] T2063 Merge-time numbering: confirm that migration `0027` and the IndexedDB version are still the next free ones after 017, 018 and 019; renumber the file, `index.ts`, `db.ts` and these docs if not — confirmed at the rebase: the orchestrator renumbered the migration to `0026` at the MVP merge (021 took `0027`); the IndexedDB version stays 11
- [x] T2064 Desktop smoke e2e `tests/e2e/code-projects-desktop.spec.ts`: the sidebar lists Projets under Pratiques; list and page render at 1280 px
- [x] T2065 Screenshots of `/projects`, `/projects/[id]` (with history and a note), the create sheet, Aujourd'hui with the block, and the récap « Code » section, with `node scripts/dev/shoot.mjs`; review mobile light, mobile dark and desktop
- [x] T2066 Run `scripts/integrate-branch.sh --checks-only --base main` (typecheck, lint, Prettier, tests in local time and UTC, build) and every 020 e2e spec through `scripts/dev/e2e.sh`; all must be OK or FLAKY (reported)

---

## Dependencies & order

- Phase 2 blocks all stories. Within it: T2008 → T2010 → T2012; T2011 → T2012, T2013; T2014 → T2015; T2013 + T2015 + T2016 → T2017 → T2019.
- US1 → US2 (the page hosts the history). US3 needs the US1 list and page.
- **US4 needs the « Pratiques » nav branch** (T2042), and T2044 needs T2049 (the récap domain feeds « Ta semaine »).
- US5 needs Phase 2 only, so it can run alongside US3 after the P1 checkpoint. US6 needs the US1 page.
- Parallel: all `[P]` tests; T2011–T2013 after T2010; US3, US5 and US6 together after the P1 checkpoint.

## MVP

Phases 1–4: projects, the one-tap « Avancé aujourd'hui », past days, notes and the dates list. That covers « pour m'en souvenir ».

## Counts

66 tasks: Setup 4 · Foundational 19 · US1 6 · US2 6 · US3 4 · US4 5 · US5 8 · US6 6 · Polish 8.
