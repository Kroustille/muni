# Tasks: Séances & progression (019)

**Input**: `/specs/019-seances-progression/`

**Prerequisites**:
- 008 fitness on `main`: séance templates, workout logs, the fitness sync channel and the catalog.
- 016: UI kit, Sport hub and Aujourd'hui « En cours ».
- The **fitness quick-fix branch** merged on `main`: A1, A2, A3, A4, A6 and A16 (Phase 2 verifies it).
- Design docs: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/).

**Task IDs**: **T1901–T1972** (feature 019 band, room up to T1999).
- `[P]`: can run in parallel (different files, no dependency).
- `[USn]`: the user story.
- **Tests come first and must fail before the task they cover.**

**Owner's decisions (2026-12-10)**: rule-based suggestions applied on a tap, per-equipment steps, a bodyweight path, in-app only, kg only, « Supprimer la séance » instead of « Abandonner », and **no rest timer**: the target rest is shown as information only. See the [spec Clarifications](spec.md#session-2026-12-10-owners-answers-to-the-open-questions-locked).

**E2E rules**:
- Use a phone viewport, **390 × 844** with touch, for every 019 spec. T1972 adds one desktop smoke.
- Wait for the local write signal before navigating.
- Never change routes while offline: the service worker does not cache route data.
- Seed history through the fitness sync push API (`tests/e2e/fitness-helpers.ts`, new `seedFitnessWorkouts()`), not through slow UI loops.
- Run specs with `scripts/dev/e2e.sh <port> <spec…>`.

**Release gate**: Phase 3 (tolerant readers) must be merged and **live in production** before any Phase 4 task merges (research R13). Production deploys automatically after green CI on `main`, so Phase 3 and Phase 4 must be separate merges.

---

## Phase 1: Setup

