import { describe, expect, it } from "vitest";

import {
  djSetEdit,
  djSetStatusEdit,
  lineTrackEdit,
  moveLineEdit,
  pieceEdit,
  pieceTrackEdit,
  playedOnEdit,
  removeLineEdit,
  setlistEdit,
  setlistLineOf,
  setlistLinesFit,
} from "@/application/direct-edit/set-piece-edits";
import { createPracticeLogUseCases } from "@/application/music-practice/practice-log";
import type { DjSet, SetlistLine } from "@/domain/dj-set";
import type { PracticeLog } from "@/domain/practice-log";

import { memorySyncedStore } from "../../helpers/memory-synced-store";
import { buildDjSet, buildLearningPiece } from "../music-practice/fixtures";
import { editWorld, TODAY } from "./fixtures";

/** 028 T2885, T2886, T2889: what a set's page and a learned piece's page write. */

const TRACK = "a1111111-2222-4333-8444-555555555555";
const OTHER = "b1111111-2222-4333-8444-555555555555";
const line = (sortOrder: number, text: string, more: object = {}): SetlistLine =>
  ({ sortOrder, text, ...more }) as SetlistLine;
const SETLIST = [
  line(0, "Intro"),
  line(1, "Nightcall", { trackId: TRACK, cue: "2:10" }),
  line(2, "Outro"),
];

async function withSet(more: Partial<DjSet> = {}) {
  const world = editWorld();
  const djSet = buildDjSet({ setlist: SETLIST, ...more });
  await world.djSetStore.upsert(djSet, { enqueue: false });
  const { id } = djSet;
  const stored = async () => (await world.djSetStore.get(id))!;
  return { ...world, id, djSet, stored, texts: async () => (await stored()).setlist };
}

describe("a set's day (T2885)", () => {
  it("is saved once the set is played, and given back", async () => {
    const { edits, id, stored, djSet } = await withSet({
      status: "performed",
      performedAt: "2026-12-01",
    });
    const applied = await edits.apply(playedOnEdit(id, "2026-11-30"));
    const now = await stored();
    expect(now).toMatchObject({ status: "performed", performedAt: "2026-11-30" });
    expect(Object.keys(now.fieldsUpdatedAt).sort()).toEqual(["performedAt", "title"]);
    await edits.undo(applied!.undo);
    expect((await stored()).performedAt).toBe(djSet.performedAt);
  });

  it("is never in the future, nor on a set that isn't played", async () => {
    const played = await withSet({ status: "performed", performedAt: "2026-12-01" });
    await expect(played.edits.apply(playedOnEdit(played.id, "2026-12-24"))).rejects.toThrow();
    expect((await played.stored()).performedAt).toBe("2026-12-01");
    const planned = await withSet();
    expect(await planned.edits.apply(playedOnEdit(planned.id, TODAY))).toBeNull();
    expect(planned.djSetStore.queued.size).toBe(0);
  });

  it("goes with the status, and comes back with it", async () => {
    const { edits, id, stored } = await withSet({ status: "performed", performedAt: "2026-12-01" });
    expect(await edits.apply(djSetStatusEdit(id, "performed"))).toBeNull();
    const cancelled = await edits.apply(djSetStatusEdit(id, "cancelled"));
    expect(await stored()).toMatchObject({ status: "cancelled", performedAt: null });
    await edits.undo(cancelled!.undo);
    expect(await stored()).toMatchObject({ status: "performed", performedAt: "2026-12-01" });

    await edits.apply(djSetStatusEdit(id, "planned"));
    const played = await edits.apply(djSetStatusEdit(id, "performed"));
    expect((await stored()).performedAt).toBe(TODAY);
    await edits.undo(played!.undo);
    expect(await stored()).toMatchObject({ status: "planned", performedAt: null });
  });

  it("undone after another device cancelled the set: the set stays cancelled", async () => {
    const { edits, id, djSets, stored } = await withSet({
      status: "performed",
      performedAt: "2026-12-01",
    });
    const applied = await edits.apply(playedOnEdit(id, "2026-11-30"));
    await djSets.cancelDjSet(id);
    await edits.undo(applied!.undo);
    expect(await stored()).toMatchObject({ status: "cancelled", performedAt: null });
  });
});

