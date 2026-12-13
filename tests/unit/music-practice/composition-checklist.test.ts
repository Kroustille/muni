import { describe, expect, it } from "vitest";

import {
  CHECKLIST_CATALOG,
  addOwnItem,
  compositionChecklistSchema,
  emptyChecklist,
  removeOwnItem,
  stageItems,
  stageProgress,
  toggleChecklistItem,
  validateChecklist,
} from "@/domain/music-practice/composition-checklist";
import { COMPOSITION_STAGES } from "@/domain/music-practice/composition-stage";

const OWN_A = "aaaaaaaa-0000-4000-8000-000000000001";
const OWN_B = "aaaaaaaa-0000-4000-8000-000000000002";

describe("checklist catalog (FR-013, data-model § Checklist catalog)", () => {
  it("has 3, 5, 3, 4, 4, 4 and 0 items per stage", () => {
    expect(COMPOSITION_STAGES.map((stage) => CHECKLIST_CATALOG[stage].length)).toEqual([
      3, 5, 3, 4, 4, 4, 0,
    ]);
  });

  it("keeps its 23 keys forever", () => {
    expect(COMPOSITION_STAGES.flatMap((stage) => CHECKLIST_CATALOG[stage])).toMatchInlineSnapshot(`
      [
        "idea.motif",
        "idea.tempo_key",
        "idea.first_loop",
        "development.melody",
        "development.chords",
        "development.drums",
        "development.bass",
        "development.chorus_loop",
        "sound_design.lead",
        "sound_design.textures",
        "sound_design.transition_fx",
        "arrangement.structure",
        "arrangement.intro_outro",
        "arrangement.transitions",
        "arrangement.variations",
        "mixing.levels",
        "mixing.low_end",
        "mixing.space",
        "mixing.other_speakers",
        "mastering.loudness",
        "mastering.fresh_ears",
        "mastering.export",
        "mastering.release_info",
      ]
    `);
  });
});

describe("ticking (FR-014)", () => {
  it("toggles a key on and off", () => {
    const once = toggleChecklistItem(emptyChecklist(), "development.melody");
    expect(once.done).toEqual(["development.melody"]);
    expect(toggleChecklistItem(once, "development.melody").done).toEqual([]);
  });

  it("keeps keys it does not know, and extra top-level keys, on rewrite", () => {
    const stored = compositionChecklistSchema.parse({
      done: ["development.retired_item"],
      own: [],
      later: { kept: true },
    });
    const next = toggleChecklistItem(stored, "development.bass");
    expect(next.done).toEqual(["development.retired_item", "development.bass"]);
    expect((next as Record<string, unknown>).later).toEqual({ kept: true });
  });
});

describe("own items (FR-016)", () => {
  it("adds up to five per stage, label trimmed to 1–80 characters", () => {
    let checklist = emptyChecklist();
    for (let index = 0; index < 5; index++) {
      checklist = addOwnItem(checklist, {
        id: `aaaaaaaa-0000-4000-8000-00000000001${index}`,
        stage: "mixing",
        label: `  Point ${index}  `,
      });
    }
    expect(checklist.own).toHaveLength(5);
    expect(checklist.own[0]!.label).toBe("Point 0");
    expect(() =>
      addOwnItem(checklist, { id: OWN_A, stage: "mixing", label: "Sixième" }),
    ).toThrow(/checklist/);
    // Another stage still has room.
    expect(addOwnItem(checklist, { id: OWN_A, stage: "mastering", label: "Ok" }).own).toHaveLength(
      6,
    );
  });

  it("refuses an empty or too long label, « Sorti », an unknown stage and a duplicate id", () => {
    const base = emptyChecklist();
    expect(() => addOwnItem(base, { id: OWN_A, stage: "mixing", label: "   " })).toThrow();
    expect(() =>
      addOwnItem(base, { id: OWN_A, stage: "mixing", label: "x".repeat(81) }),
    ).toThrow();
    expect(addOwnItem(base, { id: OWN_A, stage: "mixing", label: "x".repeat(80) }).own).toHaveLength(
      1,
    );
    expect(() => addOwnItem(base, { id: OWN_A, stage: "released", label: "Non" })).toThrow();
    expect(() => addOwnItem(base, { id: OWN_A, stage: "nope" as never, label: "Non" })).toThrow();
    const once = addOwnItem(base, { id: OWN_A, stage: "mixing", label: "Un" });
    expect(() => addOwnItem(once, { id: OWN_A, stage: "mixing", label: "Deux" })).toThrow();
  });

  it("removing an own item drops it from the ticked keys", () => {
    let checklist = addOwnItem(emptyChecklist(), { id: OWN_A, stage: "mixing", label: "Voix" });
    checklist = toggleChecklistItem(checklist, OWN_A);
    checklist = toggleChecklistItem(checklist, "mixing.levels");
    const removed = removeOwnItem(checklist, OWN_A);
    expect(removed.own).toEqual([]);
    expect(removed.done).toEqual(["mixing.levels"]);
  });
});

describe("progress (FR-015)", () => {
  it("counts defaults and own items of the stage, never unknown keys", () => {
    let checklist = addOwnItem(emptyChecklist(), { id: OWN_A, stage: "arrangement", label: "A" });
    checklist = addOwnItem(checklist, { id: OWN_B, stage: "mixing", label: "B" });
    checklist = { ...checklist, done: ["arrangement.structure", OWN_A, OWN_B, "arrangement.gone"] };
    expect(stageProgress(checklist, "arrangement")).toEqual({ done: 2, total: 5 });
    expect(stageProgress(checklist, "mixing")).toEqual({ done: 1, total: 5 });
    expect(stageProgress(checklist, "released")).toEqual({ done: 0, total: 0 });
    const items = stageItems(checklist, "arrangement");
    expect(items.map((item) => [item.key, item.own, item.done])).toEqual([
      ["arrangement.structure", false, true],
      ["arrangement.intro_outro", false, false],
      ["arrangement.transitions", false, false],
      ["arrangement.variations", false, false],
      [OWN_A, true, true],
    ]);
    expect(items[4]!.label).toBe("A");
  });
});

describe("validateChecklist (data-model § Validation)", () => {
  it("accepts the empty and a full checklist", () => {
    expect(validateChecklist(emptyChecklist())).toBeNull();
  });

  it("refuses six own items on a stage, a bad label, « Sorti » and duplicate ids", () => {
    const own = (index: number, stage = "mixing", label = "Point") => ({
      id: `aaaaaaaa-0000-4000-8000-00000000002${index}`,
      stage,
      label,
    });
    const six = { done: [], own: [0, 1, 2, 3, 4, 5].map((index) => own(index)) };
    expect(validateChecklist(six as never)).toMatch(/checklist/);
    expect(validateChecklist({ done: [], own: [own(0, "mixing", " ")] } as never)).toMatch(
      /checklist/,
    );
    expect(validateChecklist({ done: [], own: [own(0, "released")] } as never)).toMatch(
      /checklist/,
    );
    expect(validateChecklist({ done: [], own: [own(0), own(0)] } as never)).toMatch(/checklist/);
  });
});
