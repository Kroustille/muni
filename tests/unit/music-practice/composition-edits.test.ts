import { beforeEach, describe, expect, it } from "vitest";

import {
  checklistItemEdit,
  compositionEdit,
  finishedAtEdit,
  ownItemEdit,
  releaseEdit,
  stageEdit,
  statusEdit,
} from "@/application/direct-edit/composition-edits";
import { createDirectEdits } from "@/application/direct-edit/direct-edits";
import type { FieldEdit } from "@/application/direct-edit/types";
import { createMusicCompositionUseCases } from "@/application/music-practice/composition";
import type { MetaStore } from "@/application/ports/item-repository";
import { compareHlc } from "@/domain/clock";
import type { MusicComposition } from "@/domain/music-composition";
import {
  lastActivityDay,
  pickFocusComposition,
  pickStallReminder,
} from "@/domain/music-practice/composition-rules";
import { memorySyncedStore } from "../../helpers/memory-synced-store";
import { buildComposition, COMPOSITION_NOW, COMPOSITION_TODAY, hlcAt } from "./fixtures";

/** 028 stage 5 (T2885, T2886): what a change made in a composition's page stamps and undoes. */

let nowMs = Date.parse(COMPOSITION_NOW);

function memoryMeta(): MetaStore {
  const data = new Map<string, unknown>();
  return {
    get: async (key) => data.get(key) as never,
    set: async (key, value) => void data.set(key, value),
  };
}

function setup() {
  const store = memorySyncedStore<MusicComposition>();
  let ids = 0;
  const uc = createMusicCompositionUseCases({
    compositions: store as never,
    meta: memoryMeta(),
    idGenerator: { newId: () => `aaaaaaaa-0000-4000-8000-${String(++ids).padStart(12, "0")}` },
    now: () => (nowMs += 1_000),
  });
  const edits = createDirectEdits({
    compositions: uc,
    withoutCelebrations: (task: () => Promise<unknown>) => task(),
  } as never);
  return { store, uc, edits };
}

let world: ReturnType<typeof setup>;
beforeEach(() => {
  nowMs = Date.parse(COMPOSITION_NOW);
  world = setup();
});

const stampedBy = (before: MusicComposition, after: MusicComposition): string[] =>
  Object.keys(after.fieldsUpdatedAt)
    .filter((field) => after.fieldsUpdatedAt[field] !== before.fieldsUpdatedAt[field])
    .sort();
const valuesOf = ({ fieldsUpdatedAt: _stamps, ...values }: MusicComposition) => values;

const FULL: Partial<MusicComposition> = {
  genreStyle: "ambient",
  tempoBpm: 120,
  mood: "douce",
  notes: "Nappe\net basse",
  externalUrl: "https://example.org/demo",
  linkedTrackIds: ["bbbbbbbb-0000-4000-8000-000000000001"],
  nextObjective: "finir le break",
};

describe("only what changed is stamped (T2885)", () => {
  it("writes nothing when a field is left as it was", async () => {
    const { store, uc } = world;
    const row = buildComposition("stage_mixing", FULL);
    await store.upsert(row);
    store.queued.clear();
    for (const [field, value] of Object.entries({ ...FULL, title: `  ${row.title} ` })) {
      const after = await uc.updateComposition(row.id, { [field]: value });
      expect(stampedBy(row, after), field).toEqual([]);
    }
    await uc.setNextObjective(row.id, " finir le break ");
    await uc.setStage(row.id, "mixing");
    await uc.setStatus(row.id, "in_progress");
    expect(store.queued.size).toBe(0);
    expect(store.rows.get(row.id)).toEqual(row);
  });

  it("stamps the one that changed among several given", async () => {
    const { store, uc } = world;
    const row = buildComposition("stage_mixing", FULL);
    await store.upsert(row);
    const after = await uc.updateComposition(row.id, { ...FULL, mood: "sombre" });
    expect(stampedBy(row, after)).toEqual(["mood"]);
  });

  it("keeps what another device changed while the page was open", async () => {
    const { store, uc } = world;
    const row = buildComposition("stage_mixing", FULL);
    await store.upsert(row);
    const upsert = store.update;
    // A sync lands between the first read and the write.
    store.update = async (id, change) => {
      const current = store.rows.get(id)!;
      const stamp = hlcAt("2026-12-10T19:00:00.500Z", 0, "device-b");
      store.rows.set(id, {
        ...current,
        notes: "Écrit ailleurs",
        fieldsUpdatedAt: { ...current.fieldsUpdatedAt, notes: stamp },
      });
      return upsert(id, change);
    };
    const after = await uc.updateComposition(row.id, { mood: "sombre" });
    expect(after).toMatchObject({ mood: "sombre", notes: "Écrit ailleurs" });
    expect(after.fieldsUpdatedAt.notes).toContain("device-b");
  });

  it("keeps a pair under one stamp, whichever of the two changed", async () => {
    const { store, edits } = world;
    const row = buildComposition("released");
    await store.upsert(row);
    await edits.apply(releaseEdit(row.id, "2026-12-03"));
    const moved = store.rows.get(row.id)!;
    expect(stampedBy(row, moved)).toEqual(["releasedOn", "stage"]);
    expect(moved.finishedAt).toBe(row.finishedAt);
    await edits.apply(finishedAtEdit(row.id, "2026-12-04"));
    const dated = store.rows.get(row.id)!;
    expect(stampedBy(moved, dated)).toEqual(["finishedAt", "status"]);
  });
});