describe("a set's title", () => {
  it("is stamped alone, and never touches what has no screen", async () => {
    const more = { venue: "La Java", notes: "Prévoir un câble", bpmRange: "120-126" };
    const { edits, id, stored, djSet } = await withSet(more);
    expect(await edits.apply(djSetEdit(id, ({ title }) => ({ title: ` ${title} ` })))).toBeNull();
    await edits.apply(djSetEdit(id, () => ({ title: "Salon" })));
    const { fieldsUpdatedAt, ...now } = await stored();
    const { fieldsUpdatedAt: before, ...was } = djSet;
    expect(now).toEqual({ ...was, title: "Salon" });
    expect(Object.keys(fieldsUpdatedAt)).toEqual(Object.keys(before));
    await expect(edits.apply(djSetEdit(id, () => ({ title: " " })))).rejects.toThrow();
  });

  it("removed, then given back; a removed one is not edited", async () => {
    const { edits, id, stored } = await withSet();
    const owner = { kind: "dj_set", id } as const;
    const plan = await edits.remove(owner);
    await expect(edits.apply(djSetStatusEdit(id, "cancelled"))).rejects.toThrow();
    expect(await edits.textOf({ owner, field: "title" })).toEqual({
      state: "deleted",
      text: "Club night",
    });
    await edits.undo(plan);
    expect((await stored()).deletedAt).toBeNull();
  });
});

describe("the setlist", () => {
  it("typed again, a line keeps its track, its place and what a later version stores", async () => {
    const { edits, id, texts } = await withSet();
    const applied = await edits.apply(
      setlistEdit(id, { at: 1, was: SETLIST[1]!, next: setlistLineOf([" Nightcall (edit) "]) }),
    );
    expect(await texts()).toEqual([
      SETLIST[0],
      line(1, "Nightcall (edit)", { trackId: TRACK, cue: "2:10" }),
      SETLIST[2],
    ]);
    await edits.undo(applied!.undo);
    expect(await texts()).toEqual(SETLIST);
  });

  it("added, emptied or removed, the others are numbered again and « Annuler » gives all back", async () => {
    const { edits, id, texts } = await withSet();
    const added = await edits.apply(
      setlistEdit(id, { at: 1, was: null, next: line(0, "Un"), more: [line(0, "Deux")] }),
    );
    expect(await texts()).toEqual([
      SETLIST[0],
      line(1, "Un"),
      line(2, "Deux"),
      { ...SETLIST[1], sortOrder: 3 },
      line(4, "Outro"),
    ]);
    await edits.undo(added!.undo);
    for (const edit of [
      setlistEdit(id, { at: 1, was: SETLIST[1]!, next: null }),
      removeLineEdit(id, { line: SETLIST[1]!, at: 1 }),
    ]) {
      const removed = await edits.apply(edit);
      expect(await texts()).toEqual([SETLIST[0], line(1, "Outro")]);
      await edits.undo(removed!.undo);
      expect(await texts()).toEqual(SETLIST);
    }
  });

  it("follows a line that another device moved or linked while it was typed", async () => {
    const { edits, id, texts, djSets } = await withSet();
    await djSets.updateDjSet(id, {
      setlist: [line(0, "Outro", { trackId: OTHER }), SETLIST[0]!, SETLIST[1]!],
    });
    await edits.apply(setlistEdit(id, { at: 2, was: SETLIST[2]!, next: line(0, "Fin") }));
    expect((await texts())[0]).toEqual(line(0, "Fin", { trackId: OTHER }));
  });

  it("a line gone meanwhile comes back with its words and its track; removed twice, nothing", async () => {
    const { edits, id, texts, djSets } = await withSet();
    await djSets.updateDjSet(id, { setlist: [SETLIST[0]!] });
    expect(await edits.apply(removeLineEdit(id, { line: SETLIST[1]!, at: 1 }))).toBeNull();
    expect(await edits.apply(setlistEdit(id, { at: 1, was: SETLIST[1]!, next: null }))).toBeNull();
    await edits.apply(setlistEdit(id, { at: 1, was: SETLIST[1]!, next: line(0, "Nightcall 2") }));
    expect(await texts()).toEqual([
      SETLIST[0],
      line(1, "Nightcall 2", { trackId: TRACK, cue: "2:10" }),
    ]);
  });

  it("moves a line one place, twice from the same screen, and never past the ends", async () => {
    const { edits, id, texts } = await withSet();
    const words = async () => (await texts()).map(({ text, sortOrder }) => `${sortOrder} ${text}`);
    const intro = { line: SETLIST[0]!, at: 0 };
    expect(await edits.apply(moveLineEdit(id, intro, -1))).toBeNull();
    await edits.apply(moveLineEdit(id, intro, 1));
    await edits.apply(moveLineEdit(id, intro, 1));
    expect(await words()).toEqual(["0 Nightcall", "1 Outro", "2 Intro"]);
    expect(await edits.apply(moveLineEdit(id, intro, 1))).toBeNull();
    expect((await texts())[0]).toMatchObject({ trackId: TRACK, cue: "2:10" });
  });

  it("links the nearest of two lines that read the same, then takes the track away", async () => {
    const twice = [line(0, "Transition"), line(1, "Pause"), line(2, "Transition")];
    const { edits, id, texts } = await withSet({ setlist: twice });
    await edits.apply(lineTrackEdit(id, { line: twice[2]!, at: 2 }, TRACK));
    expect(await texts()).toEqual([twice[0], twice[1], { ...twice[2], trackId: TRACK }]);
    await edits.apply(lineTrackEdit(id, { line: twice[2]!, at: 2 }, null));
    expect(await texts()).toEqual(twice);
  });

  it("has no blank line, nor one longer than it can store", () => {
    expect(setlistLineOf(["  "])).toBeNull();
    const change = (length: number) => ({ at: 0, was: null, next: line(0, "a".repeat(length)) });
    expect(setlistLinesFit(change(500))).toBe(true);
    expect(setlistLinesFit(change(501))).toBe(false);
    expect(setlistLinesFit({ ...change(3), more: [line(0, "a".repeat(501))] })).toBe(false);
  });
});

