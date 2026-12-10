# Implementation Plan: Séances & progression

**Branch**: `019-seances-progression` | **Date**: 2026-12-10 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/019-seances-progression/spec.md` and the audit in [research.md § Current state](research.md#current-state-audit-2026-12-10).

**Depends on**: 008 (fitness domain, sync channel, catalog), 001 (LWW, soft delete, undo), 016 (UI kit, Sport hub, Aujourd'hui « En cours », rows with swipe), 015 (celebration toast slot).

**Amends**: 008: FR-012, FR-020, FR-022, FR-024/024a, FR-025, FR-032, FR-050, contracts `session-library.md`, `workout-log-ui.md`, `ui-routes.md`, `fitness-sync-api.md`, out-of-scope « rest timers », assumption « kg or lb », catalog `version: 1` (details in the [spec](spec.md) header).

**Task band**: **T1901–T1972** (room up to T1999) (see [tasks.md](tasks.md)).

## Summary

Make fitness reliable first, then useful. Ship **tolerant readers** and the **pull-cursor fix** in a release of their own, so new fields never break a cached client. Then extend the existing jsonb rows: template exercises get a stable `key` and **targets** (sets × reps or a range, weight, duration, rest, step, progression switch); logged exercises get a **target snapshot**; sets get **done** and **warm-up** flags. Add three settings columns. **Delete with undo** works everywhere. The séance library becomes a list plus a page per séance with autosave. Logging becomes **one tap per set**, with « Précédent » and placeholders, per-field validation and a serialized write queue (fixing the data loss). A pure **progression engine** proposes double progression, fixed increments, a bodyweight path and a plateau deload, applied only on a tap. A hand-built SVG **curve** with a target line and **records** follows, then an in-app **rest timer** with an optional wake lock, and finally **planning** and **Aujourd'hui** integration over the existing use cases.

## Technical Context

**Language/Version**: TypeScript 5.9, Node ≥ 22, Next.js 16 App Router, React 19.

**Primary Dependencies**: the existing stack (zod 4 `looseObject`, Kysely, `idb`, HLC LWW `src/domain/fitness/merge-lww.ts`, `UndoDeleteProvider.showUndo`, the 016 UI kit). **No new dependency**: the chart is hand-built SVG, the sound uses Web Audio, the wake lock uses `navigator.wakeLock`.

**Storage**:
- Postgres: one additive migration **`0025_fitness_targets_settings.ts`** (number follows merge order): 3 columns on `fitness_user_settings`, `NOT NULL DEFAULT`. `template_exercises` and `logged_exercises` stay jsonb with no migration. Regenerate `db-types.ts`.
- IndexedDB: **no version bump** (version 10 stays; 017 may move it to 11 independently).
- `localStorage`: rest timer state and two device preferences ([data-model](data-model.md#device-local-preferences-not-synced-localstorage)).
- Catalog: `exercises.catalog.json` **version 2** (optional `load`, `measure`, `harderVariantId`), copied to `public/fitness/`, validated by `validate-catalog.mjs`.

**Testing**:
- Vitest unit tests: target schema and cross-field rules; the legacy performed rule; placeholders; last performance; success evaluation and every progression rule (decision table, SC-004); estimated max, records and series; week days; workout summary; serial writer ordering; settings stamping; catalog derivation; the rest-timer clock math; the tone test extended to `fitness.*`.
- Vitest integration: sync round trip of the new fields, unknown-key preservation, pre-019 rows, settings stamps, pull cursor with `hasMore`, isolation, invalid targets 422.
- Playwright e2e on a **390 × 844** phone viewport (plus one desktop smoke): delete everywhere with undo; targets; one-tap logging with « Précédent »; the poison-value regression; suggestions applied and dismissed; progression page; rest timer with a fake clock; planning and week strip; offline runs.
- axe on 6 screens in both themes.

**Target Platform**: mobile-first PWA (installed on iPhone, iOS 18.4 or later, for the wake lock); desktop usable.

**Performance Goals**: SC-005 (progression page < 1 s at 4× CPU throttle with 100 séances; derivations < 100 ms over 1 000 workouts); 0 lost edits (SC-003).

**Constraints**: offline-first; French with « tu »; no red except errors; one primary action per screen; no component or chart library; no notifications; kg only; the existing UI-kit APIs stay untouched.

**Scale/Scope**: one user, a few hundred workouts, about 20 séances; 7 user stories (P1: US1–US4; P2: US5–US6; P3: US7).

## Constitution Check

*GATE: Pass before Phase 0. Re-checked after design: still passing (details in [research.md R19](research.md#r19--constitution-check)).*

| Principle | Status | Notes |
|---|---|---|
| I. Offline-first | Pass | All writes are local; the timer and wake lock are local; no server push |
| II. Capture speed | Pass | One tap per set; targets optional; « Séance libre » kept |
| III. Typed lists | Pass | Fitness-specific fields (targets, load types) |
| IV. Simplicity | Pass | jsonb extensions, derived records, deterministic rules, no new dependency |
| V. Privacy | Pass | Same per-user tables and isolation tests |
| VI. Portable backend | Pass | One additive Kysely migration |
| VII. Hexagonal | Pass | Domain rules, application use cases with ports, UI renders |

## Project Structure

### Documentation (this feature)

```text
specs/019-seances-progression/
├── spec.md
├── plan.md                      # this file
├── research.md                  # audit (Current state) + R1–R20
├── data-model.md
├── contracts/
│   ├── fitness-sync-api.md      # wire + sync changes, release order
│   ├── progression-rules.md     # decision table, records, series
│   └── ui-routes.md             # routes, screens, i18n, test ids
└── tasks.md
```

### Source code (touch map)

```text
src/domain/fitness/
  session-template.ts        # looseObject rows, key, targets, ExerciseTarget mapping, validation
  workout-log.ts             # looseObject exercise/set, done/warmup, target snapshot, workSets(), settings v2 wire
  catalog.ts                 # v2 fields, loadTypeOf, measureOf, defaultStepKg, harderVariantOf
  set-input-layout.ts        # layouts by load type × measure (replaces modality/equipment guess)
  last-performance.ts        # new
  set-placeholders.ts        # new
  progression-rules.ts       # new — suggestions + plateau (contract)
  progression.ts             # e1RM, records v2, series + target steps
  adherence.ts               # weekDays()
  workout-summary.ts         # new
