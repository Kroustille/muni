import { beforeEach, describe, expect, it } from "vitest";

import { createMusicCompositionUseCases } from "@/application/music-practice/composition";
import type { MetaStore } from "@/application/ports/item-repository";
import type { MusicComposition } from "@/domain/music-composition";
import { memorySyncedStore } from "../../helpers/memory-synced-store";
import { COMPOSITION_NOW, COMPOSITION_TODAY, buildComposition } from "./fixtures";

function memoryMeta(): MetaStore {
  const data = new Map<string, unknown>();
  return {
    get: async (key) => data.get(key) as never,
    set: async (key, value) => {
      data.set(key, value);
    },
  };
}

let ids = 0;
let nowMs = Date.parse(COMPOSITION_NOW);

function setup() {
  const compositions = memorySyncedStore<MusicComposition>();
  const uc = createMusicCompositionUseCases({
    compositions: compositions as never,
    meta: memoryMeta(),
    idGenerator: { newId: () => `aaaaaaaa-0000-4000-8000-${String(++ids).padStart(12, "0")}` },
    now: () => nowMs,
  });
  return { compositions, uc };
}

/** The fields a write stamped with its one new stamp. */
function stampedTogether(before: MusicComposition, after: MusicComposition): string[] {
  return Object.keys(after.fieldsUpdatedAt).filter(
    (field) => after.fieldsUpdatedAt[field] !== before.fieldsUpdatedAt[field],
  );
}

beforeEach(() => {
  ids = 0;
  nowMs = Date.parse(COMPOSITION_NOW);
});

describe("createComposition (FR-003)", () => {
  it("creates « Idée », « En cours », from a title only", async () => {
    const { uc } = setup();
    const created = await uc.createComposition({ title: "  Grain de sel  " });
    expect(created).toMatchObject({
      title: "Grain de sel",
      status: "in_progress",
      stage: "idea",
      releasedOn: null,
      checklist: { done: [], own: [] },
    });
    const stamps = new Set(
      ["title", "status", "stage", "releasedOn"].map((field) => created.fieldsUpdatedAt[field]),
    );
    expect(stamps.size).toBe(1);
  });
});

describe("setStage (FR-004–FR-006, FR-008)", () => {
  it("writes the stage and the release date under one stamp, forward or back", async () => {
    const { compositions, uc } = setup();
    const row = buildComposition("stage_development");
    await compositions.upsert(row);
    const moved = await uc.setStage(row.id, "mixing");
    expect(moved.stage).toBe("mixing");
    expect(moved.releasedOn).toBeNull();
    expect(stampedTogether(row, moved).sort()).toEqual(["releasedOn", "stage"]);
    const back = await uc.setStage(row.id, "idea");
    expect(back.stage).toBe("idea");
    expect(back.status).toBe(row.status);
  });

  it("normalises a legacy `idea` status to `in_progress` in the same write", async () => {
    const { compositions, uc } = setup();
    const row = buildComposition("legacy_idea");
    await compositions.upsert(row);
    const moved = await uc.setStage(row.id, "development");
    expect(moved.status).toBe("in_progress");
    expect(stampedTogether(row, moved).sort()).toEqual(["releasedOn", "stage", "status"]);
  });

  it("leaving « Sorti » clears the release date and keeps the status", async () => {
    const { compositions, uc } = setup();
    const row = buildComposition("released");
    await compositions.upsert(row);
    const back = await uc.setStage(row.id, "mastering");
    expect(back).toMatchObject({ stage: "mastering", releasedOn: null, status: "finished" });
    expect(back.finishedAt).toBe(row.finishedAt);
  });

  it("refuses « Sorti »: it needs a date", async () => {
    const { compositions, uc } = setup();
    const row = buildComposition("stage_mastering");
    await compositions.upsert(row);
    await expect(uc.setStage(row.id, "released" as never)).rejects.toThrow();
  });
});