- [x] T1901 [P] Add the `fitness.*` i18n keys listed in [contracts/ui-routes.md § i18n](contracts/ui-routes.md#i18n-keys-new-or-changed-fitness-tone-tested) to `src/i18n/fr.json` (additive, « tu », tPlural pairs, French decimals left to `src/i18n/format.ts`)
- [x] T1902 [P] Fixture builders `tests/unit/fitness/fixtures.ts`: templates with and without targets (legacy `defaultSetCount` / `targetReps` only), template rows with keys, logs with `done` / `warmup` / legacy sets, target snapshots, histories for each progression rule, catalog v2 entries (external, bodyweight, assisted, timed, cardio)
- [x] T1903 [P] Extend `tests/unit/memories-growth/tone.test.ts` to the `fitness.` keys and add « dois », « manqué », « pas assez », « honte » to the deny list for those keys (it must pass on the current copy and fail on a seeded bad string)

---

## Phase 2: Quick fixes — landed before 019 (verification only)

**Purpose**: The quick-fix branch fixes these audit findings before 019. **019 does not reimplement them.** Each task checks that the fix and its regression tests are on `main` and green. Later 019 tasks must keep those tests passing, or move them to the new screens when a screen is replaced.

- [x] T1904 [P] **A1 poison value — landed before 019 (quick fix).** Verify its regression tests (per-field validation, caught save errors, an edit made after an invalid value persists after a reload). The editor rewrite (T1947, T1948) keeps them green and updates their selectors if needed
- [x] T1905 [P] **A2 blank title and duplicated séances — landed before 019 (quick fix).** Verify its regression tests. When T1945 deletes the batch editor, move the « no duplicate after a failed save » assertion to the séance page e2e (T1941) instead of dropping it
- [x] T1906 [P] **A3 stamped settings writes — landed before 019 (quick fix).** Verify its regression test (kg → lb → kg and `true → false` survive a merge with an older server row). T1920 extends it to the new field
- [x] T1907 [P] **A4 delete a logged workout from the history with undo — landed before 019 (quick fix).** Verify its regression test. T1936 builds the swipe and the row menu on top of it, and T1928/T1937 extend delete to the workout page and to in-progress workouts
- [x] T1908 [P] **A6 fitness pull cursor (`pullCursor`, `hasMore`) — landed before 019 (quick fix).** Verify its integration regression test (a full page in one table skips no row of another). 019 does not touch the pull
- [x] T1909 [P] **A16 recovery fields — landed before 019 (quick fix).** Verify its regression test. The finish summary (T1955) keeps the per-field recovery saves

---

## Phase 3: Tolerant readers — release step 1 (blocks Phase 4)

**Purpose**: FR-081. This release ships **no new data** and is deployed on its own.

- [x] T1910 [P] Unit tests `tests/unit/fitness/tolerant-schemas.test.ts`:
  - unknown keys in template rows, logged exercises and sets survive wire → domain → wire;
  - unknown top-level keys are stripped on the pull parse;
  - a settings wire with and without `progression_suggestions_enabled` parses;
  - server push validation still rejects an unknown **top-level** key;
  - known nested keys keep their type checks.
- [x] T1911 Make `templateExerciseSchema`, `loggedExerciseSchema` and `setRowSchema` `z.looseObject`. Add pull-path parsers that strip unknown top-level keys in `src/domain/fitness/session-template.ts`, `workout-log.ts` and `scheduled-session.ts`. Declare the new settings wire field optional and ignored, since it has no column yet; mirror the change in server push validation (depends on T1910)
- [x] T1912 Integration tests `tests/integration/fitness-sync-compat.test.ts`, items 2 and 3 of [contracts/fitness-sync-api.md § Tests](contracts/fitness-sync-api.md#tests-integration-testsintegrationfitness-synctestts-and-new-fitness-sync-compattestts): an unknown nested key is preserved across push, pull and rewrite; 008-shaped rows (including `abandoned`) are accepted (depends on T1911)
- [x] T1913 Release step 1: `scripts/integrate-branch.sh --checks-only` is green; merge, confirm the deploy is live before starting T1917, and note the commit in this file. **Merged at `ba74674`, live in production on 2026-12-11.**

**Checkpoint**: production reads and preserves fields it does not know.

---

## Phase 4: Foundation (blocks all user stories)

- [x] T1914 [P] Unit tests `tests/unit/fitness/template-targets.test.ts`:
  - `ExerciseTarget` mapping: `defaultSetCount → sets`, `targetReps → reps`, plus `targetRepsMax`, `targetLoadKg`, `targetDurationSeconds`, `restSeconds`, `loadStepKg` and `progression`;
  - bounds and the range cross-field rule;
  - a missing `key` is backfilled on edit;
  - wire round trip and LWW of `template_exercises`.
- [x] T1915 [P] Unit tests `tests/unit/fitness/workout-log-v2.test.ts`: `done` / `warmup`, the legacy performed rule, `workSets()`, target snapshot bounds, day note ≤ 500, `templateExerciseKey`
- [x] T1916 [P] Unit tests `tests/unit/fitness/catalog-v2.test.ts`:
  - `loadTypeOf`, `measureOf`, `defaultStepKg` and `harderVariantOf`: derivation and the explicit overrides (`tractions-assistees`, `planche`, `planche-laterale`);
  - `validate-catalog.mjs` rejects an unknown `load`, a missing variant id and a variant cycle.
- [x] T1917 Implement the domain v2 types and helpers in `src/domain/fitness/session-template.ts`, `workout-log.ts` and `catalog.ts` (depends on T1913–T1916)
- [x] T1918 Catalog v2 (depends on T1917):
  - `specs/008-fitness-training/exercises.catalog.json`: `version: 2`, with the overrides and variant chains from [data-model § Catalog v2](data-model.md#catalog-v2-specs008-fitness-trainingexercisescatalogjson-read-only-bundled);
  - `validate-catalog.mjs` and `public/fitness/*.json`;
  - `src/components/fitness/exercise-picker.tsx` reads the IndexedDB catalog store through a use case instead of `fetch` (A15);
  - a unit test proves the re-seed on the version bump.
- [x] T1919 Migration (depends on T1917):
  - `db/migrations/0028_fitness_progression_settings.ts` + `index.ts` (018 takes 0025, 020 takes 0026, 021 takes 0027; renumber at merge time if the order changes);
  - regenerate `src/adapters/postgres/db-types.ts`;
  - map `progression_suggestions_enabled` in `src/adapters/postgres/fitness-settings-repository.ts` and in the settings domain wire;
  - integration test of the round trip and of contract test 4 (stamps) in `tests/integration/fitness-sync.test.ts`.
- [x] T1920 [P] Unit tests extending the A3 quick-fix settings tests: a change to `progression_suggestions_enabled` alone stamps only that field; the default is true when no row exists; an older row without the field keeps the server value
- [x] T1921 Extend the stamped settings write from the A3 quick fix with `progression_suggestions_enabled`. Expose it from `src/composition/client.ts` if the quick fix did not (additive) (depends on T1919, T1920)
- [x] T1922 [P] Unit tests `tests/unit/fitness/serial-writer.test.ts`: writes for one key run in order; a write resolving late never overwrites a newer local state; writes coalesce per field key; errors reach an `onError` callback and never become unhandled rejections (consistent with the A1 quick fix)
- [x] T1923 Implement `src/application/fitness/serial-writer.ts` (depends on T1922)
- [x] T1924 [P] Unit tests `tests/unit/fitness/last-performance.test.ts` and `set-placeholders.test.ts`:
  - the same séance's row first, then any workout;
  - matching by set index among work sets;
  - warm-ups and deleted, in-progress or abandoned workouts excluded;
  - the range rule: last time's reps when inside the range at the same weight, otherwise the minimum;
  - the target snapshot takes priority;
  - legacy sets.
- [x] T1925 Implement `src/domain/fitness/last-performance.ts` and `set-placeholders.ts` (depends on T1924)
- [x] T1926 [P] Unit tests `tests/unit/fitness/set-input-layout.test.ts` (rewrite): columns for external, bodyweight (« Lest » folded away), assisted, time, cardio and mobility; an unknown entry falls back to reps + charge
- [x] T1927 Implement `src/domain/fitness/set-input-layout.ts` v2 (depends on T1926, T1917)
- [x] T1928 [P] Unit tests `tests/unit/fitness/workout-use-cases-v2.test.ts`:
  - starting from a template creates `sets` rows, the snapshot and `templateExerciseKey`, and **never writes the target into `reps`** (A11);
  - `toggleDone` copies the placeholders;
  - `addSet`, `deleteSet` / restore, `setWarmup`;
  - `removeExercise` / restore and `moveExercise`;
  - `deleteWorkout` / `restoreWorkout` for every status, including in-progress (the history case landed with A4);
  - `editFinished`: title and `calendarDate`, stamped;
  - `redoWorkout`: a new log with no performed values;
  - `saveWorkoutAsTemplate`: targets taken from work sets.
- [x] T1929 Implement the workout use cases v2 in `src/application/fitness/workout.ts`, and add the new mutation names to `MUTATION_METHODS` in `src/composition/client-fitness-sync.ts` (depends on T1928, T1917, T1925)
- [x] T1930 [P] Unit tests `tests/unit/fitness/session-template-use-cases-v2.test.ts`:
  - `setExerciseTarget`: validation and stamps;
  - `moveExercise` and `removeExercise`;
  - `duplicateTemplate`: « (copie) » and new keys;
  - `moveTemplate`;
  - `deleteTemplate` cascades to planned séances dated today or later, and `restoreTemplate` restores both;
  - `restorePlanned` in `schedule.ts`.
- [x] T1931 Implement the template and schedule use cases v2 in `src/application/fitness/session-template.ts` and `schedule.ts` (depends on T1930)

**Checkpoint**: the domain and use cases are complete and tested, migration 0028 applies, the sync integration tests are green, and the quick-fix regression tests still pass.

---

## Phase 5: User Story 1 — Delete and correct anywhere (P1) 🎯 MVP

**Goal**: FR-001 to FR-007, FR-065 (labels). **Independent test**: spec US1.

- [x] T1932 [P] [US1] Unit tests `tests/unit/fitness/workout-summary.test.ts`: exercise count, work-set count, duration from `startedAt` / `completedAt`, status label key, plurals through keys
- [x] T1933 [P] [US1] E2E `tests/e2e/fitness-delete.spec.ts` (SC-001):
  - delete a séance from the list (swipe and menu) with undo, and from the séance page;
  - delete a workout from the workout page and from the history row menu (the history undo itself is covered by A4's test);
  - **Supprimer la séance** on an in-progress workout, then **Commencer** works;
  - remove a planned séance seeded through the API, with undo;
  - delete a set with undo and check the renumbering; remove and move an exercise;
  - **Modifier** a finished workout (weight and date) and check the history;
  - one offline run; a second context sees the result.
- [x] T1934 [US1] Implement `src/domain/fitness/workout-summary.ts` (depends on T1932)
- [x] T1935 [US1] `/fitness/sessions` list, `src/components/fitness/session-list.tsx` (depends on T1931):
  - rows with a summary and « il y a 3 jours »;
  - swipe-left delete with `showUndo`, and « ⋯ › Supprimer »;
  - a minimal `/fitness/sessions/[id]` shell (title, exercise names, « ⋯ › Supprimer »), completed in US2;
  - remove the batch editor's route behaviour.
- [x] T1936 [US1] History, `src/app/(app)/fitness/history/page.tsx` (depends on T1929, T1934, T1907):
  - summary and the status chips « En cours » and « Abandonnée »;
  - swipe left and « ⋯ » (Refaire, Enregistrer comme séance, Supprimer), on top of the A4 quick-fix delete with undo;
  - replaces « Dupliquer comme modèle ».
- [x] T1937 [US1] Workout header and modes, in `src/components/fitness/workout-log-editor.tsx` and `src/app/(app)/fitness/workout/[id]/page.tsx` (depends on T1929):
  - back link, elapsed time, and « ⋯ » (Renommer, Supprimer la séance);
  - a finished workout is read-only, with **Modifier** opening an edit mode (sets, title, date) closed by **OK** / **Annuler**;
  - « Abandonner » removed (OQ-7).
- [x] T1938 [US1] Set and exercise actions (depends on T1937):
  - new `src/components/fitness/set-row.tsx` with **Supprimer la série** (swipe or « ⋯ », with undo);
  - exercise « ⋯ »: **Retirer l'exercice** (undo), **Monter**, **Descendre**.
- [x] T1939 [US1] Planned séances on the home: a minimal « Prévu » list with **Retirer du planning** and undo. The full section comes in US6 (depends on T1931)

---

## Phase 6: User Story 2 — Targets per exercise (P1)

**Goal**: FR-010 to FR-017, FR-040. **Independent test**: spec US2.

- [x] T1940 [P] [US2] Unit tests `tests/unit/fitness/target-summary.test.ts`: « 3 × 15 », « 3 × 8–12 · 60 kg », « 62,5 kg », « 3 × 45 s », « 1 min 30 », « lest 5 kg », « assistance 20 kg », « repos 2 min » (information), and no target
- [x] T1941 [P] [US2] E2E `tests/e2e/fitness-targets.spec.ts`:
  - create « Haut du corps » with 3 × 15 pompes, 3 × 8–12 at 60 kg développé couché and 3 × 45 s planche, with 2 min rest; reload and check the list summaries;
  - start: set-row counts and target chips match; the workout shows « Repos 2 min » with no countdown;
  - the invalid range hint keeps the last value; a blank title never duplicates a séance (moved from A2's test); leaving mid-edit loses nothing;
  - **Dupliquer** and reorder;
  - one offline run.
- [x] T1942 [US2] Implement `src/domain/fitness/target-summary.ts` (depends on T1940)
- [x] T1943 [US2] Séance page, `src/components/fitness/session-page.tsx` + `src/app/(app)/fitness/sessions/[id]/page.tsx` (depends on T1935, T1942):
  - title autosave (400 ms) with the blank-title hint;
  - exercise rows with summaries, and « ⋯ » (Monter, Descendre, Voir la progression, Retirer);
  - **Ajouter un exercice**;
  - **Commencer** / **Reprendre** as the primary action.
- [x] T1944 [US2] Target sheet, `src/components/fitness/target-sheet.tsx`, laid out by load type × measure (depends on T1943, T1927):
  - steppers and the « Fixe · Fourchette » SegmentedTabs;
  - kg with − / + by step;
  - rest chips (information only, no timer), note, progression switch, and the « Avancé » step;
  - inline validation.
- [x] T1945 [US2] Library clean-up (depends on T1943):
  - the « Nouvelle séance » sheet, plus **Dupliquer** and **Monter / Descendre** on list rows;
  - delete `session-library-editor.tsx`;
  - update `tests/e2e/fitness-helpers.ts` and the existing fitness e2e specs (`fitness-sessions`, `fitness-program`, `fitness-today`, `fitness-logging`, `fitness-duplicate`, `fitness-companion`, `fitness-progression`) to the new flows.

---

## Phase 7: User Story 3 — Log a set in one tap (P1)

**Goal**: FR-020 to FR-029, FR-040, FR-060 (resume), FR-062. **Independent test**: spec US3.

- [x] T1946 [P] [US3] E2E `tests/e2e/fitness-logging-v2.spec.ts`:
  - on a second run, « Précédent » and the placeholders show; ✓ saves the placeholder values;
  - − / + move by 2.5 kg; typing « 62,5 » stores 62.5;
  - the A1 quick-fix regression scenario, updated to the new selectors, passes against the rewritten editor (SC-003);
  - an « É » warm-up set is excluded from the PR badge; **+ Série** copies the previous set;
  - every set input computes to ≥ 16 px; « Repos 1 min 30 » shows as text with no timer;
  - the resume card on the home and the busy sheet (no red);
  - a 4 × 3 séance done as planned takes ≤ 14 taps (SC-002);
  - a whole séance offline, then a second context.
- [x] T1947 [US3] Rewrite `src/components/fitness/workout-log-editor.tsx` with `set-row.tsx` (depends on T1938, T1925, T1927):
  - layouts (T1927) and placeholders (T1925);
  - ✓ toggle with `aria-pressed`;
  - per-field validation with inline hints, carried over from the A1 quick fix;
  - « , » / « . » parsing, `inputmode`, 16 px inputs, − / + by step;
  - **+ Série**, **Échauffement**, RPE behind « Plus »;
  - the rest information, the séance note and the day note.
- [x] T1948 [US3] Workout page wiring (depends on T1923, T1947):
  - one `serial-writer` per workout, with local state as the source of truth;
  - debounced commits (300 ms, immediate on ✓ or blur);
  - the caught-error inline line from the A1 quick fix, kept;
  - the PR badge on work sets.
- [x] T1949 [US3] Sport home, `src/components/fitness/fitness-home.tsx` (depends on T1934, T1935):
  - resume card;
  - « Tes séances » rows with a quiet **Commencer**, replacing the `<select>`;
  - « Séance libre », and « Récent » with summaries;
  - `src/components/fitness/busy-sheet.tsx` (**Reprendre** / **Supprimer et commencer**) for any start while a séance is in progress.

**P1 checkpoint (part 1)**: the owner can delete, set 3 × 15 and weights, and log without losing anything; full CI green.

---

## Phase 8: User Story 4 — Gentle nudges to progress (P1)

**Goal**: FR-030 to FR-035, FR-070 (suggestions switch). **Independent test**: spec US4. Rules locked by the owner (OQ-1, OQ-2, OQ-3, OQ-6).

- [x] T1950 [P] [US4] Unit tests `tests/unit/fitness/progression-rules.test.ts`: the full [test matrix](contracts/progression-rules.md#test-matrix-minimum-sc-004), at least 30 cases (SC-004)
- [x] T1951 [US4] Implement `src/domain/fitness/progression-rules.ts`: history selection by key with the legacy fallback, success evaluation, R0–R5, R3r, R3b, R3c, P1, suggestion keys and dismissal (depends on T1950)
- [x] T1952 [P] [US4] Unit tests `tests/unit/fitness/progression-use-cases.test.ts`:
  - `applySuggestion` stamps `template_exercises`, clears the dismissal, and updates the in-progress snapshot and the empty placeholders; undo restores the previous array;
  - `dismissSuggestion` writes the key;
  - `setTargetFromWorkout`;
  - the per-row and global switches;
  - a deleted template hides suggestions.
- [x] T1953 [US4] Implement `src/application/fitness/progression.ts` (use cases), with composition wiring and `MUTATION_METHODS` (depends on T1951, T1952)
- [x] T1954 [P] [US4] E2E `tests/e2e/fitness-progression-suggestions.spec.ts`:
  - seed 3 successful workouts through the API; finishing a 4th proposes +2.5 kg with reps reset;
  - **Appliquer**: the next start's placeholders read 62.5 × 8, and the undo toast shows;
  - **Plus tard**: hidden until the next success;
  - bodyweight 3 × 15 twice proposes 3 × 17; a free workout proposes « Garder … comme objectif ? »;
  - with the global switch off, nothing is proposed; no red on the summary.
  - *Done*: the workouts are logged through the UI, not seeded through the API: R1 needs one successful séance, so one is enough. Applying waits for the next séance before proposing again (the goal changed since the last one). An accessibility pass covers every Sport screen and sheet.
- [x] T1955 [US4] Finish summary, `src/components/fitness/finish-summary.tsx` + `suggestion-card.tsx` (depends on T1953, T1948):
  - duration and sets, records, « Pour la prochaine fois »;
  - recovery as 1–5 chip rows, keeping the per-field saves from the A16 quick fix;
  - **Retour au sport** as the primary action.
- [x] T1956 [US4] Suggestion chips (depends on T1953, T1943, T1947):
  - « Progression possible » on séance page rows;
  - the inline chip on workout exercises, with the small apply / later sheet;
  - **Modifier l'objectif** in the exercise « ⋯ ».
- [x] T1957 [US4] Réglages du sport, `src/app/(app)/fitness/settings/page.tsx` (depends on T1921):
  - autosave on the stamped write (A3 quick fix);
  - the **Suggestions de progression** switch, with adherence kept;
  - the kg/lb select removed (OQ-5);
  - « Enregistré » feedback; no rest setting (OQ-8).

**P1 checkpoint**: every locked owner need is met (delete, sets × reps, weights, progression); full CI green.

---

## Phase 9: User Story 5 — Progression curve and records (P2)

**Goal**: FR-050 to FR-053. **Independent test**: spec US5.

- [ ] T1958 [P] [US5] Unit tests `tests/unit/fitness/progression.test.ts` (extend):
  - estimated max at 1, 12 and 13 reps;
  - records per load type, with dates and the tie-break;
  - warm-ups, deleted and in-progress workouts excluded;
  - series per metric, and target steps from the snapshots;
  - a benchmark: 1 000 workouts in < 100 ms (SC-005).
- [ ] T1959 [US5] Extend `src/domain/fitness/progression.ts` (records v2, series, target steps); the PR badge uses records v2 (depends on T1958)
- [ ] T1960 [P] [US5] E2E `tests/e2e/fitness-progression-page.spec.ts`:
  - seed 12 workouts; reach the page from a workout exercise name in ≤ 2 taps (SC-009);
  - 12 points, the target steps and the records;
  - the bodyweight metric tabs, the table alternative and the archived label;
  - 100 séances render in < 1 s at 4× CPU throttle (SC-005).
- [ ] T1961 [US5] `src/components/fitness/progression-chart.tsx` (hand-built SVG, text summary, visually hidden table, reduced motion), and a rewrite of the progression page (metric tabs, records, current targets, séances) (depends on T1959)
- [ ] T1962 [US5] The `/fitness/exercises` page; links from the workout, the séance page and the history detail; `ROUTE_ENTRY_POINTS` in `src/components/nav-config.ts`, keeping the 016 route-map test green (depends on T1961)

---

## Phase 10: User Story 6 — Planning, week, Aujourd'hui (P3)

**Goal**: FR-061, FR-063, FR-064, FR-060 (Prévu). **Independent test**: spec US6.

- [ ] T1963 [P] [US6] Unit tests `tests/unit/fitness/week-days.test.ts`: fait / prévu / passé per day, including free workouts; deleted rows excluded; Monday start; the count for tPlural
- [ ] T1964 [US6] Implement `weekDays()` in `src/domain/fitness/adherence.ts` (depends on T1963)
- [ ] T1965 [P] [US6] E2E `tests/e2e/fitness-planning.spec.ts`:
  - **Planifier** tomorrow and Saturday from the séance page; the « Prévu » section;
  - **Passer** today; **Retirer du planning** with undo;
  - week strip states and `aria-label`s;
  - the Aujourd'hui tile with **Reprendre** and **Commencer**.
- [ ] T1966 [US6] The Planifier sheet and « Prochaines dates » on the séance page; the full « Prévu » section on the home, with **Commencer**, **Passer** and **Retirer** (depends on T1939, T1943)
- [ ] T1967 [US6] Rewrite `src/components/fitness/week-strip.tsx`: i18n, tPlural, weekday initials and dates, state marks, `aria-label`s, no hard-coded French (A7) (depends on T1964)
- [ ] T1968 [US6] Aujourd'hui workout tile: a unit test extending `tests/unit/today/in-progress.test.ts`, then `src/application/today/in-progress.ts` + `src/components/today/in-progress-section.tsx` (`today-in-progress-workout`)

---

## Phase 11: Polish & cross-cutting

- [ ] T1969 [P] Accessibility: axe e2e on the Sport home, séance list, séance page, workout, finish summary and progression page, in light and dark (0 serious or critical); ≥ 44 px targets and ≥ 16 px inputs asserted (SC-008)
- [ ] T1970 [P] Offline and privacy review: every 019 e2e spec has an offline step; a request guard proves the picker and the workout make no network request for the catalog (A15)
- [ ] T1971 [P] Docs and clean-up:
  - « Amended by 019 » lines in the 008 spec header and in `session-library.md`, `workout-log-ui.md`, `ui-routes.md` and `fitness-sync-api.md`;
  - remove dead code and keys (`SessionLibraryEditor`, `fitness.program.*`, `fitness.weekday.*` if unused, `duplicateWorkoutAsTemplate`);
  - set this spec's Status to « Implemented » and tick the tasks.
- [ ] T1972 Run `scripts/integrate-branch.sh --checks-only --base main`, the full fitness e2e set (phone viewport, plus a desktop smoke) and the quick-fix regression tests; review the screenshots of every changed screen (`node scripts/dev/shoot.mjs`)

---

## Dependencies & order

- **Quick-fix branch merged → Phase 2 (verification)**.
- **Phase 3 → deploy → Phase 4**: hard gate at T1913. Phase 4 blocks every story.
- US1's list shell (T1935) comes before US2's séance page. US3 needs the set row (T1938) from US1.
- US4 needs US3 (the finish flow) and US2 (targets). US5 needs Phase 4 for the domain and US3 for the links. US6 needs Phase 4 and T1943.
- **Parallel**: all `[P]` test tasks. A domain agent can build T1950–T1951 (rules) and T1958–T1959 (records) during Phases 5–7. T1963–T1964 can start any time after Phase 4.

## MVP

Phases 1–8 deliver the four locked owner needs: delete, sets × reps, weights, and progression nudges. Phases 9–10 add the curve and planning.

## Counts

72 tasks: Setup 3 · Quick-fix verification 6 · Tolerant readers 4 · Foundation 18 · US1 8 · US2 6 · US3 4 · US4 8 · US5 5 · US6 6 · Polish 4.
