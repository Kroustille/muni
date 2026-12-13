import { describe, expect, it } from "vitest";

import type { MusicComposition } from "@/domain/music-composition";
import { addDays } from "@/domain/music-practice/composition-day";
import {
  lastActivityDay,
  pickFocusComposition,
  type FocusDecision,
} from "@/domain/music-practice/composition-rules";
import {
  oldNotesAsSessions,
  type CompositionSessionView,
} from "@/domain/music-practice/composition-session";
import type { CompositionStage } from "@/domain/music-practice/composition-stage";
import { buildMusicComposition } from "./fixtures";

/** contracts/focus-and-stall-rules.md § Focus decision table (SC-005, focus part). */

const D = "2026-12-11";
const ago = (days: number) => addDays(D, -days);
/** An HLC stamp at 10:00 UTC (11:00 in Paris) on `day`. */
const stampOn = (day: string) => `${Date.parse(`${day}T10:00:00.000Z`)}-0-dev`;
const OLD = stampOn(ago(60));

type CompositionInput = {
  id: string;
  title?: string;
  status?: MusicComposition["status"];
  stage?: CompositionStage | null;
  pinnedAt?: string | null;
  deleted?: boolean;
  /** Stamps of title, status and stage on this day (default 60 days ago). */
  stampedOn?: string;
};

function composition(input: CompositionInput): MusicComposition {
  const stamp = input.stampedOn === undefined ? OLD : stampOn(input.stampedOn);
  return buildMusicComposition({
    id: input.id,
    title: input.title ?? `Titre ${input.id}`,
    status: input.status ?? "in_progress",
    stage: input.stage === undefined ? "development" : input.stage,
    focusPinnedAt: input.pinnedAt ?? null,
    deletedAt: input.deleted ? "2026-12-10T09:00:00.000Z" : null,
    fieldsUpdatedAt: { title: stamp, status: stamp, stage: stamp },
  });
}

let sessionCounter = 0;
function session(
  compositionId: string,
  input: { daysAgo: number; runningSince?: string; deleted?: boolean },
): CompositionSessionView {
  const date = ago(input.daysAgo);
  const running = input.runningSince !== undefined;
  return {
    id: `s-${String(++sessionCounter).padStart(3, "0")}`,
    compositionId,
    date,
    startedAt: running ? `${date}T${input.runningSince}:00.000Z` : null,
    endedAt: null,
    durationMinutes: running ? null : 60,
    objective: null,
    objectiveReached: null,
    stage: null,
    approach: null,
    note: null,
    deletedAt: input.deleted ? "2026-12-10T09:00:00.000Z" : null,
    fieldsUpdatedAt: {},
  };
}

/** « dev N »: in progress, development, one ended session N days ago. */
function dev(id: string, daysAgo: number, extra: Partial<CompositionInput> = {}) {
  return {
    composition: composition({ id, stage: "development", ...extra }),
    sessions: [session(id, { daysAgo })],
  };
}

function pick(
  ...rows: { composition: MusicComposition; sessions: CompositionSessionView[] }[]
): FocusDecision {
  return pickFocusComposition({
    today: D,
    compositions: rows.map((row) => row.composition),
    sessions: rows.flatMap((row) => row.sessions),
  });
}

const only = (composition: MusicComposition, sessions: CompositionSessionView[] = []) => ({
  composition,
  sessions,
});

