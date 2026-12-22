import { describe, expect, it } from "vitest";

import type { Celebration } from "@/application/celebrations/celebration";
import {
  CELEBRATION_SETTLE_MS,
  CELEBRATION_VISIBLE_MS,
  CELEBRATION_YIELD_AFTER_BLOCK_MS,
  CELEBRATION_YIELD_HOLD_MS,
  createCelebrationQueue,
} from "@/application/celebrations/celebration-queue";
import { createItemCelebrations } from "@/application/celebrations/item-celebrations";
import { createCelebrationTriggers } from "@/application/celebrations/triggers";
import { createIdeaUseCases } from "@/application/ideas/idea-use-cases";
import { createItemUseCases } from "@/application/items";
import { achievementCelebration } from "@/application/memories-growth/achievement-triggers";
import type { Achievement } from "@/domain/achievement";

import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { LIVE_PROJECT_ID, buildProjectIdea } from "../project-ideas/fixtures";
import { createFakeClock, createMemorySeenStore } from "./fake-clock";

/**
 * 024 T2431 (FR-022): one realization gesture shows one celebration at most. A project idea's
 * « Idée réalisée » waits a short hold for the réalisations its write may earn (the 2 s debounced
 * evaluation); a milestone that comes meanwhile (« 10 jours de code ») replaces it.
 */

const NOW = Date.parse("2026-12-17T09:00:00.000Z");

const ideaCelebration = (id: string, yieldToAchievement = true): Celebration => ({
  key: `idea_realized:${id}`,
  kind: "idea_realized",
  title: `Idée ${id}`,
  target: { kind: "item", id },
  line: null,
  ...(yieldToAchievement ? { yieldToAchievement } : {}),
});

const milestone = (id = "ten-days"): Celebration =>
  achievementCelebration({ id, title: "10 jours de code" } as Achievement);

const book = (id: string): Celebration => ({
  key: `book_read:${id}`,
  kind: "book_read",
  title: id,
  target: { kind: "item", id },
  line: null,
});

function queueSetup() {
  const time = createFakeClock(NOW);
  const seen = createMemorySeenStore();
  const queue = createCelebrationQueue({ seen: seen.store, clock: time.clock });
  const shown: string[] = [];
  queue.subscribe(() => {
    const current = queue.current();
    if (current !== null && shown.at(-1) !== current.key) shown.push(current.key);
  });
  return { ...time, seen, queue, shown };
}

