import { describe, expect, it } from "vitest";

import { targetOfRow, type ExerciseTarget } from "@/domain/fitness/exercise-target";
import {
  estimatedMax,
  historyForRow,
  sessionSucceeds,
  suggestProgression,
  type ProgressionInput,
} from "@/domain/fitness/progression-rules";
import type { TemplateExercise } from "@/domain/fitness/session-template";
import type { SetRow } from "@/domain/fitness/workout-log";
import {
  doneSet,
  fixedTemplateRow,
  legacySet,
  loggedExercise,
  rangeTemplateRow,
  rowHistory,
  sets,
  templateRow,
  timedTemplateRow,
  uuid,
  warmupSet,
  workoutLog,
} from "./fixtures";

/** T1950: the test matrix of contracts/progression-rules.md (SC-004). */

const TEMPLATE = uuid();

type Kind = Pick<ProgressionInput, "loadType" | "measure">;
const EXTERNAL: Kind = { loadType: "external", measure: "reps" };
const BODYWEIGHT: Kind = { loadType: "bodyweight", measure: "reps" };
const ASSISTED: Kind = { loadType: "assisted", measure: "reps" };
const TIMED: Kind = { loadType: "bodyweight", measure: "time" };

function input(
  row: TemplateExercise,
  sessions: { sets: SetRow[]; target?: ExerciseTarget | null }[],
  overrides: Partial<ProgressionInput> = {},
): ProgressionInput {
  const logs = rowHistory({ templateId: TEMPLATE, row, sessions });
  return {
    templateExerciseKey: row.key ?? row.exerciseId,
    exerciseId: row.exerciseId,
    target: targetOfRow(row),
    ...EXTERNAL,
    stepKg: 2.5,
    harderVariantId: null,
    history: historyForRow({ logs, templateId: TEMPLATE, row }),
    dismissedKey: null,
    enabled: true,
    ...overrides,
  };
}

const top = (reps: number, chargeKg?: number): SetRow =>
  chargeKg === undefined ? doneSet({ reps, chargeKg: undefined }) : doneSet({ reps, chargeKg });

describe("R1: a range at a weight, reached on the last séance", () => {
  const row = rangeTemplateRow();

  it("adds one step and goes back to the bottom of the range", () => {
    const suggestion = suggestProgression(input(row, [{ sets: sets(3, top(12, 60)) }]));
    expect(suggestion).toMatchObject({
      kind: "load_up",
      from: { exerciseId: row.exerciseId, sets: 3, reps: 8, repsMax: 12, loadKg: 60 },
      to: { exerciseId: row.exerciseId, sets: 3, reps: 8, repsMax: 12, loadKg: 62.5 },
    });
  });

  it("waits while one set misses the top of the range", () => {
    const missed = [top(12, 60), top(12, 60), top(11, 60)];
    expect(suggestProgression(input(row, [{ sets: missed }]))?.kind).not.toBe("load_up");
  });

  it("waits when a set was lighter than the target", () => {
    const lighter = [top(12, 60), top(12, 60), top(12, 57.5)];
    expect(suggestProgression(input(row, [{ sets: lighter }]))).toBeNull();
  });

  it("does not count a warm-up that would succeed", () => {
    const withWarmup = [warmupSet({ reps: 12, chargeKg: 60 }), top(12, 60), top(12, 60)];
    expect(suggestProgression(input(row, [{ sets: withWarmup }]))).toBeNull();
  });

  it("counts a legacy set with no done flag", () => {
    const legacy = sets(3, legacySet({ reps: 12, chargeKg: 60 }));
    expect(suggestProgression(input(row, [{ sets: legacy }]))?.kind).toBe("load_up");
  });

  it("does not count a set never validated", () => {
    const pending = [top(12, 60), top(12, 60), { reps: 12, chargeKg: 60, done: false }];
    expect(suggestProgression(input(row, [{ sets: pending }]))).toBeNull();
  });

  it("does not succeed with fewer sets than the target", () => {
    expect(suggestProgression(input(row, [{ sets: sets(2, top(12, 60)) }]))).toBeNull();
  });

  it("adds the step to a weight that is not a multiple of it", () => {
    const odd = rangeTemplateRow({ targetLoadKg: 61 });
    expect(suggestProgression(input(odd, [{ sets: sets(3, top(12, 61)) }]))?.to.loadKg).toBe(63.5);
  });

  it("takes the lowest weight lifted when the target has none", () => {
    const noWeight = rangeTemplateRow({ targetLoadKg: undefined });
    const done = [top(12, 60), top(12, 62.5), top(12, 60)];
    expect(suggestProgression(input(noWeight, [{ sets: done }]))?.to.loadKg).toBe(62.5);
  });
});