describe("pickFocusComposition (focus decision table)", () => {
  it("1: nothing → none", () => {
    expect(pick()).toEqual({ kind: "none" });
  });

  it("2: A dev 2 → recent A", () => {
    expect(pick(dev("A", 2))).toEqual({ kind: "recent", compositionId: "A" });
  });

  it("3: A at « Idée », no session, created today → none (not started)", () => {
    expect(pick(only(composition({ id: "A", stage: "idea", stampedOn: D })))).toEqual({
      kind: "none",
    });
  });

  it("4: A at « Idée » with a session 3 days ago → recent A", () => {
    const row = only(composition({ id: "A", stage: "idea" }), [session("A", { daysAgo: 3 })]);
    expect(pick(row)).toEqual({ kind: "recent", compositionId: "A" });
  });

  it("5: legacy status idea, no stage, no session → none", () => {
    const row = only(composition({ id: "A", status: "idea", stage: null, stampedOn: ago(1) }));
    expect(pick(row)).toEqual({ kind: "none" });
  });

  it("6: legacy in progress, no stage, no session, title stamped 5 days ago → recent A", () => {
    const row = only(composition({ id: "A", stage: null, stampedOn: ago(5) }));
    expect(pick(row)).toEqual({ kind: "recent", compositionId: "A" });
  });

  it("7: A dev 2, B mixing 5 → recent A (latest activity first)", () => {
    expect(pick(dev("A", 2), dev("B", 5, { stage: "mixing" }))).toEqual({
      kind: "recent",
      compositionId: "A",
    });
  });

  it("8: A dev 3, B mixing 3 → recent B (closer to release)", () => {
    expect(pick(dev("A", 3), dev("B", 3, { stage: "mixing" }))).toEqual({
      kind: "recent",
      compositionId: "B",
    });
  });

  it("9: « Brume » and « Aube », same stage and day → « Aube » (French order)", () => {
    expect(pick(dev("A", 3, { title: "Brume" }), dev("B", 3, { title: "aube" }))).toEqual({
      kind: "recent",
      compositionId: "B",
    });
  });

  it("10: same title, stage and day → the smaller id", () => {
    expect(
      pick(dev("2-composition", 3, { title: "Même" }), dev("1-composition", 3, { title: "Même" })),
    ).toEqual({ kind: "recent", compositionId: "1-composition" });
  });

  it("11: arrangement 20 days ago → recent A (inside the window)", () => {
    expect(pick(dev("A", 20, { stage: "arrangement" }))).toEqual({
      kind: "recent",
      compositionId: "A",
    });
  });

  it("12: arrangement 21 days ago → none", () => {
    expect(pick(dev("A", 21, { stage: "arrangement" }))).toEqual({ kind: "none" });
  });

  it.each([
    ["13: paused", "paused"],
    ["14: finished", "finished"],
    ["15: archived", "archived"],
  ] as const)("%s → none", (_, status) => {
    expect(pick(dev("A", 1, { status, stage: "mixing" }))).toEqual({ kind: "none" });
  });

  it("16: A dev 1, deleted → none", () => {
    expect(pick(dev("A", 1, { deleted: true }))).toEqual({ kind: "none" });
  });

  it("17: a pin ignores the window → pinned B", () => {
    const pinned = dev("B", 30, { stage: "arrangement", pinnedAt: "2026-12-01T10:00:00.000Z" });
    expect(pick(dev("A", 1), pinned)).toEqual({ kind: "pinned", compositionId: "B" });
  });

  it("18: two pins (two devices) → the latest pin", () => {
    expect(
      pick(
        dev("A", 4, { pinnedAt: "2026-12-11T10:00:00.000Z" }),
        dev("B", 4, { pinnedAt: "2026-12-11T11:00:00.000Z" }),
      ),
    ).toEqual({ kind: "pinned", compositionId: "B" });
  });

  it("19: a paused composition's pin is ignored → recent A", () => {
    const paused = dev("B", 2, { status: "paused", pinnedAt: "2026-12-11T10:00:00.000Z" });
    expect(pick(dev("A", 1), paused)).toEqual({ kind: "recent", compositionId: "A" });
  });

  it("20: a deleted composition's pin is ignored → recent A", () => {
    const deleted = dev("B", 2, { deleted: true, pinnedAt: "2026-12-11T10:00:00.000Z" });
    expect(pick(dev("A", 1), deleted)).toEqual({ kind: "recent", compositionId: "A" });
  });

  it("21: a running session wins over a pin → running C", () => {
    const pinned = dev("B", 2, { pinnedAt: "2026-12-11T10:00:00.000Z" });
    const running = session("C", { daysAgo: 0, runningSince: "20:00" });
    const result = pick(pinned, only(composition({ id: "C", stage: "idea" }), [running]));
    expect(result).toEqual({ kind: "running", compositionId: "C", sessionId: running.id });
  });

  it("22: two running sessions → the latest start", () => {
    const first = session("A", { daysAgo: 0, runningSince: "20:00" });
    const second = session("B", { daysAgo: 0, runningSince: "21:00" });
    expect(
      pick(only(composition({ id: "A" }), [first]), only(composition({ id: "B" }), [second])),
    ).toEqual({ kind: "running", compositionId: "B", sessionId: second.id });
  });

  it("23: a deleted composition's running session is ignored → recent A", () => {
    const orphan = only(composition({ id: "B", deleted: true }), [
      session("B", { daysAgo: 0, runningSince: "20:00" }),
    ]);
    expect(pick(dev("A", 1), orphan)).toEqual({ kind: "recent", compositionId: "A" });
  });

  it("24: a deleted running session is ignored → recent A", () => {
    const row = only(composition({ id: "B" }), [
      session("B", { daysAgo: 0, runningSince: "20:00", deleted: true }),
    ]);
    expect(pick(dev("A", 1), row)).toEqual({ kind: "recent", compositionId: "A" });
  });

  it("25: a paused composition with a running session → running A", () => {
    const running = session("A", { daysAgo: 0, runningSince: "20:00" });
    expect(pick(only(composition({ id: "A", status: "paused" }), [running]))).toEqual({
      kind: "running",
      compositionId: "A",
      sessionId: running.id,
    });
  });

  it("26: a session ended today → recent B", () => {
    expect(pick(dev("A", 1), dev("B", 0))).toEqual({ kind: "recent", compositionId: "B" });
  });

  it("27: reopened at « Sorti », activity 4 days ago → recent A", () => {
    expect(pick(dev("A", 4, { stage: "released" }))).toEqual({
      kind: "recent",
      compositionId: "A",
    });
  });

  it("28: legacy in progress, no stage, old notes only (latest 4 days ago) → recent A", async () => {
    const row = {
      ...composition({ id: "A", stage: null }),
      id: "0b6f5c1e-6d0a-4c7e-9c55-1a2b3c4d5e6f",
      sessionNotes: [
        { date: ago(9), text: "nappe" },
        { date: ago(4), text: "basse" },
      ],
    };
    const notes = await oldNotesAsSessions(row, new Set());
    expect(pick(only(row, notes))).toEqual({ kind: "recent", compositionId: row.id });
  });
});

