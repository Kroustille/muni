import { describe, expect, it } from "vitest";

import {
  ensureRowKeys,
  hasTarget,
  rowWithTarget,
  sameTarget,
  targetIssues,
  targetOfRow,
  type ExerciseTarget,
} from "@/domain/fitness/exercise-target";
import {
  fitnessSessionTemplateToWire,
  fitnessSessionTemplateWireSchema,
  mergeFitnessSessionTemplate,
  templateExerciseSchema,
  wireToFitnessSessionTemplate,
} from "@/domain/fitness/session-template";
import { legacyTemplateRow, rangeTemplateRow, template, timedTemplateRow } from "./fixtures";

/** T1914: targets per template row (data-model § TemplateExercise v2, FR-011, FR-015). */

describe("ExerciseTarget mapping", () => {
  it("reads the 008 names as sets and reps", () => {
    expect(targetOfRow(legacyTemplateRow({ defaultSetCount: 3, targetReps: 15 }))).toEqual({
      sets: 3,
      reps: 15,
    });
  });

  it("reads every 019 target field", () => {
    const row = rangeTemplateRow({
      targetLoadKg: 62.5,
      loadStepKg: 2.5,
      progression: "off",
      restSeconds: 90,
    });
    expect(targetOfRow(row)).toEqual({
      sets: 3,
      reps: 8,
      repsMax: 12,
      loadKg: 62.5,
      restSeconds: 90,
      loadStepKg: 2.5,
      progression: "off",
    });
    expect(targetOfRow(timedTemplateRow())).toEqual({ sets: 3, durationSeconds: 45 });
  });

  it("drops a legacy set count of 0 (no target)", () => {
    expect(targetOfRow({ exerciseId: "pompes", defaultSetCount: 0 })).toEqual({});
  });

  it("writes a target back under the 008 names, so older clients still see sets and reps", () => {
    const row = { exerciseId: "pompes", key: "k", notes: "Mains larges", futureKey: 1 };
    const target: ExerciseTarget = { sets: 3, reps: 15, loadKg: 5, restSeconds: 60 };
    expect(rowWithTarget(row, target)).toEqual({
      exerciseId: "pompes",
      key: "k",
      notes: "Mains larges",
      futureKey: 1,
      defaultSetCount: 3,
      targetReps: 15,
      targetLoadKg: 5,
      restSeconds: 60,
    });
  });

  it("clears the target fields a new target leaves out", () => {
    const row = rangeTemplateRow({ progression: "off" });
    const next = rowWithTarget(row, { sets: 4, reps: 10 });
    expect(next).toEqual({
      exerciseId: row.exerciseId,
      key: row.key,
      defaultSetCount: 4,
      targetReps: 10,
    });
  });

  it("knows when a row has a target", () => {
    expect(hasTarget({})).toBe(false);
    expect(hasTarget({ restSeconds: 90 })).toBe(false);
    expect(hasTarget({ sets: 3 })).toBe(true);
    expect(hasTarget({ reps: 15 })).toBe(true);
    expect(hasTarget({ durationSeconds: 45 })).toBe(true);
  });
});

