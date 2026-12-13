import { describe, expect, it, vi } from "vitest";

import type { Celebration } from "@/application/celebrations/celebration";
import {
  CELEBRATION_GAP_MS,
  CELEBRATION_SETTLE_MS,
  CELEBRATION_VISIBLE_MS,
  createCelebrationQueue,
} from "@/application/celebrations/celebration-queue";

import { createFakeClock, createMemorySeenStore } from "./fake-clock";

function celebration(id: string, title = id): Celebration {
  return {
    key: `book_read:${id}`,
    kind: "book_read",
    title,
    target: { kind: "item", id },
    line: null,
  };
}

function setup() {
  const time = createFakeClock(1_000);
  const seen = createMemorySeenStore();
  const queue = createCelebrationQueue({ seen: seen.store, clock: time.clock });
  return { ...time, seen, queue };
}

describe("celebration queue", () => {
  it("shows a celebration after a short beat and ends it after 4 s", () => {
    const { queue, advance } = setup();
    const listener = vi.fn();
    queue.subscribe(listener);

    expect(queue.push(celebration("a", "L'Anomalie"))).toBe(true);
    expect(queue.current()).toBeNull();
    advance(CELEBRATION_SETTLE_MS - 1);
    expect(queue.current()).toBeNull();
    expect(listener).not.toHaveBeenCalled();
    advance(1);
    expect(queue.current()?.title).toBe("L'Anomalie");
    expect(listener).toHaveBeenCalledTimes(1);

    advance(CELEBRATION_VISIBLE_MS - 1);
    expect(queue.current()?.title).toBe("L'Anomalie");
    advance(1);
    expect(queue.current()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("returns the same snapshot until something changes", () => {
    const { queue, advance } = setup();
    queue.push(celebration("a"));
    advance(CELEBRATION_SETTLE_MS);
    expect(queue.current()).not.toBeNull();
    expect(queue.current()).toBe(queue.current());
  });

  it("shows several celebrations one at a time, with a short breath between them", () => {
    const { queue, advance } = setup();
    queue.push(celebration("a"));
    queue.push(celebration("b"));
    queue.push(celebration("c"));
    advance(CELEBRATION_SETTLE_MS);
    expect(queue.current()?.key).toBe("book_read:a");

    advance(CELEBRATION_VISIBLE_MS);
    expect(queue.current()).toBeNull();
    advance(CELEBRATION_GAP_MS);
    expect(queue.current()?.key).toBe("book_read:b");
    advance(CELEBRATION_VISIBLE_MS + CELEBRATION_GAP_MS);
    expect(queue.current()?.key).toBe("book_read:c");
    advance(CELEBRATION_VISIBLE_MS);
    expect(queue.current()).toBeNull();
  });

  it("dedupes per session: the same key never shows twice, even after it ended", () => {
    const { queue, advance, seen } = setup();
    expect(queue.push(celebration("a"))).toBe(true);
    expect(queue.push(celebration("a"))).toBe(false);
    advance(CELEBRATION_SETTLE_MS + CELEBRATION_VISIBLE_MS);
    expect(queue.push(celebration("a"))).toBe(false);
    expect(queue.current()).toBeNull();
    expect(seen.keys.has("book_read:a")).toBe(true);
  });

  it("does not replay what an earlier page of the session already showed (reload)", () => {
    const time = createFakeClock();
    const seen = createMemorySeenStore();
    const first = createCelebrationQueue({ seen: seen.store, clock: time.clock });
    first.push(celebration("a"));

    const afterReload = createCelebrationQueue({ seen: seen.store, clock: time.clock });
    expect(afterReload.push(celebration("a"))).toBe(false);
    expect(afterReload.current()).toBeNull();
  });

  it("dismiss ends the visible one and moves on to the next", () => {
    const { queue, advance } = setup();
    queue.push(celebration("a"));
    queue.push(celebration("b"));
    advance(CELEBRATION_SETTLE_MS);
    queue.dismiss();
    expect(queue.current()).toBeNull();
    advance(CELEBRATION_GAP_MS);
    expect(queue.current()?.key).toBe("book_read:b");
  });

  it("retract drops a queued celebration and forgets it, so a later finish celebrates", () => {
    const { queue, advance, seen } = setup();
    queue.push(celebration("a"));
    queue.push(celebration("b"));
    queue.retract("book_read:b");
    expect(seen.keys.has("book_read:b")).toBe(false);

    advance(CELEBRATION_SETTLE_MS + CELEBRATION_VISIBLE_MS + CELEBRATION_GAP_MS);
    expect(queue.current()).toBeNull();
    expect(queue.push(celebration("b"))).toBe(true);
  });

  it("retract ends a visible celebration but keeps it seen", () => {
    const { queue, seen, advance } = setup();
    queue.push(celebration("a"));
    advance(CELEBRATION_SETTLE_MS);
    expect(queue.current()?.key).toBe("book_read:a");
    queue.retract("book_read:a");
    expect(queue.current()).toBeNull();
    expect(seen.keys.has("book_read:a")).toBe(true);
    queue.retract("book_read:unknown");
    expect(queue.current()).toBeNull();
  });

  it("waits while blocked (undo toast, open sheet) and shows once released", () => {
    const { queue, advance } = setup();
    queue.setBlocked(true);
    queue.push(celebration("a"));
    expect(queue.current()).toBeNull();
    advance(10_000);
    expect(queue.current()).toBeNull();

    queue.setBlocked(false);
    expect(queue.current()?.key).toBe("book_read:a");
    advance(CELEBRATION_VISIBLE_MS);
    expect(queue.current()).toBeNull();
  });

  it("a celebration undone while it waits never shows", () => {
    const { queue } = setup();
    queue.setBlocked(true);
    queue.push(celebration("a"));
    queue.retract("book_read:a");
    queue.setBlocked(false);
    expect(queue.current()).toBeNull();
  });

  it("steps aside when blocked right after it appeared, and comes back whole", () => {
    const { queue, advance } = setup();
    queue.push(celebration("a"));
    advance(CELEBRATION_SETTLE_MS + 200);
    expect(queue.current()?.key).toBe("book_read:a");
    queue.setBlocked(true);
    expect(queue.current()).toBeNull();
    queue.setBlocked(true);

    queue.setBlocked(false);
    expect(queue.current()?.key).toBe("book_read:a");
    advance(CELEBRATION_VISIBLE_MS - 1);
    expect(queue.current()?.key).toBe("book_read:a");
    advance(1);
    expect(queue.current()).toBeNull();
  });

  it("ends a celebration already read for a while when blocked", () => {
    const { queue, advance } = setup();
    queue.push(celebration("a"));
    queue.push(celebration("b"));
    advance(2_000);
    queue.setBlocked(true);
    expect(queue.current()).toBeNull();
    advance(10_000);
    expect(queue.current()).toBeNull();
    queue.setBlocked(false);
    expect(queue.current()?.key).toBe("book_read:b");
  });

  it("pauses its 4 s while hovered or focused, then runs the rest", () => {
    const { queue, advance } = setup();
    queue.push(celebration("a"));
    advance(CELEBRATION_SETTLE_MS + 1_000);
    queue.pause();
    queue.pause();
    advance(20_000);
    expect(queue.current()?.key).toBe("book_read:a");
    queue.resume();
    advance(CELEBRATION_VISIBLE_MS - 1_000 - 1);
    expect(queue.current()?.key).toBe("book_read:a");
    advance(1);
    expect(queue.current()).toBeNull();
    queue.resume();
    queue.pause();
    expect(queue.current()).toBeNull();
  });

  it("does not stay paused once the paused celebration is gone", () => {
    const { queue, advance } = setup();
    queue.push(celebration("a"));
    queue.push(celebration("b"));
    advance(CELEBRATION_SETTLE_MS);
    queue.pause();
    queue.dismiss();
    advance(CELEBRATION_GAP_MS);
    expect(queue.current()?.key).toBe("book_read:b");
    advance(CELEBRATION_VISIBLE_MS);
    expect(queue.current()).toBeNull();
  });

  it("waits for the undo toast its own change brings, without ever showing first", () => {
    const { queue, advance } = setup();
    const seenOnScreen: string[] = [];
    queue.subscribe(() => {
      const shown = queue.current();
      if (shown !== null) seenOnScreen.push(shown.key);
    });

    // « Réalisée » then its « Annuler » toast a moment later (same gesture).
    queue.push(celebration("a"));
    advance(40);
    queue.setBlocked(true);
    advance(5_000);
    expect(queue.current()).toBeNull();
    expect(seenOnScreen).toEqual([]);

    queue.setBlocked(false);
    expect(queue.current()?.key).toBe("book_read:a");
    advance(CELEBRATION_VISIBLE_MS);
    expect(queue.current()).toBeNull();
    expect(seenOnScreen).toEqual(["book_read:a"]);
  });

  it("released within the beat, it still waits the beat out, then shows once", () => {
    const { queue, advance } = setup();
    queue.push(celebration("a"));
    queue.setBlocked(true);
    queue.setBlocked(false);
    expect(queue.current()).toBeNull();
    advance(CELEBRATION_SETTLE_MS);
    expect(queue.current()?.key).toBe("book_read:a");
  });

  it("undone within the beat, it never shows", () => {
    const { queue, advance, seen } = setup();
    queue.push(celebration("a"));
    queue.retract("book_read:a");
    advance(CELEBRATION_SETTLE_MS + CELEBRATION_VISIBLE_MS);
    expect(queue.current()).toBeNull();
    expect(seen.keys.has("book_read:a")).toBe(false);
  });

  it("stops notifying an unsubscribed listener", () => {
    const { queue } = setup();
    const listener = vi.fn();
    const unsubscribe = queue.subscribe(listener);
    unsubscribe();
    queue.push(celebration("a"));
    expect(listener).not.toHaveBeenCalled();
  });
});