src/application/fitness/
  session-template.ts        # targets, reorder, duplicate, key backfill, delete cascade + restore
  schedule.ts                # restorePlanned
  workout.ts                 # start with snapshot (no target→reps), set ops, exercise ops, delete/restore,
                             # edit finished (title, date), redo, saveAsTemplate, applySuggestion/dismiss
  settings.ts                # new — stamped settings use case
  serial-writer.ts           # new — per-key serialized writes
  rest-timer.ts              # new — pure clock math over an injected store
src/application/server/pull-cursor.ts           # moved from memories-growth service, shared
src/application/server/fitness-sync-service.ts  # pullCursor + hasMore; loose nested validation
src/application/sync/fitness-sync-engine.ts     # loop while hasMore (≤ 5)
src/adapters/postgres/fitness-settings-repository.ts + db-types.ts
src/adapters/http/fitness-remote-store.ts       # hasMore
src/adapters/browser/rest-timer-store.ts        # localStorage, try/catch
src/adapters/browser/wake-lock.ts  src/adapters/browser/rest-sound.ts
src/composition/client-fitness-sync.ts          # new mutation names in MUTATION_METHODS
src/composition/client.ts                       # expose settings use case (additive)
src/app/(app)/fitness/page.tsx  sessions/page.tsx  sessions/[id]/page.tsx (new)
src/app/(app)/fitness/workout/[id]/page.tsx  history/page.tsx  exercises/page.tsx (new)
src/app/(app)/fitness/exercises/[exerciseId]/progression/page.tsx  settings/page.tsx
src/components/fitness/
  fitness-home.tsx  week-strip.tsx  session-list.tsx (new)  session-page.tsx (new)
  target-sheet.tsx (new)  workout-log-editor.tsx (rewrite)  set-row.tsx (new)  rest-bar.tsx (new)
  finish-summary.tsx (new)  suggestion-card.tsx (new)  progression-chart.tsx (new)
  busy-sheet.tsx (new)  exercise-picker.tsx (reads IDB catalog)
