import { describe, expect, it } from "vitest";

import {
  formatSetField,
  readSetFieldInput,
  sanitizeLoggedExercises,
} from "@/domain/fitness/field-input";
import { setRowSchema, validateLoggedExercises } from "@/domain/fitness/workout-log";

describe("readSetFieldInput", () => {
  const set = { reps: 8, chargeKg: 100, rpe: 7 };

  it.each([
    ["reps", "12", { ...set, reps: 12 }],
    ["reps", " 0 ", { ...set, reps: 0 }],
    ["charge", "42,5", { ...set, chargeKg: 42.5 }],
    ["charge", "42.5", { ...set, chargeKg: 42.5 }],
    ["charge", "42,", { ...set, chargeKg: 42 }],
    ["charge", ",5", { ...set, chargeKg: 0.5 }],
    ["duration", "1,5", { ...set, durationSeconds: 90 }],
    ["rpe", "10", { ...set, rpe: 10 }],
    ["rpe", "1", { ...set, rpe: 1 }],
    ["distanceNote", "  5 km  ", { ...set, distanceNote: "5 km" }],
  ] as const)("writes %s « %s »", (field, raw, expected) => {
    expect(readSetFieldInput(set, field, raw)).toEqual({ ok: true, set: expected });
  });

  it.each(["reps", "charge", "duration", "rpe", "distanceNote"] as const)(
    "clears %s when emptied",
    (field) => {
      const full = { ...set, durationSeconds: 60, distanceNote: "note" };
      const result = readSetFieldInput(full, field, "  ");
      expect(result.ok).toBe(true);
      const key = {
        reps: "reps",
        charge: "chargeKg",
        duration: "durationSeconds",
        rpe: "rpe",
        distanceNote: "distanceNote",
      }[field];
      expect(result.ok && key in result.set).toBe(false);
    },
  );

  it.each([
    ["rpe", "11"],
    ["rpe", "0"],
    ["rpe", "7,5"],
    ["reps", "8,5"],
    ["reps", "8.5"],
    ["reps", "-3"],
    ["reps", "1e3"],
    ["reps", "huit"],
    ["charge", "-5"],
    ["charge", "abc"],
    ["charge", "1".repeat(400)],
    ["duration", "-1"],
    ["duration", "1:30"],
    ["distanceNote", "x".repeat(501)],
  ] as const)("refuses %s « %s » and leaves the set as it was", (field, raw) => {
    expect(readSetFieldInput(set, field, raw)).toEqual({ ok: false });
  });

  it("only ever writes sets the schema accepts", () => {
    for (const raw of ["0", "1", "10", "11", "8,5", "-1", "999999", "", "a"]) {
      for (const field of ["reps", "charge", "duration", "rpe"] as const) {
        const result = readSetFieldInput({}, field, raw);
        if (result.ok) expect(setRowSchema.safeParse(result.set).success).toBe(true);
      }
    }
  });
});

describe("formatSetField", () => {
  it("shows French decimals and minutes", () => {
    expect(formatSetField({ chargeKg: 42.5 }, "charge")).toBe("42,5");
    expect(formatSetField({ chargeKg: 100 }, "charge")).toBe("100");
    expect(formatSetField({ durationSeconds: 90 }, "duration")).toBe("1,5");
    expect(formatSetField({ durationSeconds: 100 }, "duration")).toBe("1,67");
    expect(formatSetField({ reps: 8 }, "reps")).toBe("8");
    expect(formatSetField({}, "rpe")).toBe("");
    expect(formatSetField({ distanceNote: "5 km" }, "distanceNote")).toBe("5 km");
  });
});

describe("sanitizeLoggedExercises", () => {
  it("drops each invalid field and keeps every valid one", () => {
    const poisoned = [
      {
        exerciseId: "souleve-de-terre",
        nameFrSnapshot: "Soulevé de terre",
        sets: [
          { reps: 8, chargeKg: 100, rpe: 11 },
          { reps: 8.5, chargeKg: 110, rpe: 8 },
          { reps: 6, chargeKg: -1, durationSeconds: Number.NaN },
        ],
      },
      { exerciseId: "pompes", nameFrSnapshot: "", sets: [{ reps: 12 }] },
    ];
    expect(validateLoggedExercises(poisoned)).not.toBeNull();

    const clean = sanitizeLoggedExercises(poisoned);

    expect(clean).toEqual([
      {
        exerciseId: "souleve-de-terre",
        nameFrSnapshot: "Soulevé de terre",
        sets: [{ reps: 8, chargeKg: 100 }, { chargeKg: 110, rpe: 8 }, { reps: 6 }],
      },
      { exerciseId: "pompes", nameFrSnapshot: "pompes", sets: [{ reps: 12 }] },
    ]);
    expect(validateLoggedExercises(clean)).toBeNull();
  });

  // 019 R13: the set schema is loose, so a field written by a later version no longer blocks a
  // save; it is kept, so a rewrite here never strips it.
  it("keeps fields a later version wrote, and the save still validates", () => {
    const withExtra = [
      {
        exerciseId: "pompes",
        nameFrSnapshot: "Pompes",
        target: { sets: 3, reps: 15 },
        sets: [{ reps: 3, tempo: "3-1-1", rpe: 12 }],
      },
    ];
    const clean = sanitizeLoggedExercises(withExtra as never);
    expect(clean).toEqual([
      {
        exerciseId: "pompes",
        nameFrSnapshot: "Pompes",
        target: { sets: 3, reps: 15 },
        sets: [{ reps: 3, tempo: "3-1-1" }],
      },
    ]);
    expect(validateLoggedExercises(clean)).toBeNull();
  });
});
