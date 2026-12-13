import { describe, expect, it } from "vitest";

import { createMusicPracticeSyncApply } from "@/application/music-practice-sync";
import type { MusicPracticeSyncPayload } from "@/application/ports/music-practice-remote-store";
import { validatePushMusicPractice } from "@/application/server/music-practice-sync-service";
import { SyncValidationError } from "@/application/server/sync-service";
import { djSetSchema, djSetToWire, djSetWireSchema, wireToDjSet } from "@/domain/dj-set";
import {
  learningPieceSchema,
  learningPieceToWire,
  learningPieceWireSchema,
  wireToLearningPiece,
} from "@/domain/learning-piece";
import {
  musicCompositionSchema,
  musicCompositionToWire,
  musicCompositionWireSchema,
  wireToMusicComposition,
  type MusicComposition,
} from "@/domain/music-composition";
import {
  practiceExerciseSchema,
  practiceExerciseToWire,
  practiceExerciseWireSchema,
  wireToPracticeExercise,
} from "@/domain/practice-exercise";
import {
  practiceInstrumentSchema,
  practiceInstrumentToWire,
  practiceInstrumentWireSchema,
  wireToPracticeInstrument,
} from "@/domain/practice-instrument";
import {
  exerciseStampKey,
  practiceLogSchema,
  practiceLogToWire,
  practiceLogWireSchema,
  wireToPracticeLog,
} from "@/domain/practice-log";
import {
  practicePlanSchema,
  practicePlanToWire,
  practicePlanWireSchema,
  wireToPracticePlan,
} from "@/domain/practice-plan";
import { memorySyncedStore } from "../../helpers/memory-synced-store";
import {
  buildComposition,
  buildDjSet,
  buildLearningPiece,
  buildMusicComposition,
  buildPlanAssignment,
  buildPracticeExercise,
  buildPracticeInstrument,
  buildPracticeLog,
  buildPracticePlan,
  buildSession,
  compositionFixtureToWire,
  hlcAt,
  sessionFixtureToWire,
} from "./fixtures";

/**
 * 022 release 1 (contract composition-sync-api § 1a, research R17): the seven music-practice pull
 * readers drop the top-level keys a later server adds, and their stamps; nested entries are loose
 * (as 019); a known field with a bad value still fails; the schemas a device and the server write
 * with stay strict at the top level.
 */

const SERVER_TIME = "2026-12-10T19:00:01.000Z";
const KNOWN = hlcAt("2026-12-01T10:00:00.000Z");
const LATER = hlcAt("2026-12-10T19:00:00.000Z", 0, "device-b");

/** What a later version may add to a row: a top-level key and its stamp. */
function withFutureField<W extends { fields_updated_at: Record<string, string> }>(wire: W): W {
  return {
    ...wire,
    future_field: { nested: [1, 2] },
    fields_updated_at: { ...wire.fields_updated_at, future_field: LATER },
  };
}

type Reader = {
  name: string;
  wire: () => { id: string; fields_updated_at: Record<string, string> };
  read: (wire: never) => { fieldsUpdatedAt: Record<string, string> };
  domainSchema: { safeParse(value: unknown): { success: boolean } };
  wireSchema: { safeParse(value: unknown): { success: boolean } };
};

const READERS: Reader[] = [
  {
    name: "composition",
    wire: () =>
      musicCompositionToWire(
        buildMusicComposition({ fieldsUpdatedAt: { title: KNOWN } }),
        SERVER_TIME,
      ),
    read: wireToMusicComposition as Reader["read"],
    domainSchema: musicCompositionSchema,
    wireSchema: musicCompositionWireSchema,
  },
  {
    name: "DJ set",
    wire: () => djSetToWire(buildDjSet({ fieldsUpdatedAt: { title: KNOWN } }), SERVER_TIME),
    read: wireToDjSet as Reader["read"],
    domainSchema: djSetSchema,
    wireSchema: djSetWireSchema,
  },
  {
    name: "instrument",
    wire: () =>
      practiceInstrumentToWire(
        buildPracticeInstrument({ fieldsUpdatedAt: { name: KNOWN } }),
        SERVER_TIME,
      ),
    read: wireToPracticeInstrument as Reader["read"],
    domainSchema: practiceInstrumentSchema,
    wireSchema: practiceInstrumentWireSchema,
  },
  {
    name: "exercise",
    wire: () =>
      practiceExerciseToWire(
        buildPracticeExercise({ fieldsUpdatedAt: { title: KNOWN } }),
        SERVER_TIME,
      ),
    read: wireToPracticeExercise as Reader["read"],
    domainSchema: practiceExerciseSchema,
    wireSchema: practiceExerciseWireSchema,
  },
  {
    name: "practice plan",
    wire: () =>
      practicePlanToWire(buildPracticePlan({ fieldsUpdatedAt: { name: KNOWN } }), SERVER_TIME),
    read: wireToPracticePlan as Reader["read"],
    domainSchema: practicePlanSchema,
    wireSchema: practicePlanWireSchema,
  },
  {
    name: "practice log",
    wire: () =>
      practiceLogToWire(buildPracticeLog({ fieldsUpdatedAt: { practicedAt: KNOWN } }), SERVER_TIME),
    read: wireToPracticeLog as Reader["read"],
    domainSchema: practiceLogSchema,
    wireSchema: practiceLogWireSchema,
  },
  {
    name: "learning piece",
    wire: () =>
      learningPieceToWire(buildLearningPiece({ fieldsUpdatedAt: { title: KNOWN } }), SERVER_TIME),
    read: wireToLearningPiece as Reader["read"],
    domainSchema: learningPieceSchema,
    wireSchema: learningPieceWireSchema,
  },
];

