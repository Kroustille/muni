import { describe, expect, it } from "vitest";

import {
  MERGED_COMPOSITION_FIELDS,
  mergeMusicComposition,
  musicCompositionSchema,
  musicCompositionToWire,
  musicCompositionWireSchema,
  normalizeMusicComposition,
  validateMusicComposition,
  wireToMusicComposition,
} from "@/domain/music-composition";
import { djSetToWire, mergeDjSet, wireToDjSet } from "@/domain/dj-set";
import {
  mergePracticeInstrument,
  practiceInstrumentToWire,
  wireToPracticeInstrument,
} from "@/domain/practice-instrument";
import {
  mergePracticeExercise,
  practiceExerciseToWire,
  wireToPracticeExercise,
} from "@/domain/practice-exercise";
import { mergePracticePlan, practicePlanToWire, wireToPracticePlan } from "@/domain/practice-plan";
import { mergePracticeLog, practiceLogToWire, wireToPracticeLog } from "@/domain/practice-log";
import {
  learningPieceToWire,
  mergeLearningPiece,
  wireToLearningPiece,
} from "@/domain/learning-piece";
import {
  buildComposition,
  buildDjSet,
  hlcAt,
  buildLearningPiece,
  buildMusicComposition,
  buildPracticeExercise,
  buildPracticeInstrument,
  buildPracticeLog,
  buildPracticePlan,
} from "./fixtures";

describe("music practice wire roundtrips", () => {
  it("roundtrips composition", () => {
    const row = buildMusicComposition({ sessionNotes: [{ date: "2026-01-01", text: "Note" }] });
    const wire = musicCompositionToWire(row);
    expect(wireToMusicComposition(wire).title).toBe(row.title);
  });

  it("roundtrips dj set", () => {
    const row = buildDjSet({ setlist: [{ sortOrder: 0, text: "Track" }] });
    const wire = djSetToWire(row);
    expect(wireToDjSet(wire).setlist[0]?.text).toBe("Track");
  });

  it("roundtrips apprentissage entities", () => {
    expect(wireToPracticeInstrument(practiceInstrumentToWire(buildPracticeInstrument())).name).toBe(
      "Piano",
    );
    expect(wireToPracticeExercise(practiceExerciseToWire(buildPracticeExercise())).title).toContain(
      "Gamme",
    );
    expect(wireToPracticePlan(practicePlanToWire(buildPracticePlan())).assignments).toHaveLength(1);
    expect(wireToPracticeLog(practiceLogToWire(buildPracticeLog())).practiceKind).toBe(
      "structured",
    );
    expect(wireToLearningPiece(learningPieceToWire(buildLearningPiece())).title).toBe("Für Elise");
  });
});