describe("release (FR-007, FR-007a)", () => {
  it("finishes an unfinished composition on the release date, clears the pin, one stamp", async () => {
    const { compositions, uc } = setup();
    const row = buildComposition("pinned");
    await compositions.upsert(row);
    const released = await uc.release(row.id, { releasedOn: "2026-12-01" });
    expect(released).toMatchObject({
      stage: "released",
      releasedOn: "2026-12-01",
      status: "finished",
      finishedAt: "2026-12-01",
      focusPinnedAt: null,
    });
    expect(stampedTogether(row, released).sort()).toEqual([
      "finishedAt",
      "focusPinnedAt",
      "releasedOn",
      "stage",
      "status",
    ]);
  });

  it("keeps an existing finishedAt", async () => {
    const { compositions, uc } = setup();
    const row = buildComposition("legacy_finished");
    await compositions.upsert(row);
    const released = await uc.release(row.id, { releasedOn: "2026-12-08" });
    expect(released.finishedAt).toBe("2026-12-05");
    expect(released.status).toBe("finished");
  });

  it("a scheduled release finishes today and is accepted up to a year ahead", async () => {
    const { compositions, uc } = setup();
    const row = buildComposition("stage_mastering");
    await compositions.upsert(row);
    const planned = await uc.release(row.id, { releasedOn: "2027-12-10" });
    expect(planned.finishedAt).toBe(COMPOSITION_TODAY);
    await expect(uc.release(row.id, { releasedOn: "2027-12-11" })).rejects.toThrow(
      "release date too far",
    );
  });
});

describe("setStatus (FR-009, FR-010)", () => {
  it("never touches the stage, and clears the pin unless « En cours »", async () => {
    const { compositions, uc } = setup();
    const row = buildComposition("pinned");
    await compositions.upsert(row);
    const paused = await uc.setStatus(row.id, "paused");
    expect(paused).toMatchObject({ status: "paused", stage: "arrangement", focusPinnedAt: null });
    const finished = await uc.setStatus(row.id, "finished");
    expect(finished.finishedAt).toBe(COMPOSITION_TODAY);
    const reopened = await uc.setStatus(row.id, "in_progress");
    expect(reopened).toMatchObject({
      status: "in_progress",
      finishedAt: null,
      stage: "arrangement",
    });
  });

  it("a legacy `idea` row keeps reading « Idée » once its status changes", async () => {
    const { compositions, uc } = setup();
    const row = buildComposition("legacy_idea");
    await compositions.upsert(row);
    const paused = await uc.setStatus(row.id, "paused");
    expect(paused).toMatchObject({ status: "paused", stage: "idea" });
  });

  it("accepts a past end date, never a future one", async () => {
    const { compositions, uc } = setup();
    const row = buildComposition("stage_mastering");
    await compositions.upsert(row);
    expect((await uc.setStatus(row.id, "finished", { finishedAt: "2026-12-03" })).finishedAt).toBe(
      "2026-12-03",
    );
    await expect(uc.setFinishedAt(row.id, "2026-12-11")).rejects.toThrow();
    expect((await uc.setFinishedAt(row.id, "2026-12-04")).finishedAt).toBe("2026-12-04");
  });
});

describe("pin (FR-047)", () => {
  it("pins one composition and unpins the others; undo restores the previous pins", async () => {
    const { compositions, uc } = setup();
    const a = buildComposition("pinned", { id: "aaaaaaaa-0000-4000-8000-0000000000a1" });
    const b = buildComposition("stage_mixing", { id: "aaaaaaaa-0000-4000-8000-0000000000b1" });
    await compositions.upsert(a);
    await compositions.upsert(b);
    const { previous } = await uc.pin(b.id);
    expect((await uc.getComposition(b.id))?.focusPinnedAt).toBe(COMPOSITION_NOW);
    expect((await uc.getComposition(a.id))?.focusPinnedAt).toBeNull();
    await uc.restorePins(previous);
    expect((await uc.getComposition(a.id))?.focusPinnedAt).toBe(a.focusPinnedAt);
    expect((await uc.getComposition(b.id))?.focusPinnedAt).toBeNull();
    await uc.unpin(a.id);
    expect((await uc.getComposition(a.id))?.focusPinnedAt).toBeNull();
  });
});

