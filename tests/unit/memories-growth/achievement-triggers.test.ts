import { describe, expect, it, vi } from "vitest";

import { createCelebrationQueue } from "@/application/celebrations/celebration-queue";
import {
  ACHIEVEMENT_EVALUATION_DEBOUNCE_MS,
  achievementCelebration,
  createAchievementTriggers,
  markShownAchievementCelebrations,
} from "@/application/memories-growth/achievement-triggers";
import type { Achievement } from "@/domain/achievement";
import { createFakeClock, createMemorySeenStore } from "../celebrations/fake-clock";
import { buildAchievement } from "./fixtures";

const TODAY = "2026-12-09";

let counter = 0;
const earned = (overrides: Partial<Achievement> = {}): Achievement =>
  buildAchievement({
    id: `f0000000-0000-4000-8000-${String((counter += 1)).padStart(12, "0")}`,
    earnedOn: TODAY,
    title: "Premier livre lu",
    threshold: 1,
    ...overrides,
  });

/** Lets queued promise callbacks run. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(results: Achievement[][] = []) {
  const { clock, advance, pendingTimers } = createFakeClock();
  const queue = createCelebrationQueue({ seen: createMemorySeenStore().store, clock });
  const pushed: string[] = [];
  const push = queue.push;
  queue.push = (celebration) => {
    pushed.push(celebration.title);
    return push(celebration);
  };
  const evaluate = vi.fn(async () => results.shift() ?? []);
  const triggers = createAchievementTriggers({
    evaluate,
    queue,
    today: () => TODAY,
    timers: clock,
  });
  return { triggers, evaluate, pushed, queue, advance, pendingTimers };
}

describe("achievementCelebration", () => {
  it("celebrates the réalisation by title and opens its detail", () => {
    const row = earned({ title: "10 livres lus" });
    expect(achievementCelebration(row)).toEqual({
      key: `achievement:${row.id}`,
      kind: "achievement_earned",
      title: "10 livres lus",
      target: { kind: "achievement", id: row.id },
      line: null,
    });
  });
});

describe("achievement triggers", () => {
  it("evaluates at app start and celebrates recent new réalisations", async () => {
    const { triggers, evaluate, pushed } = setup([[earned()]]);
    await triggers.appStarted();
    expect(evaluate).toHaveBeenCalledTimes(1);
    expect(pushed).toEqual(["Premier livre lu"]);
  });

  it("evaluates once, 2 s after the last of several local writes, and celebrates", async () => {
    const { triggers, evaluate, pushed, advance } = setup([[earned({ title: "10 livres lus" })]]);
    triggers.localWrite();
    advance(ACHIEVEMENT_EVALUATION_DEBOUNCE_MS - 500);
    triggers.localWrite();
    advance(ACHIEVEMENT_EVALUATION_DEBOUNCE_MS - 1);
    expect(evaluate).not.toHaveBeenCalled();
    advance(1);
    await triggers.settled();
    expect(evaluate).toHaveBeenCalledTimes(1);
    expect(pushed).toEqual(["10 livres lus"]);
  });

  it("evaluates silently after a sync pull: received réalisations never celebrate", async () => {
    const { triggers, evaluate, pushed } = setup([[earned()]]);
    await triggers.syncPulled();
    expect(evaluate).toHaveBeenCalledTimes(1);
    expect(pushed).toEqual([]);
  });

  it("leaves a sync pull to the pending local evaluation, which still celebrates", async () => {
    const { triggers, evaluate, pushed, advance } = setup([[earned()]]);
    triggers.localWrite();
    await triggers.syncPulled();
    expect(evaluate).not.toHaveBeenCalled();
    advance(ACHIEVEMENT_EVALUATION_DEBOUNCE_MS);
    await triggers.settled();
    expect(evaluate).toHaveBeenCalledTimes(1);
    expect(pushed).toEqual(["Premier livre lu"]);
  });

  it("never celebrates backfilled réalisations older than 7 days", async () => {
    const { triggers, pushed } = setup([
      [
        earned({ earnedOn: "2026-11-01" }),
        earned({ ruleId: "movies_watched", title: "Premier film vu" }),
      ],
    ]);
    await triggers.appStarted();
    expect(pushed).toEqual(["Premier film vu"]);
  });

  it("runs one evaluation at a time and survives a failing one", async () => {
    let running = 0;
    let overlapped = false;
    const { triggers, evaluate, pushed } = setup();
    evaluate.mockImplementation(async () => {
      running += 1;
      if (running > 1) overlapped = true;
      await flush();
      running -= 1;
      return [];
    });
    evaluate.mockImplementationOnce(async () => {
      throw new Error("IndexedDB closed");
    });
    await Promise.all([triggers.appStarted(), triggers.syncPulled(), triggers.syncPulled()]);
    expect(evaluate).toHaveBeenCalledTimes(3);
    expect(overlapped).toBe(false);
    expect(pushed).toEqual([]);
  });

  it("drops a pending evaluation once disposed", async () => {
    const { triggers, evaluate, advance, pendingTimers } = setup();
    triggers.localWrite();
    triggers.dispose();
    expect(pendingTimers()).toBe(0);
    advance(ACHIEVEMENT_EVALUATION_DEBOUNCE_MS);
    await triggers.settled();
    expect(evaluate).not.toHaveBeenCalled();
  });
});

describe("markShownAchievementCelebrations", () => {
  it("marks a réalisation celebrated as soon as its toast shows, once", async () => {
    const { clock, advance } = createFakeClock();
    const queue = createCelebrationQueue({
      seen: createMemorySeenStore().store,
      clock,
      settleMs: 0,
    });
    const marked: string[] = [];
    const stop = markShownAchievementCelebrations(queue, async (id) => {
      marked.push(id);
    });

    queue.push({
      key: "book_read:b1",
      kind: "book_read",
      title: "L'Anomalie",
      target: { kind: "item", id: "b1" },
      line: null,
    });
    const first = earned();
    const second = earned({ title: "Premier souvenir noté" });
    queue.push(achievementCelebration(first));
    queue.push(achievementCelebration(second));
    expect(marked).toEqual([]);

    advance(4_000 + 300);
    expect(marked).toEqual([first.id]);
    queue.pause();
    queue.resume();
    queue.dismiss();
    advance(300);
    expect(marked).toEqual([first.id, second.id]);

    stop();
    queue.push(achievementCelebration(earned()));
    expect(marked).toHaveLength(2);
  });

  it("ignores a failing write", async () => {
    const { clock } = createFakeClock();
    const queue = createCelebrationQueue({
      seen: createMemorySeenStore().store,
      clock,
      settleMs: 0,
    });
    const markCelebrated = vi.fn(async () => {
      throw new Error("offline storage full");
    });
    markShownAchievementCelebrations(queue, markCelebrated);
    queue.push(achievementCelebration(earned()));
    await flush();
    expect(markCelebrated).toHaveBeenCalledTimes(1);
  });
});
