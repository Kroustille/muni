import { beforeEach, describe, expect, it } from "vitest";

import { mergeUndo } from "@/application/direct-edit/direct-edits";
import {
  joinDuration,
  localMinute,
  sessionEdit,
  timingEdit,
  type SessionFieldEdit,
  type SessionTimingDraft,
} from "@/application/direct-edit/session-edits";
import { EditTargetGoneError } from "@/application/direct-edit/types";
import { SessionTimingError } from "@/application/music-practice/composition-session";
import type { MusicComposition } from "@/domain/music-composition";
import {
  oldNotesAsSessions,
  type CompositionSession,
} from "@/domain/music-practice/composition-session";
import { lastActivityDay } from "@/domain/music-practice/composition-rules";

import { buildComposition, buildSession } from "../music-practice/fixtures";
import { editWorld } from "./fixtures";

/** 028 FR-042: the sheet of a session writes what its form wrote, field by field. TODAY is 2026-12-22. */

const build = (state: Parameters<typeof buildSession>[0], more: Partial<CompositionSession> = {}) =>
  buildSession(state, more as never) as CompositionSession;
const ended = build("ended", { startedAt: "2026-12-08T19:05:23.000Z" });
const manual = build("manual");
const composition = buildComposition("stage_arrangement", {
  startedAt: "2026-11-02",
  lastWorkedAt: "2026-12-08",
}) as MusicComposition;

let world: ReturnType<typeof editWorld>;
beforeEach(() => {
  world = editWorld();
  world.compositionStore.rows.set(composition.id, composition);
  for (const session of [ended, manual]) world.sessionStore.rows.set(session.id, session);
});

const stored = (id: string) => world.sessionStore.rows.get(id)!;
const days = () => {
  const { lastWorkedAt, startedAt } = world.compositionStore.rows.get(composition.id)!;
  return { lastWorkedAt, startedAt };
};
const values = ({ fieldsUpdatedAt: _stamps, ...rest }: CompositionSession) => rest;
const stamped = (id: string, from: CompositionSession) =>
  Object.entries(stored(id).fieldsUpdatedAt)
    .filter(([field, stamp]) => from.fieldsUpdatedAt[field] !== stamp)
    .map(([field]) => field)
    .sort();
const localAt = (iso: string) => localMinute(iso);

