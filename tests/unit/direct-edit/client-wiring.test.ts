import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { UNFINISHED_TEXT_PREFIX } from "@/adapters/browser/unfinished-text-store";

/** 028: the app's own composition root, offline, on a fake IndexedDB. */

function memoryStorage(): Storage {
  const entries = new Map<string, string>();
  return {
    get length() {
      return entries.size;
    },
    key: (index) => [...entries.keys()][index] ?? null,
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => void entries.set(key, value),
    removeItem: (key) => void entries.delete(key),
    clear: () => entries.clear(),
  };
}

let localStorage: Storage;
const reload = vi.fn();

beforeEach(() => {
  vi.resetModules();
  localStorage = memoryStorage();
  vi.stubGlobal("indexedDB", new IDBFactory());
  vi.stubGlobal("window", {
    localStorage,
    sessionStorage: memoryStorage(),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    location: { reload, assign: () => undefined, replace: () => undefined },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  reload.mockClear();
});

const copies = () =>
  Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)!).filter(
    (key) => key.startsWith(UNFINISHED_TEXT_PREFIX),
  );

describe("direct edits in the app", () => {
  it("save, undo and read a citation back through the screens' own use cases", async () => {
    const client = await import("@/composition/client");
    const [edits, items, quotes, people] = await Promise.all([
      client.getDirectEdits(),
      client.getItemUseCases(),
      client.getBookQuoteUseCases(),
      client.getPeoplePlacesUseCases(),
    ]);
    const book = await items.createItem("book", "La Peste");
    const applied = await edits.apply({
      owner: { kind: "item", id: book.id },
      change: () => ({ title: "L'Étranger" }),
    });
    expect((await items.getItem(book.id))!.title).toBe("L'Étranger");
    const paul = await people.people.create({ name: "Paul" });
    await edits.undo([
      ...applied!.undo,
      { kind: "remove_if_unused", entity: "person", id: paul.id },
    ]);
    expect((await items.getItem(book.id))!.title).toBe("La Peste");
    expect(await people.people.list()).toEqual([]);

    const quote = await quotes.addQuote(book.id, { text: "Mots" });
    const owner = { kind: "book_quote" as const, id: quote.id };
    await edits.undo(await edits.remove(owner));
    expect(await edits.textOf({ owner, field: "text" })).toEqual({ state: "live", text: "Mots" });
  });

  it("save a set's day and a piece's title on the device, queued for the next sync", async () => {
    const client = await import("@/composition/client");
    const [edits, sets, pieces] = await Promise.all([
      client.getDirectEdits(),
      client.getDjSetUseCases(),
      client.getLearningPieceUseCases(),
    ]);
    const { id } = await sets.createDjSet({ title: "Club", status: "performed" });
    const told = vi.fn();
    sets.subscribe(told);
    const applied = await edits.apply({
      owner: { kind: "dj_set", id },
      change: () => ({ performedAt: "2025-12-01" }),
    });
    expect((await sets.getDjSet(id))!.performedAt).toBe("2025-12-01");
    await edits.undo(applied!.undo);
    expect((await sets.getDjSet(id))!.performedAt).not.toBe("2025-12-01");
    expect(told).toHaveBeenCalledTimes(2);

    const piece = await pieces.createPiece({ title: "Blackbird" });
    await edits.apply({
      owner: { kind: "learning_piece", id: piece.id },
      change: () => ({ title: "Julia" }),
    });
    expect((await pieces.getLearningPiece(piece.id))!.title).toBe("Julia");
  });

  it("queue a composition's change for the next sync, and celebrate nothing undone", async () => {
    const client = await import("@/composition/client");
    const [edits, compositions] = await Promise.all([
      client.getDirectEdits(),
      client.getMusicCompositionUseCases(),
    ]);
    const { id } = await compositions.createComposition({ title: "Esquisse" });
    const db = await (await import("idb")).openDB(client.MUNI_DB_NAME);
    await db.clear("musicPracticeCompositionOutbox");
    const applied = await edits.apply({
      owner: { kind: "composition", id },
      change: () => ({ status: "finished" as const }),
    });
    expect(await db.getAllKeys("musicPracticeCompositionOutbox")).toEqual([id]);
    await edits.undo(applied!.undo);
    db.close();
    expect((await compositions.getComposition(id))!.status).toBe("in_progress");
    expect(client.getCelebrationQueue().current()).toBeNull();
  });

  it("rename a music exercise with the notes of its days, and add no day", async () => {
    const client = await import("@/composition/client");
    const [edits, exercises, logs] = await Promise.all([
      client.getDirectEdits(),
      client.getPracticeExerciseUseCases(),
      client.getPracticeLogUseCases(),
    ]);
    const { id, title } = await exercises.createQuick({ title: "Arpèges" });
    const day = { exerciseId: id, exerciseTitle: title, instrumentId: null };
    await logs.markExercisePractised({ ...day, date: "2026-12-01", note: "à 90" });
    const practised = await logs.listLogs();
    const applied = await edits.apply({
      owner: { kind: "practice_exercise", id },
      change: () => ({ title: "Arpèges mineurs" }),
    });
    expect((await logs.listLogs()).map(({ notes }) => notes)).toEqual(["Arpèges mineurs : à 90"]);
    await edits.undo(applied!.undo);
    expect(await exercises.getExercise(id)).toMatchObject({ title: "Arpèges" });
    const back = await logs.listLogs();
    expect(back).toEqual([{ ...practised[0], fieldsUpdatedAt: back[0]!.fieldsUpdatedAt }]);
  });

  it("change the year's reading goal where every reader sees it, and celebrate nothing", async () => {
    const client = await import("@/composition/client");
    const [edits, settings, goals, items] = await Promise.all([
      client.getDirectEdits(),
      client.getReadingSettingsUseCases(),
      client.getGoalUseCases(),
      client.getItemUseCases(),
    ]);
    const year = new Date().getFullYear();
    const owner = { kind: "reading_goal" as const, id: String(year) };
    const annual = async () =>
      Object.values(await goals.listGoals())
        .flat()
        .map(({ goal, progress }) => [goal.targetCount, progress.isComplete]);
    const { id } = await items.createItem("book", "La Peste");
    await items.updateItem(id, { status: "read" });
    client.getCelebrationQueue().dismiss();
    const told = vi.fn();
    goals.subscribe(told);

    const first = await edits.apply({ owner, change: () => ({ targetCount: 2 }) });
    expect(await annual()).toEqual([[2, false]]);
    // Lowered to what is already read: reached, and not by reading.
    const lowered = await edits.apply({ owner, change: () => ({ targetCount: 1 }) });
    expect(await annual()).toEqual([[1, true]]);
    await edits.undo(lowered!.undo);
    expect(await annual()).toEqual([[2, false]]);
    await edits.undo(first!.undo);
    expect(await annual()).toEqual([]);
    expect(await settings.getAnnualGoal(year)).toBeUndefined();
    expect(told).toHaveBeenCalledTimes(4);
    expect(client.getCelebrationQueue().current()).toBeNull();
  });

  it("rename a séance through the screens' own store, queued for the next sync", async () => {
    const client = await import("@/composition/client");
    const [edits, sessions] = await Promise.all([
      client.getDirectEdits(),
      client.getFitnessSessionTemplateUseCases(),
    ]);
    const { id } = await sessions.createTemplate({ title: "Dos" });
    await sessions.addExercise(id, "pompes");
    const db = await (await import("idb")).openDB(client.MUNI_DB_NAME);
    await db.clear("fitnessSessionTemplateOutbox");
    const told = vi.fn();
    sessions.subscribeTemplates(told);
    const owner = { kind: "session_template" as const, id };
    const applied = await edits.apply({ owner, change: () => ({ title: "Dos et bras" }) });
    expect(await db.getAllKeys("fitnessSessionTemplateOutbox")).toEqual([id]);
    db.close();
    expect(await edits.textOf({ owner, field: "title" })).toEqual({
      state: "live",
      text: "Dos et bras",
    });
    await edits.undo(applied!.undo);
    expect(await sessions.getTemplate(id)).toMatchObject({
      title: "Dos",
      templateExercises: [{ exerciseId: "pompes" }],
    });
    expect(told).toHaveBeenCalledTimes(2);
  });

  it("keep a workout's sets while its title changes, queue it, and celebrate nothing undone", async () => {
    const client = await import("@/composition/client");
    const [edits, workouts] = await Promise.all([
      client.getDirectEdits(),
      client.getFitnessWorkoutUseCases(),
    ]);
    const { id } = await workouts.startFreeWorkout();
    const squat = { exerciseId: "squat-barre", nameFrSnapshot: "Squat", sets: [{ reps: 5 }] };
    const told = vi.fn();
    workouts.subscribeWorkouts(told);
    const [applied] = await Promise.all([
      edits.apply({ owner: { kind: "workout", id }, change: () => ({ title: "Jambes" }) }),
      workouts.updateLoggedExercises(id, [squat]),
    ]);
    expect(await workouts.getWorkout(id)).toMatchObject({
      title: "Jambes",
      loggedExercises: [squat],
    });
    await edits.undo(applied!.undo);
    expect(await workouts.getWorkout(id)).toMatchObject({
      title: "Séance libre",
      loggedExercises: [squat],
    });
    expect(told).toHaveBeenCalledTimes(3);
    const db = await (await import("idb")).openDB(client.MUNI_DB_NAME);
    expect(await db.getAllKeys("fitnessWorkoutOutbox")).toEqual([id]);
    db.close();
    expect(client.getCelebrationQueue().current()).toBeNull();
  });

  it("end the hint of the first pages, for good", async () => {
    const client = await import("@/composition/client");
    const [edits, items] = await Promise.all([client.getDirectEdits(), client.getItemUseCases()]);
    const { id } = await items.createItem("book", "La Peste");
    const rename = () =>
      edits.apply({ owner: { kind: "item", id }, change: () => ({ title: "Autre" }) });
    expect(client.getEditHint().onPage()).toBe(true);
    await rename();
    expect(client.getEditHint().onPage()).toBe(false);

    vi.resetModules();
    const next = await import("@/composition/client");
    expect(next.getEditHint().onPage()).toBe(false);
  });

  it("keep no copy once another tab deletes the database, one when it upgrades it", async () => {
    const ref = { owner: { kind: "souvenir" as const, id: "s1" }, field: "body" };
    const { openDB, deleteDB } = await import("idb");

    const first = await import("@/composition/client");
    await first.getClientContext();
    first.getUnfinishedTexts().keep(ref, "I", "f");
    first.getUnfinishedTexts().keep(ref, "Il pleuvait", "f");
    (await openDB(first.MUNI_DB_NAME, 999)).close();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem(copies()[0]!)!)).toMatchObject({ text: "Il pleuvait" });

    localStorage.clear();
    vi.resetModules();
    vi.stubGlobal("indexedDB", new IDBFactory());
    const second = await import("@/composition/client");
    await second.getClientContext();
    await deleteDB(second.MUNI_DB_NAME);
    expect(reload).toHaveBeenCalledTimes(2);
    second.getUnfinishedTexts().keep(ref, "Il pleuvait", "f");
    second.getUnfinishedTexts().flush();
    expect(copies()).toEqual([]);
  });
});
