import { describe, expect, it } from "vitest";

import type { MusicComposition } from "@/domain/music-composition";
import { addDays } from "@/domain/music-practice/composition-day";
import { pickStallReminder, type StallDecision } from "@/domain/music-practice/composition-rules";
import {
  oldNotesAsSessions,
  type CompositionSessionView,
} from "@/domain/music-practice/composition-session";
import type { CompositionStage } from "@/domain/music-practice/composition-stage";
import { buildMusicComposition } from "./fixtures";

/** contracts/focus-and-stall-rules.md § Stall decision table (SC-005, stall part). */

const D = "2026-12-11";
const ago = (days: number) => addDays(D, -days);
const stampOn = (day: string) => `${Date.parse(`${day}T10:00:00.000Z`)}-0-dev`;
const OLD = stampOn(ago(90));

type Row = { composition: MusicComposition; sessions: CompositionSessionView[] };

type Input = {
  id?: string;
  title?: string;
  status?: MusicComposition["status"];
  stage?: CompositionStage | null;
  /** Days since the last (ended) session; null: no session. */
  restDays?: number | null;
  pinned?: boolean;
  deleted?: boolean;
  snoozedUntil?: string | null;
  remindedOn?: string | null;
  stamps?: Record<string, string>;
  extraSessions?: CompositionSessionView[];
};

let sessionCounter = 0;
function session(
  compositionId: string,
  daysAgo: number,
  extra: Partial<CompositionSessionView> = {},
): CompositionSessionView {
  return {
    id: `s-${String(++sessionCounter).padStart(4, "0")}`,
    compositionId,
    date: ago(daysAgo),
    startedAt: null,
    endedAt: null,
    durationMinutes: 45,
    objective: null,
    objectiveReached: null,
    stage: null,
    approach: null,
    note: null,
    deletedAt: null,
    fieldsUpdatedAt: {},
    ...extra,
  };
}

/** « like P »: in progress, mixing, last activity 30 days ago. */
function like(input: Input = {}): Row {
  const id = input.id ?? "P";
  const restDays = input.restDays === undefined ? 30 : input.restDays;
  return {
    composition: buildMusicComposition({
      id,
      title: input.title ?? `Titre ${id}`,
      status: input.status ?? "in_progress",
      stage: input.stage === undefined ? "mixing" : input.stage,
      focusPinnedAt: input.pinned ? "2026-12-01T10:00:00.000Z" : null,
      deletedAt: input.deleted ? "2026-12-10T10:00:00.000Z" : null,
      stallSnoozedUntil: input.snoozedUntil ?? null,
      stallRemindedOn: input.remindedOn ?? null,
      fieldsUpdatedAt: { title: OLD, status: OLD, stage: OLD, ...input.stamps },
    }),
    sessions: [
      ...(restDays === null ? [] : [session(id, restDays)]),
      ...(input.extraSessions ?? []),
    ],
  };
}

function pick(rows: Row[], focus: string | null = null): StallDecision {
  return pickStallReminder({
    today: D,
    compositions: rows.map((row) => row.composition),
    sessions: rows.flatMap((row) => row.sessions),
    focusCompositionId: focus,
  });
}

const show = (id: string, claim = true): StallDecision => ({
  kind: "show",
  compositionId: id,
  claim,
});

