# Implementation Plan: Séances & progression

**Branch**: `019-seances-progression` | **Date**: 2026-12-10 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/019-seances-progression/spec.md` and the audit in [research.md § Current state](research.md#current-state-audit-2026-12-10). The owner answered all open questions on 2026-12-10.

**Depends on**: 008 (fitness domain, sync channel, catalog), 001 (LWW, soft delete, undo), 016 (UI kit, Sport hub, Aujourd'hui « En cours », rows with swipe), 015 (celebration toast slot), and the **fitness quick-fix branch** (A1, A2, A3, A4, A6, A16), which merges before 019 starts.

**Amends**: 008: FR-012, FR-020, FR-022, FR-024/024a, FR-025, FR-032, FR-050, contracts `session-library.md`, `workout-log-ui.md`, `ui-routes.md`, `fitness-sync-api.md`, assumption « kg or lb », catalog `version: 1` (details in the [spec](spec.md) header). The out-of-scope « rest timers » stays.

**Task band**: **T1901–T1972** (room up to T1999), see [tasks.md](tasks.md).

## Summary

Make fitness reliable first, then useful. A quick-fix branch lands the worst audit bugs before 019: the poison value, duplicated séances, unstamped settings, history delete, the pull cursor and the recovery fields. 019 keeps their regression tests green and does not redo them.

1. 019 starts with **tolerant readers** in a release of their own, so new fields never break a cached client.
2. It then extends the existing jsonb rows:
   - Template exercises get a stable `key` and **targets**: sets × reps or a range, weight, duration, rest (shown as information), step, and a progression switch.
   - Logged exercises get a **target snapshot**.
   - Sets get **done** and **warm-up** flags.
   - One settings column is added (suggestions on/off).
3. **Delete with undo** works everywhere.
4. The séance library becomes a list plus one page per séance, saved on each change.
5. Logging becomes **one tap per set**, with « Précédent », placeholders and a serialized write queue.
6. A pure **progression engine** proposes double progression, fixed increments, a bodyweight path and a plateau deload. Nothing applies until the owner taps.
7. A hand-built SVG **curve** with a target line and **records** comes next.
8. Last, **planning** and the **Aujourd'hui** tile, built over the existing use cases.

There is **no rest timer** (owner, OQ-8).

## Technical Context

**Language/Version**: TypeScript 5.9, Node ≥ 22, Next.js 16 App Router, React 19.

**Primary Dependencies**: the existing stack (zod 4 `looseObject`, Kysely, `idb`, HLC LWW `src/domain/fitness/merge-lww.ts`, `UndoDeleteProvider.showUndo`, the 016 UI kit). **No new dependency**: the chart is hand-built SVG.

**Storage**:
- Postgres: one additive migration **`0028_fitness_progression_settings.ts`**. Spec 018 takes `0025_item_wishlist`, and the number is fixed at merge time if the order changes. It adds 1 column on `fitness_user_settings`, `NOT NULL DEFAULT true`. `template_exercises` and `logged_exercises` stay jsonb with no migration. Regenerate `db-types.ts`.
- IndexedDB: **no version bump** (version 10 stays; 017 may move it to 11 independently). Nothing in `localStorage`.
- Catalog: `exercises.catalog.json` **version 2** (optional `load`, `measure`, `harderVariantId`), copied to `public/fitness/`, validated by `validate-catalog.mjs`.

**Testing**:
- Vitest unit: the target schema and its cross-field rules; the legacy performed rule; placeholders; last performance; success evaluation and every progression rule (decision table, SC-004); estimated max, records and series; week days; the workout summary; serial writer ordering; the new settings field stamped; catalog derivation; the tone test extended to `fitness.*`.
- Vitest integration: sync round trip of the new fields, unknown-key preservation, pre-019 rows, the new settings stamp, isolation, invalid targets returning 422.
- Playwright e2e on a **390 × 844** phone viewport, plus one desktop smoke: delete everywhere with undo; targets; one-tap logging with « Précédent »; suggestions applied and dismissed; the progression page; planning and the week strip; offline runs.
- axe on 6 screens in both themes.
- The quick-fix regression tests (A1, A2, A3, A4, A6, A16) stay green throughout. Each one is a verification task.

**Target Platform**: mobile-first PWA (installed on iPhone); desktop usable.

**Performance Goals**: SC-005 (progression page < 1 s at 4× CPU throttle with 100 séances; derivations < 100 ms over 1 000 workouts); 0 lost edits (SC-003).

**Constraints**: offline-first; French with « tu »; no red except errors; one primary action per screen; no component or chart library; no notifications; kg only; no rest timer; existing UI-kit APIs untouched.

**Scale/Scope**: one user, a few hundred workouts, about 20 séances; 6 user stories (P1: US1–US4; P2: US5; P3: US6).

## Constitution Check

*GATE: Pass before Phase 0. Re-checked after design: still passing (details in [research.md R19](research.md#r19--constitution-check)).*

| Principle | Status | Notes |
|---|---|---|
| I. Offline-first | Pass | All writes are local; no server push |
| II. Capture speed | Pass | One tap per set; targets optional; « Séance libre » kept |
| III. Typed lists | Pass | Fitness-specific fields (targets, load types) |
| IV. Simplicity | Pass | jsonb extensions, derived records, deterministic rules, no new dependency, no timer |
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
  target-summary.ts          # new — « 3 × 8–12 · 60 kg · repos 2 min »
  progression-rules.ts       # new — suggestions + plateau (contract)
  progression.ts             # e1RM, records v2, series + target steps
  adherence.ts               # weekDays()
  workout-summary.ts         # new
src/application/fitness/
  session-template.ts        # targets, reorder, duplicate, key backfill, delete cascade + restore
  schedule.ts                # restorePlanned
  workout.ts                 # start with snapshot (no target→reps), set ops, exercise ops, delete/restore
                             # for every status, edit finished (title, date), redo, saveAsTemplate
  progression.ts             # new — applySuggestion / dismissSuggestion / setTargetFromWorkout
  serial-writer.ts           # new — per-key serialized writes
  <settings write>           # from the A3 quick fix — extended with progression_suggestions_enabled
src/application/server/fitness-sync-service.ts  # loose nested validation (pull cursor: landed in the A6 quick fix)
src/adapters/postgres/fitness-settings-repository.ts + db-types.ts
src/composition/client-fitness-sync.ts          # new mutation names in MUTATION_METHODS
src/composition/client.ts                       # additive exposure of new use cases
src/app/(app)/fitness/page.tsx  sessions/page.tsx  sessions/[id]/page.tsx (new)
src/app/(app)/fitness/workout/[id]/page.tsx  history/page.tsx  exercises/page.tsx (new)
src/app/(app)/fitness/exercises/[exerciseId]/progression/page.tsx  settings/page.tsx
src/components/fitness/
  fitness-home.tsx  week-strip.tsx  session-list.tsx (new)  session-page.tsx (new)
  target-sheet.tsx (new)  workout-log-editor.tsx (rewrite)  set-row.tsx (new)
  finish-summary.tsx (new)  suggestion-card.tsx (new)  progression-chart.tsx (new)
  busy-sheet.tsx (new)  exercise-picker.tsx (reads IDB catalog)
src/components/today/in-progress-section.tsx  src/application/today/in-progress.ts   # workout tile
src/components/nav-config.ts                    # ROUTE_ENTRY_POINTS (+2 routes)
specs/008-fitness-training/exercises.catalog.json + validate-catalog.mjs; public/fitness/*.json
db/migrations/0028_fitness_progression_settings.ts (+ index.ts)
src/i18n/fr.json                                 # fitness.* additions (additive)
tests/unit/fitness/*.test.ts  tests/unit/memories-growth/tone.test.ts (scope + fitness.*)
tests/integration/fitness-sync.test.ts  fitness-sync-compat.test.ts (new)  fitness-isolation.test.ts
tests/e2e/fitness-*.spec.ts  fitness-helpers.ts
```