describe("the celebration queue: a celebration that yields to a réalisation", () => {
  it("waits for the hold, then shows when no réalisation came", () => {
    const { queue, advance, shown } = queueSetup();
    queue.push(ideaCelebration("a"));
    advance(CELEBRATION_YIELD_HOLD_MS - 1);
    expect(queue.current()).toBeNull();
    advance(1);
    expect(queue.current()?.key).toBe("idea_realized:a");
    advance(CELEBRATION_VISIBLE_MS);
    expect(shown).toEqual(["idea_realized:a"]);
  });

  it("gives way to a réalisation pushed during the hold: only the milestone shows", () => {
    const { queue, advance, shown, seen } = queueSetup();
    queue.push(ideaCelebration("a"));
    advance(2_400);
    queue.push(milestone());
    advance(CELEBRATION_YIELD_HOLD_MS + CELEBRATION_VISIBLE_MS * 3);
    expect(shown).toEqual(["achievement:ten-days"]);
    // Realizing the same idea again this session stays silent.
    expect(seen.keys.has("idea_realized:a")).toBe(true);
    expect(queue.push(ideaCelebration("a"))).toBe(false);
  });

  it("gives way while the screen is taken by an undo toast too", () => {
    const { queue, advance, shown } = queueSetup();
    queue.setBlocked(true);
    queue.push(ideaCelebration("a"));
    advance(2_400);
    queue.push(milestone());
    advance(5_000);
    queue.setBlocked(false);
    advance(CELEBRATION_SETTLE_MS + CELEBRATION_YIELD_HOLD_MS + CELEBRATION_VISIBLE_MS * 3);
    expect(shown).toEqual(["achievement:ten-days"]);
  });

  it("still gives way to a réalisation evaluated once the undo toast is gone (028 D7)", () => {
    const { queue, advance, shown } = queueSetup();
    queue.setBlocked(true);
    queue.push(ideaCelebration("a"));
    advance(5_000);
    queue.setBlocked(false);
    advance(CELEBRATION_YIELD_AFTER_BLOCK_MS - 1);
    expect(queue.current()).toBeNull();
    queue.push(milestone());
    advance(CELEBRATION_SETTLE_MS + CELEBRATION_VISIBLE_MS * 3);
    expect(shown).toEqual(["achievement:ten-days"]);
  });

  it("is withdrawn by an undo during the hold", () => {
    const { queue, advance, shown } = queueSetup();
    queue.push(ideaCelebration("a"));
    advance(1_000);
    queue.retract("idea_realized:a");
    advance(CELEBRATION_YIELD_HOLD_MS + CELEBRATION_VISIBLE_MS);
    expect(shown).toEqual([]);
  });

  it("lets the celebrations behind it show meanwhile", () => {
    const { queue, advance, shown } = queueSetup();
    queue.push(ideaCelebration("a"));
    queue.push(book("b"));
    advance(CELEBRATION_SETTLE_MS);
    expect(queue.current()?.key).toBe("book_read:b");
    advance(CELEBRATION_VISIBLE_MS * 3);
    expect(shown).toEqual(["book_read:b", "idea_realized:a"]);
  });

  it("never drops a celebration that does not yield", () => {
    const { queue, advance, shown } = queueSetup();
    queue.setBlocked(true);
    queue.push(ideaCelebration("free", false));
    queue.push(milestone());
    queue.setBlocked(false);
    advance(CELEBRATION_SETTLE_MS + CELEBRATION_VISIBLE_MS * 4);
    expect(shown).toEqual(["idea_realized:free", "achievement:ten-days"]);
  });
});

describe("a realization gesture through the item use cases", () => {
  async function setup() {
    const repository = new InMemoryItemRepository();
    await repository.meta.set("deviceId", "device-a");
    const raw = createItemUseCases({
      repository,
      idGenerator: { newId: () => crypto.randomUUID() },
      now: () => NOW,
    });
    const time = createFakeClock(NOW);
    const queue = createCelebrationQueue({
      seen: createMemorySeenStore().store,
      clock: time.clock,
    });
    const pushed: Celebration[] = [];
    const push = queue.push;
    queue.push = (celebration) => {
      pushed.push(celebration);
      return push(celebration);
    };
    const items = createItemCelebrations(createCelebrationTriggers({ queue, now: () => NOW })).wrap(
      raw,
    );
    const settle = async () => {
      for (let i = 0; i < 20; i += 1) await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 0));
    };
    return { repository, items, pushed, settle };
  }

  it("marks a project idea's « Idée réalisée » as yielding to a milestone", async () => {
    const { repository, items, pushed, settle } = await setup();
    const idea = buildProjectIdea({ projectId: LIVE_PROJECT_ID, projectRank: "a0" });
    await repository.put(idea, { enqueue: false });
    await items.updateItem(idea.id, { status: "realized", realizedOn: "2026-12-17" });
    await settle();
    expect(pushed).toEqual([expect.objectContaining({ kind: "idea_realized" })]);
    expect(pushed[0]?.yieldToAchievement).toBe(true);
  });

  it("keeps a free idea's celebration as in 021", async () => {
    const { items, pushed, settle } = await setup();
    const idea = await createIdeaUseCases({ items }).createIdea({ text: "Planter un cerisier" });
    await items.updateItem(idea.id, { status: "realized" });
    await settle();
    expect(pushed).toHaveLength(1);
    expect(pushed[0]?.yieldToAchievement).toBeUndefined();
  });
});