describe("a session's sheet", () => {
  it.each<[string, SessionFieldEdit, CompositionSession, Partial<CompositionSession>, string[]]>([
    [
      "note",
      sessionEdit(ended.id, () => ({ note: " Mieux " })),
      ended,
      { note: "Mieux" },
      ["note"],
    ],
    [
      "objective, whose answer goes with it",
      sessionEdit(ended.id, () => ({ objective: null })),
      ended,
      { objective: null, objectiveReached: null },
      ["objective", "objectiveReached"],
    ],
    [
      "answer",
      sessionEdit(ended.id, () => ({ objectiveReached: null })),
      ended,
      { objectiveReached: null },
      ["objectiveReached"],
    ],
    [
      "stage",
      sessionEdit(ended.id, () => ({ stage: "mixing" })),
      ended,
      { stage: "mixing" },
      ["stage"],
    ],
    [
      "start, whose day goes with it",
      timingEdit(ended.id, { start: localAt("2026-12-07T18:00:00.000Z") }),
      ended,
      { startedAt: "2026-12-07T18:00:00.000Z", date: "2026-12-07" },
      ["date", "startedAt"],
    ],
    [
      "duration, under one stamp with the end",
      timingEdit(ended.id, { duration: { hours: "1", minutes: "10" } }),
      ended,
      { durationMinutes: 70 },
      ["durationMinutes", "endedAt"],
    ],
    [
      "day of a session noted afterwards",
      timingEdit(manual.id, { day: "2026-12-05" }),
      manual,
      { date: "2026-12-05" },
      ["date"],
    ],
    [
      "no duration, when none was timed",
      timingEdit(manual.id, { duration: { hours: "", minutes: "" } }),
      manual,
      { durationMinutes: null },
      ["durationMinutes", "endedAt"],
    ],
  ])("writes the %s, and « Annuler » puts it back", async (_name, edit, from, change, stamps) => {
    const applied = await world.edits.apply(edit);
    expect(values(stored(from.id))).toEqual({ ...values(from), ...change });
    expect(stamped(from.id, from)).toEqual(stamps);
    const { durationMinutes, endedAt } = stored(from.id).fieldsUpdatedAt;
    if (stamps.includes("endedAt")) expect(endedAt).toBe(durationMinutes);
    await world.edits.undo(applied!.undo);
    expect(values(stored(from.id))).toEqual(values(from));
    expect(days()).toEqual({ lastWorkedAt: "2026-12-08", startedAt: "2026-11-02" });
  });

  it.each<[string, SessionFieldEdit]>([
    ["the same minute", timingEdit(ended.id, { start: localAt(ended.startedAt!) })],
    ["the same duration", timingEdit(ended.id, { duration: { hours: "", minutes: "85" } })],
    ["the same words", sessionEdit(ended.id, (current) => ({ note: `${current.note} ` }))],
  ])("writes and stamps nothing for %s", async (_name, edit) => {
    expect(await world.edits.apply(edit)).toBeNull();
    expect(stored(ended.id)).toBe(ended);
    expect(world.sessionStore.queued.size).toBe(0);
  });

  it.each<[string, CompositionSession, SessionTimingDraft]>([
    ["start_missing", ended, { start: "", duration: { hours: "1", minutes: "" } }],
    ["start_future", ended, { start: "2026-12-24T10:00" }],
    ["start_after_end", ended, { start: localAt("2026-12-08T21:00:00.000Z") }],
    ["duration_missing", ended, { duration: { hours: "", minutes: "" } }],
    ["duration_range", ended, { duration: { hours: "", minutes: "0" } }],
    ["duration_range", ended, { duration: { hours: "13", minutes: "" } }],
    ["duration_range", manual, { duration: { hours: "deux", minutes: "" } }],
    ["day_missing", manual, { day: "", duration: { hours: "1", minutes: "" } }],
    ["day_future", manual, { day: "2026-12-23" }],
  ])("refuses the whole pair: %s", async (issue, session, typed) => {
    const refused = await world.edits.apply(timingEdit(session.id, typed)).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(SessionTimingError);
    expect(refused).toMatchObject({ issue });
    expect(stored(session.id)).toBe(session);
  });

  it("a session deleted meanwhile is left alone", async () => {
    const gone = { ...ended, deletedAt: "2026-12-22T09:00:00.000Z" };
    world.sessionStore.rows.set(ended.id, gone);
    await expect(
      world.edits.apply(sessionEdit(ended.id, () => ({ note: "x" }))),
    ).rejects.toBeInstanceOf(EditTargetGoneError);
    expect(stored(ended.id)).toBe(gone);
  });

  it("is deleted and put back", async () => {
    const undo = await world.edits.remove({ kind: "composition_session", id: ended.id });
    expect(stored(ended.id).deletedAt).not.toBeNull();
    await world.edits.undo(undo);
    expect(values(stored(ended.id))).toEqual(values(ended));
  });
});

