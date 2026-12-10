# Contract: Progression rules (suggestions, plateau, records)

**Applies to**: FR-030 to FR-035, FR-050 and FR-051, SC-004. The rules below were locked by the owner on 2026-12-10 (OQ-1, OQ-2, OQ-3, OQ-6). Pure domain code in `src/domain/fitness/progression-rules.ts` (suggestions) and `src/domain/fitness/progression.ts` (series and records, extended). It has no I/O, takes no `Date.now()` (the clock is injected) and is fully unit-tested.

## Inputs

```ts
type ProgressionInput = {
  target: ExerciseTarget;                 // current template target (data-model)
  loadType: "external" | "bodyweight" | "assisted" | "none";
  measure: "reps" | "time";
  stepKg: number;                         // target.loadStepKg ?? defaultStepKg(entry)
  harderVariantId: string | null;         // catalog v2
  history: SessionResult[];               // completed, non-deleted, newest first, for this template row
  dismissedKey: string | null;            // template row's dismissedSuggestionKey
  enabled: boolean;                       // target.progression !== "off" && settings.progressionSuggestionsEnabled
};
type SessionResult = {
  workoutId: string;
  calendarDate: string;
  target: ExerciseTarget | null;          // snapshot taken when the séance started (null = legacy)
  workSets: PerformedSet[];               // done (or legacy-performed) sets that are not warm-ups, in order
};
```

**History for a template row**: completed workouts with `sessionTemplateId = template.id` and a logged exercise whose `templateExerciseKey = row.key`. Legacy logs have no key, so their first logged exercise with the same `exerciseId` is used. Free workouts never count toward a template row.

**Performed set (legacy rule)**: `done === true`, or `done` is absent and the set has `reps`, `chargeKg` or `durationSeconds`. A set with `warmup === true` is never a work set.

## Success of one séance

A séance **succeeds** when the target snapshot (or the current target, for a legacy séance) has a `sets` value and the first `sets` work sets all meet the goal:

| Measure / load | Goal per set |
|---|---|
| reps, external | `reps ≥ goalReps` and `chargeKg ≥ target.loadKg` (no weight target: any weight, and the reference weight becomes the lowest weight among those sets) |
| reps, bodyweight | `reps ≥ goalReps` and added weight `≥ target.loadKg ?? 0` |
| reps, assisted | `reps ≥ goalReps` and assistance `≤ target.loadKg` |
| time | `durationSeconds ≥ target.durationSeconds` |

Here `goalReps = target.repsMax` for a range and `target.reps` for a fixed target. If there are fewer work sets than `sets`, the séance does not succeed. A séance with no target sets is never evaluated.

## Suggestion rules (at most one per template row, first match wins)

| Rule | Condition | Suggestion (`kind`) | Copy (fr.json key → example) |
|---|---|---|---|
| — | `enabled` false, or `loadType = "none"` | none | — |
| **R0** | no target sets, and the last séance has ≥ 1 work set | `set_target`: sets = number of work sets, reps = lowest reps, loadKg = heaviest weight (external), or durationSeconds = shortest (time) | `fitness.suggest.setTarget` → « Garder 3 × 12 à 60 kg comme objectif ? » |
| **R1** | range, external, the last séance succeeds | `load_up`: loadKg + step, reps = range min, repsMax unchanged | `fitness.suggest.loadUp` → « Essaie 62,5 kg pour 3 × 8. » |
| **R2** | fixed reps, external, the last 2 séances succeed | `load_up`: loadKg + step, same reps | « Essaie 62,5 kg pour 3 × 10. » |
| **R3** | bodyweight (fixed reps), the last 2 séances succeed, new reps ≤ 25 | `reps_up`: reps + (reps < 10 ? 1 : 2) | `fitness.suggest.repsUp` → « Essaie 3 × 17. » |
| **R3r** | bodyweight (range), the last séance succeeds, repsMax + 2 ≤ 25 | `reps_up`: min + 2, max + 2 | « Essaie 3 × 10–14. » |
| **R3b** | bodyweight, would pass 25 reps, `harderVariantId` exists | `variant`: replace the exerciseId with the variant, reps = 8 (fixed) or 6–10 (range), the target weight is cleared | `fitness.suggest.variant` → « 3 × 25 pompes inclinées, bravo. Essaie les pompes classiques en 3 × 8. » |
| **R3c** | bodyweight, would pass 25 reps, no variant | `load_up`: added weight `(loadKg ?? 0) + 2.5`, reps = 12 (fixed) or 8–12 (range) | « Ajoute 2,5 kg de lest pour 3 × 12. » |
| **R4** | assisted, the last 2 séances succeed (1 for a range) | `assist_down`: loadKg − step (min 0). At 0 with a variant: `variant` | `fitness.suggest.assistDown` → « Essaie 15 kg d'assistance. » |
| **R5** | time, the last 2 séances succeed | `time_up`: duration + (duration < 60 ? 5 : 10) s, at most 3 600 | `fitness.suggest.timeUp` → « Essaie 3 × 50 s. » |
| **P1** | none of the above, ≥ 4 séances since the last target change, none of them succeeded, and the best metric of the last 4 is not above the best of the 4 before them (or there were fewer than 4 before) | `deload`. External: loadKg × 0.9 rounded **down** to a multiple of step (skipped if the result is < step or loadKg is absent). Bodyweight: reps − 20 % rounded down (min 1). Timed: duration − 20 %. Assisted: assistance + step | `fitness.suggest.deload` → « Le développé couché ne bouge plus depuis 4 séances. Une séance plus légère (−10 %) aide souvent à repartir. » |