describe("a learned piece", () => {
  async function withPiece() {
    const world = editWorld();
    const piece = buildLearningPiece({ notes: "Mesures 12 à 16", instrumentId: OTHER });
    await world.pieceStore.upsert(piece, { enqueue: false });
    return { ...world, piece, stored: async () => (await world.pieceStore.get(piece.id))! };
  }

  it("title, status and track, each written alone and given back", async () => {
    const { edits, piece, stored } = await withPiece();
    const { fieldsUpdatedAt: _was, ...before } = piece;
    for (const [edit, field, value] of [
      [pieceEdit(piece.id, () => ({ title: "Blackbird" })), "title", "Blackbird"],
      [pieceEdit(piece.id, () => ({ status: "comfortable" })), "status", "comfortable"],
      [pieceTrackEdit(piece.id, TRACK), "linkedTrackId", TRACK],
    ] as const) {
      const applied = await edits.apply(edit);
      const { fieldsUpdatedAt: _stamps, ...now } = await stored();
      expect(now).toEqual({ ...before, [field]: value });
      await edits.undo(applied!.undo);
      const { fieldsUpdatedAt: _after, ...back } = await stored();
      expect(back).toEqual(before);
    }
    expect(await edits.apply(pieceTrackEdit(piece.id, null))).toBeNull();
    const plan = await edits.remove({ kind: "learning_piece", id: piece.id });
    await edits.undo(plan);
    expect((await stored()).deletedAt).toBeNull();
  });

  it("« Fait » leaves alone a title saved by the same tap", async () => {
    const { piece, pieceStore, learningPieces, stored } = await withPiece();
    const values = new Map<string, unknown>();
    const logs = createPracticeLogUseCases({
      logs: memorySyncedStore<PracticeLog>() as never,
      learningPieces: pieceStore,
      meta: {
        get: async (key: string) => values.get(key) as never,
        set: async (key: string, value: unknown) => void values.set(key, value),
      },
      idGenerator: { newId: () => OTHER },
      now: () => Date.parse(`${TODAY}T10:00:00.000Z`),
    });
    await Promise.all([
      logs.markDoneToday({ exerciseIds: [], learningPieceId: piece.id }),
      learningPieces.updatePiece(piece.id, { title: "Blackbird" }),
    ]);
    expect(await stored()).toMatchObject({ title: "Blackbird", lastPracticedAt: TODAY });
  });
});