describe("what the use case refuses", () => {
  it.each<[string, Parameters<typeof world.uc.updateComposition>[1]]>([
    ["a blank title", { title: "  " }],
    ["a title too long", { title: "a".repeat(201) }],
    ["a tempo out of bounds", { tempoBpm: 401 }],
    ["a tempo that isn't whole", { tempoBpm: 99.5 }],
    ["a style too long", { genreStyle: "a".repeat(201) }],
    ["notes too long", { notes: "a".repeat(5_001) }],
    ["an objective too long", { nextObjective: "a".repeat(201) }],
    ["an address that isn't one", { externalUrl: "javascript:alert(1)" }],
  ])("%s", async (_name, patch) => {
    const row = buildComposition("stage_mixing");
    await world.store.upsert(row);
    await expect(world.uc.updateComposition(row.id, patch)).rejects.toThrow();
    expect(world.store.rows.get(row.id)).toEqual(row);
  });
});

/** Each change of the page, on the composition it applies to. */
const own = { id: "cccccccc-0000-4000-8000-000000000001", stage: "mixing", label: "Voix" } as const;
const CASES: [string, MusicComposition, (id: string) => FieldEdit][] = [
  [
    "title",
    buildComposition("stage_mixing"),
    (id) => compositionEdit(id, () => ({ title: "Aube" })),
  ],
  [
    "a first next session",
    buildComposition("stage_mixing"),
    (id) => compositionEdit(id, () => ({ nextObjective: "caler la basse" })),
  ],
  ["stage", buildComposition("stage_mixing"), (id) => stageEdit(id, "mastering")],
  ["release", buildComposition("pinned"), (id) => releaseEdit(id, COMPOSITION_TODAY)],
  ["leaving « Sorti »", buildComposition("released"), (id) => stageEdit(id, "mixing")],
  ["finished", buildComposition("pinned"), (id) => statusEdit(id, "finished")],
  ["reopened", buildComposition("legacy_finished"), (id) => statusEdit(id, "in_progress")],
  ["finish day", buildComposition("legacy_finished"), (id) => finishedAtEdit(id, "2026-12-02")],
  ["paused", buildComposition("stage_mixing"), (id) => statusEdit(id, "paused")],
  ["tick", buildComposition("stage_mixing"), (id) => checklistItemEdit(id, "mixing.levels")],
  ["own item", buildComposition("stage_mixing"), (id) => ownItemEdit(id, own)],
];

describe("« Annuler »", () => {
  it.each(CASES)("%s: gives the values back, and adds no activity", async (_name, row, edit) => {
    const { store, uc, edits } = world;
    await store.upsert(row);
    const day = lastActivityDay(row, []);
    const applied = (await edits.apply(edit(row.id)))!;
    const changed = store.rows.get(row.id)!;
    // The change itself counts, as before (FR-062).
    expect(lastActivityDay(changed, [])).toBe(COMPOSITION_TODAY);

    await edits.undo(applied.undo);
    const back = (await uc.getComposition(row.id))!;
    expect(valuesOf(back)).toEqual(valuesOf(row));
    expect(lastActivityDay(back, [])).toBe(day);
    // Yet it wins over the change, on every device.
    for (const field of stampedBy(row, changed)) {
      const [mine, theirs] = [back.fieldsUpdatedAt[field]!, changed.fieldsUpdatedAt[field]!];
      expect(compareHlc(mine, theirs), field).toBe(1);
    }
  });

  it("reads the stall and the focus exactly as before the change, even undone twice", async () => {
    const { store, edits } = world;
    const old = hlcAt("2026-11-10T10:00:00.000Z");
    const row = buildComposition("stage_mixing", {
      fieldsUpdatedAt: { title: old, status: old, stage: old, releasedOn: old },
    });
    await store.upsert(row);
    const read = () => {
      const compositions = [...store.rows.values()];
      const input = { today: COMPOSITION_TODAY, compositions, sessions: [] };
      return [
        pickFocusComposition(input),
        pickStallReminder({ ...input, focusCompositionId: null }),
      ];
    };
    const before = read();
    expect(before[1]).toMatchObject({ kind: "show" });
    for (let round = 0; round < 2; round += 1) {
      const applied = await edits.apply(
        compositionEdit(row.id, () => ({ title: `Aube ${round}` })),
      );
      expect(read()).not.toEqual(before);
      await edits.undo(applied!.undo);
      expect(read()).toEqual(before);
    }
  });

  it("puts a legacy « Idée » back where it reads, without writing the old status", async () => {
    const { store, edits } = world;
    const row = buildComposition("legacy_idea");
    await store.upsert(row);
    const applied = await edits.apply(stageEdit(row.id, "development"));
    await edits.undo(applied!.undo);
    expect(store.rows.get(row.id)).toMatchObject({ status: "in_progress", stage: "idea" });
  });

  it("gives back a title from before the limit", async () => {
    const { store, edits } = world;
    const row = buildComposition("stage_mixing", { title: "a".repeat(300) });
    await store.upsert(row);
    const applied = await edits.apply(compositionEdit(row.id, () => ({ title: "Aube" })));
    await edits.undo(applied!.undo);
    expect(store.rows.get(row.id)!.title).toBe(row.title);
  });
});
