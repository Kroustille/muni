import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";

import { openMuniDb, type MuniDb } from "@/adapters/indexeddb/db";
import { createIndexedDbItemRepository } from "@/adapters/indexeddb/item-repository";
import { createIndexedDbMemoriesGrowthStores } from "@/adapters/indexeddb/memories-growth-repositories";
import { createIndexedDbReadingDayStore } from "@/adapters/indexeddb/reading-days-repository";
import { createLifeLedger, timelineEntryKey } from "@/application/memories-growth/life-ledger";
import { createReadingDaysQuery } from "@/application/reading-days/reading-days-query";
import { wireClientMemoriesResurfacing } from "@/composition/client-memories-resurfacing";
import { createLife, emptyLife, seededYear, type LifeRows } from "./life-fixtures";

/** 027 T2710: the ledger over a real (fake) IndexedDB, wired as the app wires it. */

let db: MuniDb;
afterEach(() => db.close());

/** The seeded year without what the fixtures only hold as récap rows (music, plants). */
async function storedYear(): Promise<LifeRows> {
  const year = await seededYear();
  const { items, workouts, projects, progress, souvenirs, achievements } = year;
  const { goals, checkins, readingDays } = year;
  return {
    ...emptyLife(),
    ...{ items, workouts, projects, progress, souvenirs, achievements },
    ...{ goals, checkins, readingDays },
  };
}

async function wiredOver(rows: LifeRows) {
  db = await openMuniDb(`muni-life-ledger-${Date.now()}`);
  const items = createIndexedDbItemRepository(db);
  for (const item of rows.items) await items.put(item, { enqueue: false });
  const write = async (store: Parameters<MuniDb["put"]>[0], list: readonly unknown[]) => {
    for (const row of list) await db.put(store, row as never);
  };
  await write("fitnessWorkoutLogs", rows.workouts);
  await write("codeProjects", rows.projects);
  await write("codeProgress", rows.progress);
  await write("souvenirs", rows.souvenirs);
  await write("achievements", rows.achievements);
  await write("readingDays", rows.readingDays);

  const life = await createLife(rows);
  const others = new Set<() => void>();
  const { lifeLedger } = wireClientMemoriesResurfacing({
    db,
    items,
    stores: createIndexedDbMemoriesGrowthStores(db),
    completedGoals: (range, sources) => life.goalUseCases.listCompleted(range, sources),
    ledgerSubscriptions: [
      (listener) => {
        others.add(listener);
        return () => others.delete(listener);
      },
    ],
    now: life.now,
  });
  return { lifeLedger, items, life, others };
}

describe("the life ledger on the device", () => {
  it("holds the same lines as in memory, each item type read once", async () => {
    const { lifeLedger, items, life } = await wiredOver(await storedYear());
    const query = vi.spyOn(items, "query");
    const onDevice = await lifeLedger.load();
    expect(query.mock.calls.map(([asked]) => asked?.type).sort()).toEqual([
      "book",
      "idea",
      "movie",
      "music_track",
      "recipe",
    ]);

    const inMemory = await createLifeLedger({
      ...life,
      completedGoals: (range, sources) => life.goalUseCases.listCompleted(range, sources),
      readingDays: (over) => createReadingDaysQuery({ items: over, days: life.readingDayStore }),
    }).load();
    const keys = ({ days }: typeof onDevice) =>
      days.flatMap((day) => day.entries.map(timelineEntryKey)).sort();
    expect(keys(onDevice).length).toBeGreaterThan(300);
    expect(keys(onDevice)).toEqual(keys(inMemory));
    expect([...onDevice.counts]).toEqual([...inMemory.counts]);
  });

  it("tells when a reading day or another source changes", async () => {
    const { lifeLedger, others } = await wiredOver(emptyLife());
    const listener = vi.fn();
    const stop = lifeLedger.subscribe(listener);
    const [day] = (await seededYear()).readingDays;
    await createIndexedDbReadingDayStore(db).write([{ id: day!.id, apply: () => day! }]);
    expect(listener).toHaveBeenCalledTimes(1);
    others.forEach((notify) => notify());
    expect(listener).toHaveBeenCalledTimes(2);
    stop();
    expect(others.size).toBe(0);
  });
});
