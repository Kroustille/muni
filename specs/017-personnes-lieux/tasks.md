# Tasks: Personnes & Lieux (017)

**Input**: `/specs/017-personnes-lieux/`

**Prerequisites**: 015 US1 (souvenir use cases, links) and **016** Fondations + US6 (T1670 `link-view.ts`, T1673 `LinkedSection` / `LinkPicker`) on `main`; 018 (`RecommenderField`, « Conseillé par »), 020 (`code_project` links) and 021 (ideas, never linked) on `main` too. **Refreshed 2026-12-13** ([plan § Refresh](plan.md#refresh-2026-12-13-against-main)): migration `0029`, IndexedDB 12 (fixed at merge 2026-12-13), « Conseillé par » / « T'a conseillé » wording, link view extended instead of a new index. Design docs: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/).

**Task IDs**: **T1701–T1799** (feature 017 band). `[P]` = parallelizable (different files, no dependency). `[USn]` = user story. Tests come first and must fail before the task they cover.

**E2E rules**: as 015/016 — wait for the write signal before navigating, no route change while offline, block the service worker only in specs that mock `/api`. Seed legacy data through the existing items sync API (old wire fields) to test migration.

---

## Phase 1: Setup

- [x] T1701 [P] Add `people.*`, `places.*`, `links.role.*`, `search.group.people`, `search.group.places` i18n keys in `src/i18n/fr.json` (tutoiement, plural pairs) per [contracts/ui-routes.md](contracts/ui-routes.md)
- [x] T1702 [P] Fixture builders `tests/unit/people-places/fixtures.ts`: person, place, items with legacy `recommendedBy` / `loanedTo`, souvenirs with links and legacy `place`, achievements with links

---

## Phase 2: Foundational (blocks all stories)

- [x] T1703 [P] Unit tests `tests/unit/people-places/person-place-domain.test.ts`: name trimmed 1–100 (person) / 1–120 (place), note ≤ 2 000, `mergedIntoId` ≠ `id`, wire codec round trip, LWW merge, genesis stamp `0-0-migration` loses to a real rename
- [x] T1704 [P] Unit tests `tests/unit/people-places/entity-name-key.test.ts`: case, accents, repeated and edge spaces; deterministic ids for `person:` / `place:` keys under `PEOPLE_PLACES_NAMESPACE` (fixed vectors)
- [x] T1705 [P] Unit tests `tests/unit/people-places/item-people-fields.test.ts`: role fields allowed per type, `links` ≤ 20, unique, person/place only, never on shopping, loan pair rule with `loanedToPersonId`, wire round trip, LWW merge of the three new fields
- [x] T1706 [P] Extend `tests/unit/memories-growth/souvenir-domain.test.ts` and `achievement-domain.test.ts`: kinds `person` / `place` accepted, 20 links accepted, 21 rejected
- [x] T1707 Implement `src/domain/person.ts`, `src/domain/place.ts`, `src/domain/entity-link.ts`, `src/domain/entity-name-key.ts` and `PEOPLE_PLACES_NAMESPACE` in `src/domain/deterministic-uuid.ts` (depends on T1703, T1704)
- [x] T1708 Extend items and links: `src/domain/item.ts`, `item-book.ts`, `item-movie.ts`, `merge.ts` (`MERGED_FIELDS`), `src/application/books/book-pause-lending.ts`; `src/domain/memories-growth-shared.ts` kinds + `MAX_LINKS = 20` (depends on T1705, T1706)
- [x] T1709 Migration `db/migrations/0029_people_places.ts` (number fixed at merge; additive only) + register in `db/migrations/index.ts`; regenerate `src/adapters/postgres/db-types.ts`; map the three new columns in `src/adapters/postgres/item-repository.ts`, omitting each from the pulled row while null (research R11); `wishlist-reader.ts` untouched
- [x] T1710 [P] Ports `src/application/ports/people-places-repositories.ts` (person, place: `list`, `get`, `upsert`, `pullSince`, `subscribe`)
- [x] T1711 Postgres adapters `src/adapters/postgres/people-places-repositories.ts` (user scoping, `pullSince`, LWW merge) (depends on T1709, T1710)
- [x] T1712 IndexedDB adapters `src/adapters/indexeddb/people-places-repositories.ts` + version 12 in `src/adapters/indexeddb/db.ts` (`persons`, `places`, `personOutbox`, `placeOutbox`) (depends on T1710)
- [x] T1713 Integration tests `tests/integration/people-places-sync.test.ts` per [contracts/people-places-sync-api.md](contracts/people-places-sync-api.md): round trip, two-user isolation (read and write), tombstone wins, same deterministic id from two devices → one row, genesis row loses to rename, items channel carries the new fields, memories channel accepts person/place links and rejects 21
- [x] T1714 Server: `src/application/server/people-places-sync-service.ts`, routes `src/app/api/sync/people-places/push/route.ts` (session + same-origin) and `pull/route.ts` (session only, no Origin check on GET); update validation in `memories-growth-sync-service.ts` and the items sync service (depends on T1713)
- [x] T1715 Client: `src/application/sync/people-places-sync-engine.ts`, `src/adapters/http/people-places-remote-store.ts`, `src/composition/client-people-places-sync.ts`, `runSync` registration in `src/composition/client.ts`; server container wiring in `src/app/api/_lib/server-container.ts` — composition lives in `src/composition/client-people-places.ts`
- [x] T1716 [P] Unit tests `tests/unit/people-places/link-index.test.ts`: backlinks per role (role fields, item links, souvenir links, achievement links), deleted sources excluded, merged targets resolved (≤ 5 hops), entries unique per (neighbour, role); benchmark SC-003 (3 000 items + 1 000 souvenirs < 200 ms)
- [x] T1717 Extend 016's `src/application/links/link-view.ts` (edge `role`/`since`, merged-id resolution) with item and achievement edge sources (`src/application/people-places/item-edges.ts`), `resolve-merged.ts`, person/place resolvers and picker search (`link-search.ts`); souvenir chips resolve people and places (`souvenir-links.ts`) (depends on T1716, 016 T1670)
- [x] T1718 [P] Unit tests `tests/unit/people-places/link-actions.test.ts`: every row of the canonical-owner table ([data-model.md](data-model.md#canonical-owner-which-side-stores-a-link-created-from-the-picker)), role choice writes, replacing an existing recommender, unlink
- [x] T1719 Implement `src/application/people-places/link-actions.ts` and `people-places-use-cases.ts` (create, find-or-create by name, rename, note, delete/restore, list with per-role counts); wire in `src/composition/client.ts` (depends on T1718)

**Checkpoint**: migration applies, sync integration tests green, link index serves 016's Liés.

---

## Phase 3: User Story 1 — People in my souvenirs and items (P1) 🎯 MVP

**Goal**: FR-001–FR-011. **Independent test**: spec US1.

- [x] T1720 [P] [US1] E2E `tests/e2e/people-souvenirs.spec.ts`: offline souvenir + « Nouvelle personne « Camille » » from the picker in ≤ 3 taps (SC-001) → chip; Camille's page lists it under « Souvenirs ensemble »; book linked with « T'a conseillé » shows in both Liés; linking from Camille's page adds her to a souvenir; second device sees everything after sync
- [x] T1721 [US1] LinkPicker extensions in `src/components/links/link-picker.tsx`: Personnes / Lieux chips, create rows, selected entity chips, role chips on items with « Remplacer … ? » confirmation (depends on T1719, 016 T1673) — no « Remplacer … ? » modal: picking a new holder moves the previous one back to « Lien simple », visibly, before « Terminé »
- [x] T1722 [US1] Person page `src/app/(app)/people/[id]/page.tsx` + `src/components/people-places/person-page.tsx` (initials tile, name, note, Liés groups with counts, Relier à…, « ⋯ » menu shell)
- [x] T1723 [US1] `src/components/people-places/entity-chip.tsx` on the souvenir « Avec » row (015 `souvenir-form.tsx`), fil de vie entries, Ce jour-là card; role labels in the item read view's Liés — Ce jour-là reads the same chip resolver as the fil de vie (not covered by its own e2e)
- [x] T1724 [US1] Personnes list page `src/app/(app)/people/page.tsx` (minimal: alphabetical rows, Ajouter), Souvenirs « Ton carnet » entry, `SOUVENIRS_SECTION_ROOTS` and `ROUTE_ENTRY_POINTS` in `src/components/nav-config.ts` (016 route-map test stays green)
- [x] T1748 [US1] Quick add « Avec qui ? » (owner, 2026-12-13; spec FR-027, research R18): under a souvenir just added, an optional person field links picked or created people at once; the souvenir row still saves on one tap. Unit test on the quick-add action, e2e step in `tests/e2e/people-souvenirs.spec.ts`

---

## Phase 4: User Story 2 — « Conseillé par » and « Prêté à » become people (P1)

**Goal**: FR-006, FR-018–FR-020, FR-023. **Independent test**: spec US2.

- [x] T1725 [P] [US2] Unit tests `tests/unit/people-places/reconcile-legacy-text.test.ts`: grouping by key; display name (most frequent, ties `fr` order); > 100 chars → cut name + full note; genesis stamps; source patch clears text and keeps `loanedAt`; second run writes nothing; two simulated devices → identical rows; old-client text after migration converted; text-vs-role-field stamp rule; merged target followed; tombstoned target still linked; empty key only cleared
- [x] T1726 [P] [US2] E2E `tests/e2e/people-migration.spec.ts`: seed books recommended by « Camille », « camille », « Papa » and lent to « Léa » on 8 Nov through the items API → after start: 3 people, links, « depuis le 8 nov. »; reload: nothing changes; PersonField proposes and creates; Filtres « Conseillé par : Camille »; update the 018 specs that read the recommender text from IndexedDB (`books-wishlist.spec.ts`) to the person model
- [x] T1727 [US2] Implement `src/application/people-places/reconcile-legacy-text.ts` (items part); run it after pulls and on start in `src/composition/client.ts`, non-blocking (depends on T1725)
- [x] T1728 [US2] `src/components/people-places/person-field.tsx` replacing `src/components/RecommendedByInput.tsx` and the `loanedTo` text field (`src/components/fields/book-fields.tsx`, `src/components/items/item-detail-shared.ts`, movie and music fields); remove `recommenders()` from `src/application/items.ts`
  - Note (018): « Conseillé par » now reads « Conseillé par ». The places to swap are `RecommenderField` (`src/components/fields/recommender-field.tsx`, used by quick add and the book, film and music edit fields) and the label helpers `recommendedByLabel` and `recommenderLabel` (`src/components/fields/labels.ts`); 017's labels and filters follow « Conseillé par ».
- [x] T1729 [US2] Rows and filters: « Prêté à Léa » meta and recommender names from people in `src/components/rows/BookMovieRow.tsx` and `src/components/lists/`; « Conseillé par » person filter in the Filtres sheet (`src/components/lists/filters-sheet.tsx`, from 016 T1651) and `src/application/shared/discovery-filters.ts` — rows keep the « Prêté » indicator; the borrower's name shows in the read view (Liés « Prêté depuis le … », Informations)

**P1 checkpoint**: people linked and migrated end to end; full CI green.

---

## Phase 5: User Story 3 — Places (P2)

**Goal**: FR-001, FR-004, FR-012, FR-018 (souvenir place). **Independent test**: spec US3.

- [x] T1730 [P] [US3] Extend `reconcile-legacy-text.test.ts` for souvenir `place` (link added once, text cleared, grouping by key) and `link-actions.test.ts` for place links
- [x] T1731 [P] [US3] E2E `tests/e2e/places-souvenirs.spec.ts`: inline « Nouveau lieu « Strasbourg » » on a souvenir; existing place on a second souvenir; place page lists both newest first; legacy « strasbourg » place text migrated onto the same place
- [x] T1732 [US3] Place page `src/app/(app)/places/[id]/page.tsx` + `place-page.tsx`; Lieux list page `src/app/(app)/places/page.tsx` (minimal), Souvenirs « Ton carnet » entry and `ROUTE_ENTRY_POINTS` — generic entity page and list (`entity-page.tsx`, `entity-list.tsx`) shared with people
- [x] T1733 [US3] Souvenir « Où » row replacing the free-text Lieu field in 015 `souvenir-form.tsx`; reconcile handles `souvenir.place` (depends on T1727, T1730) — the reconcile also joins a live place (or person) of the same name already made in the app; cards show three chips, then « +2 »

---

## Phase 6: User Story 4 — Keep people and places tidy (P2)

**Goal**: FR-014–FR-017. **Independent test**: spec US4.

- [x] T1734 [P] [US4] Unit tests `tests/unit/people-places/merge-repair.test.ts`: rewrite of every reference kind with dedupe, note adoption, source tombstone + `mergedIntoId`, late references rewritten, chains ≤ 5 hops, opposite merges → smallest id restored on every device, same for places
- [x] T1735 [P] [US4] Unit tests duplicate detection (equal normalised names) in list summaries `tests/unit/people-places/duplicates.test.ts`
- [x] T1736 [P] [US4] E2E `tests/e2e/people-tidy.spec.ts`: rename and note visible everywhere; merge Cam → Camille with the link count in the confirmation; delete with undo; dangling « Camille · supprimé » with remove; « Élément supprimé » for an unknown id
- [x] T1737 [US4] Implement `src/application/people-places/merge.ts` and `repair-references.ts`; run repair after pulls, before reconcile (depends on T1734) — `createMergeActions` (merge + repair) in `merge.ts`; the composition runs repair, then the reconcile, after each sync run
- [x] T1738 [US4] `src/components/people-places/merge-sheet.tsx`, edit sheet (name, note) and delete with undo; dangling rendering in `LinkedSection` and entity chips
- [x] T1739 [US4] « Doublon possible » chip and « Fusionner » shortcut on the Personnes and Lieux lists (depends on T1735) — « Doublon possible » is a quiet tag; the row's actions offer « Fusionner avec {twin} » (straight to the confirmation) and « Fusionner avec… »

---

## Phase 7: User Story 5 — Find people and places (P2)

**Goal**: FR-013, FR-021–FR-022. **Independent test**: spec US5.

- [x] T1740 [P] [US5] Unit tests `tests/unit/people-places/search.test.ts`: person/place hits case- and accent-insensitive, tombstones excluded, group order; benchmark SC-006 (< 100 ms with 500 people, 3 000 items)
- [x] T1741 [P] [US5] E2E `tests/e2e/people-search.spec.ts`: « elodie » finds Élodie under « Personnes »; Souvenirs › Personnes in French order with plural summaries; LinkPicker search works offline
- [x] T1742 [US5] `src/application/search.ts` returns a `SearchHit` union including people and places (coordinate with 015 T1527 souvenir hits); groups « Personnes », « Lieux » in `src/app/(app)/search/page.tsx` (depends on T1740) — no `SearchHit` union: the page adds `searchPeoplePlaces` groups beside items, souvenirs and projects, and souvenirs at a matching place match too (015 FR-006)
- [x] T1743 [US5] Full lists in `src/components/people-places/entity-list.tsx`: `Intl.Collator("fr")`, search field, per-role summaries with `plural()`

---

## Phase 8: Polish & cross-cutting

- [x] T1744 [P] Privacy: e2e request guard over all people/places flows (no third-party host; catalog and cover requests carry no person/place data); review isolation coverage (SC-005)
- [x] T1745 [P] Accessibility: PersonField combobox semantics, labelled chip remove buttons, merge sheet focus order; axe on person and place pages (both themes)
- [x] T1746 [P] Docs: add « Amended by 017 » lines to 002/003/004 specs once the concurrent 002 work has landed; set this spec's Status to « Implemented »; tick tasks
- [x] T1747 Run `yarn verify:ci` locally and confirm full CI (including e2e) green on `main` — locally (2026-12-13), its steps without touching the shared `muni` database: typecheck, lint, tracking lint, build, 4 716 tests with coverage (90.9 % lines), the 017 and neighbouring e2e specs; CI on `main` follows the merge — **CI green on `main` at e8c780a (2026-12-14), deployed**

---

## Phase 9: Projects and people (optional, 020 FR-030)

- [ ] T1749 [P] `code_project.links` kinds + `person`, `place` (domain, wire, server check); the project picker offers Personnes and Lieux; person and place page pickers offer projects (stored on the project, 020 R11); unit tests for the canonical owner and the merge/repair rewrite of project links (research R19)

---

## Dependencies & order

- Requires 016 T1670/T1673 (Liés, picker) and 015 US1; T1729 also needs 016 T1651 (Filtres sheet). Phase 2 blocks all stories.
- US1 → US2 (PersonField reuses picker search) is soft; US2 can start after Phase 2. US3 needs T1727 (reconcile) for its migration part. US4 needs US1 pages. US5 needs Phase 2 only for search; lists build on T1724/T1732.
- Parallel: all `[P]` tests; T1710–T1712 after T1709; US3 alongside US4 after the P1 checkpoint.

## MVP

Phases 1–4 (people linked to souvenirs and items, role fields migrated) = « tout ce que j'ai vécu avec Camille ».

## Counts

49 tasks: Setup 2 · Foundational 17 · US1 6 · US2 5 · US3 4 · US4 6 · US5 4 · Polish 4 · Projects (optional) 1.
