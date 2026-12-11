import { describe, expect, it } from "vitest";

import { readSetFieldInput } from "@/domain/fitness/field-input";
import { isLoadBearingStrength, setRowLayout } from "@/domain/fitness/set-input-layout";
import { catalogEntries } from "./fixtures";

/** T1926: the set row follows the load type and the measure (FR-021). */

describe("setRowLayout", () => {
  it("loaded: # · Précédent · kg · Rép. · ✓, RPE behind « Plus »", () => {
    expect(setRowLayout(catalogEntries.external)).toEqual({
      kind: "loaded",
      numbered: true,
      previous: true,
      fields: ["charge", "reps"],
      chargeRole: "weight",
      folded: ["rpe"],
    });
  });

  it("bodyweight: # · Précédent · Rép. · ✓, with « Lest » folded away", () => {
    expect(setRowLayout(catalogEntries.pushUps)).toEqual({
      kind: "bodyweight",
      numbered: true,
      previous: true,
      fields: ["reps"],
      chargeRole: "added",
      folded: ["charge", "rpe"],
    });
  });

  it("bodyweight with added weight in use: « Lest » comes out", () => {
    expect(setRowLayout(catalogEntries.pushUps, { addedWeight: true })).toMatchObject({
      fields: ["charge", "reps"],
      chargeRole: "added",
      folded: ["rpe"],
    });
  });

  it("assisted: # · Précédent · Assistance · Rép. · ✓", () => {
    expect(setRowLayout(catalogEntries.assisted)).toMatchObject({
      kind: "assisted",
      fields: ["charge", "reps"],
      chargeRole: "assistance",
      folded: ["rpe"],
    });
  });

  it("timed: # · Précédent · Durée (seconds) · ✓", () => {
    expect(setRowLayout(catalogEntries.timed)).toEqual({
      kind: "timed",
      numbered: true,
      previous: true,
      fields: ["seconds"],
      chargeRole: "added",
      folded: ["charge", "rpe"],
    });
  });

  it("cardio: Durée (min) · Distance / note · ✓, no set number", () => {
    expect(setRowLayout(catalogEntries.cardio)).toEqual({
      kind: "cardio",
      numbered: false,
      previous: true,
      fields: ["duration", "distanceNote"],
      chargeRole: null,
      folded: ["rpe"],
    });
  });

  it("mobility: a timed row in seconds, with no weight", () => {
    expect(setRowLayout(catalogEntries.mobility)).toMatchObject({
      kind: "timed",
      fields: ["seconds"],
      chargeRole: null,
      folded: ["rpe"],
    });
  });

  it("an exercise missing from the catalog falls back to reps and weight", () => {
    expect(setRowLayout(undefined)).toMatchObject({
      kind: "loaded",
      fields: ["charge", "reps"],
      chargeRole: "weight",
    });
  });
});

describe("the seconds field", () => {
  it("reads whole seconds", () => {
    expect(readSetFieldInput({}, "seconds", "45")).toEqual({
      ok: true,
      set: { durationSeconds: 45 },
    });
    expect(readSetFieldInput({ durationSeconds: 45 }, "seconds", "")).toEqual({
      ok: true,
      set: {},
    });
    expect(readSetFieldInput({}, "seconds", "4,5")).toEqual({ ok: false });
    expect(readSetFieldInput({}, "seconds", "3601")).toEqual({ ok: false });
  });
});

describe("isLoadBearingStrength (008 editor, until the rewrite)", () => {
  it("detects load-bearing strength", () => {
    expect(isLoadBearingStrength(catalogEntries.external)).toBe(true);
    expect(isLoadBearingStrength(catalogEntries.pushUps)).toBe(false);
  });
});