describe("pickStallReminder (stall decision table)", () => {
  it("1: no composition → no candidate", () => {
    expect(pick([])).toEqual({ kind: "none", reason: "no_candidate" });
  });

  it("2: P → show P, claim", () => {
    expect(pick([like()])).toEqual(show("P"));
  });

  it("3: 20 days at rest → none", () => {
    expect(pick([like({ restDays: 20 })]).kind).toBe("none");
  });

  it("4: 21 days at rest → show P", () => {
    expect(pick([like({ restDays: 21 })])).toEqual(show("P"));
  });

  it("5: « Idée » → none", () => {
    expect(pick([like({ stage: "idea", restDays: 60 })]).kind).toBe("none");
  });

  it("6: « Sorti » still in progress → none", () => {
    expect(pick([like({ stage: "released", restDays: 60 })]).kind).toBe("none");
  });

  it("7: legacy in progress without a stage → show P", () => {
    expect(pick([like({ stage: null, restDays: 60 })])).toEqual(show("P"));
  });

  it("8: legacy status idea without a stage (reads « Idée ») → none", () => {
    expect(pick([like({ status: "idea", stage: null, restDays: null })]).kind).toBe("none");
  });

  it.each([
    ["9: paused", "paused"],
    ["10: finished", "finished"],
    ["11: archived", "archived"],
  ] as const)("%s → none", (_, status) => {
    expect(pick([like({ status })]).kind).toBe("none");
  });

  it("12: deleted → none", () => {
    expect(pick([like({ deleted: true })]).kind).toBe("none");
  });

  it("13: the focus (pinned) → none", () => {
    expect(pick([like({ pinned: true })], "P").kind).toBe("none");
  });

  it("14: pinned while the focus is another, running → none", () => {
    const q = like({
      id: "Q",
      restDays: null,
      extraSessions: [
        session("Q", 0, { startedAt: "2026-12-11T18:00:00.000Z", durationMinutes: null }),
      ],
    });
    expect(pick([like({ pinned: true }), q], "Q").kind).toBe("none");
  });

  it("15: a session left running 40 days ago keeps P out (E5)", () => {
    const p = like({
      restDays: null,
      extraSessions: [
        session("P", 40, { startedAt: "2026-11-01T18:00:00.000Z", durationMinutes: null }),
      ],
    });
    const q = like({
      id: "Q",
      restDays: null,
      extraSessions: [
        session("Q", 0, { startedAt: "2026-12-11T18:00:00.000Z", durationMinutes: null }),
      ],
    });
    expect(pick([p, q], "Q").kind).toBe("none");
  });

  it("16: snoozed until D + 5 → none", () => {
    expect(pick([like({ snoozedUntil: addDays(D, 5) })]).kind).toBe("none");
  });

  it("17: snoozed until D → show P", () => {
    expect(pick([like({ snoozedUntil: D })])).toEqual(show("P"));
  });

  it("18: snoozed until D − 1 → show P", () => {
    expect(pick([like({ snoozedUntil: ago(1) })])).toEqual(show("P"));
  });

  it("19: closer to release first → P (mixing) before Q (arrangement, 40)", () => {
    expect(pick([like(), like({ id: "Q", stage: "arrangement", restDays: 40 })])).toEqual(
      show("P"),
    );
  });

  it("20: same stage → the longer at rest, Q", () => {
    expect(pick([like(), like({ id: "Q", restDays: 40 })])).toEqual(show("Q"));
  });

  it("21: same stage and rest → French order, « Aube »", () => {
    expect(pick([like({ id: "B", title: "Brume" }), like({ id: "A2", title: "aube" })])).toEqual(
      show("A2"),
    );
  });

  it("22: same title too → the smaller id", () => {
    expect(pick([like({ id: "2-x", title: "Même" }), like({ id: "1-x", title: "Même" })])).toEqual(
      show("1-x"),
    );
  });

  it("23: no stage comes last → P before Q (no stage, 90)", () => {
    expect(pick([like(), like({ id: "Q", stage: null, restDays: 90 })])).toEqual(show("P"));
  });

  it("24: reminded today and still eligible → show P without a new claim", () => {
    expect(pick([like({ remindedOn: D })])).toEqual(show("P", false));
  });

  it("25: reminded today, then « Plus tard » → answered, even with Q eligible", () => {
    expect(
      pick([like({ remindedOn: D, snoozedUntil: addDays(D, 30) }), like({ id: "Q" })]),
    ).toEqual({ kind: "none", reason: "answered" });
  });

  it("26: reminded today, then paused → answered", () => {
    expect(pick([like({ remindedOn: D, status: "paused" }), like({ id: "Q" })])).toEqual({
      kind: "none",
      reason: "answered",
    });
  });

  it.each([3, 6])("27–28: another reminded %i days ago → resting", (days) => {
    expect(pick([like({ id: "Q", remindedOn: ago(days) }), like()])).toEqual({
      kind: "none",
      reason: "resting",
    });
  });

  it("29: the last reminded yields while another waits → P", () => {
    expect(pick([like({ id: "Q", stage: "mastering", remindedOn: ago(7) }), like()])).toEqual(
      show("P"),
    );
  });

  it("30: the last reminded alone → Q again", () => {
    expect(pick([like({ id: "Q", remindedOn: ago(7) })])).toEqual(show("Q"));
  });

  it("31: only the latest reminder yields → P", () => {
    expect(
      pick([
        like({ id: "Q", stage: "mastering", remindedOn: ago(10) }),
        like({ remindedOn: ago(40) }),
      ]),
    ).toEqual(show("P"));
  });

  it("32: a reminder in the future (clock skew) → resting", () => {
    expect(pick([like({ id: "Q", remindedOn: addDays(D, 2) }), like()])).toEqual({
      kind: "none",
      reason: "resting",
    });
  });

  it("33: both reminded today on two devices → the smaller id, no claim", () => {
    expect(pick([like({ id: "2-b", remindedOn: D }), like({ id: "1-a", remindedOn: D })])).toEqual(
      show("1-a", false),
    );
  });

  it("34: the smaller id answered (paused) → answered", () => {
    expect(
      pick([
        like({ id: "1-a", remindedOn: D, status: "paused" }),
        like({ id: "2-b", remindedOn: D }),
      ]),
    ).toEqual({ kind: "none", reason: "answered" });
  });

  it("35: a checklist tick 5 days ago is activity → none", () => {
    expect(pick([like({ restDays: 40, stamps: { checklist: stampOn(ago(5)) } })]).kind).toBe(
      "none",
    );
  });

  it("36: pin, unpin and snooze stamps are not activity → show P", () => {
    const row = like({
      restDays: 40,
      stamps: { focusPinnedAt: stampOn(ago(3)), stallSnoozedUntil: stampOn(ago(2)) },
    });
    expect(pick([row])).toEqual(show("P"));
  });

  it("37: old notes only, the latest 30 days ago → show P", async () => {
    const base = like({ id: "0b6f5c1e-6d0a-4c7e-9c55-1a2b3c4d5e6f", restDays: null });
    const composition = {
      ...base.composition,
      sessionNotes: [
        { date: ago(45), text: "nappe" },
        { date: ago(30), text: "basse" },
      ],
    };
    const notes = await oldNotesAsSessions(composition, new Set());
    expect(pick([{ composition, sessions: notes }])).toEqual(show(composition.id));
  });

  it("38: a deleted session is not activity → show P", () => {
    const row = like({
      extraSessions: [session("P", 5, { deletedAt: "2026-12-07T10:00:00.000Z" })],
    });
    expect(pick([row])).toEqual(show("P"));
  });

  it("39: a deleted row's reminder still counts → resting", () => {
    expect(pick([like({ id: "Q", deleted: true, remindedOn: ago(2) }), like()])).toEqual({
      kind: "none",
      reason: "resting",
    });
  });
});