describe("music practice LWW merge", () => {
  it("merges composition fields independently", () => {
    const base = musicCompositionToWire(buildMusicComposition());
    const titleWin = {
      ...base,
      title: "New title",
      fields_updated_at: { ...base.fields_updated_at, title: "2026-02-01T00:00:00.000Z-1-a" },
    };
    const statusWin = {
      ...base,
      status: "in_progress" as const,
      fields_updated_at: { ...base.fields_updated_at, status: "2026-02-02T00:00:00.000Z-1-b" },
    };
    const merged = mergeMusicComposition(titleWin, statusWin);
    expect(merged.title).toBe("New title");
    expect(merged.status).toBe("in_progress");
  });

  it("merges dj set title and setlist", () => {
    const base = djSetToWire(buildDjSet());
    const a = {
      ...base,
      title: "A",
      fields_updated_at: { ...base.fields_updated_at, title: "2026-02-01T00:00:00.000Z-1-a" },
    };
    const b = {
      ...base,
      setlist: [{ sortOrder: 0, text: "B" }],
      fields_updated_at: { ...base.fields_updated_at, setlist: "2026-02-02T00:00:00.000Z-1-b" },
    };
    const merged = mergeDjSet(a, b);
    expect(merged.title).toBe("A");
    expect(merged.setlist[0]?.text).toBe("B");
  });

  it("merges instrument exercise plan log piece", () => {
    const i = practiceInstrumentToWire(buildPracticeInstrument());
    expect(
      mergePracticeInstrument(
        {
          ...i,
          name: "B",
          fields_updated_at: { ...i.fields_updated_at, name: "2026-02-02T00:00:00.000Z-1-b" },
        },
        i,
      ).name,
    ).toBe("B");
    const e = practiceExerciseToWire(buildPracticeExercise());
    expect(
      mergePracticeExercise(
        {
          ...e,
          title: "X",
          fields_updated_at: { ...e.fields_updated_at, title: "2026-02-02T00:00:00.000Z-1-b" },
        },
        e,
      ).title,
    ).toBe("X");
    const p = practicePlanToWire(buildPracticePlan());
    expect(
      mergePracticePlan(
        {
          ...p,
          name: "Plan B",
          fields_updated_at: { ...p.fields_updated_at, name: "2026-02-02T00:00:00.000Z-1-b" },
        },
        p,
      ).name,
    ).toBe("Plan B");
    const l = practiceLogToWire(buildPracticeLog());
    expect(
      mergePracticeLog(
        {
          ...l,
          notes: "ok",
          fields_updated_at: { ...l.fields_updated_at, notes: "2026-02-02T00:00:00.000Z-1-b" },
        },
        l,
      ).notes,
    ).toBe("ok");
    const piece = learningPieceToWire(buildLearningPiece());
    expect(
      mergeLearningPiece(
        {
          ...piece,
          title: "Piece",
          fields_updated_at: { ...piece.fields_updated_at, title: "2026-02-02T00:00:00.000Z-1-b" },
        },
        piece,
      ).title,
    ).toBe("Piece");
  });
});

