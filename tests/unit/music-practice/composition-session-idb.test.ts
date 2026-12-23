import { openDB } from "idb";
import { describe, expect, it } from "vitest";

import { openMuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbMusicPracticeCompositionRepository } from "@/adapters/indexeddb/music-practice-composition-repository";
import { createIndexedDbMusicPracticeCompositionSessionRepository } from "@/adapters/indexeddb/music-practice-composition-session-repository";
import { resolveRemoteRow } from "@/adapters/indexeddb/remote-row";
import type { MusicComposition } from "@/domain/music-composition";
import type { CompositionSession } from "@/domain/music-practice/composition-session";
import { buildComposition, buildSession } from "./fixtures";

let counter = 0;
const freshName = (): string => `composition-session-idb-${(counter += 1)}`;

describe("IndexedDB stores of version 13 (022)", () => {
  it("upgrading from 12 adds the session stores and index, and keeps the rows already there", async () => {
    const name = freshName();
    const legacy = buildComposition("legacy_idea") as Record<string, unknown>;
    for (const key of ["stage", "releasedOn", "checklist", "nextObjective"]) delete legacy[key];
    const previous = await openDB(name, 12, {
      upgrade(db) {
        db.createObjectStore("musicPracticeCompositions", { keyPath: "id" });
        db.createObjectStore("musicPracticeCompositionOutbox", { keyPath: "id" });
      },
    });
    await previous.put("musicPracticeCompositions", legacy);
    previous.close();

    const db = await openMuniDb(name);
    expect(db.version).toBe(14);
    expect([...db.objectStoreNames]).toEqual(
      expect.arrayContaining([
        "musicPracticeCompositions",
        "musicPracticeCompositionSessions",
        "musicPracticeCompositionSessionOutbox",
      ]),
    );
    const store = db.transaction("musicPracticeCompositionSessions").store;
    expect([...store.indexNames]).toEqual(["compositionId"]);
    // A pre-022 row survives, and reads with the 022 defaults.
    const read = await createIndexedDbMusicPracticeCompositionRepository(db).get(
      legacy.id as string,
    );
    expect(read).toMatchObject({ status: "idea", stage: null, checklist: { done: [], own: [] } });
    db.close();
  });

  it("updates a composition in one transaction, a row from before 022 included (028)", async () => {
    const db = await openMuniDb(freshName());
    const repo = createIndexedDbMusicPracticeCompositionRepository(db);
    const legacy = buildComposition("legacy_idea") as MusicComposition & Record<string, unknown>;
    for (const key of ["stage", "releasedOn", "checklist"]) delete legacy[key];
    await db.put("musicPracticeCompositions", legacy);
    let told = 0;
    repo.subscribe(() => (told += 1));

    const same = await repo.update(legacy.id, (current) => {
      expect(current).toMatchObject({ stage: null, checklist: { done: [], own: [] } });
      return null;
    });
    expect(same!.after).toBe(same!.before);
    expect([await repo.outbox(), told]).toEqual([[], 0]);

    const written = await repo.update(legacy.id, (current) => ({ ...current, mood: "douce" }));
    expect([written!.before.mood, written!.after.mood]).toEqual([null, "douce"]);
    expect((await repo.get(legacy.id))!.mood).toBe("douce");
    expect([await repo.outbox(), told]).toEqual([[legacy.id], 1]);
    await expect(
      repo.update(legacy.id, () => {
        throw new Error("refused");
      }),
    ).rejects.toThrow("refused");
    expect(await repo.update("inconnue", (current) => current)).toBeUndefined();
    db.close();
  });

  it("stores sessions per composition, with their outbox", async () => {
    const db = await openMuniDb(freshName());
    const repo = createIndexedDbMusicPracticeCompositionSessionRepository(db);
    const ended = buildSession("ended") as CompositionSession;
    const other = buildSession("of_deleted_composition") as CompositionSession;
    await repo.upsert(ended);
    await repo.upsert(other, { enqueue: false });
    expect((await repo.listByComposition(ended.compositionId)).map((s) => s.id)).toEqual([
      ended.id,
    ]);
    expect(await repo.listAll()).toHaveLength(2);
    expect(await repo.outbox()).toEqual([ended.id]);
    await repo.clearOutbox([ended.id]);
    expect(await repo.outbox()).toEqual([]);
    db.close();
  });

  it("changes a session as it is now, and queues it in the same transaction (028)", async () => {
    const db = await openMuniDb(freshName());
    const repo = createIndexedDbMusicPracticeCompositionSessionRepository(db);
    const ended = buildSession("ended") as CompositionSession;
    await repo.upsert(ended, { enqueue: false });
    let notified = 0;
    repo.subscribe(() => (notified += 1));
    expect(await repo.update(ended.id, () => null)).toEqual({ before: ended, after: ended });
    expect([notified, await repo.outbox()]).toEqual([0, []]);
    const written = await repo.update(ended.id, (current) => ({ ...current, note: "autre" }));
    expect(written).toEqual({ before: ended, after: { ...ended, note: "autre" } });
    expect((await repo.get(ended.id))?.note).toBe("autre");
    expect([notified, await repo.outbox()]).toEqual([1, [ended.id]]);
    expect(await repo.update("inconnue", (current) => current)).toBeUndefined();
    db.close();
  });

  it("resolves a remote session against its own outbox (OUTBOX_OF pair)", async () => {
    const db = await openMuniDb(freshName());
    const repo = createIndexedDbMusicPracticeCompositionSessionRepository(db);
    const ended = buildSession("ended") as CompositionSession;
    await repo.upsert(ended);
    await resolveRemoteRow(db, "musicPracticeCompositionSessions", ended.id, (local) => ({
      row: { ...local!, note: "du serveur" },
      queued: false,
    }));
    expect((await repo.get(ended.id))?.note).toBe("du serveur");
    expect(await repo.outbox()).toEqual([]);
    let notified = 0;
    repo.subscribe(() => (notified += 1));
    await repo.resolveRemote(ended.id, (local) => ({ row: local!, queued: true }));
    expect(notified).toBe(1);
    expect(await repo.outbox()).toEqual([ended.id]);
    db.close();
  });
});