describe("R2: fixed reps at a weight, reached twice in a row", () => {
  const row = templateRow({
    exerciseId: "developpe-couche-barre",
    defaultSetCount: 3,
    targetReps: 10,
    targetLoadKg: 60,
  });

  it("adds one step with the same reps", () => {
    const suggestion = suggestProgression(
      input(row, [{ sets: sets(3, top(10, 60)) }, { sets: sets(3, top(10, 60)) }]),
    );
    expect(suggestion).toMatchObject({ kind: "load_up", to: { reps: 10, loadKg: 62.5 } });
  });

  it("waits after one success only", () => {
    const once = [{ sets: sets(3, top(9, 60)) }, { sets: sets(3, top(10, 60)) }];
    expect(suggestProgression(input(row, once))).toBeNull();
  });
});

describe("R3: bodyweight, fixed reps, twice in a row", () => {
  it("adds 2 reps from 10 reps", () => {
    const row = fixedTemplateRow();
    const twice = [{ sets: sets(3, top(15)) }, { sets: sets(3, top(15)) }];
    expect(suggestProgression(input(row, twice, BODYWEIGHT))).toMatchObject({
      kind: "reps_up",
      to: { sets: 3, reps: 17 },
    });
  });

  it("adds 1 rep below 10 reps", () => {
    const row = fixedTemplateRow({ targetReps: 8 });
    const twice = [{ sets: sets(3, top(8)) }, { sets: sets(3, top(8)) }];
    expect(suggestProgression(input(row, twice, BODYWEIGHT))?.to.reps).toBe(9);
  });

  it("waits after one success", () => {
    const row = fixedTemplateRow();
    const once = [{ sets: sets(3, top(12)) }, { sets: sets(3, top(15)) }];
    expect(suggestProgression(input(row, once, BODYWEIGHT))).toBeNull();
  });

  it("reaches 25 reps exactly, and no further", () => {
    const row = fixedTemplateRow({ targetReps: 23 });
    const twice = [{ sets: sets(3, top(23)) }, { sets: sets(3, top(23)) }];
    expect(suggestProgression(input(row, twice, BODYWEIGHT))?.to.reps).toBe(25);
  });
});

describe("R3r: bodyweight range, the last séance", () => {
  it("moves the range up by 2", () => {
    const row = fixedTemplateRow({ targetReps: 8, targetRepsMax: 12 });
    const suggestion = suggestProgression(input(row, [{ sets: sets(3, top(12)) }], BODYWEIGHT));
    expect(suggestion).toMatchObject({ kind: "reps_up", to: { reps: 10, repsMax: 14 } });
  });

  it("waits while a set misses the top", () => {
    const row = fixedTemplateRow({ targetReps: 8, targetRepsMax: 12 });
    const missed = [top(12), top(12), top(10)];
    expect(suggestProgression(input(row, [{ sets: missed }], BODYWEIGHT))).toBeNull();
  });
});

describe("R3b and R3c: past 25 reps", () => {
  const row = fixedTemplateRow({ exerciseId: "pompes-inclinees", targetReps: 24 });
  const twice = [{ sets: sets(3, top(24)) }, { sets: sets(3, top(24)) }];

  it("offers the harder variant at 8 reps, with no target weight", () => {
    const suggestion = suggestProgression(
      input(row, twice, { ...BODYWEIGHT, harderVariantId: "pompes" }),
    );
    expect(suggestion?.kind).toBe("variant");
    expect(suggestion?.to).toEqual({ exerciseId: "pompes", sets: 3, reps: 8 });
  });

  it("offers 6–10 reps of the variant for a range", () => {
    const range = fixedTemplateRow({
      exerciseId: "pompes-inclinees",
      targetReps: 20,
      targetRepsMax: 24,
    });
    const suggestion = suggestProgression(
      input(range, [{ sets: sets(3, top(24)) }], { ...BODYWEIGHT, harderVariantId: "pompes" }),
    );
    expect(suggestion?.to).toMatchObject({ exerciseId: "pompes", reps: 6, repsMax: 10 });
  });

  it("adds 2,5 kg of weight at 12 reps when there is no variant", () => {
    const suggestion = suggestProgression(input(row, twice, BODYWEIGHT));
    expect(suggestion).toMatchObject({ kind: "load_up", to: { reps: 12, loadKg: 2.5 } });
  });

  it("adds to the weight already worn", () => {
    const weighted = fixedTemplateRow({ targetReps: 24, targetLoadKg: 5 });
    const worn = [{ sets: sets(3, top(24, 5)) }, { sets: sets(3, top(24, 5)) }];
    expect(suggestProgression(input(weighted, worn, BODYWEIGHT))?.to.loadKg).toBe(7.5);
  });
});