describe("the seven pull readers (§ 1a)", () => {
  it.each(READERS)(
    "$name: an unknown top-level key and its stamp are read without both",
    (reader) => {
      const known = reader.read(reader.wire() as never);
      const row = reader.read(withFutureField(reader.wire()) as never);
      expect(row).toEqual(known);
      expect(row).not.toHaveProperty("future_field");
      expect(row.fieldsUpdatedAt).not.toHaveProperty("future_field");
      // The known stamp is kept as it was.
      expect(Object.values(row.fieldsUpdatedAt)).toEqual([KNOWN]);
    },
  );

  it.each(READERS)("$name: a known field with a bad value still fails", (reader) => {
    expect(() =>
      reader.read(withFutureField({ ...reader.wire(), id: "not-a-uuid" }) as never),
    ).toThrow();
  });

  it.each(READERS)("$name: the domain schema the use cases write with stays strict", (reader) => {
    const row = reader.read(reader.wire() as never);
    expect(reader.domainSchema.safeParse(row).success).toBe(true);
    expect(reader.domainSchema.safeParse({ ...row, futureField: 1 }).success).toBe(false);
  });

  it.each(READERS)("$name: the server's push schema stays strict", (reader) => {
    expect(reader.wireSchema.safeParse(reader.wire()).success).toBe(true);
    expect(reader.wireSchema.safeParse(withFutureField(reader.wire())).success).toBe(false);
  });
});

describe("a composition written by release 2, read by release 1", () => {
  it.each([
    "stage_arrangement",
    "released",
    "release_planned",
    "pinned",
    "reminded",
    "snoozed",
    "legacy_idea",
  ] as const)("%s: keeps the 012 fields and drops the seven new keys and their stamps", (state) => {
    const fixture = buildComposition(state);
    const row = wireToMusicComposition(compositionFixtureToWire(fixture) as never);
    for (const key of [
      "stage",
      "releasedOn",
      "released_on",
      "checklist",
      "nextObjective",
      "next_objective",
      "focusPinnedAt",
      "focus_pinned_at",
      "stallRemindedOn",
      "stall_reminded_on",
      "stallSnoozedUntil",
      "stall_snoozed_until",
    ]) {
      expect(row).not.toHaveProperty(key);
      expect(row.fieldsUpdatedAt).not.toHaveProperty(key);
    }
    expect(row).toMatchObject({
      id: fixture.id,
      title: fixture.title,
      status: fixture.status,
      finishedAt: fixture.finishedAt,
      lastWorkedAt: fixture.lastWorkedAt,
    });
    expect(row.fieldsUpdatedAt.title).toBe(fixture.fieldsUpdatedAt.title);
  });
});

describe("nested entries are loose (as 019): kept, with what a later version added", () => {
  const extra = { mood: "calme", future: { nested: true } };

  it("a session note", () => {
    const composition = buildMusicComposition({
      sessionNotes: [{ date: "2026-11-02", text: "Boucle de basse", ...extra } as never],
    });
    const wire = musicCompositionToWire(composition, SERVER_TIME);
    const row = wireToMusicComposition(withFutureField(wire));
    expect(row.sessionNotes).toEqual([{ date: "2026-11-02", text: "Boucle de basse", ...extra }]);
    expect(musicCompositionToWire(row, SERVER_TIME)).toEqual(wire);
    // A use case rewrites the row through the domain schema: the entry survives.
    expect(musicCompositionSchema.parse(row).sessionNotes[0]).toMatchObject(extra);
  });

  it("a plan item", () => {
    const plan = buildPracticePlan({
      assignments: [{ ...buildPlanAssignment(), ...extra } as never],
    });
    const row = wireToPracticePlan(withFutureField(practicePlanToWire(plan, SERVER_TIME)));
    expect(row.assignments[0]).toMatchObject({ ...buildPlanAssignment(), ...extra });
    expect(practicePlanSchema.parse(row).assignments[0]).toMatchObject(extra);
  });

  it("a setlist line of a DJ set", () => {
    const djSet = buildDjSet({ setlist: [{ sortOrder: 0, text: "Intro", ...extra } as never] });
    const row = wireToDjSet(withFutureField(djSetToWire(djSet, SERVER_TIME)));
    expect(row.setlist[0]).toMatchObject({ sortOrder: 0, text: "Intro", ...extra });
    expect(djSetSchema.parse(row).setlist[0]).toMatchObject(extra);
  });

  it("a known nested field with a bad value still fails", () => {
    const composition = buildMusicComposition({
      sessionNotes: [{ date: "hier", text: "Boucle de basse" }],
    });
    expect(() => wireToMusicComposition(musicCompositionToWire(composition))).toThrow();
    const plan = buildPracticePlan({ assignments: [buildPlanAssignment({ exerciseId: "x" })] });
    expect(() => wireToPracticePlan(practicePlanToWire(plan))).toThrow();
  });
});

