# Data model: Séances & progression (019)

**Spec**: [spec.md](spec.md) | **Research**: [research.md](research.md) | **Amends**: [008 data-model](../008-fitness-training/data-model.md)

The conventions are 008's: composite PK `(user_id, id)`, client uuids, `fields_updated_at` per-field HLC stamps, `deleted_at` soft deletes, and `server_updated_at` pull cursors. The wire and the columns use snake_case and the domain uses camelCase. Nested jsonb objects use camelCase keys on the wire too, as in 008.

**No new table, no new sync entity, no IndexedDB version bump.** Three fields change:

| Where | Change | LWW unit |
|---|---|---|
| `fitness_session_template.template_exercises` (jsonb) | Rows gain `key`, targets, `note`, `dismissedSuggestionKey` | the whole `template_exercises` field (unchanged) |
| `fitness_workout_log.logged_exercises` (jsonb) | Exercises gain `templateExerciseKey`, `target`, `note`; sets gain `done`, `warmup` | the whole `logged_exercises` field (unchanged) |
| `fitness_user_settings` (columns) | + `default_rest_seconds`, `progression_suggestions_enabled`, `rest_timer_enabled` | per column (new stamps) |

---

## TemplateExercise v2 (row inside `templateExercises`)

| Field | Type | Rules | Since |
|---|---|---|---|
| `exerciseId` | string | Required; a catalog id | 008 |
| `key` | uuid | Stable row id; assigned at creation; a legacy row without one gets it at its next edit (FR-015) | **019** |
| `defaultSetCount` | int 0–20, optional | **Read as `sets`**. Written by 019 too, so older clients keep the same number of rows | 008 |
| `targetReps` | int 0–100, optional | **Read as `reps`** (a fixed target, or the bottom of a range). Written by 019 too | 008 |
| `targetRepsMax` | int 1–100, optional | Top of a range; requires `targetReps` and `targetRepsMax > targetReps` | **019** |
| `targetLoadKg` | number 0–1000, ≤ 2 decimals, optional | Weight (external), added weight (bodyweight) or assistance (assisted) | **019** |
| `targetDurationSeconds` | int 1–3600, optional | Timed exercises only | **019** |
| `restSeconds` | int 0–900, optional | 0 = no rest timer; absent = the settings default | **019** |
| `loadStepKg` | number 0.25–50, optional | Overrides the default step (R5) | **019** |
| `progression` | `"auto" \| "off"`, optional | Absent = `auto` | **019** |
| `notes` | string ≤ 2000, optional | 008 field; shown under the exercise in a workout. The 019 UI caps input at 500 | 008 |
| `dismissedSuggestionKey` | string ≤ 200, optional | Written by « Plus tard »; cleared by « Appliquer » | **019** |

`ExerciseTarget` (domain helper) is the target view of a row: `{ sets?, reps?, repsMax?, loadKg?, durationSeconds?, restSeconds?, loadStepKg?, progression? }`, mapped from `defaultSetCount → sets`, `targetReps → reps`, `targetRepsMax → repsMax` and so on. The jsonb keeps the 008 names so older readers still understand `defaultSetCount` and `targetReps`.

**Validation** (`templateExerciseSchema`, now `z.looseObject`): the type rules above, plus a cross-field rule (`targetRepsMax` requires `targetReps` and must be greater than it). Unknown keys are preserved (R13). A row that fails the cross-field rule is rejected by the use case (an inline hint) and never written.

## LoggedExercise v2 (inside `loggedExercises`)

| Field | Type | Rules | Since |
|---|---|---|---|
| `exerciseId` | string | Required | 008 |
| `nameFrSnapshot` | string | Required | 008 |
| `sets` | SetRow[] | Ordered | 008 |
| `templateExerciseKey` | uuid, optional | The template row this exercise came from (null for free workouts and legacy logs) | **019** |
| `target` | ExerciseTarget, optional | Snapshot taken at start (FR-016); updated when a suggestion is applied during the workout or « Modifier l'objectif » is used | **019** |
| `note` | string ≤ 500, optional | The day's note | **019** |

## SetRow v2

| Field | Type | Rules | Since |
|---|---|---|---|
| `reps` | int ≥ 0, optional | Upper bound 999 checked in the UI (FR-025) | 008 |
| `chargeKg` | number ≥ 0, optional | Weight, added weight or assistance according to the load type; ≤ 1000 in the UI | 008 |
| `durationSeconds` | int ≥ 0, optional | | 008 |
| `distanceNote` | string ≤ 500, optional | Cardio | 008 |
| `rpe` | int 1–10, optional | Behind « Plus » | 008 |
| `done` | boolean, optional | Validated set. **Legacy rule**: if absent, the set is performed when it has `reps`, `chargeKg` or `durationSeconds` | **019** |
| `warmup` | boolean, optional | Excluded from targets, records, suggestions and volume | **019** |

A set is a **work set** when it is performed and `warmup !== true`.

## FitnessWorkoutLog (top level, unchanged columns)

`status` keeps `in_progress | completed | abandoned`. 019 clients no longer *produce* `abandoned` (FR-004) but still read and display it. `title` and `calendar_date` become editable through **Modifier** (stamped per field). No column is added.

## FitnessUserSettings v2

