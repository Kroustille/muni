# Implementation Plan: Projets de code

**Branch**: `020-projets-code` | **Date**: 2026-12-10 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/020-projets-code/spec.md`

**Depends on**:
- 001: sync, LWW, soft delete, undo.
- 016: UI kit, `ListRow`, `Sheet`, undo toast, Aujourd'hui, `LinkedSection` / `LinkPicker`.
- 015: souvenir links, réalisations, fil de vie.
- 011: récap contributors.
- **The « Pratiques » navigation branch**, for US4's hub entry ([research R14](research.md#r14--navigation-one-entry-in-the-pratiques-hub)).

**Task band**: **T2001–T2066** (see [tasks.md](tasks.md)).

## Summary

- Add two synced entities on a new **`/api/sync/code-projects/*`** channel:
  - a **project** (name, one optional link, typed links, archive flag);
  - a **progress**: one per project per calendar day, with a **derived UUIDv5 id**, so two offline devices converge on one row.
- « Avancé aujourd'hui » creates or restores that row in one tap. A second tap opens its optional note, and « Annuler » soft-deletes it. « Hier » and a date picker cover past days.
- « Dernière avancée » and the counts are **derived**, never stored.
- One récap contributor (domain `code`) feeds the récap (« 12 jours de code »), « Ta semaine » (distinct projects), the fil de vie and two discreet réalisation rules.
- Projects join « Liés »: souvenirs and réalisations store `code_project` links, and projects store their links to items (and to 017's people and places).
- Navigation adds a single `PROJECTS_HUB_ENTRY` to the Pratiques hub built by the nav branch.

## Technical Context

**Language/Version**: TypeScript 5.9, Node ≥ 22, Next.js 16 (App Router; read `node_modules/next/dist/docs/` before relying on an API), React 19.

**Primary Dependencies**: the existing stack only:
- zod, Kysely, `idb`;
- HLC LWW (`src/domain/fitness/merge-lww.ts`) and `deterministicUuid` (`src/domain/deterministic-uuid.ts`);
- the sync helpers (`src/application/sync/remote-rows.ts`, `src/adapters/indexeddb/remote-row.ts`, `src/application/server/pull-cursor.ts`);
- `safeExternalUrl`, `normalizeText`, Lucide `FolderCode`.

**No new dependency.**

**Storage**:
- Postgres migration **`0027_code_projects.ts`** (number fixed at merge time; 0025 is 018's and 0026 is 019's): tables `code_project` and `code_progress` ([data-model.md](data-model.md)). Regenerate `src/adapters/postgres/db-types.ts`.
- IndexedDB: the **next free version** (11 today, 12 if 017 merges first), with stores `codeProjects`, `codeProgress` (indexes `projectId`, `progressOn`), `codeProjectOutbox`, `codeProgressOutbox`, and the meta key `codeProjectsPullCursor`.
- Shared changes:
  - `souvenirLinkKinds` gains `code_project`;
  - `RECAP_DOMAIN_IDS` gains `code`;
  - `ACHIEVEMENT_RULE_IDS` gains `code_projects_added` and `code_progress_days`;
  - `LinkedKind` gains `code_project`;
  - `DomainId` gains `code`, with a `--code` token.

**Testing**:
- **Vitest unit**: domain, use cases, derived values, relative days, the récap contributor and summary, « Ta semaine », the réalisation rules, links, search, tone, i18n, architecture, benchmarks.
- **Vitest integration**: sync routes against PostgreSQL, isolation, same-day convergence, validation, migration round trip, IndexedDB remote rows.
- **Playwright e2e**: at 390 × 844 with touch, one spec per story, through `scripts/dev/e2e.sh`.

**Target Platform**: mobile-first PWA. On desktop, the sidebar lists Projets with the Pratiques entries.

**Performance Goals**: SC-006 (a tap writes locally in < 100 ms; the list renders 50 projects and 5 000 entries in < 300 ms; a page with 1 000 entries in < 300 ms).

**Constraints**:
- offline-first;
- X2: nothing fetched from a forge and no favicon;
- one aube action per screen (the + tile);
- no heatmap, reminders or streaks in Projets;
- French with « tu », calm tone.

**Scale/Scope**: up to about 50 projects and a few thousand progress rows. Six user stories: P1 US1–US2; P2 US3–US5; P3 US6.

## Constitution Check

*GATE: passes before Phase 0, and still passes after the design. Details are in [research.md R16](research.md#r16--constitution-check-no-amendment-needed). No amendment is needed.*

| Principle | Status | Notes |
|---|---|---|
| I. Offline-first | Pass | All writes are local; the channel syncs in the background |
| II. Capture speed | Pass | A name creates a project; one tap records; the note is never asked |
| III. Typed lists | Pass | A dedicated entity and interactions |
| IV. Simplicity | Pass | Two tables, existing helpers, derived values, no dependency |
| V. Privacy | Pass | Per-user tables and a user-scoped FK, isolation tests, no third party |
| VI. Portable backend | Pass | Versioned migration, ports and adapters |
| VII. Hexagonal | Pass | Domain and use cases with ports; the UI renders; the architecture test is unchanged |

## Project Structure

### Documentation (this feature)

```text
specs/020-projets-code/
├── spec.md
├── plan.md            # this file
├── research.md        # R1–R17
├── data-model.md
├── contracts/
│   ├── code-projects-sync-api.md
│   └── ui-routes.md
└── tasks.md
```

### Source code (touch map)

```text
src/domain/code-project.ts                      # schema, wire codec, merge, validation (name, url, links, archive)
src/domain/code-progress.ts                     # schema, wire codec, merge, CODE_PROJECTS_NAMESPACE, codeProgressId()
src/domain/memories-growth-shared.ts            # souvenirLinkKinds + "code_project"
src/domain/recap.ts                             # RECAP_DOMAIN_IDS + "code", source ids, recapAchievementKey
src/application/ports/code-projects-repositories.ts       # project + progress stores (list, get, upsert, outbox, resolveRemote, subscribe, byProject)
src/application/ports/code-projects-remote-store.ts
src/application/ports/code-projects-recap-repository.ts
src/application/ports/item-repository.ts                  # MetaValues + codeProjectsPullCursor
src/application/code-projects/
  project-use-cases.ts        # create, rename, setUrl, archive, unarchive, delete, restore, list (sorted, derived)
  progress-use-cases.ts       # recordProgress(day), undo, removeProgress, restoreProgress, setNote, history
  derived.ts                  # lastProgressOn, recordedToday, counts, sortKey, todayProjects, propose name from url
  activity-line.ts            # Pratiques hub line
  project-link-actions.ts     # writes code_project.links (item; person/place with 017)
  sync-apply.ts  sync-engine.ts  hlc.ts (or reuse createMusicPracticeHlc / createFitnessHlc shape)
src/application/recap/contributors/code-projects-contributor.ts  (+ index.ts registration)
src/application/recap/contributor-types.ts                      # RecapDeps + codeProjects
src/application/recap/code-recap-summary.ts
src/application/today/week-sentence.ts                          # "codeProject" kind, distinct projects
src/application/today/today-use-cases.ts                        # TodaySnapshot.projects
src/application/memories-growth/achievement-rules.ts  evaluate-achievements.ts  timeline.ts (filter upgrade)
src/application/links/link-view.ts  link-search.ts
src/application/search.ts                                       # SearchHit union + code_project
src/application/server/code-projects-sync-service.ts
src/application/server/memories-growth-sync-service.ts          # (via shared kinds; no code change expected)
src/adapters/indexeddb/code-projects-repositories.ts  db.ts (next version)  remote-row.ts (OUTBOX_OF)
src/adapters/indexeddb/code-projects-recap-repository.ts
src/adapters/postgres/code-projects-repositories.ts  db-types.ts
src/adapters/http/code-projects-remote-store.ts
src/app/api/sync/code-projects/{push,pull}/route.ts
src/composition/client-code-projects.ts  client.ts  client-links.ts  client-today.ts  client-recap.ts  client-achievements.ts
src/composition/server.ts  src/app/api/_lib/server-container.ts
src/app/(app)/projects/page.tsx  src/app/(app)/projects/[id]/page.tsx
src/components/code-projects/   project-list.tsx project-row.tsx project-page.tsx project-sheet.tsx day-picker-sheet.tsx
                                note-sheet.tsx day-sheet.tsx today-projects-block.tsx use-code-projects.ts
src/components/progress/done-today-button.tsx       # shared with « Pratiqué aujourd'hui » (research R8)
src/components/today/today-screen.tsx                # insert the Projets block
src/components/recap/*                               # code section summary, accents, labels
src/components/memories/timeline-*                   # « Code » chip
src/components/links/link-picker.tsx  link-visual.ts # « Projets » kind
src/components/list-type-visual.ts  src/app/globals.css     # DomainId "code", --code token, FEATURE_VISUAL.code
src/components/nav-config.ts                         # PROJECTS_HUB_ENTRY (the only nav change)
src/i18n/fr.json  src/i18n/format.ts                 # codeProjects.*, formatDaysAgoFr (shared)
db/migrations/0027_code_projects.ts (+ index.ts)
docs/design-specification.md                         # § 3.2 domain colour row
tests/unit/code-projects/*.test.ts
tests/integration/code-projects-sync.test.ts  indexeddb-code-projects.test.ts
tests/e2e/code-projects-*.spec.ts  code-projects-helpers.ts
```

**Structure Decision**: Mirror 013 plants and 015 goals: a parent entity and a dated child log on one channel. Link logic stays in `application/links` (016) and `application/code-projects/project-link-actions.ts`. Items and their channel do not change.

## Phased implementation (ship order)

Each merge is safe on its own while the previous release serves (production deploys after green CI on `main`, [research R12](research.md#r12--rollout-safety-migration-indexeddb-older-tabs)).

| Batch | Stories | Outcome | Safe alone because |
|---|---|---|---|
| **1 — Foundation** | none | domain, derived id, migration 0027, repositories, IndexedDB version, channel, engine, `formatDaysAgoFr`, i18n, `--code` token | new tables and channel unused by older code; no UI yet |
| **2 — Projects and today** | US1 | list, create sheet, project page, « Avancé aujourd'hui », undo, swipe | new routes; reachable through the Pratiques entry (or the URL until the nav branch lands) |
| **3 — Past days and notes** | US2 | « Hier », day picker, notes, history, summary | client only |
| **— P1 checkpoint —** | | projects and progress end to end, offline and on two devices; CI green | |
| **4 — Tidy** | US3 | edit, archive section, delete with undo, row actions | client only |
| **5 — Pratiques and Aujourd'hui** | US4 | `PROJECTS_HUB_ENTRY` and its activity line, Aujourd'hui block, « Ta semaine » part | **requires the nav branch on `main`** |
| **6 — Look back** | US5 | récap domain and summary, fil de vie chip, two réalisation rules | client only; `rule_id` is free text for older clients |
| **7 — Links and search** | US6 | `code_project` link kind, project links, « Liés », picker, search | older tabs fail their memories pull until reload (accepted, no data loss) |
| **8 — Polish** | none | a11y, privacy request guard, benchmarks, docs, design spec row | |

## Decisions

### Locked (the owner, 2026-12-10)

| ID | Topic | Decision |
|---|---|---|
| OD-020-1 | Fields | Name + one optional link; archive and soft delete; nothing else |
| OD-020-2 | Link | Plain clickable link; nothing fetched |
| OD-020-3 | Note | Optional, hidden by default (« + note »), never asked |
| OD-020-4 | Past days | « Hier » in one tap, date picker without future; one progress per day per project; a second tap adds nothing |
| OD-020-5 | Views | List only; sorted by last progress; dates with notes; no heatmap, calendar or reminders |
| OD-020-6 | Integrations | Aujourd'hui (Ta semaine + quick tap), récap (« 12 jours de code »), discreet réalisations, souvenirs and « Liés » |
| OD-020-7 | Import | Manual only |
| OD-020-8 | Navigation | « Plus » becomes « Pratiques » (separate branch); 020 adds the « Projets » entry with its activity line |

### Implementation defaults (from [research.md](research.md); change here before Batch 1)

| ID | Topic | Default |
|---|---|---|
| OD-020-9 | Channel | Own channel `/api/sync/code-projects/*`, not an item type (R1) |
| OD-020-10 | Archive | `archivedAt` timestamp; collapsed « Archivés » section (R2) |
| OD-020-11 | One per day | UUIDv5 id from project and day; immutable identity; server check + unique (R3) |
| OD-020-12 | Second tap | Opens the note; never removes (R4) |
| OD-020-13 | Day | Device local day; server allows ≤ UTC date + 1 (R5) |
| OD-020-14 | Derived | No denormalised « last progress » (R6) |
| OD-020-15 | Shared with music | `formatDaysAgoFr` and `DoneTodayButton`; no shared entity (R8) |
| OD-020-16 | Counting | Récap = distinct days; Ta semaine = distinct projects (R9) |
| OD-020-17 | Réalisations | `code_projects_added` [1], `code_progress_days` [10, 50, 100, 250, 500], no link (R10) |
| OD-020-18 | Links | Souvenir/réalisation own `code_project` links; the project owns item/person/place links (R11) |
| OD-020-19 | Aujourd'hui | Up to 3 non-archived projects touched in the last 30 days (FR-024) |
| OD-020-20 | Colour | `--code` « ardoise », `FolderCode` (R13) |

## Complexity Tracking

| Addition | Why needed | Simpler alternative rejected because |
|---|---|---|
| New sync channel + 2 tables | Projects and their daily log are user data that must sync | As items, they would need an item type, list semantics and still a log table (R1) |
| Derived progress ids | One row per project-day across offline devices without conflict code | Random ids duplicate across devices; a unique constraint alone makes the second push fail (R3) |
| `code_project.links` field | Projects link items, people and places without touching the items wire | Storing on items changes a channel every older client reads (R11) |
| New domain colour token | Récap heatmap, fil de vie and hub need a distinct swatch | `plume` collides with links and selection (R13) |
