# Implementation Plan: Personnes & Lieux

**Branch**: `017-personnes-lieux` | **Date**: 2026-12-09, refreshed 2026-12-13 against `main` | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/017-personnes-lieux/spec.md`

**Depends on**: 001 (sync, LWW, soft delete, undo); 015 US1 (souvenir use cases and `links`); **016** Fondations (components, Souvenirs hub, route map) and US6 (`link-view.ts`, `LinkedSection`, `LinkPicker`); 002/003/004 item fields `recommended_by`, `loaned_to`; **018** `RecommenderField` and the recommender label helpers (the swap point); **020** the `code_project` link kind and edge source; **021** the `idea` item type (never linked). All on `main`.

**Task band**: **T1701–T1799** (see [tasks.md](tasks.md)).

## Summary

Add two synced, typed entities — **person** and **place** — on a new **`/api/sync/people-places/*`** channel (mirrors 015). Links reuse 015's `{ kind, id }` shape: souvenirs gain `person`/`place` kinds, items gain a `links` array plus two role fields (`recommendedByPersonId`, `loanedToPersonId`). **Backlinks are computed locally** by 016's link view (`src/application/links/link-view.ts`), which already takes one edge source per owner (souvenirs, 020 projects): 017 adds an item edge source carrying link **roles** (simple link, « T'a conseillé », « Prêté à ») and resolvers for people and places, instead of a parallel `LinkIndex`. Legacy free text (`recommended_by`, `loaned_to`, souvenir `place`) is converted by a **client-side, deterministic, idempotent reconcile** (UUIDv5 ids, genesis stamps). Merge and delete keep references consistent across offline devices through a repair pass. Person and place pages, lists in Souvenirs « Ton carnet », picker and search integration complete the feature.

## Technical Context

**Language/Version**: TypeScript 5.9, Node ≥ 22, Next.js 16, React 19.

**Primary Dependencies**: existing stack (zod, Kysely, `idb`, HLC LWW in `src/domain/merge.ts` and `src/domain/fitness/merge-lww.ts`, `deterministicUuid` from 015, `normalizeText`). **No new dependency.**

**Storage**:
- Postgres migration **`0029_people_places.ts`** (fixed at merge on 2026-12-13: 017 merged before 022, so 017 takes 0029 and 022 takes 0030; Kysely refuses out-of-order migrations): tables `person`, `place`; `items` + `recommended_by_person_id`, `loaned_to_person_id`, `links` ([data-model.md](data-model.md)). Additive only: every green push to `main` deploys with migrations while the previous release still serves. Regenerate `src/adapters/postgres/db-types.ts`.
- IndexedDB version **12** (fixed at merge on 2026-12-13; 022 takes 13): stores `persons`, `places`, `personOutbox`, `placeOutbox`.
- Souvenir/achievement link validation: kinds + `person`, `place`; `MAX_LINKS` 20 (client and server).

**Testing**: Vitest unit (person/place validation, name key, deterministic ids, item field rules, canonical-owner rules, link index incl. roles and merged resolution, reconcile (grouping, display name, genesis stamps, idempotency, old-client text, tombstones), merge rewrite, repair incl. cycles and chains, search hits, performance benchmark SC-003); Vitest integration (sync round trip, isolation, deterministic id convergence, genesis vs rename, item and memories channels accept new fields); Playwright e2e per user story (create inline + link, migration with seeded legacy data, places, merge/delete, search). E2E rules from 015/016 apply.

**Target Platform**: mobile-first PWA; desktop sidebar lists Personnes and Lieux.

**Performance Goals**: SC-003 (page < 500 ms, index < 200 ms), SC-006 (search < 100 ms).

**Constraints**: offline-first; privacy (no third party, no contact import, no geocoding); French with tutoiement; no graph view, no `[[ ]]`.

**Scale/Scope**: hundreds of people/places per user; 5 user stories (P1: US1–US2; P2: US3–US5).

## Constitution Check

*GATE: Pass before Phase 0. Re-checked after design — still passing. Detail: [research.md R15](research.md#r15--constitution-check-no-amendment-needed). No amendment needed.*

| Principle | Status | Notes |
|---|---|---|
| I. Offline-first | Pass | All flows local; reconcile/repair run after pulls without blocking |
| II. Capture speed | Pass | Name-only creation, one tap from the picker |
| III. Typed lists, not generic notes | Pass | Typed entities with pages and role fields; typed links; no mentions syntax |
| IV. Simplicity | Pass | Reuses 015 link shape and LWW; no join table, no graph, no dependency |
| V. Privacy | Pass | Per-user tables + isolation tests; nothing to third parties |
| VI. Portable backend | Pass | Versioned migration, ports/adapters |
| VII. Hexagonal | Pass | Domain + use cases (reconcile, merge, repair, index) with ports; UI renders |

## Project Structure

### Documentation (this feature)

```text
specs/017-personnes-lieux/
├── spec.md
├── plan.md            # this file
├── research.md        # R1–R16
├── data-model.md
├── contracts/
│   ├── people-places-sync-api.md
│   └── ui-routes.md
└── tasks.md
```

### Source code (touch map)

```text
src/domain/person.ts  src/domain/place.ts                 # zod schemas, wire codecs, merge, validation
src/domain/entity-link.ts                                  # STORED_LINK_KINDS, EntityLink, EntityRef, owner rules
src/domain/entity-name-key.ts                              # normalised name key
src/domain/deterministic-uuid.ts                           # + PEOPLE_PLACES_NAMESPACE
src/domain/memories-growth-shared.ts                       # link kinds + person/place, MAX_LINKS 20
src/domain/item.ts  item-book.ts  item-movie.ts  merge.ts  # role fields + links on items
src/application/books/book-pause-lending.ts                # loan pair rule with loanedToPersonId
src/application/ports/people-places-repositories.ts
src/application/people-places/
  people-places-use-cases.ts     # create, rename, note, delete/restore, find-or-create by name, list with summaries
  item-edges.ts  resolve-merged.ts  link-actions.ts         # item edge source with roles, merged resolution, canonical-owner writes
  person-groups.ts                                          # person/place page groups by role
  reconcile-legacy-text.ts  merge.ts  repair-references.ts
  people-search.ts                                          # global search groups (020 pattern: one function per domain)
src/application/links/link-view.ts  link-search.ts          # 016/020: edges carry an optional role; person/place resolvers and picker search
src/application/memories-growth/souvenir-links.ts           # chips resolve person/place targets
src/application/sync/people-places-sync-engine.ts
src/application/server/people-places-sync-service.ts
src/application/server/memories-growth-sync-service.ts      # link kinds + max 20
src/adapters/indexeddb/people-places-repositories.ts  db.ts (v13)
src/adapters/postgres/people-places-repositories.ts  item-repository.ts  db-types.ts
src/adapters/http/people-places-remote-store.ts
src/app/api/sync/people-places/{push,pull}/route.ts
src/composition/client.ts  client-people-places-sync.ts  src/app/api/_lib/server-container.ts
src/app/(app)/people/{page.tsx,[id]/page.tsx}  src/app/(app)/places/{page.tsx,[id]/page.tsx}
src/components/people-places/   person-page.tsx place-page.tsx entity-list.tsx person-field.tsx merge-sheet.tsx entity-chip.tsx
src/components/links/link-picker.tsx  linked-section.tsx   # 016 picker: kinds, create rows, role chips; Liés role labels
src/components/memories/souvenir-sheet.tsx  souvenir-detail.tsx  # 015: « Avec » / « Où » rows replace free-text Lieu
src/components/fields/recommender-field.tsx  labels.ts     # 018 swap point: RecommenderField → PersonField, recommenderLabel(name of the person)
src/components/items/BookDetailSections.tsx  item-detail-shared.ts  item-read-model.ts  # « Prêté à » person field, names from people
src/components/RecommendedByInput.tsx                       # removed
src/components/quick-add/quick-add-sheet.tsx  book-added-extras.tsx  # « Avec qui ? » under a souvenir just added; « Conseillé par » person
src/application/lists/list-view.ts  src/components/lists/  # « Conseillé par » person filter, row meta names
src/components/nav-config.ts  hub/                          # Souvenirs « Ton carnet » entries, SOUVENIRS_SECTION_ROOTS + ROUTE_ENTRY_POINTS
src/adapters/postgres/wishlist-reader.ts                    # NOT touched: the public page never sees people (018)
db/migrations/0029_people_places.ts (+ index.ts)
src/i18n/fr.json                                            # people.*, places.*, links.role.*
tests/unit/people-places/*.test.ts
tests/integration/people-places-sync.test.ts
tests/e2e/people-*.spec.ts  places-*.spec.ts
```

**Structure Decision**: Mirror 015 — new entities are not `items`; one sync channel; link logic in `application/people-places`, consumed by 016's link view and picker. Items keep their channel and gain three fields.

## Phased implementation (ship order)

| Batch | Stories | Outcome |
|---|---|---|
| **1 — Foundation** | — | Domain, name key, namespace, migration 0029, repositories, sync channel, item fields and merge, souvenir link kinds, link view edges with roles, i18n |
| **2 — People in souvenirs and items** | US1 | Picker kinds + inline create + role chips, person page, Liés on items/souvenirs, entity chips in fil de vie / Ce jour-là, quick add « Avec qui ? » |
| **3 — Role fields + migration** | US2 | PersonField, reconcile of `recommended_by` / `loaned_to`, Filtres « Conseillé par » |
| **— P1 checkpoint —** | | People linked and migrated end to end; CI green |
| **4 — Places** | US3 | Place page, souvenir « Où » row, reconcile of souvenir `place` |
| **5 — Tidy** | US4 | Rename/note, merge + repair, duplicates flag, delete with « supprimé » |
| **6 — Find** | US5 | Search groups, Personnes/Lieux lists in Souvenirs « Ton carnet » with summaries |
| **7 — Polish** | — | Performance benchmark, a11y, privacy request guard, docs |
| **8 — Projects (optional)** | 020 FR-030 | Projects link people and places from either page (`code_project.links` kinds + `person`, `place`) |

## Decisions

### Locked (owner, 2026-12-09)

| ID | Topic | Decision |
|---|---|---|
| OD-017-1 | Model | Personnes and Lieux as typed entities |
| OD-017-2 | Links | Typed links, automatic backlinks (« Liés »), « Relier à… » picker |
| OD-017-3 | Role fields | « Conseillé par » and « Prêté à » link to a Personne; existing text migrated |
| OD-017-4 | Not doing | No graph view, no `[[ ]]` |

### Implementation defaults (from [research.md](research.md); change here before Batch 1)

| ID | Topic | Default |
|---|---|---|
| OD-017-5 | Fields | Name + note only (R2) |
| OD-017-6 | Storage | Souvenir `links` kinds + item `links` + item role fields (R3) |
| OD-017-7 | Max links | 20 per souvenir/réalisation/item (R3) |
| OD-017-8 | Migration | Client-side reconcile, UUIDv5 + genesis stamps (R7) |
| OD-017-9 | Merge | Rewrite + `mergedIntoId` + repair pass; no undo (R9) |
| OD-017-10 | Routes | `/people`, `/places`, in Souvenirs « Ton carnet » (R13; owner, 2026-12-10) |
| OD-017-11 | Souvenir place | Free-text `place` replaced by Lieu links; column kept, deprecated |

### Open questions (not blocking Batch 1)

| ID | Question | Default until answered |
|---|---|---|
| OQ-017-1 | Should souvenirs created from quick-add offer « Avec qui ? » right away, or keep people for « Compléter »? | **Answered 2026-12-13 (owner): yes** — quick add offers an optional « Avec qui ? » field right after the title (spec Clarifications) |
| OQ-017-2 | Plants « offerte par Camille », workouts « avec Léa »: worth direct links later? | **Answered 2026-12-13 (owner): no** — out of scope; use a souvenir |
| OQ-017-3 | When to drop the deprecated `recommended_by`, `loaned_to`, `souvenir.place` columns? | Not before every active device has run the reconcile for a few months; separate migration |

## Refresh 2026-12-13 (against `main`)

What changed since the plan was written, and how 017 adapts. No product decision changed.

| Topic | 2026-12-09 plan | Now |
|---|---|---|
| Migration | `0023_people_places.ts` | **`0029_people_places.ts`**, fixed at merge on 2026-12-13 (0023–0028 landed; 022 takes 0030). Never renumbered once applied. Additive: two tables, three nullable item columns. |
| IndexedDB | version 11 | **12**, fixed at merge on 2026-12-13 (020 took 11, 022 takes 13): one `if (oldVersion < 12)` step. |
| Wording | « Recommandé par », « Te l'a recommandé » | 018 renamed the field **« Conseillé par »** everywhere (018 SC-017): the role reads **« T'a conseillé »**, the filter **« Conseillé par »**. |
| Recommender UI | replace `RecommendedByInput` in every form | 018 routed every use through **`RecommenderField`**, **`recommendedByLabel()`** and **`recommenderLabel()`** (018 FR-010, R4): 017 swaps those three, so the book, film, music and quick-add forms keep their markup. |
| Backlinks | new `LinkIndex` feeding 016's view | 016's `link-view.ts` already merges several edge sources (souvenirs, 020 projects): 017 adds an **item edge source with roles** and person/place resolvers. No second index. |
| Search | `SearchHit` union | 020 added a per-domain search function and a page group (« Projets »); 017 does the same (« Personnes », « Lieux »). |
| Linkable items | every type but shopping | every type but shopping and **ideas** (021 FR-064). |
| Quick add | open question | « Avec qui ? » under a souvenir just added (owner, 2026-12-13). |
| Projects | — | 020 FR-030 waits for 017: projects linking people and places is the optional batch 8 (T1749). |
| Public wishlist (018) | — | `/envies/[token]` and `wishlist-reader.ts` are untouched: the page never shows people. |

**Rollout (research R11)**: `itemWireSchema`, `souvenirWireSchema` and `achievementWireSchema` are strict. A tab still on the previous bundle fails an items pull that meets a row with the new keys, and a memories pull that meets a `person`/`place` link or more than 10 links, until it reloads (the service worker updates on the next load), exactly as with 020's `code_project` kind and 021's idea fields. It cannot lose data: it never parses those rows, so it never writes them back, and its older stamps lose every merge. To narrow the window, the server **omits the three new item keys while they are null**, so such a tab keeps syncing every item that carries no person. The reconcile also converts any `recommended_by` / `loaned_to` / souvenir `place` text such a tab writes (FR-020).

## Complexity Tracking

| Addition | Why needed | Simpler alternative rejected because |
|---|---|---|
| New sync channel + 2 tables | People and places are user data that must sync | Storing them as items would need new `ItemType`s and overload list UIs, breaking typed-list semantics |
| Client-side reconcile with deterministic ids | Lossless, convergent migration that also catches offline and old-client writes | A server SQL migration misses those writes and needs server-minted HLC stamps |
| Repair pass for merges | Offline devices may keep referencing a merged entity, or merge in opposite directions | Without it, references split between two tombstones and links show « supprimé » |