describe("lastActivityDay", () => {
  const base = composition({ id: "A" });

  it("is null with nothing dated", () => {
    expect(lastActivityDay({ ...base, fieldsUpdatedAt: {} }, [])).toBeNull();
  });

  it("takes the latest session day, old notes and deleted sessions apart", async () => {
    const withNotes = {
      ...base,
      id: "0b6f5c1e-6d0a-4c7e-9c55-1a2b3c4d5e6f",
      sessionNotes: [{ date: ago(3), text: "note" }],
    };
    const notes = await oldNotesAsSessions(withNotes, new Set());
    expect(lastActivityDay(withNotes, notes)).toBe(ago(3));
    expect(
      lastActivityDay(base, [
        session("A", { daysAgo: 5 }),
        session("A", { daysAgo: 2, deleted: true }),
      ]),
    ).toBe(ago(5));
    expect(lastActivityDay(base, [session("B", { daysAgo: 1 })])).toBe(ago(60));
  });

  it("counts lastWorkedAt", () => {
    expect(lastActivityDay({ ...base, lastWorkedAt: ago(7) }, [])).toBe(ago(7));
  });

  it.each(["title", "status", "stage", "checklist", "nextObjective"])(
    "counts the day of the %s stamp",
    (field) => {
      const row = {
        ...base,
        fieldsUpdatedAt: { ...base.fieldsUpdatedAt, [field]: stampOn(ago(2)) },
      };
      expect(lastActivityDay(row, [])).toBe(ago(2));
    },
  );

  it.each(["focusPinnedAt", "stallRemindedOn", "stallSnoozedUntil", "deletedAt"])(
    "never counts the %s stamp",
    (field) => {
      const row = { ...base, fieldsUpdatedAt: { ...base.fieldsUpdatedAt, [field]: stampOn(D) } };
      expect(lastActivityDay(row, [])).toBe(ago(60));
    },
  );

  it("reads a stamp on the Paris day (23:30 UTC is the next day in Paris)", () => {
    const late = `${Date.parse(`${ago(3)}T23:30:00.000Z`)}-0-dev`;
    const row = { ...base, fieldsUpdatedAt: { title: late } };
    expect(lastActivityDay(row, [])).toBe(ago(2));
  });
});