describe("R4: assisted", () => {
  const row = fixedTemplateRow({
    exerciseId: "tractions-assistees",
    targetReps: 8,
    targetLoadKg: 20,
  });
  const twice = (assistance: number) => [
    { sets: sets(3, top(8, assistance)) },
    { sets: sets(3, top(8, assistance)) },
  ];

  it("lowers the assistance by one step after two successes", () => {
    const suggestion = suggestProgression(input(row, twice(20), { ...ASSISTED, stepKg: 5 }));
    expect(suggestion).toMatchObject({ kind: "assist_down", to: { loadKg: 15 } });
  });

  it("counts less assistance than the target as a success", () => {
    expect(suggestProgression(input(row, twice(15), { ...ASSISTED, stepKg: 5 }))?.kind).toBe(
      "assist_down",
    );
  });

  it("waits when more assistance was needed", () => {
    expect(suggestProgression(input(row, twice(25), { ...ASSISTED, stepKg: 5 }))).toBeNull();
  });

  it("goes down to no assistance, never below", () => {
    const low = fixedTemplateRow({
      exerciseId: "tractions-assistees",
      targetReps: 8,
      targetLoadKg: 3,
    });
    const suggestion = suggestProgression(input(low, twice(3), { ...ASSISTED, stepKg: 5 }));
    expect(suggestion?.to.loadKg).toBe(0);
  });

  it("offers the unassisted variant at 0 kg", () => {
    const none = fixedTemplateRow({
      exerciseId: "tractions-assistees",
      targetReps: 8,
      targetLoadKg: 0,
    });
    const suggestion = suggestProgression(
      input(none, twice(0), { ...ASSISTED, stepKg: 5, harderVariantId: "traction-supination" }),
    );
    expect(suggestion).toMatchObject({
      kind: "variant",
      to: { exerciseId: "traction-supination", reps: 8 },
    });
    expect(suggestion?.to.loadKg).toBeUndefined();
  });

  it("has nothing to offer at 0 kg without a variant", () => {
    const none = fixedTemplateRow({
      exerciseId: "tractions-assistees",
      targetReps: 8,
      targetLoadKg: 0,
    });
    expect(suggestProgression(input(none, twice(0), { ...ASSISTED, stepKg: 5 }))).toBeNull();
  });
});

describe("R5: timed", () => {
  it("adds 5 s below a minute", () => {
    const row = timedTemplateRow();
    const twice = [
      { sets: sets(3, doneSet({ durationSeconds: 45, reps: undefined, chargeKg: undefined })) },
      { sets: sets(3, doneSet({ durationSeconds: 50, reps: undefined, chargeKg: undefined })) },
    ];
    expect(suggestProgression(input(row, twice, TIMED))).toMatchObject({
      kind: "time_up",
      to: { durationSeconds: 50 },
    });
  });

  it("adds 10 s from a minute", () => {
    const row = timedTemplateRow({ targetDurationSeconds: 60 });
    const held = doneSet({ durationSeconds: 60, reps: undefined, chargeKg: undefined });
    const twice = [{ sets: sets(3, held) }, { sets: sets(3, held) }];
    expect(suggestProgression(input(row, twice, TIMED))?.to.durationSeconds).toBe(70);
  });

  it("waits when a hold was shorter", () => {
    const row = timedTemplateRow();
    const short = doneSet({ durationSeconds: 40, reps: undefined, chargeKg: undefined });
    const held = doneSet({ durationSeconds: 45, reps: undefined, chargeKg: undefined });
    const twice = [{ sets: [held, held, short] }, { sets: sets(3, held) }];
    expect(suggestProgression(input(row, twice, TIMED))).toBeNull();
  });
});

