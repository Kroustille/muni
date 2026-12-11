# Implementation Plan: Suivi de composition

**Branch**: `022-suivi-composition` | **Date**: 2026-12-11 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/022-suivi-composition/spec.md`

**Depends on**: 012 (compositions, the music-practice sync channel), 001 (offline store, HLC, soft delete, undo), **016** (UI kit, `Sheet`, Aujourd'hui and its first-read gate, celebrations), 011 (récap, « Ta semaine »), 014 (suggestions), 015 (réalisations), the Pratiques hub. All on `main`.

**Coexists with**: 018 (migration 0025), **019** (0026; workout tile in « En cours »; it introduced the tolerant-reader pattern), **020** (0027; « Projets » block, IndexedDB version after 017), **021** (0028; resurfaced idea card, « Une suggestion »), 017 (IndexedDB version 11). 022 owns compositions and their sessions; it touches Aujourd'hui, the récap, réalisations and celebrations additively.

**Task band**: **T2201–T2299** (see [tasks.md](tasks.md)).

## Summary

The owner tracks each piece through fixed **stages** (Idée → Développement → Sound design → Arrangement → Mixage → Master → Sorti) with a light **checklist** per stage, and works in **sessions** with one objective, a stored-instant **timer**, the stage worked on and a note. Aujourd'hui shows one **focus composition** and, rarely, a **stall** card; « **Je bloque** » offers one approach at a time; the récap and the réalisations count sessions, time per stage, finished and released pieces.

Technically:
- The composition gains seven fields (stage, release date, checklist, next objective, pin, stall claim, stall snooze), and the status `idea` is retired **by reading** ([R1](research.md#r1--two-axes-status-for-the-life-of-the-piece-stage-for-where-it-is)).
- Sessions are an **eighth table** on the music-practice channel ([R4](research.md#r4--sessions-a-new-synced-table)). Old `sessionNotes` are read as sessions with deterministic ids ([R9](research.md#r9--old-session-notes-read-as-sessions)).
- Focus, stall, the gentle-nudge cap and the approach order are **pure functions** with decision tables ([contracts/focus-and-stall-rules.md](contracts/focus-and-stall-rules.md)).
- The rollout takes **two releases**: tolerant readers, pull paging, the server's Paris day and a strict push body first; then the writers ([R17](research.md#r17--rollout-tolerant-readers-first-then-writers)).

## Technical Context

**Language/Version**: TypeScript 5.9, Node ≥ 22, Next.js 16 (App Router), React 19.

**Primary Dependencies**: existing stack only: zod, Kysely, `idb`, `mergeLwwWire`, `pullCursor`, `knownFieldStamps`, `deterministicUuid`, the celebration queue, the réalisation engine, the récap builder, Lucide icons (`Guitar`, `Pin`, `LifeBuoy`, `Check`, `Timer`). **No new dependency.**

**Storage**:
- PostgreSQL: migration `0029_composition_tracking` (seven columns on `music_composition`, new table `music_composition_session`). The number is fixed at merge time.
- IndexedDB: stores `musicPracticeCompositionSessions` and `musicPracticeCompositionSessionOutbox` in the next free version (after 017 and 020).
- No `localStorage`.

**Testing**: Vitest unit (stage and status reads and transitions, the release pair, checklist, session validation and timer math, midnight and DST, the stop-pair merge property test, old notes, focus and stall decision tables and the 365-day simulation, nudge cap, approach order, récap lines and summary, « Ta semaine », goals, réalisations, celebrations, wire tolerance, paging, the server's Paris day, i18n audit and tone); Vitest integration on PostgreSQL through `/api/sync/music-practice/push` and `/pull` ([18 cases](contracts/composition-sync-api.md#integration-tests-vitest-postgresql-through-the-routes)); Playwright e2e at 390 × 844 through `scripts/dev/e2e.sh` with `page.clock`.

**Target Platform**: installed iPhone PWA (primary), desktop browsers.

**Project Type**: Next.js web app with hexagonal layers (`src/domain`, `src/application`, `src/adapters`, `src/composition`).

**Performance Goals**: Aujourd'hui < 1 s offline with 200 compositions and 2 000 sessions at 4× CPU throttling; focus + stall rules < 20 ms on that data (SC-014). Sessions are read through the `compositionId` index on the composition page; Aujourd'hui reads the sessions store once.

**Constraints**: offline-first for every write; French only through `t()` / `tPlural()`; « tu »; one primary action per screen; no red except real errors; no notification, sound or wake lock; additive migration safe while the previous release serves; strict composition wire on older clients (release 1 first).

**Scale/Scope**: one owner, tens of compositions, a few thousand sessions over the years.

## Constitution Check

| Principle | Status | Note |
|---|---|---|
| I Offline-first | Pass | Every write goes to IndexedDB first; the timer is a stored instant; all rules read local data |
| II Capture speed | Pass | A composition is a title; a session starts in 2 taps; no session field is required |
| III Typed lists | Pass | Compositions keep their own screens and fields |
| IV Simplicity | Pass | Field-level LWW (two pairs under one stamp), whole-field checklist, no new dependency, no CRDT |
| V Privacy | Pass | Per-user scoping, isolation test for the new table, no external call |
| VI Portable backend | Pass | One additive Kysely migration |
| VII Hexagonal | Pass | Rules in `src/domain/music-practice/*`; use cases in `src/application/music-practice/*` and `src/application/today/*`; screens call them through `src/composition/*` |
| TDD, coverage ≥ 80 % | Planned | Each task starts with its failing test |

## Project Structure

### Documentation (this feature)

```text
specs/022-suivi-composition/
├── spec.md
├── plan.md                          # this file
├── research.md                      # C1–C10, R1–R25
├── data-model.md
├── contracts/
│   ├── composition-sync-api.md      # the two releases, wire changes, 18 integration cases
│   ├── focus-and-stall-rules.md     # focus, stall, nudge cap, approach order + decision tables
│   └── ui-routes.md                 # screens, sheets, Aujourd'hui order, test ids, copy
└── tasks.md                         # T2201–T2273
```

### Source code (touch map)

```text
# Release 1 — tolerant readers, paging, Paris day, strict body
src/domain/wire-tolerance.ts                     (moved)   # knownFieldStamps, from src/domain/fitness/
src/domain/fitness/*.ts                                     # import path only
src/domain/{music-composition,dj-set,practice-instrument,practice-exercise,practice-plan,practice-log,learning-piece}.ts
                                                            # pull readers: strip unknown keys and stamps; nested loose
src/application/server/music-practice-sync-service.ts       # pullCursor + hasMore; today = Paris day + 1
src/application/sync/music-practice-sync-engine.ts          # pull loop, MAX_PULL_PAGES = 20
src/adapters/http/music-practice-remote-store.ts            # hasMore (absent → false)
src/application/ports/music-practice-remote-store.ts        # payload type gains hasMore
src/app/api/sync/music-practice/push/route.ts               # z.strictObject body

# Release 2 — data
db/migrations/0029_composition_tracking.ts (+ index.ts)    (new)
src/adapters/postgres/db-types.ts                           # regenerated
src/adapters/postgres/music-practice-composition-repository.ts          # seven columns
src/adapters/postgres/music-practice-composition-session-repository.ts  (new)
src/adapters/indexeddb/db.ts                                # DB_VERSION + two stores
src/adapters/indexeddb/remote-row.ts                        # OUTBOX_OF pair
src/adapters/indexeddb/music-practice-composition-session-repository.ts (new)
src/application/ports/music-practice-composition-session-repository.ts  (new)

src/domain/music-composition.ts                             # fields, wire, merged fields, validation
src/domain/music-practice/composition-stage.ts      (new)   # stages, rank, nextStage, compositionState
src/domain/music-practice/composition-checklist.ts  (new)   # catalog, toggle, own items, progress
src/domain/music-practice/composition-session.ts    (new)   # schema, wire, validation, timer math, old notes
src/domain/music-practice/composition-approaches.ts (new)   # the five approaches, order
src/domain/music-practice/composition-rules.ts      (new)   # constants, lastActivity, focus, stall, nudge cap
src/domain/music-practice/composition-day.ts        (new)   # compositionDayKey (Europe/Paris)

src/application/music-practice/composition.ts               # stage, release, status, pin, checklist, objective, claim, snooze; appendSessionNote removed
src/application/music-practice/composition-session.ts (new) # start, end, log, update, approach, delete, restore, convertOldNote
src/application/music-practice/composition-focus.ts  (new)  # today's focus + stall decision, claim
src/application/music-practice-sync.ts                      # eighth table
src/application/server/music-practice-sync-service.ts       # sessions push/pull, validation
src/app/api/sync/music-practice/push/route.ts               # compositionSessions key
src/composition/client-music-practice-sync.ts               # wire session use cases (additive)

src/application/today/gentle-nudges.ts           (new)      # selectGentleNudges
src/application/today/today-use-cases.ts                    # focus + stall in the snapshot
src/application/today/week-sentence.ts                      # compositionSession kind
src/application/practices/practice-activity.ts              # ongoing composition session
src/application/suggestions/contributors/music-practice-stale-contributor.ts  # composition branch removed
src/application/recap/contributors/music-practice-contributor.ts             # composition_session lines + summary
src/application/ports/music-practice-recap-repository.ts    # listCompositionSessions
src/composition/client-music-practice-recap.ts
src/domain/recap.ts                                         # line kind, source id, CompositionRecapSummary
src/application/memories-growth/{achievement-rules,goal-progress}.ts  # rules, PRACTICE_LINES
src/components/memories/timeline-format.ts                  # MUSIC_KIND
src/application/celebrations/{celebration,triggers}.ts      # composition_finished, composition_released
src/application/celebrations/composition-celebrations.ts (new)
src/composition/{client-today,client-celebrations,client-achievements,achievement-titles}.ts

src/i18n/format.ts                                          # formatDurationFr, formatClockTimeFr (unless 019 added them)
src/i18n/fr.json                                            # keys (ui-routes « Copy »)

src/components/music-practice/composition-list.tsx          # rebuilt
src/components/music-practice/composition-detail.tsx        # rebuilt
src/components/music-practice/composition-stepper.tsx   (new)
src/components/music-practice/composition-checklist.tsx (new)
src/components/music-practice/composition-sessions.tsx  (new)   # history, running card
src/components/music-practice/composition-sheets.tsx    (new)   # start, end, log, edit, busy, release, own item
src/components/music-practice/stuck-sheet.tsx           (new)
src/components/music-practice/status-labels.ts                  # feminine labels, stage labels
src/components/today/composition-focus-tile.tsx         (new)
src/components/today/composition-stall-card.tsx         (new)
src/components/today/{today-screen,in-progress-section}.tsx
src/components/recap/recap-composition-section.tsx      (new)
src/components/recap/{recap-line-subtitle,recap-domain-sections}.tsx
src/components/celebration/celebration-copy.ts

tests/unit/music-practice/composition-*.test.ts         (new)
tests/unit/{architecture,i18n-audit,memories-growth/tone}.test.ts
tests/integration/composition-sync.test.ts              (new)
tests/integration/music-practice-pull-pages.test.ts     (new)
tests/e2e/composition-*.spec.ts                         (new)
tests/e2e/music-practice-composition.spec.ts                    # updated (quick add, no note form)
```

Shared files (`fr.json`, `client.ts`, `list-helpers.ts`, `src/components/ui/*`) get small additive edits only. No UI-kit API change.

## Phased implementation (ship order)

| Batch | Stories | Content | Safe to ship alone? |
|---|---|---|---|
| **1 — Release 1** | — | Tolerant readers for the seven entities, per-table pull paging, the server's Paris day, strict push body (T2203–T2212) | Yes; fixes two existing bugs (C2, C3). **Must be live in production before Batch 2 merges** |
| **— Release gate —** | | Release 1 deployed; the owner's devices reloaded once | |
| **2 — Foundation** | — | Migration, domain (stages, checklist, sessions, approaches, rules constants, day key), wire, repositories, IndexedDB, sync of the eighth table, server validation, use cases, integration tests | Yes, with no UI entry point |
| **3 — Stages** | US1 | List rebuilt, page stepper and checklist, own items, release sheet, « ⋯ » menu | Yes |
| **4 — Sessions** | US2 | Start, running card, end, left running, manual, edit, delete, busy sheet, old notes, hub row | Yes |
| **— P1 checkpoint —** | | Stages and sessions offline and on two devices; CI green | |
| **5 — Focus** | US3 | Focus rule, tile, pin, deep links | Yes |
| **6 — Je bloque** | US4 | Approaches, sheet, try, note | Yes |
| **7 — Stall** | US5 | Stall rule, card, claim, snooze, nudge cap, 014 retirement | Yes |
| **8 — Count** | US6 | Récap lines and summary, « Ta semaine », goals, réalisations, celebrations | Yes |
| **9 — Polish** | — | axe, performance budget, docs, screenshots, rollout check | |

Batches 2 to 4 should reach `main` together (one deploy), so the first deploy that writes new data also gives the owner stages and sessions.

## Decisions

### Locked (the owner, 2026-12-11)

| ID | Decision |
|---|---|
| OD-022-1 | Stages Idée → Développement → Sound design (optional) → Arrangement → Mixage → Master → Sorti |
| OD-022-2 | One current stage, one tap, back allowed; a short checklist per stage, never a gate; default items; own items decided by the spec |
| OD-022-3 | Sessions: objective and whether reached, duration (timer or typed), stage, note; stored-instant timer, offline, no notification; left-running timers handled; old notes survive |
| OD-022-4 | Focus composition on Aujourd'hui (pinned or rule); discreet stall reminder (Aujourd'hui only, deterministic, at most one, snooze, no clash with 014); « Je bloque » with five approaches one at a time; counters and discreet celebrations |
| OD-022-5 | No reference tracks, no version history, no link to 021, « Sorti » = a release date only |

### Implementation defaults (from [research.md](research.md); change here before Batch 2)

| ID | Default | Research |
|---|---|---|
| OD-022-6 | Two fields: status (life) and stage (where); `idea` read as « En cours » at « Idée »; no data rewrite | R1 |
| OD-022-7 | « Sorti » finishes the composition with `finishedAt = releasedOn` unless already finished; leaving « Sorti » clears the date only; amended 2026-12-11: a future release date (up to a year) is allowed, `finishedAt` = the earlier of it and today, and the release counts and celebrates from its day (FR-007a) | R2 |
| OD-022-8 | « Étape suivante » skips Sound design | R2 |
| OD-022-9 | 23 default items; up to 5 own items per stage; whole-field LWW | R3 |
| OD-022-10 | Sessions as a new synced table, no foreign key | R4 |
| OD-022-11 | Timer: 4 h left-running threshold, 90 min line, 1–720 min | R5 |
| OD-022-12 | Europe/Paris days; start day; server Paris day + 1 | R6 |
| OD-022-13 | `endedAt` + `durationMinutes` under one stamp | R7 |
| OD-022-14 | `nextObjective` on the composition, moved into the session at start | R8 |
| OD-022-15 | Old notes read with deterministic ids, converted on edit or delete | R9 |
| OD-022-16 | Focus: running → latest pin → most recent activity within 21 days | R10 |
| OD-022-17 | Stall: 21 / 7 / 30 days; synced claim and snooze | R11 |
| OD-022-18 | Retire 014 `advance_composition` | R12 |
| OD-022-19 | Focus tile in « En cours »; stall card after 021's card; at most two gentle nudges | R13 |
| OD-022-20 | Five approaches in a fixed order, recorded on sessions | R14 |
| OD-022-21 | `composition_session` récap lines + « Composition » summary; « Ta semaine » and the Musique goal count sessions | R15 |
| OD-022-22 | Réalisations 1/10/50/100/250, 1/5/10/25/50, 1/5/10/25; celebrations finished and released | R16 |
| OD-022-23 | Two releases; roll forward after release 2 | R17 |
| OD-022-24 | Migration `0029_composition_tracking`, number fixed at merge time; IndexedDB version fixed at merge time | R19 |

### Open questions

None. The owner answered the three defaults on 2026-12-11: a **future release date is allowed** and counts from its day (OD-022-7, amended, spec FR-007a); composition sessions count toward the « Musique » goal and « Ta semaine » (OD-022-21, kept); old notes appear in past récaps as sessions (OD-022-15, kept).

## Complexity Tracking

No constitution violation. The structural cost is the two-release rollout (R17), required because the composition wire is strict on older clients (C1); release 1 also fixes two existing bugs (pull paging C2, the server's UTC day C3).