**Best metric**: estimated max (external), best set reps (bodyweight), best duration (time), lowest assistance (assisted).

**Last target change**: the most recent séance whose snapshot differs from the one before it. If no snapshot exists, the change is counted from the first séance with a snapshot.

## Suggestion identity and dismissal

```ts
type ProgressionSuggestion = {
  kind: "set_target" | "load_up" | "reps_up" | "variant" | "assist_down" | "time_up" | "deload";
  templateExerciseKey: string;
  from: ExerciseTarget & { exerciseId: string };
  to: ExerciseTarget & { exerciseId: string };
  basisWorkoutId: string;          // the newest séance of the history
  key: string;                     // `${templateExerciseKey}:${kind}:${basisWorkoutId}`
};
```

- Return `null` when `key === dismissedKey`. « Plus tard » writes the key, so the same suggestion comes back only after a new séance changes `basisWorkoutId`.
- **Appliquer** writes `to` into the template row (`templateExercises` stamped), clears `dismissedSuggestionKey`, and when the workout is still in progress, updates its `target` snapshot and the empty-field placeholders.
- Rounding: loads are stored with at most two decimals (`Math.round(x * 100) / 100`) and displayed with French decimals, dropping « ,00 ».

## Estimated max (« Max estimé »)

- Epley: `e1rm = w × (1 + r / 30)`, for `1 ≤ r ≤ 12` and `w > 0`; with `r = 1`, the result is `w`. A set with more than 12 reps gives no estimate.
- It is computed only for `loadType = "external"`. Bodyweight and assisted exercises have no estimate in v1, because body weight is not tracked.

## Volume

`Σ reps × chargeKg` over the work sets of external exercises. Bodyweight volume is the total reps.

## Records (FR-051)

Per `exerciseId`, over the work sets of completed, non-deleted workouts:

| Record | Load types | Tie-break |
|---|---|---|
| `heaviest` — Charge max | external | earliest date |
| `e1rm` — Max estimé | external | earliest date |
| `repsAtLoad` — Rép. à une charge (existing) | external | — |
| `mostReps` — Plus de répétitions | bodyweight | earliest date |
| `longestHold` — Durée max | time | earliest date |
| `leastAssistance` — Assistance min | assisted | earliest date |

A workout shows « Record personnel » on an exercise when one of its work sets beats a record held by the workouts started before it. The first time an exercise is logged never counts as a record (existing rule).

## Series for the curve (FR-050)

`progressionSeries(logs, exerciseId, metric)` returns `{ calendarDate, workoutId, value }[]` sorted by date, one point per workout (its best work set for the metric), plus `targetSteps: { fromDate, value }[]` derived from the snapshots, when there are any.

## Test matrix (minimum, SC-004)

R0 to R5, R3r, R3b, R3c and P1, each tested positively and negatively. Also covered: a warm-up set that would succeed but does not count; a legacy set with no `done` flag; a legacy séance with no snapshot that uses the current target; fewer sets than the target; a weight that is not a multiple of the step; deload rounding when the result is below the step; the 25-rep ceiling exactly; assistance reaching 0 with and without a variant; a dismissed key that is hidden and then shows again after a new basis; suggestions switched off per exercise and globally; `loadType = "none"`; two rows of the same exercise in one séance kept apart by `key`; an estimated max at 1, 12 and 13 reps.