describe("R0: no target yet", () => {
  it("offers to keep what was done", () => {
    const row = templateRow({ exerciseId: "developpe-couche-barre" });
    const done = [top(12, 60), top(10, 62.5), warmupSet({ reps: 12, chargeKg: 80 })];
    expect(suggestProgression(input(row, [{ sets: done }]))).toMatchObject({
      kind: "set_target",
      to: { sets: 2, reps: 10, loadKg: 62.5 },
    });
  });

  it("keeps the shortest hold for a timed exercise", () => {
    const row = templateRow({ exerciseId: "planche" });
    const holds = [30, 45].map((durationSeconds) =>
      doneSet({ durationSeconds, reps: undefined, chargeKg: undefined }),
    );
    expect(suggestProgression(input(row, [{ sets: holds }], TIMED))?.to).toMatchObject({
      sets: 2,
      durationSeconds: 30,
    });
  });

  it("has nothing to keep when no set was done", () => {
    const row = templateRow({ exerciseId: "developpe-couche-barre" });
    expect(suggestProgression(input(row, [{ sets: [{}, warmupSet()] }]))).toBeNull();
  });
});

describe("P1: plateau", () => {
  const row = rangeTemplateRow({ targetLoadKg: 100, targetRepsMax: 10, targetReps: 6 });
  const stuck = { sets: sets(3, top(8, 100)) };

  it("offers a lighter séance after 4 séances with no success and no progress", () => {
    const suggestion = suggestProgression(input(row, [stuck, stuck, stuck, stuck]));
    expect(suggestion).toMatchObject({ kind: "deload", to: { loadKg: 90 }, stalledFor: 4 });
  });

  it("rounds the lighter weight down to the step", () => {
    const odd = rangeTemplateRow({ targetLoadKg: 62.5, targetRepsMax: 10, targetReps: 6 });
    const stuckOdd = { sets: sets(3, top(8, 62.5)) };
    expect(
      suggestProgression(input(odd, [stuckOdd, stuckOdd, stuckOdd, stuckOdd]))?.to.loadKg,
    ).toBe(55);
  });

  it("offers nothing when the lighter weight would be under one step", () => {
    const light = rangeTemplateRow({ targetLoadKg: 2.5, targetRepsMax: 10, targetReps: 6 });
    const stuckLight = { sets: sets(3, top(8, 2.5)) };
    expect(
      suggestProgression(input(light, [stuckLight, stuckLight, stuckLight, stuckLight])),
    ).toBeNull();
  });

  it("waits with only 3 séances since the target changed", () => {
    const before = { ...stuck, target: { sets: 3, reps: 6, repsMax: 10, loadKg: 97.5 } };
    expect(suggestProgression(input(row, [before, stuck, stuck, stuck]))).toBeNull();
  });

  it("waits while the best set still improves", () => {
    const better = { sets: sets(3, top(9, 100)) };
    const history = [better, better, better, stuck, stuck, stuck, stuck, stuck];
    expect(suggestProgression(input(row, history))?.kind).toBe("deload");
    const improving = [stuck, stuck, stuck, stuck, better, stuck, stuck, stuck];
    expect(suggestProgression(input(row, improving))).toBeNull();
  });

  it("takes 20 % off the reps of a bodyweight exercise", () => {
    const pushUps = fixedTemplateRow({ targetReps: 20 });
    const stuckReps = { sets: sets(3, top(16)) };
    const suggestion = suggestProgression(
      input(pushUps, [stuckReps, stuckReps, stuckReps, stuckReps], BODYWEIGHT),
    );
    expect(suggestion).toMatchObject({ kind: "deload", to: { reps: 16 } });
  });

  it("adds one step of assistance", () => {
    const assisted = fixedTemplateRow({
      exerciseId: "tractions-assistees",
      targetReps: 8,
      targetLoadKg: 20,
    });
    const stuckAssisted = { sets: sets(3, top(6, 20)) };
    const suggestion = suggestProgression(
      input(assisted, [stuckAssisted, stuckAssisted, stuckAssisted, stuckAssisted], {
        ...ASSISTED,
        stepKg: 5,
      }),
    );
    expect(suggestion).toMatchObject({ kind: "deload", to: { loadKg: 25 } });
  });
});