describe("022: the seven composition fields (FR-090, data-model § New fields)", () => {
  const TRACKING = {
    stage: "stage",
    releasedOn: "released_on",
    checklist: "checklist",
    nextObjective: "next_objective",
    focusPinnedAt: "focus_pinned_at",
    stallRemindedOn: "stall_reminded_on",
    stallSnoozedUntil: "stall_snoozed_until",
  } as const;

  it("are on the schema and the wire, under their snake keys", () => {
    const fixture = buildComposition("stage_arrangement", {
      focusPinnedAt: "2026-12-09T20:00:00.000Z",
      stallRemindedOn: "2026-11-01",
      stallSnoozedUntil: "2026-12-01",
    });
    const wire = musicCompositionToWire(fixture);
    for (const [camel, snake] of Object.entries(TRACKING)) {
      expect(wire).toHaveProperty(snake, fixture[camel as keyof typeof TRACKING]);
    }
    expect(wire.fields_updated_at.released_on).toBe(fixture.fieldsUpdatedAt.releasedOn);
    expect(wireToMusicComposition(wire)).toEqual(fixture);
    expect(musicCompositionSchema.parse(fixture)).toEqual(fixture);
  });

  it("absent keys on a pushed wire row stay absent: no value, no stamp", () => {
    const legacy = musicCompositionToWire(buildComposition("legacy_in_progress"));
    const pushed = Object.fromEntries(
      Object.entries(legacy).filter(([key]) => !Object.values(TRACKING).includes(key as never)),
    );
    const parsed = musicCompositionWireSchema.parse(pushed);
    for (const snake of Object.values(TRACKING)) {
      expect(parsed).not.toHaveProperty(snake);
      expect(parsed.fields_updated_at).not.toHaveProperty(snake);
    }
  });

  it("an absent key never wins the merge over a stored value, stamped or not", () => {
    const stored = musicCompositionToWire(
      buildComposition("stage_mixing", { nextObjective: "Basse", stallSnoozedUntil: "2027-01-09" }),
    );
    const pushed = Object.fromEntries(
      Object.entries(stored).filter(([key]) => !Object.values(TRACKING).includes(key as never)),
    ) as typeof stored;
    pushed.fields_updated_at = { title: hlcAt("2026-12-11T10:00:00.000Z") };
    for (const merged of [
      mergeMusicComposition(stored, pushed),
      mergeMusicComposition(pushed, stored),
    ]) {
      expect(merged).toMatchObject({
        stage: "mixing",
        next_objective: "Basse",
        stall_snoozed_until: "2027-01-09",
      });
    }
  });

  it("stored rows without the keys read as null and the empty checklist", () => {
    const legacy = buildComposition("legacy_idea") as Record<string, unknown>;
    for (const camel of Object.keys(TRACKING)) delete legacy[camel];
    const read = normalizeMusicComposition(legacy as never);
    expect(read).toMatchObject({
      stage: null,
      releasedOn: null,
      checklist: { done: [], own: [] },
      nextObjective: null,
      focusPinnedAt: null,
      stallRemindedOn: null,
      stallSnoozedUntil: null,
    });
    const pulled = Object.fromEntries(
      Object.entries(musicCompositionToWire(buildComposition("legacy_idea"))).filter(
        ([key]) => !Object.values(TRACKING).includes(key as never),
      ),
    );
    expect(wireToMusicComposition(pulled as never)).toMatchObject({
      status: "idea",
      stage: null,
      checklist: { done: [], own: [] },
    });
  });

  it("merges each of them per field", () => {
    expect(MERGED_COMPOSITION_FIELDS).toEqual(expect.arrayContaining(Object.values(TRACKING)));
    const base = musicCompositionToWire(buildComposition("stage_arrangement"));
    const later = "2026-12-12T00:00:00.000Z";
    const pinned = {
      ...base,
      focus_pinned_at: "2026-12-11T20:00:00.000Z",
      fields_updated_at: { ...base.fields_updated_at, focus_pinned_at: hlcAt(later, 0, "b") },
    };
    const staged = {
      ...base,
      stage: "mixing" as const,
      released_on: null,
      fields_updated_at: {
        ...base.fields_updated_at,
        stage: hlcAt(later, 0, "a"),
        released_on: hlcAt(later, 0, "a"),
      },
    };
    const merged = mergeMusicComposition(pinned, staged);
    expect(merged.focus_pinned_at).toBe("2026-12-11T20:00:00.000Z");
    expect(merged.stage).toBe("mixing");
  });

  it("keeps the status `idea` valid everywhere", () => {
    const legacy = buildComposition("legacy_idea");
    expect(musicCompositionSchema.safeParse(legacy).success).toBe(true);
    expect(musicCompositionWireSchema.safeParse(musicCompositionToWire(legacy)).success).toBe(true);
    expect(validateMusicComposition(legacy, "2026-12-10")).toBeNull();
  });

  it("validates the release pair, its horizon, the objective and the checklist", () => {
    const base = buildComposition("stage_mixing");
    expect(validateMusicComposition({ ...base, stage: "released" }, "2026-12-10")).toBe(
      "releasedOn required when stage is released",
    );
    expect(validateMusicComposition({ ...base, releasedOn: "2026-12-01" }, "2026-12-10")).toBe(
      "releasedOn must be null unless stage is released",
    );
    const released = buildComposition("released");
    expect(validateMusicComposition(released, "2026-12-10")).toBeNull();
    expect(
      validateMusicComposition({ ...released, releasedOn: "2027-12-10" }, "2026-12-10"),
    ).toBeNull();
    expect(validateMusicComposition({ ...released, releasedOn: "2027-12-11" }, "2026-12-10")).toBe(
      "release date too far",
    );
    expect(
      musicCompositionSchema.safeParse({ ...base, nextObjective: "x".repeat(201) }).success,
    ).toBe(false);
    const crowded = {
      done: [],
      own: Array.from({ length: 6 }, (_, index) => ({
        id: `aaaaaaaa-0000-4000-8000-00000000000${index}`,
        stage: "mixing" as const,
        label: "Point",
      })),
    };
    expect(validateMusicComposition({ ...base, checklist: crowded }, "2026-12-10")).toMatch(
      /checklist/,
    );
  });

  it("maps camelCase to snake_case for the new keys", () => {
    const wire = musicCompositionToWire(buildComposition("snoozed"));
    expect(Object.keys(wire)).toEqual(
      expect.arrayContaining(["released_on", "next_objective", "stall_snoozed_until"]),
    );
    expect(Object.keys(wire.fields_updated_at)).toEqual(
      expect.arrayContaining(["stage", "released_on", "stall_snoozed_until"]),
    );
  });
});