describe("checklist, next objective, stall fields (FR-014, FR-016, FR-029, FR-064, FR-066)", () => {
  it("ticks, adds and removes own items, each one field", async () => {
    const { compositions, uc } = setup();
    const row = buildComposition("stage_mixing");
    await compositions.upsert(row);
    const ticked = await uc.toggleChecklistItem(row.id, "mixing.levels");
    expect(ticked.checklist.done).toEqual(["mixing.levels"]);
    expect(stampedTogether(row, ticked)).toEqual(["checklist"]);
    expect(ticked.stage).toBe("mixing");
    const { composition: added, ownId } = await uc.addOwnItem(row.id, "mixing", "Voix calée");
    expect(added.checklist.own).toEqual([{ id: ownId, stage: "mixing", label: "Voix calée" }]);
    const removed = await uc.removeOwnItem(row.id, ownId);
    expect(removed.checklist.own).toEqual([]);
    const restored = await uc.restoreFields(row.id, { checklist: added.checklist });
    expect(restored.checklist).toEqual(added.checklist);
  });

  it("sets the next objective, trimmed, empty as none", async () => {
    const { compositions, uc } = setup();
    const row = buildComposition("stage_mixing");
    await compositions.upsert(row);
    expect((await uc.setNextObjective(row.id, "  caler les transitions ")).nextObjective).toBe(
      "caler les transitions",
    );
    expect((await uc.setNextObjective(row.id, "   ")).nextObjective).toBeNull();
  });

  it("claims and snoozes the stall reminder, one field each", async () => {
    const { compositions, uc } = setup();
    const row = buildComposition("stage_mixing");
    await compositions.upsert(row);
    const claimed = await uc.claimStallReminder(row.id, COMPOSITION_TODAY);
    expect(claimed.stallRemindedOn).toBe(COMPOSITION_TODAY);
    expect(stampedTogether(row, claimed)).toEqual(["stallRemindedOn"]);
    const snoozed = await uc.snoozeStall(row.id, "2027-01-09");
    expect(snoozed.stallSnoozedUntil).toBe("2027-01-09");
    expect((await uc.restoreFields(row.id, { stallSnoozedUntil: null })).stallSnoozedUntil).toBe(
      null,
    );
  });
});

describe("delete and undo (data-model § Use cases)", () => {
  it("deleting clears the pin; restoring keeps it cleared", async () => {
    const { compositions, uc } = setup();
    const row = buildComposition("pinned");
    await compositions.upsert(row);
    const deleted = await uc.deleteComposition(row.id);
    expect(deleted.focusPinnedAt).toBeNull();
    expect(deleted.deletedAt).not.toBeNull();
    expect((await uc.restoreComposition(row.id)).deletedAt).toBeNull();
  });

  it("restoreFields writes previous values under a new stamp", async () => {
    const { compositions, uc } = setup();
    const row = buildComposition("stage_mixing");
    await compositions.upsert(row);
    const moved = await uc.setStage(row.id, "mastering");
    nowMs += 1000;
    const undone = await uc.restoreFields(row.id, { stage: row.stage, releasedOn: row.releasedOn });
    expect(undone.stage).toBe("mixing");
    expect(undone.fieldsUpdatedAt.stage).not.toBe(moved.fieldsUpdatedAt.stage);
    expect(undone.fieldsUpdatedAt.stage).toBe(undone.fieldsUpdatedAt.releasedOn);
  });

  it("no longer appends session notes (FR-043)", () => {
    const { uc } = setup();
    expect(uc).not.toHaveProperty("appendSessionNote");
  });
});
