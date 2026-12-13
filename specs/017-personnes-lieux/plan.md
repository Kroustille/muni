# Implementation Plan: Personnes & Lieux

**Branch**: `017-personnes-lieux` | **Date**: 2026-12-09 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/017-personnes-lieux/spec.md`

**Depends on**: 001 (sync, LWW, soft delete, undo); 015 US1 (souvenir use cases and `links`); **016** Fondations (components, Souvenirs hub, route map) and US6 (`link-view.ts`, `LinkedSection`, `LinkPicker`); 002/003/004 item fields `recommended_by`, `loaned_to`.

**Task band**: **T1701–T1799** (see [tasks.md](tasks.md)).

## Summary

Add two synced, typed entities — **person** and **place** — on a new **`/api/sync/people-places/*`** channel (mirrors 015). Links reuse 015's `{ kind, id }` shape: souvenirs gain `person`/`place` kinds, items gain a `links` array plus two role fields (`recommendedByPersonId`, `loanedToPersonId`). **Backlinks are computed locally** by a `LinkIndex` that feeds 016's Liés section. Legacy free text (`recommended_by`, `loaned_to`, souvenir `place`) is converted by a **client-side, deterministic, idempotent reconcile** (UUIDv5 ids, genesis stamps). Merge and delete keep references consistent across offline devices through a repair pass. Person and place pages, lists in Souvenirs « Ton carnet », picker and search integration complete the feature.

## Technical Context

**Language/Version**: TypeScript 5.9, Node ≥ 22, Next.js 16, React 19.

**Primary Dependencies**: existing stack (zod, Kysely, `idb`, HLC LWW in `src/domain/merge.ts` and `src/domain/fitness/merge-lww.ts`, `deterministicUuid` from 015, `normalizeText`). **No new dependency.**

**Storage**:
- Postgres migration **`0023_people_places.ts`**: tables `person`, `place`; `items` + `recommended_by_person_id`, `loaned_to_person_id`, `links` ([data-model.md](data-model.md)). Regenerate `src/adapters/postgres/db-types.ts`.
- IndexedDB version **10 → 11**: stores `persons`, `places`, `personOutbox`, `placeOutbox`.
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
  people-places-use-cases.ts     # create, rename, note, delete/restore, list with summaries
  link-index.ts  resolve-merged.ts  link-actions.ts         # backlinks, merged resolution, canonical-owner writes
  reconcile-legacy-text.ts  merge.ts  repair-references.ts
src/application/links/link-view.ts                          # 016: consume LinkIndex (people/places kinds)
src/application/search.ts                                   # SearchHit union + people/places
src/application/sync/people-places-sync-engine.ts
src/application/server/people-places-sync-service.ts
src/application/server/memories-growth-sync-service.ts      # link kinds + max 20
src/adapters/indexeddb/people-places-repositories.ts  db.ts (v11)
src/adapters/postgres/people-places-repositories.ts  item-repository.ts  db-types.ts
src/adapters/http/people-places-remote-store.ts
src/app/api/sync/people-places/{push,pull}/route.ts
src/composition/client.ts  client-people-places-sync.ts  src/app/api/_lib/server-container.ts
src/app/(app)/people/{page.tsx,[id]/page.tsx}  src/app/(app)/places/{page.tsx,[id]/page.tsx}
src/components/people-places/   person-page.tsx place-page.tsx entity-list.tsx person-field.tsx merge-sheet.tsx entity-chip.tsx
src/components/links/link-picker.tsx                        # 016 picker: kinds, create rows, role chips
src/components/memories/souvenir-form.tsx                   # 015: « Avec » / « Où » rows replace free-text Lieu
src/components/fields/book-fields.tsx  item-detail-shared.ts  # PersonField replaces RecommendedByInput / loanedTo text
src/components/RecommendedByInput.tsx                       # removed
src/components/lists/filters-sheet.tsx                      # « Recommandé par » person filter
src/components/nav-config.ts                                # Souvenirs « Ton carnet » entries, SOUVENIRS_SECTION_ROOTS + ROUTE_ENTRY_POINTS
db/migrations/0023_people_places.ts (+ index.ts)
src/i18n/fr.json                                            # people.*, places.*, links.role.*
tests/unit/people-places/*.test.ts
tests/integration/people-places-sync.test.ts
tests/e2e/people-*.spec.ts  places-*.spec.ts
```

**Structure Decision**: Mirror 015 — new entities are not `items`; one sync channel; link logic in `application/people-places`, consumed by 016's link view and picker. Items keep their channel and gain three fields.

## Phased implementation (ship order)

| Batch | Stories | Outcome |
|---|---|---|
| **1 — Foundation** | — | Domain, name key, namespace, migration 0023, repositories, sync channel, item fields and merge, souvenir link kinds, LinkIndex, i18n |
| **2 — People in souvenirs and items** | US1 | Picker kinds + inline create + role chips, person page, Liés on items/souvenirs, entity chips in fil de vie / Ce jour-là |
| **3 — Role fields + migration** | US2 | PersonField, reconcile of `recommended_by` / `loaned_to`, Filtres « Recommandé par » |
| **— P1 checkpoint —** | | People linked and migrated end to end; CI green |
| **4 — Places** | US3 | Place page, souvenir « Où » row, reconcile of souvenir `place` |
| **5 — Tidy** | US4 | Rename/note, merge + repair, duplicates flag, delete with « supprimé » |
| **6 — Find** | US5 | Search groups, Personnes/Lieux lists in Souvenirs « Ton carnet » with summaries |
| **7 — Polish** | — | Performance benchmark, a11y, privacy request guard, docs |

## Decisions

### Locked (owner, 2026-12-09)

| ID | Topic | Decision |
|---|---|---|
| OD-017-1 | Model | Personnes and Lieux as typed entities |
| OD-017-2 | Links | Typed links, automatic backlinks (« Liés »), « Relier à… » picker |
| OD-017-3 | Role fields | « Recommandé par » and « Prêté à » link to a Personne; existing text migrated |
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

## Complexity Tracking

| Addition | Why needed | Simpler alternative rejected because |
|---|---|---|
| New sync channel + 2 tables | People and places are user data that must sync | Storing them as items would need new `ItemType`s and overload list UIs, breaking typed-list semantics |
| Client-side reconcile with deterministic ids | Lossless, convergent migration that also catches offline and old-client writes | A server SQL migration misses those writes and needs server-minted HLC stamps |
| Repair pass for merges | Offline devices may keep referencing a merged entity, or merge in opposite directions | Without it, references split between two tombstones and links show « supprimé » |