| Field (wire) | Column | Type | Default | Rules |
|---|---|---|---|---|
| `charge_unit` | existing | `kg \| lb` | `kg` | Kept for compatibility; the 019 UI neither shows it nor reads it (FR-071) |
| `adherence_tracking_enabled` | existing | boolean | false | unchanged |
| `adherence_min_workouts_per_week` | existing | smallint | 1 | unchanged |
| `default_rest_seconds` | **new** | smallint | 90 | 0–900 (UI offers 60–300) |
| `progression_suggestions_enabled` | **new** | boolean | true | |
| `rest_timer_enabled` | **new** | boolean | true | |

The three new wire fields are **optional on push**. When one is absent, the server merge keeps the stored value because the incoming row has no stamp for it (`mergeLwwWire`). A new row gets the column default. Settings writes go through a use case that stamps every changed field (FR-070, fixes A3).

### Postgres migration `0025_fitness_targets_settings.ts` (number follows merge order)

```text
ALTER TABLE fitness_user_settings
  ADD COLUMN default_rest_seconds smallint NOT NULL DEFAULT 90
    CHECK (default_rest_seconds BETWEEN 0 AND 900),
  ADD COLUMN progression_suggestions_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN rest_timer_enabled boolean NOT NULL DEFAULT true;
-- down: drop the three columns
```

It is additive and safe while the previous version serves: that code lists its columns explicitly on insert and maps rows field by field, so it ignores the new columns. Regenerate `src/adapters/postgres/db-types.ts`. Nothing changes for `template_exercises` or `logged_exercises` (jsonb).

## Device-local preferences (not synced, `localStorage`)

| Key | Value | Default |
|---|---|---|
| `muni-fitness-rest` | `{ workoutId, exerciseKey, endsAt: epochMs, durationSeconds }` or absent | absent |
| `muni-fitness-rest-sound` | `"on" \| "off"` | off |
| `muni-fitness-keep-awake` | `"on" \| "off"` | off |

Every read and write is wrapped in try/catch. Missing values fall back to the defaults.

## Catalog v2 (`specs/008-fitness-training/exercises.catalog.json`, read-only, bundled)

| Field | Type | Rules |
|---|---|---|
| `version` | 2 | Bumped from 1, which triggers the existing re-seed into `fitnessExerciseCatalog` |
| `exercises[].load` | `external \| bodyweight \| assisted \| none`, optional | When absent, derived (R6): non-strength → `none`; `poids du corps` → `bodyweight`; else `external` |
| `exercises[].measure` | `reps \| time`, optional | When absent: strength → `reps`; cardio and mobility → `time` |
| `exercises[].harderVariantId` | catalog id, optional | Must exist; no cycles (`validate-catalog.mjs`) |

Explicit values in v2: `tractions-assistees.load = "assisted"`; `planche.measure = "time"`, `planche-laterale.measure = "time"`; `pompes-inclinees → pompes → pompes-declivees`; `tractions-assistees → traction-supination → traction-pronation`.

Domain helpers: `loadTypeOf(entry)`, `measureOf(entry)`, `defaultStepKg(entry)` (R5 table) and `harderVariantOf(entry)`. All are pure and live in `src/domain/fitness/catalog.ts`.

`exerciseCatalogEntrySchema` gains the three optional fields. The bundled catalog and the IDB store always match the running build, so no compatibility issue arises there.

## Derived, never stored

| View | Function (domain) | Inputs |
|---|---|---|
| `workSets(exercise)` | `workout-log.ts` | legacy rule + `warmup` |
| `LastPerformance` | `last-performance.ts` | logs, `exerciseId`, optional `templateExerciseKey`, excluded workout id |
| `SetPlaceholders` | `set-placeholders.ts` | target snapshot, last performance, set index, load type |
| `SessionResult[]` | `progression-rules.ts` | logs, template row (key or legacy match) |
| `ProgressionSuggestion` | `progression-rules.ts` | [contracts/progression-rules.md](contracts/progression-rules.md) |
| `PersonalRecords` | `progression.ts` (extended) | logs, load type, measure |
| `ProgressionSeries` (+ target steps) | `progression.ts` (extended) | logs, metric |
| `WeekDays` | `adherence.ts` (extended) | logs, scheduled, skips, reference date |
| `WorkoutSummary` (« 5 exercices · 16 séries · 45 min ») | `workout-summary.ts` | one log |

## State transitions

```text
Workout:      (start) → in_progress ──Terminer──→ completed ──Modifier──→ completed (edited)
                              └──Supprimer la séance──→ deleted (undo → in_progress)
              legacy: abandoned (read-only label, deletable)
Set:          empty ──type value / ✓──→ done ──✓ again──→ not done (values kept)
              any ──Échauffement──→ warmup (excluded from work sets)
Suggestion:   computed ──Appliquer──→ target changed (undo restores the previous templateExercises)
                      └──Plus tard──→ hidden until basisWorkoutId changes
Template:     active ──Supprimer──→ deleted + future planned séances deleted (undo restores both)
Planned:      planned ──Commencer──→ linked workout │ ──Passer──→ skip record │ ──Retirer──→ deleted (undo)
```

## Compatibility summary (R13)

| Reader ↓ / row written by → | pre-019 client | 019 client |
|---|---|---|
| **pre-019 client** (strict) | ok | **fails to parse new nested keys** until reload (accepted: same as earlier schema additions; the step-1 release shrinks this window to tabs older than step 1) |
| **step-1 client** (tolerant) | ok | ok: unknown nested keys preserved on rewrite; unknown top-level keys stripped (LWW keeps the server's value) |
| **019 client** | ok: defaults (no target, legacy performed rule) | ok |
| **019 server** | ok: new settings fields optional, absent = keep stored | ok |
