import { describe, expect, it } from "vitest";

import { openMuniDb, type MuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbFitnessScheduledSessionRepository } from "@/adapters/indexeddb/fitness-scheduled-session-repository";
import { createIndexedDbFitnessSessionTemplateRepository } from "@/adapters/indexeddb/fitness-session-template-repository";
import { createFitnessSessionTemplateUseCases } from "@/application/fitness/session-template";
import type { FitnessSessionTemplate } from "@/domain/fitness/session-template";
import { fixedTemplateRow, legacyTemplateRow, rangeTemplateRow, template, uuid } from "./fixtures";

/** 028 stage 6 (T2892, T2895): a séance's writes, over the real IndexedDB stores. */

let counter = 0;

/** One tab: its own use cases and its own queue, over the shared database. */
function tab(db: MuniDb, name: string) {
  const templates = createIndexedDbFitnessSessionTemplateRepository(db);
  const meta = new Map<string, unknown>([["deviceId", name]]);
  let clock = Date.parse("2026-12-23T10:00:00.000Z");
  const uc = createFitnessSessionTemplateUseCases({
    templates,
    scheduled: createIndexedDbFitnessScheduledSessionRepository(db),
    meta: {
      get: async (key: string) => meta.get(key) as never,
      set: async (key: string, value: unknown) => void meta.set(key, value),
    },
    idGenerator: { newId: uuid },
    now: () => (clock += 1_000),
  });
  return { templates, uc };
}

async function world(overrides: Partial<FitnessSessionTemplate> = {}) {
  const db = await openMuniDb(`session-template-direct-edit-${(counter += 1)}`);
  const here = tab(db, "here");
  const seance = template({
    templateExercises: [rangeTemplateRow(), fixedTemplateRow()],
    ...overrides,
  });
  await here.templates.upsert(seance, { enqueue: false });
  const stored = async () => (await here.templates.get(seance.id))!;
  return { ...here, there: tab(db, "there").uc, seance, stored };
}

const names = (row: FitnessSessionTemplate) => row.templateExercises.map((one) => one.exerciseId);

describe("two writes at once both stay", () => {
  it("a title saved while an exercise is added", async () => {
    const { uc, there, seance, stored } = await world();
    await Promise.all([
      uc.updateTemplate(seance.id, { title: "Dos et bras" }),
      there.addExercise(seance.id, "planche"),
    ]);
    expect(await stored()).toMatchObject({ title: "Dos et bras" });
    expect(names(await stored())).toEqual([...names(seance), "planche"]);
  });

  it("two edits of the rows, and the place of the séance", async () => {
    const { uc, there, seance, stored } = await world();
    const [first, second] = seance.templateExercises.map((row) => row.key!);
    await Promise.all([
      uc.setExerciseTarget(seance.id, 0, { sets: 5, reps: 5 }),
      there.setExerciseNotes(seance.id, 1, "Lent"),
      there.updateTemplate(seance.id, { sortOrder: 4 }),
    ]);
    const row = await stored();
    expect(row.sortOrder).toBe(4);
    expect(row.templateExercises).toMatchObject([
      { key: first, defaultSetCount: 5, targetReps: 5 },
      { key: second, notes: "Lent" },
    ]);
  });

  it("a title and a deletion, then a title and « Annuler »", async () => {
    const { uc, there, seance, stored } = await world();
    await Promise.all([
      uc.updateTemplate(seance.id, { title: "Dos" }),
      there.deleteTemplate(seance.id),
    ]);
    expect(await stored()).toMatchObject({ title: "Dos", deletedAt: expect.any(String) });
    await Promise.all([
      uc.restoreTemplate(seance.id),
      there.updateTemplate(seance.id, { title: "Bras" }),
    ]);
    expect(await stored()).toMatchObject({ title: "Bras", deletedAt: null });
  });
});

describe("a séance edited where it is read", () => {
  it("writes and stamps the changed field alone, and queues it", async () => {
    const { templates, uc, seance, stored } = await world();
    const { before, after } = await uc.editTemplate(seance.id, () => ({ title: " Dos et bras " }));
    expect(before).toEqual(seance);
    expect(after).toEqual({
      ...seance,
      title: "Dos et bras",
      fieldsUpdatedAt: { ...seance.fieldsUpdatedAt, title: after.fieldsUpdatedAt.title },
    });
    expect(after.fieldsUpdatedAt.title).not.toBe(seance.fieldsUpdatedAt.title);
    expect(await stored()).toEqual(after);
    expect(await templates.outbox()).toEqual([seance.id]);
  });

  it("writes, queues and tells nothing when nothing changes", async () => {
    const { templates, uc, seance, stored } = await world();
    let told = 0;
    uc.subscribeTemplates(() => (told += 1));
    const { before, after } = await uc.editTemplate(seance.id, ({ title }) => ({ title }));
    expect(after).toBe(before);
    await uc.setExerciseNotes(seance.id, 0, " ");
    await uc.moveExercise(seance.id, 0, -1);
    expect(await stored()).toEqual(seance);
    expect(await templates.outbox()).toEqual([]);
    expect(told).toBe(0);
    await uc.addExercise(seance.id, "planche");
    expect(told).toBe(1);
  });

  it("refuses a blank title, one too long, and a deleted or unknown séance", async () => {
    const { uc, seance, stored } = await world();
    const rename = (title: string, id = seance.id) => uc.editTemplate(id, () => ({ title }));
    await expect(rename(" ")).rejects.toThrow();
    await expect(rename("a".repeat(201))).rejects.toThrow();
    expect(await stored()).toEqual(seance);
    expect((await rename("a".repeat(200))).after.title).toHaveLength(200);
    await expect(rename("Dos", uuid())).rejects.toThrow("template not found");
    await uc.deleteTemplate(seance.id);
    await expect(rename("Dos")).rejects.toThrow("template not found");
  });
});

describe("an exercise named by its key", () => {
  it("is found after its order changed elsewhere", async () => {
    const { uc, there, seance, stored } = await world();
    const [first, second] = seance.templateExercises.map((row) => row.key!);
    await there.moveExercise(seance.id, 0, 1);
    await uc.setExerciseNotes(seance.id, first!, "Lent");
    await uc.setExerciseTarget(seance.id, second!, { sets: 2 });
    expect((await stored()).templateExercises).toMatchObject([
      { key: second, defaultSetCount: 2 },
      { key: first, notes: "Lent" },
    ]);
    await uc.moveExercise(seance.id, first!, -1);
    expect(await uc.removeExercise(seance.id, second!)).toMatchObject({
      index: 1,
      row: { key: second },
    });
    expect((await stored()).templateExercises.map((row) => row.key)).toEqual([first]);
  });

  it("removed elsewhere, changes nothing", async () => {
    const { uc, there, seance, stored } = await world();
    const key = seance.templateExercises[0]!.key!;
    await there.removeExercise(seance.id, key);
    const left = await stored();
    await uc.setExerciseNotes(seance.id, key, "Lent");
    expect(await uc.removeExercise(seance.id, key)).toBeUndefined();
    expect(await stored()).toEqual(left);
  });

  it("keeps the keys a first edit gave", async () => {
    const { uc, stored, seance } = await world({ templateExercises: [legacyTemplateRow()] });
    await uc.addExercise(seance.id, "planche");
    const keys = (await stored()).templateExercises.map((row) => row.key);
    await uc.updateTemplate(seance.id, { title: "Dos" });
    expect((await stored()).templateExercises.map((row) => row.key)).toEqual(keys);
    expect(new Set(keys).size).toBe(2);
  });
});