describe("the days of the composition (022 FR-030, FR-062)", () => {
  it("« Dernière séance » follows the day, forward and back", async () => {
    await world.edits.apply(timingEdit(manual.id, { day: "2026-12-20" }));
    expect(days().lastWorkedAt).toBe("2026-12-20");
    await world.edits.apply(timingEdit(manual.id, { day: "2026-12-04" }));
    expect(days().lastWorkedAt).toBe("2026-12-08");
  });

  it("keeps a later day that this session had not set", async () => {
    const later = { ...composition, lastWorkedAt: "2026-12-15" };
    world.compositionStore.rows.set(composition.id, later);
    await world.edits.apply(timingEdit(ended.id, { start: localAt("2026-12-07T18:00:00.000Z") }));
    expect(days().lastWorkedAt).toBe("2026-12-15");
  });

  it("« Annuler » gives the first days back, and adds no activity", async () => {
    const bare = { ...composition, lastWorkedAt: "2026-12-07", startedAt: null };
    world.compositionStore.rows.set(composition.id, bare);
    const activity = () =>
      lastActivityDay(world.compositionStore.rows.get(composition.id)!, [
        stored(ended.id),
        stored(manual.id),
      ]);
    const before = activity();
    const first = await world.edits.apply(timingEdit(manual.id, { day: "2026-12-20" }));
    const next = await world.edits.apply(timingEdit(manual.id, { day: "2026-12-21" }));
    expect(activity()).toBe("2026-12-21");
    await world.edits.undo(mergeUndo(first!.undo, next!.undo));
    expect(days()).toEqual({ lastWorkedAt: "2026-12-07", startedAt: null });
    expect(values(stored(manual.id))).toEqual(values(manual));
    expect(activity()).toBe(before);
  });

  it("a session still running moves nothing", async () => {
    const running = build("running");
    world.sessionStore.rows.set(running.id, running);
    await world.edits.apply(sessionEdit(running.id, () => ({ note: "la nappe" })));
    expect(stored(running.id).note).toBe("la nappe");
    expect(world.compositionStore.rows.get(composition.id)).toBe(composition);
  });

  it("ended on another device meanwhile, a session isn't started again by « Annuler »", async () => {
    const running = build("running");
    world.sessionStore.rows.set(running.id, running);
    const applied = await world.edits.apply(
      timingEdit(running.id, { start: localAt("2026-12-09T18:00:00.000Z") }),
    );
    world.sessionStore.rows.set(running.id, {
      ...stored(running.id),
      endedAt: "2026-12-10T21:00:00.000Z",
      durationMinutes: 50,
    });
    await world.edits.undo(applied!.undo);
    expect(stored(running.id)).toMatchObject({
      startedAt: running.startedAt,
      date: running.date,
      endedAt: "2026-12-10T21:00:00.000Z",
      durationMinutes: 50,
    });
  });
});

describe("an old note (022 FR-041, FR-042)", () => {
  const old = buildComposition("old_notes") as MusicComposition;
  let noteId = "";
  beforeEach(async () => {
    world.compositionStore.rows.set(old.id, old);
    world.sessionStore.rows.clear();
    noteId = (await oldNotesAsSessions(old, new Set()))[2]!.id;
  });

  it("becomes a session when it is changed, and only then", async () => {
    const ref = { owner: { kind: "composition_session", id: noteId } as const, field: "note" };
    const text = old.sessionNotes[2]!.text;
    expect(await world.edits.textOf(ref)).toEqual({ state: "live", text });
    expect(await world.edits.apply(sessionEdit(noteId, () => ({ note: text })))).toBeNull();
    expect(world.sessionStore.rows.size).toBe(0);

    const applied = await world.edits.apply(sessionEdit(noteId, () => ({ note: "à filtrer" })));
    expect(stored(noteId)).toMatchObject({ note: "à filtrer", date: old.sessionNotes[2]!.date });
    expect(world.compositionStore.rows.get(old.id)!.sessionNotes).toHaveLength(2);
    await world.edits.undo(applied!.undo);
    expect(stored(noteId).note).toBe(text);
    expect(world.compositionStore.rows.get(old.id)!.sessionNotes).toHaveLength(2);
  });

  it("is refused before it is stored when its day can't be", async () => {
    await expect(world.edits.apply(timingEdit(noteId, { day: "" }))).rejects.toMatchObject({
      issue: "day_missing",
    });
    expect(world.sessionStore.rows.size).toBe(0);
  });

  it("is deleted and put back", async () => {
    const undo = await world.edits.remove({ kind: "composition_session", id: noteId });
    expect(stored(noteId).deletedAt).not.toBeNull();
    await world.edits.undo(undo);
    expect(stored(noteId)).toMatchObject({ deletedAt: null, note: old.sessionNotes[2]!.text });
  });
});

describe("the duration as typed", () => {
  it.each([
    ["", "", null],
    ["1", "", 60],
    ["", "20", 20],
    ["1", "20", 80],
    ["0", "0", 0],
    ["1,5", "", Number.NaN],
    ["-1", "", Number.NaN],
  ])("« %s » h « %s » min is %s", (hours, minutes, total) => {
    expect(joinDuration({ hours, minutes })).toEqual(total);
  });
});