**Structure Decision**: Stay on the 008 fitness channel and its tables. New behaviour lives in pure domain modules (rules, placeholders, records) and in application use cases. The UI is rebuilt screen by screen on the 016 kit. No shared UI-kit API changes: undo uses `showUndo`, and swipe uses the existing row gesture. Where the quick-fix branch already changed a file (settings write, history delete, pull cursor, recovery, editor validation), 019 builds on its version instead of replacing it.

## Phased implementation (ship order)

| Batch | Stories | Outcome | Deploy gate |
|---|---|---|---|
| **0 — Quick fixes** (landed before 019) | — | A1, A2, A3, A4, A6, A16 fixed on the quick-fix branch | merged before 019 starts; 019 only verifies their regression tests (tasks Phase 2) |
| **1 — Tolerant readers** | — | looseObject nested schemas, stripped top-level pull parse, optional settings wire field | **must be live in production before batch 2 merges** |
| **2 — Foundation** | — | Domain v2 (targets, keys, snapshot, done/warmup, catalog v2), migration 0028, settings field, serial writer, delete/restore use cases, last performance, placeholders | |
| **3 — Delete & correct** | US1 | Delete everywhere with undo, set and exercise ops, edit finished, no « Abandonner », history labels | |
| **4 — Targets & library** | US2 | Séance list and page, target sheet, autosave, duplicate and reorder, rest as information | |
| **5 — Logging** | US3 | New workout screen, one-tap ✓, « Précédent », steps, warm-ups, resume card, busy sheet | |
| **— P1 checkpoint (part 1) —** | | The owner can delete, set 3 × 15 and weights, and log reliably; full CI green | |
| **6 — Progress nudges** | US4 | Progression engine, finish summary, chips, apply and dismiss, set-target from free logs | |
| **— P1 checkpoint —** | | Every locked owner need met | |
| **7 — Curve & records** | US5 | Progression page with chart, records, Exercices list | |
| **8 — Planning & Aujourd'hui** | US6 | Planifier, Prévu, week strip, Today tile | |
| **9 — Polish** | — | axe, tone test, docs (008 « Amended by 019 »), status | |

