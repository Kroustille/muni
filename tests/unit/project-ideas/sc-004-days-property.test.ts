import { describe, expect, it } from "vitest";

import { createCodeProgressUseCases } from "@/application/code-projects/progress-use-cases";
import { createCodeProjectUseCases } from "@/application/code-projects/project-use-cases";
import { projectDays } from "@/application/code-projects/project-days";
import { createIdeaUseCases } from "@/application/ideas/idea-use-cases";
import { createItemUseCases } from "@/application/items";
import { createProjectIdeaUseCases } from "@/application/project-ideas/project-idea-use-cases";
import {
  codeProgressToWire,
  mergeCodeProgress,
  wireToCodeProgress,
  type CodeProgress,
} from "@/domain/code-progress";
import { effectiveRealizedOn, itemToWire, wireToItem, type Item } from "@/domain/item";
import { merge } from "@/domain/merge";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { memoryCodeProjectStores } from "../code-projects/fixtures";
import { FIXED_NOW, LIVE_PROJECT_ID, TODAY, addDays, liveProject } from "./fixtures";

/**
 * 024 SC-004 (T2416): over random interleavings of realize, reopen, change day, detach, delete,
 * note and manual record on two devices, with syncs in between, the days that count after
 * convergence are exactly the recorded days plus the realization days of the project's realized
 * ideas, both devices agree, and no recorded day is ever removed by an idea gesture.
 */

/** mulberry32: the same cases on every run. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DAYS = [0, 1, 2, 3, 4].map((back) => addDays(TODAY, -back));

let ids = 0;

function device(name: string, random: () => number) {
  const repository = new InMemoryItemRepository();
  void repository.meta.set("deviceId", name);
  let clock = FIXED_NOW;
  const now = () => (clock += 1 + Math.floor(random() * 5_000));
  const idGenerator = {
    newId: () => `5c004000-0000-4000-8000-${String((ids += 1)).padStart(12, "0")}`,
  };
  const items = createItemUseCases({ repository, idGenerator, now });
  const ideas = createIdeaUseCases({ items });
  const stores = memoryCodeProjectStores({ projects: [liveProject()] });
  const deps = { stores, meta: repository.meta, idGenerator, now, today: () => TODAY };
  const projects = createCodeProjectUseCases(deps);
  const progress = createCodeProgressUseCases(deps);
  const projectIdeas = createProjectIdeaUseCases({ items, ideas, projects, today: () => TODAY });
  return { repository, items, ideas, stores, progress, projectIdeas };
}

type Device = ReturnType<typeof device>;

/** Both devices push and pull everything: each row becomes the merge of both sides. */
async function sync(a: Device, b: Device): Promise<void> {
  const itemIds = new Set([
    ...(await a.repository.query({ includeDeleted: true })).map((item) => item.id),
    ...(await b.repository.query({ includeDeleted: true })).map((item) => item.id),
  ]);
  for (const id of itemIds) {
    const [left, right] = [await a.repository.get(id), await b.repository.get(id)];
    const merged: Item =
      left === undefined
        ? right!
        : right === undefined
          ? left
          : wireToItem(merge(itemToWire(left), itemToWire(right)));
    // Each side receives the merged row as a pull does (its clock moves past the stamps).
    await a.items.applyRemote([itemToWire(merged)]);
    await b.items.applyRemote([itemToWire(merged)]);
  }
  const rows = new Map<string, CodeProgress[]>();
  for (const side of [a, b]) {
    for (const row of await side.stores.progress.list(true)) {
      rows.set(row.id, [...(rows.get(row.id) ?? []), row]);
    }
  }
  for (const [, versions] of rows) {
    const merged =
      versions.length === 1
        ? versions[0]!
        : wireToCodeProgress(
            mergeCodeProgress(codeProgressToWire(versions[0]!), codeProgressToWire(versions[1]!)),
          );
    await a.stores.progress.upsert(merged, { enqueue: false });
    await b.stores.progress.upsert(merged, { enqueue: false });
  }
}

async function daysOn(side: Device): Promise<string[]> {
  const progress = await side.stores.progress.listByProject(LIVE_PROJECT_ID, true);
  const ideas = (await side.items.listItems("idea")).filter(
    (idea) => idea.projectId === LIVE_PROJECT_ID,
  );
  return [...projectDays(progress, ideas).keys()].sort();
}

const pick = <T>(random: () => number, list: readonly T[]): T =>
  list[Math.floor(random() * list.length)]!;

describe("SC-004: the days that count after two devices converge", () => {
  it("are the recorded days plus the realized ideas' days, on 200 random runs", async () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const random = mulberry32(seed);
      const a = device("device-a", random);
      const b = device("device-b", random);
      const created: Item[] = [];
      for (let index = 0; index < 4; index += 1) {
        created.push(await a.projectIdeas.addProjectIdea(LIVE_PROJECT_ID, `Idée ${index}`));
      }
      await sync(a, b);
      const recorded = new Set<string>();

      for (let step = 0; step < 14; step += 1) {
        const side = random() < 0.5 ? a : b;
        const idea = pick(random, created).id;
        const day = pick(random, DAYS);
        const writesBefore = side.stores.progress.writes();
        const operation = Math.floor(random() * 8);
        try {
          switch (operation) {
            case 0:
              await side.projectIdeas.realizeIdea(idea, day);
              break;
            case 1:
              await side.projectIdeas.reopenIdea(idea);
              break;
            case 2:
              await side.projectIdeas.changeRealizedDay(idea, day);
              break;
            case 3:
              await side.projectIdeas.detachIdea(idea);
              break;
            case 4:
              await side.items.deleteItem(idea);
              break;
            case 5:
              // A note on a day records it (020's note creates the row).
              await side.progress.recordProgress(LIVE_PROJECT_ID, day);
              await side.progress.setNote(LIVE_PROJECT_ID, day, "Une note");
              recorded.add(day);
              break;
            case 6:
              await side.progress.recordProgress(LIVE_PROJECT_ID, day);
              recorded.add(day);
              break;
            default:
              await sync(a, b);
          }
        } catch {
          // A gesture on an idea deleted meanwhile is refused; nothing was written.
        }
        // An idea gesture never writes a progress row.
        if (operation < 5) expect(side.stores.progress.writes()).toBe(writesBefore);
      }
      await sync(a, b);

      const [onA, onB] = [await daysOn(a), await daysOn(b)];
      expect(onA, `seed ${seed}`).toEqual(onB);

      const realizedDays = (await a.items.listItems("idea"))
        .filter((item) => item.projectId === LIVE_PROJECT_ID)
        .map(effectiveRealizedOn)
        .filter((on): on is string => on !== null);
      expect(onA, `seed ${seed}`).toEqual([...new Set([...recorded, ...realizedDays])].sort());
      for (const day of recorded) expect(onA, `seed ${seed}: ${day} recorded`).toContain(day);
      const liveRows = (await a.stores.progress.list()).map((row) => row.progressOn).sort();
      expect(liveRows, `seed ${seed}`).toEqual([...recorded].sort());
    }
  }, 60_000);
});