describe("switches, dismissal and identity", () => {
  const row = rangeTemplateRow();
  const success = { sets: sets(3, top(12, 60)) };

  it("offers nothing when switched off, for the exercise or everywhere", () => {
    expect(suggestProgression(input(row, [success], { enabled: false }))).toBeNull();
  });

  it("offers nothing for an exercise with no load", () => {
    expect(suggestProgression(input(row, [success], { loadType: "none" }))).toBeNull();
  });

  it("waits for the next séance once the goal changed after the last one (applied)", () => {
    const applied = rangeTemplateRow({ key: row.key, targetLoadKg: 62.5 });
    const done = { ...success, target: targetOfRow(row) };
    expect(suggestProgression(input(applied, [done]))).toBeNull();
    const nextSuccess = { sets: sets(3, top(12, 62.5)), target: targetOfRow(applied) };
    expect(suggestProgression(input(applied, [done, nextSuccess]))?.to.loadKg).toBe(65);
  });

  it("still proposes after a change of rest or note only", () => {
    const rested = rangeTemplateRow({ key: row.key, restSeconds: 120, notes: "Coudes serrés" });
    const done = { ...success, target: targetOfRow(row) };
    expect(suggestProgression(input(rested, [done]))?.kind).toBe("load_up");
  });

  it("hides a dismissed suggestion until a new séance changes its basis", () => {
    const base = input(row, [success]);
    const first = suggestProgression(base);
    expect(first?.key).toBe(`${row.key}:load_up:${base.history[0]?.workoutId}`);
    expect(suggestProgression({ ...base, dismissedKey: first!.key })).toBeNull();
    const newer = input(row, [success]).history[0]!;
    const again = suggestProgression({
      ...base,
      history: [newer, ...base.history],
      dismissedKey: first!.key,
    });
    expect(again?.kind).toBe("load_up");
    expect(again?.key).not.toBe(first?.key);
  });

  it("uses the current target for a legacy séance with no snapshot", () => {
    const legacy = { sets: sets(3, top(12, 60)), target: null };
    expect(suggestProgression(input(row, [legacy]))?.kind).toBe("load_up");
  });

  it("keeps two rows of the same exercise apart by their key", () => {
    const heavy = rangeTemplateRow();
    const light = rangeTemplateRow({ targetLoadKg: 40 });
    const log = workoutLog({
      sessionTemplateId: TEMPLATE,
      loggedExercises: [
        loggedExercise({
          exerciseId: heavy.exerciseId,
          templateExerciseKey: heavy.key,
          target: targetOfRow(heavy),
          sets: sets(3, top(12, 60)),
        }),
        loggedExercise({
          exerciseId: light.exerciseId,
          templateExerciseKey: light.key,
          target: targetOfRow(light),
          sets: sets(3, top(9, 40)),
        }),
      ],
    });
    const heavyHistory = historyForRow({ logs: [log], templateId: TEMPLATE, row: heavy });
    const lightHistory = historyForRow({ logs: [log], templateId: TEMPLATE, row: light });
    expect(heavyHistory[0]?.workSets[0]?.chargeKg).toBe(60);
    expect(lightHistory[0]?.workSets[0]?.chargeKg).toBe(40);
  });

  it("never counts a free workout toward a séance row", () => {
    const free = workoutLog({
      sessionTemplateId: null,
      loggedExercises: [loggedExercise({ exerciseId: row.exerciseId, sets: sets(3, top(12, 60)) })],
    });
    expect(historyForRow({ logs: [free], templateId: TEMPLATE, row })).toEqual([]);
  });

  it("judges a séance against its own snapshot", () => {
    expect(
      sessionSucceeds(
        {
          workoutId: "w",
          calendarDate: "2026-12-01",
          target: { sets: 2, reps: 5, loadKg: 50 },
          workSets: sets(2, top(5, 50)),
        },
        { sets: 3, reps: 8, loadKg: 60 },
        EXTERNAL,
      ),
    ).toBe(true);
  });
});

describe("estimatedMax (Epley)", () => {
  it("is the weight itself at 1 rep, w × (1 + r / 30) up to 12, nothing past it", () => {
    expect(estimatedMax(100, 1)).toBe(100);
    expect(estimatedMax(60, 12)).toBeCloseTo(84);
    expect(estimatedMax(60, 13)).toBeNull();
    expect(estimatedMax(0, 5)).toBeNull();
  });
});
