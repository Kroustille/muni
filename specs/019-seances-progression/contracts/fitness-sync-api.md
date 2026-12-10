# Contract: Fitness sync API and wire schemas (019 changes)

**Applies to**: FR-007, FR-070, FR-080 to FR-084, SC-006, SC-007. It amends [008 fitness-sync-api](../../008-fitness-training/contracts/fitness-sync-api.md). The channel, routes, entities and auth stay the same.

## Routes (unchanged paths)

| Method | Path | Change |
|---|---|---|
| POST | `/api/sync/fitness/push` | Same body `{ sessionTemplates[], scheduledSessions[], workoutLogs[], skipRecords[], settings[] }`. The nested and settings schema changes are listed below. |
| GET | `/api/sync/fitness/pull?since&limit` | No change in 019: `hasMore` and the per-table cursor landed before 019 (A6 quick fix). |

Auth is unchanged: the session on both routes and `isSameOriginRequest` on POST only. There is no Origin check on GET (2026-11-10 incident rule).

## Release order (R13), mandatory

| Step | Ships | Must be in production before |
|---|---|---|
| **1 — Tolerant readers** | nested `looseObject` schemas (client and server); client top-level pull parse strips unknown keys; the optional new settings wire field accepted by the server (and ignored by step-1 code) | any step-2 merge |
| **2 — Writers** | migration 0026 (number fixed at merge time); the stamped settings write (A3 quick fix) extended with the new field; template and log writers producing the new nested keys; catalog v2 | — |

Step 1 changes no data. It can be deployed and verified on its own (unit tests T1910, integration tests T1912).

## Wire changes

### Session template (`sessionTemplates[]`)

The top level is unchanged. `template_exercises[]` items become **loose**: known keys are validated and unknown keys are kept.

```json
{
  "exerciseId": "developpe-couche-barre",
  "key": "3f0c…-uuid",
  "defaultSetCount": 3,
  "targetReps": 8,
  "targetRepsMax": 12,
  "targetLoadKg": 60,
  "restSeconds": 120,
  "loadStepKg": 2.5,
  "progression": "auto",
  "notes": "Banc cran 2",
  "dismissedSuggestionKey": null
}
```

Server validation: the types and bounds from [data-model.md](../data-model.md#templateexercise-v2-row-inside-templateexercises), plus the cross-field range rule. A violation is a row error (422), as today. Unknown keys are allowed.

### Workout log (`workoutLogs[]`)

The top level is unchanged. `logged_exercises[]` items and their `sets[]` become **loose**.

```json
{
  "exerciseId": "pompes",
  "nameFrSnapshot": "Pompes",
  "templateExerciseKey": "a1b2…-uuid",
  "target": { "sets": 3, "reps": 15 },
  "note": "Mains larges",
  "sets": [
    { "reps": 10, "done": true, "warmup": true },
    { "reps": 15, "done": true },
    { "reps": 15, "done": true },
    { "reps": 13, "done": true, "rpe": 9 }
  ]
}
```

`target` is validated with the same bounds as the template targets. `status` may still arrive as `abandoned` from older clients and is accepted.

### Settings (`settings[]`)

```json
{
  "id": "ffffffff-ffff-4fff-8fff-ffffffff0001",
  "charge_unit": "kg",
  "adherence_tracking_enabled": false,
  "adherence_min_workouts_per_week": 1,
  "progression_suggestions_enabled": true,
  "deleted_at": null,
  "fields_updated_at": { "progression_suggestions_enabled": "1765390000000-0-dev1", "…": "…" },
  "server_updated_at": "…"
}
```

The new field is **optional on push**. When it is absent, the merge keeps the stored value (no incoming stamp). The pull always returns it.

## Merge semantics

- Per-field LWW (`mergeLwwWire`) on each table's merged fields. The settings list gains `progression_suggestions_enabled`.
- `template_exercises` and `logged_exercises` remain **whole-field** LWW. Concurrent edits of the same array on two offline devices keep the later stamp. This is documented in the spec edge cases and acceptable for a single user.
- Soft deletes and restores stamp `deleted_at`. A template delete that cascades to planned séances writes one stamped tombstone per planned row, and **Annuler** writes the restores.

## Pull cursor (A6, landed before 019)

The quick-fix branch moved the fitness pull to the per-table cursor rule (`pullCursor`, with `hasMore` and a client loop). 019 changes nothing here. It only keeps the quick fix's regression test green (verification task T1908).

## Client readers

| Function | Step-1 behaviour |
|---|---|
| `wireToFitnessSessionTemplate`, `wireToFitnessWorkoutLog`, `wireToFitnessUserSettings`, `wireToFitnessScheduledSession`, `wireToFitnessSkipRecord` | Parse the top level with unknown keys **stripped** (`z.object`, not strict) on the pull path; nested exercise and set objects keep unknown keys |
| Server push validation | Strict on the top level (rejects unknown top-level keys, as today) except for the new optional settings field; loose on nested objects |

## Tests (integration, `tests/integration/fitness-sync.test.ts` and new `fitness-sync-compat.test.ts`)

1. Round trip of a template with every target field and a log with `done`, `warmup`, `target`, `templateExerciseKey`, `note`.
2. **Unknown nested key preserved**: push a log whose set has `{ "futureKey": 1 }`, pull it, rewrite it through the client use case, push again: `futureKey` is still stored.
3. **Pre-019 row accepted**: push 008-shaped rows (no new keys, `abandoned` status, settings without the new field). They are stored and the defaults apply. The settings' new column keeps its stored value when it is absent.
4. **Settings stamps**: device A switches `progression_suggestions_enabled` to false, then back to true. Device B pulls `true`. This extends the A3 quick-fix regression test to the new field.
5. **Pull cursor**: covered by the A6 quick-fix regression test (verification task T1908). 019 does not rewrite it.
6. **Isolation**: user B can neither read nor write user A's templates or logs carrying the new fields (extends `fitness-isolation.test.ts`).
7. **Invalid targets rejected**: `targetRepsMax ≤ targetReps`, `targetLoadKg = -1` and `restSeconds = 1000` each return 422 with a row error, and the other rows of the batch are not stored (existing all-or-nothing behaviour).