describe("the per-exercise stamps of a practice log are not field stamps, and are kept", () => {
  it("keeps `exercise:<id>` stamps while it drops unknown field stamps", () => {
    const exerciseId = "44444444-4444-4444-8444-444444444444";
    const log = buildPracticeLog({
      exerciseIds: [exerciseId],
      fieldsUpdatedAt: {
        practicedAt: KNOWN,
        exerciseIds: KNOWN,
        [exerciseStampKey(exerciseId)]: KNOWN,
      },
    });
    const row = wireToPracticeLog(withFutureField(practiceLogToWire(log, SERVER_TIME)));
    expect(row.fieldsUpdatedAt).toEqual(log.fieldsUpdatedAt);
  });
});

describe("the server's push stays strict at the top level", () => {
  it("refuses a composition carrying a key it does not know, with its row error", () => {
    const wire = compositionFixtureToWire(buildComposition("stage_arrangement"));
    expect(() => validatePushMusicPractice({ compositions: [wire] })).toThrow(SyncValidationError);
  });
});

function emptyPayload(): MusicPracticeSyncPayload {
  return {
    compositions: [],
    djSets: [],
    instruments: [],
    exercises: [],
    plans: [],
    logs: [],
    learningPieces: [],
  };
}

function syncApply() {
  const compositions = memorySyncedStore<MusicComposition>();
  const sync = createMusicPracticeSyncApply({
    compositions: compositions as never,
    djSets: memorySyncedStore() as never,
    instruments: memorySyncedStore() as never,
    exercises: memorySyncedStore() as never,
    plans: memorySyncedStore() as never,
    logs: memorySyncedStore() as never,
    learningPieces: memorySyncedStore() as never,
  });
  return { compositions, sync };
}

describe("applyRemote with a release-2 payload", () => {
  it("ignores the unknown payload key `compositionSessions`", async () => {
    const { compositions, sync } = syncApply();
    const composition = buildMusicComposition({ fieldsUpdatedAt: { title: KNOWN } });
    await sync.applyRemote({
      ...emptyPayload(),
      compositions: [musicCompositionToWire(composition, SERVER_TIME)],
      compositionSessions: [sessionFixtureToWire(buildSession("running"))],
    } as MusicPracticeSyncPayload);
    expect(compositions.rows.get(composition.id)).toEqual(composition);
  });

  it("stores a release-2 composition without its new keys and stamps", async () => {
    const { compositions, sync } = syncApply();
    const fixture = buildComposition("stage_arrangement");
    await sync.applyRemote({
      ...emptyPayload(),
      compositions: [compositionFixtureToWire(fixture) as never],
    });
    const stored = compositions.rows.get(fixture.id)!;
    expect(stored).not.toHaveProperty("stage");
    expect(stored).not.toHaveProperty("next_objective");
    expect(Object.keys(stored.fieldsUpdatedAt).sort()).toEqual(["status", "title"]);
    expect(compositions.queued.has(fixture.id)).toBe(false);
  });

  it("merges it into a local edit, and the next push claims no stamp for the new fields", async () => {
    const { compositions, sync } = syncApply();
    const fixture = buildComposition("stage_arrangement");
    const legacy = buildComposition("legacy_in_progress");
    // A local rename not pushed yet, stamped after the server's stage write.
    await compositions.upsert(
      {
        ...legacy,
        title: "Nuit claire (v2)",
        fieldsUpdatedAt: { ...legacy.fieldsUpdatedAt, title: LATER },
      },
      { enqueue: true },
    );
    await sync.applyRemote({
      ...emptyPayload(),
      compositions: [compositionFixtureToWire(fixture) as never],
    });

    const [pushed] = (await sync.collectPushPayload()).compositions;
    expect(pushed?.title).toBe("Nuit claire (v2)");
    expect(Object.keys(pushed!).sort()).toEqual(Object.keys(musicCompositionToWire(legacy)).sort());
    expect(Object.keys(pushed!.fields_updated_at).sort()).toEqual(["status", "title"]);
    expect(musicCompositionWireSchema.safeParse(pushed).success).toBe(true);
  });
});