src/components/today/in-progress-section.tsx  src/application/today/in-progress.ts   # workout tile
src/components/nav-config.ts                    # ROUTE_ENTRY_POINTS (+2 routes)
specs/008-fitness-training/exercises.catalog.json + validate-catalog.mjs; public/fitness/*.json
db/migrations/0025_fitness_targets_settings.ts (+ index.ts)
src/i18n/fr.json                                 # fitness.* additions (additive)
tests/unit/fitness/*.test.ts  tests/unit/memories-growth/tone.test.ts (scope + fitness.*)
tests/integration/fitness-sync.test.ts  fitness-sync-compat.test.ts (new)  fitness-isolation.test.ts
tests/e2e/fitness-*.spec.ts  fitness-helpers.ts
```

**Structure Decision**: Stay on the 008 fitness channel and its tables. New behaviour lives in pure domain modules (rules, placeholders, records) and in application use cases. The UI is rebuilt screen by screen on the 016 kit. No shared UI-kit API changes: undo uses `showUndo`, and swipe uses the existing row gesture.

## Phased implementation (ship order)

| Batch | Stories | Outcome | Deploy gate |
|---|---|---|---|
| **0 — Quick fixes** (optional, before 019) | — | The audit's plain bugs (report list): poison value, blank-title duplicates, settings stamps, pull cursor, red refusal, 16 px inputs | each a separate `fix(fitness)` commit |
| **1 — Tolerant readers** | — | looseObject nested schemas, stripped top-level pull parse, optional settings wire fields, `pullCursor` + `hasMore` | **must be live in production before batch 2 merges** |
| **2 — Foundation** | — | Domain v2 (targets, keys, snapshot, done/warmup, catalog v2), migration 0025, settings use case, serial writer, delete/restore use cases, last performance, placeholders | |
| **3 — Delete & correct** | US1 | Delete everywhere with undo, set and exercise ops, edit finished, no « Abandonner », history labels | |
| **4 — Targets & library** | US2 | Séance list and page, target sheet, autosave, duplicate and reorder | |
| **5 — Logging** | US3 | New workout screen, one-tap ✓, « Précédent », steps, warm-ups, resume card, busy sheet | |
| **— P1 checkpoint (part 1) —** | | The owner can delete, set 3 × 15 and weights, and log reliably; full CI green | |
| **6 — Progress nudges** | US4 | Progression engine, finish summary, chips, apply and dismiss, set-target from free logs | |
| **— P1 checkpoint —** | | Locked owner needs all met | |
| **7 — Curve & records** | US5 | Progression page with chart, records, Exercices list | |
| **8 — Rest timer** | US6 | Rest bar, settings, wake lock, sound, vibration | |
| **9 — Planning & Aujourd'hui** | US7 | Planifier, Prévu, week strip, Today tile | |
| **10 — Polish** | — | axe, tone test, docs (008 « Amended by 019 »), status | |

**Parallelism for agents**: the domain rules (`progression-rules.ts`, `progression.ts`, `last-performance.ts`, `set-placeholders.ts`) are pure and can be built in parallel with the batch 3 and 4 UI. US5 and US6 are independent once batch 5 lands. US7 depends only on batch 2.

## Decisions

### Locked (owner, 2026-12-10)

| ID | Topic | Decision |
|---|---|---|
| OD-019-1 | Delete | Deleting a séance (template, workout, planned) must work, with undo |
| OD-019-2 | Targets | Sets × reps per exercise (« 3 × 15 ») |
| OD-019-3 | Weights | The weights used are logged per set and kept as a target |
| OD-019-4 | Progression | A curve and/or alerts that push to add reps or weight |
| OD-019-5 | Naming | No app, brand or product named in the repository |

### Implementation defaults (from [research.md](research.md); change here before batch 2)

| ID | Topic | Default |
|---|---|---|
| OD-019-6 | Storage | jsonb row extensions + target snapshot; 3 settings columns (R1, data-model) |
| OD-019-7 | Logging | Placeholders + `done` flag, one tap per set (R2) |
| OD-019-8 | Rules | [progression-rules.md](contracts/progression-rules.md) (R4) — OQ-1 B, OQ-2, OQ-6 |
| OD-019-9 | Steps | Per-equipment defaults, overridable per row (R5) — OQ-3 |
| OD-019-10 | Alerts | In the app only (R4, R9) — OQ-4 |
| OD-019-11 | Units | kg only (R12) — OQ-5 |
| OD-019-12 | Abandon | Replaced by delete with undo (R10) — OQ-7 |
| OD-019-13 | Rest timer | On, 90 s, sound off, keep awake off (R9) — OQ-8 |
| OD-019-14 | Release | Tolerant readers first, separate deploy (R13) |

### Open questions

The open questions are OQ-1 to OQ-8 in the [spec](spec.md#open-questions-recommended-defaults-apply-until-the-owner-answers). None blocks batches 0–2. OQ-1, OQ-2 and OQ-6 must be answered before batch 6, OQ-5 and OQ-7 before batch 3, and OQ-8 before batch 8.

## Complexity Tracking

| Addition | Why needed | Simpler alternative rejected because |
|---|---|---|
| A two-step release (tolerant readers first) | Strict schemas make a cached client stop syncing when it meets new keys | Shipping writers directly leaves offline clients unable to pull until they reload |
| Target snapshot on logged exercises | Success and curves must judge a séance against what was targeted *that day* | Judging against today's target rewrites history once a suggestion is applied |
| Stable `key` on template rows | The same exercise can appear twice in one séance; suggestions must hit the right row after a reorder | Matching by `exerciseId` breaks on duplicates and reorders |
| A serialized write queue per workout | Out-of-order async writes and per-keystroke commits lost edits (A1) | Debounce alone does not order writes; a lock in the repository would block the UI |
| A hand-built SVG chart | The « courbe » is a locked need; chart libraries are forbidden | A list of numbers (today's page) does not show progress |