describe("target bounds and the range rule", () => {
  it.each<[string, ExerciseTarget, string[]]>([
    ["a valid range at a weight", { sets: 3, reps: 8, repsMax: 12, loadKg: 62.5 }, []],
    ["a valid timed target", { sets: 3, durationSeconds: 45, restSeconds: 90 }, []],
    ["0 sets", { sets: 0 }, ["sets"]],
    ["21 sets", { sets: 21 }, ["sets"]],
    ["0 reps", { reps: 0 }, ["reps"]],
    ["101 reps", { reps: 101 }, ["reps"]],
    ["8.5 reps", { reps: 8.5 }, ["reps"]],
    ["a range 8–6", { reps: 8, repsMax: 6 }, ["range"]],
    ["a range 8–8", { reps: 8, repsMax: 8 }, ["range"]],
    ["a range with no bottom", { repsMax: 12 }, ["range"]],
    ["a range over 100", { reps: 90, repsMax: 101 }, ["range"]],
    ["a negative weight", { loadKg: -1 }, ["load"]],
    ["a weight over 1 000 kg", { loadKg: 1000.5 }, ["load"]],
    ["three decimals", { loadKg: 62.125 }, ["load"]],
    ["0 s", { durationSeconds: 0 }, ["duration"]],
    ["over an hour", { durationSeconds: 3601 }, ["duration"]],
    ["a rest over 15 min", { restSeconds: 1000 }, ["rest"]],
    ["a step under 0,25 kg", { loadStepKg: 0.1 }, ["step"]],
    ["a step over 50 kg", { loadStepKg: 51 }, ["step"]],
  ])("%s", (_label, target, issues) => {
    expect(targetIssues(target)).toEqual(issues);
  });

  it("is enforced by the row schema (server 422)", () => {
    const base = { exerciseId: "developpe-couche-barre" };
    expect(
      templateExerciseSchema.safeParse({ ...base, targetReps: 8, targetRepsMax: 12 }).success,
    ).toBe(true);
    for (const bad of [
      { targetReps: 8, targetRepsMax: 6 },
      { targetRepsMax: 12 },
      { targetLoadKg: -1 },
      { restSeconds: 1000 },
      { targetDurationSeconds: 0 },
      { loadStepKg: 0 },
      { progression: "sometimes" },
      { key: "not-a-uuid" },
      { defaultSetCount: 21 },
    ]) {
      expect(
        templateExerciseSchema.safeParse({ ...base, ...bad }).success,
        JSON.stringify(bad),
      ).toBe(false);
    }
  });
});

describe("row keys (FR-015)", () => {
  it("gives a key to each row that lacks one and keeps the others", () => {
    const keyed = rangeTemplateRow();
    let n = 0;
    const rows = ensureRowKeys([legacyTemplateRow(), keyed, legacyTemplateRow()], () => {
      n += 1;
      return `00000000-0000-4000-8000-0000000000a${n}`;
    });
    expect(rows.map((row) => row.key)).toEqual([
      "00000000-0000-4000-8000-0000000000a1",
      keyed.key,
      "00000000-0000-4000-8000-0000000000a2",
    ]);
  });

  it("returns the same array when every row has a key", () => {
    const rows = [rangeTemplateRow(), timedTemplateRow()];
    expect(ensureRowKeys(rows, () => "x")).toBe(rows);
  });
});

describe("template wire with targets", () => {
  it("round-trips every target field", () => {
    const tpl = template({
      templateExercises: [
        rangeTemplateRow({
          loadStepKg: 2.5,
          progression: "auto",
          dismissedSuggestionKey: "k:load_up:w",
        }),
        timedTemplateRow({ notes: "Gainage", restSeconds: 60 }),
      ],
    });
    const wire = fitnessSessionTemplateToWire(tpl, null);
    expect(fitnessSessionTemplateWireSchema.safeParse(wire).success).toBe(true);
    expect(wireToFitnessSessionTemplate(wire)).toEqual(tpl);
  });

  it("merges template_exercises as one field: the later stamp wins the whole array", () => {
    const tpl = template();
    const earlier = fitnessSessionTemplateToWire(
      {
        ...tpl,
        templateExercises: [rangeTemplateRow({ targetLoadKg: 60 })],
        fieldsUpdatedAt: { ...tpl.fieldsUpdatedAt, templateExercises: "1000-0-a" },
      },
      null,
    );
    const later = fitnessSessionTemplateToWire(
      {
        ...tpl,
        templateExercises: [rangeTemplateRow({ targetLoadKg: 62.5 }), timedTemplateRow()],
        fieldsUpdatedAt: { ...tpl.fieldsUpdatedAt, templateExercises: "2000-0-b" },
      },
      null,
    );
    expect(mergeFitnessSessionTemplate(earlier, later).template_exercises).toEqual(
      later.template_exercises,
    );
    expect(mergeFitnessSessionTemplate(later, earlier).template_exercises).toEqual(
      later.template_exercises,
    );
  });
});

describe("sameTarget", () => {
  it("compares every target field, « auto » progression being the default", () => {
    expect(sameTarget({ sets: 3, reps: 8 }, { reps: 8, sets: 3, progression: "auto" })).toBe(true);
    expect(sameTarget({ sets: 3, reps: 8 }, { sets: 3, reps: 8, repsMax: 12 })).toBe(false);
    expect(sameTarget({ loadKg: 60 }, { loadKg: 60, progression: "off" })).toBe(false);
    expect(sameTarget({}, {})).toBe(true);
  });
});