**Parallelism for agents**: the domain rules (`progression-rules.ts`, `progression.ts`, `last-performance.ts`, `set-placeholders.ts`) are pure and can be built in parallel with the batch 3 and 4 UI. US5 is independent once batch 5 lands. US6 depends only on batch 2 and the séance page.

## Decisions

### Locked (owner, 2026-12-10)

| ID | Topic | Decision |
|---|---|---|
| OD-019-1 | Delete | Deleting a séance (template, workout, planned) must work, with undo |
| OD-019-2 | Targets | Sets × reps per exercise (« 3 × 15 ») |
| OD-019-3 | Weights | The weights used are logged per set and kept as a target |
| OD-019-4 | Progression | A curve and alerts that push to add reps or weight |
| OD-019-5 | Naming | No app, brand or product named in the repository |
| OD-019-6 | Progression rule (OQ-1) | Rule-based suggestions applied only on a tap: double progression for ranges, fixed increments for fixed targets, deload proposal after a stall ([progression-rules.md](contracts/progression-rules.md)) |
| OD-019-7 | When to suggest (OQ-2) | Range: every work set at the top in the last séance. Fixed: reached 2 séances in a row |
| OD-019-8 | Weight steps (OQ-3) | Per equipment (2.5 / 2 / 4 / 5 / 2.5 kg added weight), overridable per exercise |
| OD-019-9 | Alerts (OQ-4) | In the app only, no notifications |
| OD-019-10 | Units (OQ-5) | kg only; lb option hidden, column kept |
| OD-019-11 | Bodyweight (OQ-6) | +1 rep below 10, +2 from 10, cap at 25, then a harder variant or 2.5 kg added weight; assisted machines lower the assistance |
| OD-019-12 | Abandon (OQ-7) | « Abandonner » becomes « Supprimer la séance » with undo |
| OD-019-13 | Rest timer (OQ-8) | **No rest timer.** Target rest per exercise shown as information only. Timer moved to « Later » (research R9) |

### Implementation defaults (from [research.md](research.md); change here before batch 2)

| ID | Topic | Default |
|---|---|---|
| OD-019-14 | Storage | jsonb row extensions + target snapshot; 1 settings column (R1, data-model) |
| OD-019-15 | Logging | Placeholders + `done` flag, one tap per set (R2) |
| OD-019-16 | Release | Tolerant readers first, separate deploy (R13) |
| OD-019-17 | Migration | `0028_fitness_progression_settings` (018 takes 0025, 020 takes 0026, 021 takes 0027); renumbered at merge time if the order changes (R20) |
| OD-019-18 | Quick fixes | A1, A2, A3, A4, A6, A16 land before 019 on their own branch; 019 builds on them and keeps their regression tests |

### Open questions

None. All eight were answered by the owner on 2026-12-10 ([spec Clarifications](spec.md#session-2026-12-10-owners-answers-to-the-open-questions-locked)).

## Complexity Tracking

| Addition | Why needed | Simpler alternative rejected because |
|---|---|---|
| A two-step release (tolerant readers first) | Strict schemas make a cached client stop syncing when it meets new keys | Shipping writers directly leaves offline clients unable to pull until they reload |
| Target snapshot on logged exercises | Success and curves must judge a séance against what was targeted *that day* | Judging against today's target rewrites history once a suggestion is applied |
| Stable `key` on template rows | The same exercise can appear twice in one séance; suggestions must hit the right row after a reorder | Matching by `exerciseId` breaks on duplicates and reorders |
| A serialized write queue per workout | Out-of-order async writes can let a late write overwrite newer typing | Debounce alone does not order writes; a lock in the repository would block the UI |
| A hand-built SVG chart | The « courbe » is a locked need; chart libraries are forbidden | A list of numbers (today's page) does not show progress |
