# Implementation Plan: Idées

**Branch**: `021-idees` | **Date**: 2026-12-10 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/021-idees/spec.md`

**Depends on**: 001 (items sync, per-field HLC LWW, soft delete, undo); **016** (quick add, Aujourd'hui, list engine, read and edit views, celebrations); 011 (récap); 014 (its block is renamed); 015 (réalisation rules); the nav rework (on `main` since 2026-12-10) — all on `main`.

**Coexists with**: 018, 019 and 020 (migrations 0025–0027; 020 is on `main` and adds a « Projets » block to Aujourd'hui), and the music-practice branch (012). 021 touches none of their domains.

**Task band**: **T2101–T2199** (see [tasks.md](tasks.md)).

## Summary

Add a new item type **`idea`** to the shared items model ([research R1](research.md#r1--an-idea-is-a-new-item-type)). An idea is free text kept verbatim in `notes`; its `title` is derived from the first line and always written with the text under one HLC stamp, so the text merges as one unit ([R2](research.md#r2--the-text-lives-in-notes-the-title-is-derived-and-both-are-stamped-together)). Its state is `open`, `realized` or `archived`, with every transition and undo ([R3](research.md#r3--three-states-every-transition-allowed)).

Capture goes through quick add: a new **« Idée »** chip in second place, a quick-add field that becomes one auto-growing text area (so dictation and line breaks work and the keyboard never drops when the chip changes), and a « Noter l'idée » save row that chains ([R4](research.md#r4--capture-in-quick-add-a-chip-a-text-area-and-the-raw-text)). Aujourd'hui gains an **« Idée » shortcut** next to its capture field ([R5](research.md#r5--aujourdhui-a-shortcut-not-a-prefix)).

Ideas get a list in Bibliothèque (`/lists/ideas`, tabs « Ouvertes · Réalisées · Archivées ») and a dedicated page at `/items/[id]` ([R9](research.md#r9--the-ideas-list-tabs-swipes-and-order), [R10](research.md#r10--the-idea-page-and-editing)). Aujourd'hui resurfaces at most one open idea per day through a pure, deterministic rule; two synced item fields (`resurfacedOn`, `snoozedUntil`) carry its state across devices ([R7](research.md#r7--the-resurfacing-rule), [R8](research.md#r8--resurfacing-state-two-synced-fields-on-the-idea)). The 014 block is renamed « Une suggestion » to free the word « idée » ([R6](research.md#r6--the-naming-clash-with-the-014-block)).

Realising an idea celebrates once per session, and a réalisation rule counts realised ideas ([R13](research.md#r13--celebration-and-réalisations-no-spam)). The récap shows « 8 idées notées, 2 réalisées » through a dedicated summary, not a récap domain ([R12](research.md#r12--the-récap-a-summary-not-a-domain-event)). One additive migration, `0027_idea_items` ([R18](research.md#r18--migration-0028-enum-value-columns-and-the-check)).

## Technical Context

**Language/Version**: TypeScript 5.9, Node ≥ 22, Next.js 16 (App Router), React 19.

**Primary Dependencies**: existing stack only: zod, Kysely, `idb`, the HLC merge (`src/domain/merge.ts`), the list engine (`src/application/lists/list-view.ts`, `src/components/lists/*`), quick add (`src/application/quick-add/*`, `src/components/quick-add/*`), the celebration queue, the réalisation engine, the récap builder, Lucide icons (`Lightbulb`, `Archive`, `CheckCircle2`, `Circle`). **No new dependency.**

**Storage**:
- PostgreSQL migration **`0027_idea_items.ts`**: enum value `idea`, columns `resurfaced_on` and `snoozed_until`, replaced check `items_type_fields`, new check `items_idea_fields` ([data-model.md](data-model.md#postgres-migration-0027_idea_items)). Regenerate `src/adapters/postgres/db-types.ts`.
- IndexedDB: **no version change** (ideas are rows of the existing `items` store).
- `localStorage`: nothing new.

**Testing**: Vitest unit (text rules and title, domain schema and cross-type rules, the text-pair merge property test, the resurfacing decision table and simulation, `formatLongAgoFr`, list view for ideas, quick-add chips, rows and raw text, celebration triggers, réalisation rule, récap summary, i18n audit and tone test, migration SQL check); Vitest integration through `/api/sync/push` and `/api/sync/pull` on PostgreSQL (round trip, concurrent edits, validation and DB checks, isolation, migration round trip); Playwright e2e at 390 × 844 through `scripts/dev/e2e.sh` (offline capture and second device, timing marks, list lifecycle, search, resurfacing with `page.clock`, celebration toggle, récap, axe, renamed suggestion block).

**Target Platform**: installed iPhone PWA (primary), desktop browsers.

**Project Type**: Next.js web app with hexagonal layers (`src/domain`, `src/application`, `src/adapters`, `src/composition`).

**Performance Goals**: tap → field ready ≤ 500 ms p95 and « Noter l'idée » → stored ≤ 150 ms p95 at 4× CPU throttling (SC-002); Aujourd'hui < 1 s with 1 000 items (SC-011). The resurfacing rule is O(n log n) over idea rows already read by Aujourd'hui.

**Constraints**: offline-first for every write; French only through `t()` / `tPlural()`; « tu »; one primary action per screen; no red except real errors; additive migration safe while the previous release serves; strict item wire (older tabs reload, [R16](research.md#r16--rollout-strict-wire-old-tabs-and-the-deploy-order)).

**Scale/Scope**: one owner, a few hundred ideas.

## Constitution Check

| Principle | Status | Note |
|---|---|---|
| I Offline-first | Pass | Every write is a local item write, synced later; capture never waits for the network |
| II Capture speed | Pass | Text only; 2 taps from Aujourd'hui and the Idées list, 3 elsewhere (SC-001) |
| III Typed lists, shared engine | Pass | New item type on the shared list engine and items channel |
| IV YAGNI, field-level LWW | Pass | No tags, links or « Transformer »; two date fields; text pair stamped together |
| V Privacy | Pass | No external call, no notification |
| VI Portable backend | Pass | Plain PostgreSQL columns and checks |
| VII Hexagonal | Pass | `src/domain/ideas/*` pure; use cases in `src/application/ideas/*`; components call use cases through `src/composition/client.ts` |
| TDD, coverage ≥ 80 % | Planned | Every task starts with its failing test (tasks.md) |

No amendment and no complexity exception ([research R24](research.md#r24--constitution-check-no-amendment-needed)).

## Project Structure

### Documentation (this feature)

```text
specs/021-idees/
├── spec.md
├── plan.md                 # this file
├── research.md             # R1–R24
├── data-model.md
├── contracts/
│   ├── ideas-sync-api.md   # items channel changes
│   ├── resurfacing-rule.md # the pure rule and its decision table
│   └── ui-routes.md        # routes, screens, test ids, copy
└── tasks.md                # T2101–T2157
```

### Source code (touch map)

```text
db/migrations/0027_idea_items.ts (+ index.ts)            # enum value, 2 columns, checks
db/migrations/shared/item-type-status-sql.ts             # IDEA_STATUSES_SQL
src/adapters/postgres/db-types.ts                        # regenerated
src/adapters/postgres/item-repository.ts                 # map resurfaced_on, snoozed_until

src/domain/item.ts                                       # ITEM_TYPES, STATUSES, fields, wire, cross-type rule
src/domain/ideas/idea-text.ts                  (new)     # normalize, issue, title
src/domain/ideas/resurfacing.ts                (new)     # pickResurfacedIdea + constants
src/domain/ideas/ideas-recap.ts                (new)     # summarizeIdeas(period)
src/domain/list-local-search.ts                          # notes for ideas
src/domain/recap.ts                                      # RecapSnapshot.ideas

src/application/ideas/idea-use-cases.ts        (new)     # createIdea, updateIdeaText, setIdeaStatus, claim, snooze
src/application/ideas/resurfacing-use-case.ts  (new)     # today's decision + claim
src/application/lists/list-view.ts                       # TABS, actions, meta, DONE_STATUSES, default tab
src/application/quick-add/{quick-add,quick-add-query,quick-add-actions}.ts  # chip, kind, rows, addIdea
src/application/search.ts                                # index notes for ideas
src/application/links/link-search.ts                     # exclude ideas
src/application/celebrations/{celebration,triggers}.ts   # idea_realized
src/application/memories-growth/achievement-rules.ts     # ideas_realized
src/application/recap/*                                  # ideas summary in the snapshot
src/application/today/today-use-cases.ts                 # resurfaced idea in the snapshot
src/composition/client.ts                                # wire idea use cases (additive)

src/i18n/format.ts                                       # formatLongAgoFr
src/i18n/fr.json                                         # keys (ui-routes « Copy »), today.idea.* → today.suggestion.*

src/components/nav-config.ts                             # LIBRARY_ENTRIES + "ideas"
src/components/list-type-visual.ts                       # idea: Lightbulb, plume
src/components/lists/{list-config.ts,list-page-content.tsx,ListEmptyState.tsx,list-bulk.tsx}
src/components/quick-add/{quick-add-sheet.tsx,quick-add-labels.ts,item-type-from-path.ts,cover-src.ts}
src/components/quick-add/quick-add-field.tsx   (new)     # the auto-growing text area
src/components/items/idea-detail.tsx           (new)     # read and edit views
src/components/items/{item-detail-screen.tsx,item-read-model.ts,item-detail-shared.ts}
src/components/today/{capture-field.tsx,today-screen.tsx}
src/components/today/idea-resurfacing-card.tsx (new)
src/components/today/idea-card.tsx → suggestion-card.tsx # rename only
src/components/celebration/celebration-copy.ts
src/components/recap/recap-ideas-section.tsx   (new)
src/app/(app)/search/page.tsx                            # TYPE_LABEL_KEY

tests/unit/ideas/*                             (new)
tests/unit/{architecture,i18n audit,memories-growth/tone,migration-item-type-fields-check,domain-merge-every-field}.test.ts
tests/integration/ideas-sync.test.ts           (new)
tests/e2e/ideas-*.spec.ts                      (new)
tests/e2e/{today,activity-suggestions}.spec.ts           # renamed test ids
```

Shared files (`fr.json`, `client.ts`, `list-helpers.ts`, `src/components/ui/*`) get small additive edits only. No UI-kit API changes: the text area is a quick-add component, not a kit change.

## Phased implementation (ship order)

| Batch | Stories | Content | Safe to ship alone? |
|---|---|---|---|
| **0 — Rename** | — | 014 block « Une idée » → « Une suggestion » with code ids and e2e (T2103–T2105) | Yes: copy and ids only |
| **1 — Foundation** | — | Domain type, statuses, fields, text rules, wire, migration 0027, Postgres mapping, use cases, sync integration tests, `formatLongAgoFr`, i18n keys, generic `Record<ItemType>` entries | Yes, with no UI entry point; but it starts the rollout (older tabs reload, R16) |
| **2 — Capture** | US1 | Text-area field, « Idée » chip and mode, save row and chaining, « Autre » row, Aujourd'hui shortcut, timing marks | Yes |
| **3 — List and page** | US2 | Bibliothèque entry, `/lists/ideas` tabs, rows, swipes, sheet, bulk delete, empty state, idea page read and edit, search | Yes |
| **— P1 checkpoint —** | | Ideas captured offline, listed, edited, transitioned, deleted, found; CI green | |
| **4 — Resurfacing** | US3 | Pure rule, use case with claim, card, answers with undo, gate | Yes |
| **5 — Celebrate and récap** | US4, US5 | `idea_realized` celebration, `ideas_realized` rule, récap summary and section | Yes |
| **6 — Polish** | — | axe, timing e2e, 1 000-item budget, docs (016 ui-routes amendment note, design spec § 3.2 line) | |

Batch 1 and Batch 2 should land in the same release so the first deploy that changes the wire also gives the owner the feature.

## Decisions

### Locked (the owner, 2026-12-10)

| ID | Decision |
|---|---|
| OD-021-1 | « Idée » type in quick add (one tap) and from the Aujourd'hui capture field; offline; dictation; measurable speed |
| OD-021-2 | Free text only; first line = title; no other field |
| OD-021-3 | « Réalisée » and « Archivée », both kept; open first; undo and reopen; no « Transformer en… »; soft delete with undo |
| OD-021-4 | Gentle resurfacing on Aujourd'hui with « Réalisée / Archiver / Plus tard »; no notifications; deterministic rule; no clash with the 014 block |
| OD-021-5 | « Idées » entry in Bibliothèque |
| OD-021-6 | No links |
| OD-021-7 | Récap « 8 idées notées, 2 réalisées »; discreet celebration without spam |

### Implementation defaults (from [research.md](research.md); change here before Batch 1)

| ID | Default | Research |
|---|---|---|
| OD-021-8 | New item type `idea`, not a separate domain | R1 |
| OD-021-9 | Text in `notes`, derived title (120), one stamp for both | R2 |
| OD-021-10 | Status ids `open`, `realized`, `archived` | R3 |
| OD-021-11 | « Idée » chip second; one text area for every chip; « Noter l'idée » row; ⌘/Ctrl + Return | R4 |
| OD-021-12 | Aujourd'hui shortcut button; no prefix | R5 |
| OD-021-13 | 014 block renamed « Une suggestion » | R6 |
| OD-021-14 | Resurfacing constants 21 / 90 / 3 / 14 / 30 days | R7 |
| OD-021-15 | `resurfacedOn` and `snoozedUntil` synced on the idea | R8 |
| OD-021-16 | Tabs « Ouvertes · Réalisées · Archivées », always open on « Ouvertes » | R9 |
| OD-021-17 | Récap summary, not a `RecapDomainId` | R12 |
| OD-021-18 | `idea_realized` celebration; `ideas_realized` rule 1/10/25/50/100 | R13 |
| OD-021-19 | `plume` and `Lightbulb` | R14 |
| OD-021-20 | Migration `0027_idea_items`, number fixed at merge time | R17, R18 |
| OD-021-21 | One release; roll forward, never back, once ideas exist | R16 |
| OD-021-22 | Rows and page use `formatDaysAgoFr`; the card uses the new `formatLongAgoFr` | R20 |

### Open questions

None.

## Complexity Tracking

No constitution violation. The one structural cost is the PostgreSQL check replacement for a new item type (R18), which every new item type has needed since 0006.
