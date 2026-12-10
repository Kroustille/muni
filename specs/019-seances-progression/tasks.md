# Tasks: Séances & progression (019)

**Input**: `/specs/019-seances-progression/`

**Prerequisites**: 008 fitness on `main` (séance templates, workout logs, fitness sync channel, catalog), 016 UI kit, Sport hub and Aujourd'hui « En cours ». Design docs: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/).

**Task IDs**: **T1901–T1972** (feature 019 band, room up to T1999). `[P]` means parallelizable (different files, no dependency). `[USn]` names the user story. **Tests come first and must fail before the task they cover.**

**E2E rules**: phone viewport **390 × 844** with touch for every 019 spec (one desktop smoke in T1972). Wait for the local write signal before navigating. Never change routes while offline (the service worker does not cache route data). Seed history through the fitness sync push API (`tests/e2e/fitness-helpers.ts`, new `seedFitnessWorkouts()`), not through slow UI loops. Use Playwright's clock for timer tests. Run specs with `scripts/dev/e2e.sh <port> <spec…>`.

**Release gate**: Phase 2a (tolerant readers) is merged and **live in production** before any Phase 2b task merges (research R13). Production deploys automatically after green CI on `main`, so 2a and 2b must be separate merges.

---

## Phase 1: Setup

- [ ] T1901 [P] Add the `fitness.*` i18n keys listed in [contracts/ui-routes.md § i18n](contracts/ui-routes.md#i18n-keys-new-or-changed-fitness-tone-tested) to `src/i18n/fr.json` (additive, « tu », tPlural pairs, French decimals left to `src/i18n/format.ts`)
- [ ] T1902 [P] Fixture builders `tests/unit/fitness/fixtures.ts`: templates with and without targets (legacy `defaultSetCount` / `targetReps` only), template rows with keys, logs with `done` / `warmup` / legacy sets, target snapshots, histories for each progression rule, catalog v2 entries (external, bodyweight, assisted, timed, cardio)
- [ ] T1903 [P] Extend `tests/unit/memories-growth/tone.test.ts` to the `fitness.` keys and add « dois », « manqué », « pas assez », « honte » to the deny list for those keys (it must pass on the current copy and fail on a seeded bad string)

---

## Phase 2a: Tolerant readers — release step 1 (blocks Phase 2b)

**Purpose**: FR-081, FR-083. Ships **no new data**. It is deployed on its own.

- [ ] T1904 [P] Unit tests `tests/unit/fitness/tolerant-schemas.test.ts`: unknown keys in template rows, logged exercises and sets survive wire → domain → wire; unknown top-level keys are stripped on the pull parse; a settings wire with and without `default_rest_seconds` / `progression_suggestions_enabled` / `rest_timer_enabled` parses; server push validation still rejects an unknown **top-level** key; known nested keys keep their type checks
- [ ] T1905 Make `templateExerciseSchema`, `loggedExerciseSchema` and `setRowSchema` `z.looseObject`; add pull-path parsers that strip unknown top-level keys in `src/domain/fitness/session-template.ts`, `workout-log.ts`, `scheduled-session.ts`; declare the three settings wire fields optional and ignored (no column yet) (depends on T1904)
- [ ] T1906 [P] Unit tests `tests/unit/sync/pull-cursor.test.ts` (shared rule: a full page caps the cursor, `hasMore`) and extend `tests/unit/sync/fitness-sync-engine.test.ts`: the engine pulls again while `hasMore` is true, at most 5 pages per run, and saves the cursor after each page
- [ ] T1907 Move `pullCursor` to `src/application/server/pull-cursor.ts` (memories-growth imports it); the fitness pull in `src/application/server/fitness-sync-service.ts` returns `cursor` + `hasMore`; update `src/adapters/http/fitness-remote-store.ts`, `src/application/ports/fitness-remote-store.ts`, `src/application/sync/fitness-sync-engine.ts` (depends on T1906)
- [ ] T1908 Integration tests `tests/integration/fitness-sync-compat.test.ts` per [contracts/fitness-sync-api.md § Tests](contracts/fitness-sync-api.md#tests-integration-testsintegrationfitness-synctestts-and-new-fitness-sync-compattestts) items 2, 3, 5: unknown nested key preserved across push, pull and rewrite; 008-shaped rows (including `abandoned`) accepted; 150 logs plus 1 later template pulled completely in two pages (depends on T1905, T1907)
- [ ] T1909 Release step 1: `scripts/integrate-branch.sh --checks-only` green, merge, and confirm the deploy is live before starting T1913 (note the commit in this file)

**Checkpoint**: production reads and preserves fields it does not know, and the fitness pull no longer skips rows.

---

## Phase 2b: Foundation (blocks all user stories)

- [ ] T1910 [P] Unit tests `tests/unit/fitness/template-targets.test.ts`: `ExerciseTarget` mapping (`defaultSetCount → sets`, `targetReps → reps`, `targetRepsMax`, `targetLoadKg`, `targetDurationSeconds`, `restSeconds`, `loadStepKg`, `progression`), bounds, the range cross-field rule, missing `key` backfilled on edit, wire round trip, LWW of `template_exercises`
- [ ] T1911 [P] Unit tests `tests/unit/fitness/workout-log-v2.test.ts`: `done` / `warmup`, the legacy performed rule, `workSets()`, target snapshot bounds, day note ≤ 500, `templateExerciseKey`
- [ ] T1912 [P] Unit tests `tests/unit/fitness/catalog-v2.test.ts`: `loadTypeOf`, `measureOf`, `defaultStepKg`, `harderVariantOf` derivation and explicit overrides (`tractions-assistees`, `planche`, `planche-laterale`); `validate-catalog.mjs` rejects an unknown `load`, a missing variant id and a variant cycle
- [ ] T1913 Implement the domain v2 types and helpers in `src/domain/fitness/session-template.ts`, `workout-log.ts`, `catalog.ts` (depends on T1909–T1912)
- [ ] T1914 Catalog v2: `specs/008-fitness-training/exercises.catalog.json` (`version: 2`, overrides and variant chains from [data-model § Catalog v2](data-model.md#catalog-v2-specs008-fitness-trainingexercisescatalogjson-read-only-bundled)), `validate-catalog.mjs`, `public/fitness/*.json`; `src/components/fitness/exercise-picker.tsx` reads the IndexedDB catalog store through a use case instead of `fetch` (A15); a unit test proves the re-seed on the version bump (depends on T1913)
- [ ] T1915 Migration `db/migrations/0025_fitness_targets_settings.ts` (number follows merge order) + `index.ts`; regenerate `src/adapters/postgres/db-types.ts`; map the three columns in `src/adapters/postgres/fitness-settings-repository.ts` and the settings domain wire; integration test of the settings round trip and of contract test 4 (stamps) in `tests/integration/fitness-sync.test.ts` (depends on T1913)
- [ ] T1916 [P] Unit tests `tests/unit/fitness/settings-use-case.test.ts`: each change stamps only the changed fields; regression kg → lb → kg and `true → false` survive a merge with an older server row; defaults when no row exists
- [ ] T1917 Implement `src/application/fitness/settings.ts` and expose it from `src/composition/client.ts` (additive) in place of the raw `upsertFitnessUserSettings` (depends on T1915, T1916)
- [ ] T1918 [P] Unit tests `tests/unit/fitness/serial-writer.test.ts`: writes for one key run in order; a write resolving late never overwrites a newer local state; coalescing per field key; errors reach an `onError` callback and never become unhandled rejections
- [ ] T1919 Implement `src/application/fitness/serial-writer.ts` (depends on T1918)
- [ ] T1920 [P] Unit tests `tests/unit/fitness/last-performance.test.ts` and `set-placeholders.test.ts`: same-séance row first, then any workout; matching by set index among work sets; warm-ups and deleted, in-progress or abandoned workouts excluded; the range rule (last reps inside the range at the same weight, otherwise the minimum); the target snapshot takes priority; legacy sets
- [ ] T1921 Implement `src/domain/fitness/last-performance.ts` and `set-placeholders.ts` (depends on T1920)
- [ ] T1922 [P] Unit tests `tests/unit/fitness/set-input-layout.test.ts` (rewrite): columns for external, bodyweight (« Lest » folded away), assisted, time, cardio and mobility; an unknown entry falls back to reps + charge
- [ ] T1923 Implement `src/domain/fitness/set-input-layout.ts` v2 (depends on T1922, T1913)
- [ ] T1924 [P] Unit tests `tests/unit/fitness/workout-use-cases-v2.test.ts`: start from a template creates `sets` rows, the snapshot and `templateExerciseKey`, and **never writes the target into `reps`** (A11); `setSetField` rejects out-of-range values without changing state; `toggleDone` copies placeholders; `addSet`; `deleteSet` / restore; `setWarmup`; `removeExercise` / restore; `moveExercise`; `deleteWorkout` / `restoreWorkout` for every status; `editFinished` (title, `calendarDate`, stamped); `redoWorkout` (new log, no performed values); `saveWorkoutAsTemplate` (targets from work sets)
- [ ] T1925 Implement the workout use cases v2 in `src/application/fitness/workout.ts`; add the new mutation names to `MUTATION_METHODS` in `src/composition/client-fitness-sync.ts` (depends on T1924, T1913, T1921)
- [ ] T1926 [P] Unit tests `tests/unit/fitness/session-template-use-cases-v2.test.ts`: `setExerciseTarget` (validation, stamps), `moveExercise`, `removeExercise`, `duplicateTemplate` (« (copie) », new keys), `moveTemplate`, `deleteTemplate` cascading to planned séances dated today or later and `restoreTemplate` restoring both; `restorePlanned` in `schedule.ts`
- [ ] T1927 Implement the template and schedule use cases v2 in `src/application/fitness/session-template.ts` and `schedule.ts` (depends on T1926)

**Checkpoint**: domain and use cases are complete and tested, migration 0025 applies, and the sync integration tests are green.

---

## Phase 3: User Story 1 — Delete and correct anywhere (P1) 🎯 MVP

**Goal**: FR-001 to FR-007, FR-065 (labels). **Independent test**: spec US1.

- [ ] T1928 [P] [US1] Unit tests `tests/unit/fitness/workout-summary.test.ts`: exercise count, work-set count, duration from `startedAt` / `completedAt`, status label key, plurals through keys
- [ ] T1929 [P] [US1] E2E `tests/e2e/fitness-delete.spec.ts`: delete a séance from the list (swipe and menu) with undo; delete from the séance page; delete a workout from the history with undo; **Supprimer la séance** on an in-progress workout, then **Commencer** works; remove a planned séance seeded through the API with undo; delete a set with undo and check the renumbering; remove and move an exercise; **Modifier** a finished workout (weight and date) and check the history; one offline run; a second context sees the result (SC-001)
- [ ] T1930 [US1] Implement `src/domain/fitness/workout-summary.ts` (depends on T1928)
- [ ] T1931 [US1] `/fitness/sessions` list `src/components/fitness/session-list.tsx`: rows with summary and « il y a 3 jours », swipe-left delete with `showUndo`, « ⋯ » (Supprimer); minimal `/fitness/sessions/[id]` shell (title, exercise names, « ⋯ › Supprimer ») completed in US2; remove the batch editor route behaviour (depends on T1927)
- [ ] T1932 [US1] History `src/app/(app)/fitness/history/page.tsx`: summary, status chips « En cours » and « Abandonnée », swipe-left delete with undo, « ⋯ » (Refaire, Enregistrer comme séance, Supprimer) replacing « Dupliquer comme modèle » (depends on T1925, T1930)
- [ ] T1933 [US1] Workout header and modes in `src/components/fitness/workout-log-editor.tsx` / `src/app/(app)/fitness/workout/[id]/page.tsx`: back link, elapsed time, « ⋯ » (Renommer, Supprimer la séance); finished = read-only with **Modifier** → edit mode (sets, title, date) with **OK** / **Annuler**; « Abandonner » removed (depends on T1925)
- [ ] T1934 [US1] Set and exercise actions: new `src/components/fitness/set-row.tsx` with swipe or « ⋯ » **Supprimer la série** (undo); exercise « ⋯ » **Retirer l'exercice** (undo), **Monter**, **Descendre** (depends on T1933)
- [ ] T1935 [US1] Planned séances on the home (minimal « Prévu » list) with **Retirer du planning** and undo; full section in US7 (depends on T1927)

---

## Phase 4: User Story 2 — Targets per exercise (P1)

**Goal**: FR-010 to FR-017. **Independent test**: spec US2.

- [ ] T1936 [P] [US2] Unit tests `tests/unit/fitness/target-summary.test.ts`: « 3 × 15 », « 3 × 8–12 · 60 kg », « 62,5 kg », « 3 × 45 s », « 1 min 30 », « lest 5 kg », « assistance 20 kg », « repos 2 min », with no target
- [ ] T1937 [P] [US2] E2E `tests/e2e/fitness-targets.spec.ts`: create « Haut du corps » with 3 × 15 pompes, 3 × 8–12 at 60 kg développé couché and 3 × 45 s planche, with 2 min rest; reload; list summaries; start → set-row counts and target chips; the invalid range hint keeps the last value; leaving mid-edit loses nothing; **Dupliquer**; reorder; one offline run
- [ ] T1938 [US2] Implement `src/domain/fitness/target-summary.ts` (depends on T1936)
- [ ] T1939 [US2] Séance page `src/components/fitness/session-page.tsx` + `src/app/(app)/fitness/sessions/[id]/page.tsx`: title autosave (400 ms, blank hint), exercise rows with summaries, « ⋯ » (Monter, Descendre, Voir la progression, Retirer), **Ajouter un exercice**, **Commencer** / **Reprendre** primary (depends on T1931, T1938)
- [ ] T1940 [US2] Target sheet `src/components/fitness/target-sheet.tsx` by load type × measure: steppers, « Fixe · Fourchette » SegmentedTabs, kg with − / + by step, rest chips, note, progression switch, « Avancé » step; inline validation (depends on T1939, T1923)
- [ ] T1941 [US2] « Nouvelle séance » sheet, **Dupliquer** and **Monter / Descendre** on list rows; delete `session-library-editor.tsx`; update `tests/e2e/fitness-helpers.ts` and the existing fitness e2e specs (`fitness-sessions`, `fitness-program`, `fitness-today`, `fitness-logging`, `fitness-duplicate`, `fitness-companion`, `fitness-progression`) to the new flows (depends on T1939)

---

## Phase 5: User Story 3 — Log a set in one tap (P1)

**Goal**: FR-020 to FR-029, FR-060 (resume), FR-062. **Independent test**: spec US3.

- [ ] T1942 [P] [US3] E2E `tests/e2e/fitness-logging-v2.spec.ts`: second run shows « Précédent » and placeholders; ✓ saves the placeholder values; − / + by 2.5 kg; typing « 62,5 » stores 62.5; **poison regression** with 30 values including 5 out of range at 10 characters per second, then a reload: all valid values persist and hints show (SC-003); « É » warm-up excluded from the PR badge; **+ Série** copies; every set input computes ≥ 16 px; resume card on the home and the busy sheet (no red); a 4 × 3 séance as planned in ≤ 14 taps (SC-002); a whole séance offline, then a second context
- [ ] T1943 [US3] Rewrite `src/components/fitness/workout-log-editor.tsx` with `set-row.tsx`: layouts (T1923), placeholders (T1921), ✓ toggle with `aria-pressed`, per-field validation with inline hints, « , » / « . » parsing, `inputmode`, 16 px, − / + by step, **+ Série**, **Échauffement**, RPE behind « Plus », séance note and day note (depends on T1934, T1921, T1923)
- [ ] T1944 [US3] Workout page wiring: one `serial-writer` per workout, local state as the source of truth, debounced commits (300 ms, immediate on ✓ or blur), a quiet inline error line, PR badge on work sets (depends on T1919, T1943)
- [ ] T1945 [US3] Sport home `src/components/fitness/fitness-home.tsx`: resume card, « Tes séances » rows with quiet **Commencer** (replacing the `<select>`), « Séance libre », « Récent » with summaries; `src/components/fitness/busy-sheet.tsx` (**Reprendre** / **Supprimer et commencer**) for any start while in progress (depends on T1930, T1931)

**P1 checkpoint (part 1)**: the owner can delete, set 3 × 15 and weights, and log without losing anything; full CI green.

---

## Phase 6: User Story 4 — Gentle nudges to progress (P1)

**Goal**: FR-030 to FR-035, FR-070 (suggestions switch). **Independent test**: spec US4.

- [ ] T1946 [P] [US4] Unit tests `tests/unit/fitness/progression-rules.test.ts`: the full [test matrix](contracts/progression-rules.md#test-matrix-minimum-sc-004) (≥ 30 cases, SC-004)
- [ ] T1947 [US4] Implement `src/domain/fitness/progression-rules.ts` (history selection by key with legacy fallback, success evaluation, R0–R5, R3r, R3b, R3c, P1, suggestion keys, dismissal) (depends on T1946)
- [ ] T1948 [P] [US4] Unit tests `tests/unit/fitness/progression-use-cases.test.ts`: `applySuggestion` stamps `template_exercises`, clears the dismissal and updates the in-progress snapshot and empty placeholders; undo restores the previous array; `dismissSuggestion` writes the key; `setTargetFromWorkout`; the per-row and global switches; a deleted template hides suggestions
- [ ] T1949 [US4] Implement `src/application/fitness/progression.ts` (use cases) + composition wiring and `MUTATION_METHODS` (depends on T1947, T1948)
- [ ] T1950 [P] [US4] E2E `tests/e2e/fitness-progression-suggestions.spec.ts`: seed 3 successful workouts through the API; finish a 4th → +2.5 kg with reps reset; **Appliquer** → next start placeholders 62.5 × 8; undo toast; **Plus tard** hidden until the next success; bodyweight 3 × 15 twice → 3 × 17; free workout → « Garder … comme objectif ? »; global switch off → none; no red on the summary
- [ ] T1951 [US4] Finish summary `src/components/fitness/finish-summary.tsx` + `suggestion-card.tsx`: duration and sets, records, « Pour la prochaine fois », recovery as 1–5 chip rows saved per field (A16), **Retour au sport** primary (depends on T1949, T1944)
- [ ] T1952 [US4] Suggestion chips: « Progression possible » on séance page rows and the inline chip on workout exercises with the small apply / later sheet; **Modifier l'objectif** from the exercise « ⋯ » (depends on T1949, T1939, T1943)
- [ ] T1953 [US4] Réglages du sport `src/app/(app)/fitness/settings/page.tsx`: autosave through the settings use case, **Suggestions de progression** switch, adherence kept, kg/lb select removed, « Enregistré » feedback (depends on T1917)

**P1 checkpoint**: every locked owner need is met (delete, sets × reps, weights, progression); full CI green.

---

## Phase 7: User Story 5 — Progression curve and records (P2)

**Goal**: FR-050 to FR-053. **Independent test**: spec US5.

- [ ] T1954 [P] [US5] Unit tests `tests/unit/fitness/progression.test.ts` (extend): estimated max at 1, 12 and 13 reps; records per load type with dates and tie-break; warm-ups, deleted and in-progress workouts excluded; series per metric and target steps from snapshots; benchmark of 1 000 workouts < 100 ms (SC-005)
- [ ] T1955 [US5] Extend `src/domain/fitness/progression.ts` (records v2, series, target steps); the PR badge uses records v2 (depends on T1954)
- [ ] T1956 [P] [US5] E2E `tests/e2e/fitness-progression-page.spec.ts`: seed 12 workouts; reach the page from a workout exercise name in ≤ 2 taps (SC-010); 12 points; target steps; records; bodyweight metric tabs; table alternative present; archived label; 100 séances render in < 1 s at 4× CPU throttle (SC-005)
- [ ] T1957 [US5] `src/components/fitness/progression-chart.tsx` (hand-built SVG, text summary, visually hidden table, reduced motion) + rewrite of the progression page (metric tabs, records, current targets, séances) (depends on T1955)
- [ ] T1958 [US5] `/fitness/exercises` page; links from the workout, the séance page and the history detail; `ROUTE_ENTRY_POINTS` in `src/components/nav-config.ts` (016 route-map test stays green) (depends on T1957)

---

## Phase 8: User Story 6 — Rest timer (P2)

**Goal**: FR-040 to FR-044. **Independent test**: spec US6.

- [ ] T1959 [P] [US6] Unit tests `tests/unit/fitness/rest-timer.test.ts`: start, ±15 s, skip, remaining time from the absolute end with an injected clock, restart on the next set, 0 rest = no timer, persistence through the store port, a store that throws (private mode) falls back to memory
- [ ] T1960 [US6] Implement `src/application/fitness/rest-timer.ts` + `src/adapters/browser/rest-timer-store.ts`, `wake-lock.ts`, `rest-sound.ts` (feature detection, try/catch, released on hide or leave) (depends on T1959)
- [ ] T1961 [P] [US6] E2E `tests/e2e/fitness-rest-timer.spec.ts` with Playwright's clock: ✓ starts 90 s (or the exercise's 120 s); +15 s, −15 s, « Passer »; hidden for 40 s → ±1 s (SC-009); « Repos terminé »; a `navigator.vibrate` stub is called; `aria-live` speaks only at the end; a stubbed wake lock is requested when the setting is on and shows « Non disponible » when absent
- [ ] T1962 [US6] `src/components/fitness/rest-bar.tsx` in the workout (above the bottom nav, never covering ✓); settings controls for default rest, timer switch, sound and keep awake (device-local) (depends on T1960, T1944, T1953)

---

## Phase 9: User Story 7 — Planning, week, Aujourd'hui (P3)

**Goal**: FR-061, FR-063, FR-064, FR-060 (Prévu). **Independent test**: spec US7.

- [ ] T1963 [P] [US7] Unit tests `tests/unit/fitness/week-days.test.ts`: fait / prévu / passé per day including free workouts; deleted rows excluded; Monday start; count for tPlural
- [ ] T1964 [US7] Implement `weekDays()` in `src/domain/fitness/adherence.ts` (depends on T1963)
- [ ] T1965 [P] [US7] E2E `tests/e2e/fitness-planning.spec.ts`: **Planifier** tomorrow and Saturday from the séance page; « Prévu » section; **Passer** today; **Retirer du planning** with undo; week strip states and `aria-label`s; Aujourd'hui tile with **Reprendre** and **Commencer**
- [ ] T1966 [US7] Planifier sheet and « Prochaines dates » on the séance page; full « Prévu » section on the home with **Commencer**, **Passer** and **Retirer** (depends on T1935, T1939)
- [ ] T1967 [US7] Rewrite `src/components/fitness/week-strip.tsx`: i18n, tPlural, weekday initials and dates, state marks, `aria-label`s; no hard-coded French (A7) (depends on T1964)
- [ ] T1968 [US7] Aujourd'hui workout tile: unit test extending `tests/unit/today/in-progress.test.ts`, then `src/application/today/in-progress.ts` + `src/components/today/in-progress-section.tsx` (`today-in-progress-workout`)

---

## Phase 10: Polish & cross-cutting

- [ ] T1969 [P] Accessibility: axe e2e on the Sport home, séance list, séance page, workout, finish summary and progression page in light and dark (0 serious or critical); ≥ 44 px targets and ≥ 16 px inputs asserted (SC-008)
- [ ] T1970 [P] Offline and privacy review: every 019 e2e spec has an offline step; request guard proving the picker and the workout make no network request for the catalog (A15)
- [ ] T1971 [P] Docs and clean-up: « Amended by 019 » lines in the 008 spec header and in `session-library.md`, `workout-log-ui.md`, `ui-routes.md`, `fitness-sync-api.md`; remove dead code and keys (`SessionLibraryEditor`, `fitness.program.*`, `fitness.weekday.*` if unused, `duplicateWorkoutAsTemplate`); set this spec's Status to « Implemented »; tick tasks
- [ ] T1972 Run `scripts/integrate-branch.sh --checks-only --base main`, the full fitness e2e set on the phone viewport plus a desktop smoke, and review the screenshots of every changed screen (`node scripts/dev/shoot.mjs`)

---

## Dependencies & order

- **Phase 2a → deploy → Phase 2b** (hard gate, T1909). Phase 2b blocks all stories.
- US1 (T1931 list shell) → US2 (séance page). US3 needs T1934 (set row) from US1. US4 needs US3 (finish flow) and US2 (targets). US5 needs Phase 2b only for the domain, and US3 for the links. US6 needs US3 (✓). US7 needs Phase 2b and T1939.
- **Parallel**: all `[P]` test tasks; T1946–T1947 (rules) and T1954–T1955 (records) can be built by a domain agent during Phases 3–5; T1959–T1960 (timer core) at any time after Phase 2b; T1963–T1964 likewise.

## MVP

Phases 1–6 deliver the four locked owner needs: delete, sets × reps, weights, and progression nudges. Phases 7–9 add the curve, the rest timer and planning.

## Counts

72 tasks: Setup 3 · Tolerant readers 6 · Foundation 18 · US1 8 · US2 6 · US3 4 · US4 8 · US5 5 · US6 4 · US7 6 · Polish 4.
