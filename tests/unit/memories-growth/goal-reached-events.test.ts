import { describe, expect, it } from "vitest";

import type { GoalSummary } from "@/application/memories-growth/goal-use-cases";
import { createGoalReachedEvents } from "@/application/memories-growth/goal-reached-events";
import type { GoalReached, GoalUndone } from "@/application/ports/celebrations";
import type { Goal } from "@/domain/goal";
import { buildGoal } from "./fixtures";

/** Deterministic timers: `flush()` runs what is due and waits for the evaluation chain. */
function manualTimers() {
  let next = 1;
  const due = new Map<number, () => void>();
  return {
    setTimeout: (callback: () => void) => {
      const handle = next++;
      due.set(handle, callback);
      return handle;
    },
    clearTimeout: (handle: unknown) => {
      due.delete(handle as number);
    },
    pending: () => due.size,
    run() {
      const callbacks = [...due.values()];
      due.clear();
      for (const callback of callbacks) callback();
    },
  };
}

function summary(goal: Goal, count: number): GoalSummary {
  const target = goal.targetCount ?? 1;
  return {
    source: "goal",
    goal,
    progress: {
      count,
      target,
      isComplete: count >= target,
      completedOn: count >= target ? "2026-11-20" : null,
      countedEvents: [],
    },
    phase: "current",
    periodKey: goal.startDate.slice(0, 7),
    reflectionDue: false,
  };
}

function setup(initial: GoalSummary[]) {
  let state = initial;
  const listeners = new Set<() => void>();
  const timers = manualTimers();
  const events = createGoalReachedEvents({
    listActiveProgress: async () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    timers,
  });
  const received: GoalReached[] = [];
  const undone: GoalUndone[] = [];
  return {
    events,
    received,
    undone,
    listeners,
    timers,
    listen() {
      const stops = [
        events.onGoalUndone((event) => undone.push(event)),
        events.onGoalReached((event) => received.push(event)),
      ];
      return () => stops.forEach((stop) => stop());
    },
    /** « Annuler »: the write and its notification happen inside. */
    undo(next: GoalSummary[]) {
      return events.asUndo(async () => {
        state = next;
        for (const listener of listeners) listener();
        events.localWriteHappened();
      });
    },
    set(next: GoalSummary[]) {
      state = next;
    },
    /** A store notification (local write or sync pull alike). */
    change() {
      for (const listener of listeners) listener();
    },
    async flush() {
      await events.settle();
      timers.run();
      await events.settle();
    },
  };
}

const goal = buildGoal();

describe("goal-reached events (GoalProgressEvents)", () => {
  it("emits a local event when a local write makes a goal reach its target", async () => {
    const t = setup([summary(goal, 2)]);
    t.listen();
    await t.flush();
    t.set([summary(goal, 3)]);
    t.change();
    t.events.localWriteHappened();
    await t.flush();
    expect(t.received).toEqual([
      { goalId: goal.id, periodKey: "2026-11", title: goal.title, origin: "local" },
    ]);
  });

  it("marks a change that no local write explains as sync", async () => {
    const t = setup([summary(goal, 2)]);
    t.listen();
    await t.flush();
    t.set([summary(goal, 3)]);
    t.change();
    await t.flush();
    expect(t.received.map((event) => event.origin)).toEqual(["sync"]);
  });

  it("is silent for goals already reached at start, new goals and edited targets", async () => {
    const other = buildGoal({ id: "b0000000-0000-4000-8000-000000000002", targetCount: 5 });
    const created = buildGoal({ id: "b0000000-0000-4000-8000-000000000003", targetCount: 1 });
    const t = setup([summary(goal, 3), summary(other, 1)]);
    t.listen();
    await t.flush();
    // A goal created already reached.
    t.set([summary(goal, 3), summary(other, 1), summary(created, 1)]);
    t.events.localWriteHappened();
    await t.flush();
    // A target lowered to what is already counted.
    t.set([summary(goal, 3), summary({ ...other, targetCount: 1 }, 1), summary(created, 1)]);
    t.events.localWriteHappened();
    await t.flush();
    expect(t.received).toEqual([]);
  });

  it("never celebrates the same goal period twice", async () => {
    const t = setup([summary(goal, 2)]);
    t.listen();
    await t.flush();
    for (const count of [3, 2, 3]) {
      t.set([summary(goal, count)]);
      t.events.localWriteHappened();
      await t.flush();
    }
    expect(t.received).toHaveLength(1);
  });

  it("celebrates again in a new period", async () => {
    const t = setup([summary(goal, 2)]);
    t.listen();
    await t.flush();
    t.set([summary(goal, 3)]);
    t.events.localWriteHappened();
    await t.flush();
    const december = { ...goal, startDate: "2026-12-01", endDate: "2026-12-31" };
    t.set([summary(december, 0)]);
    t.events.localWriteHappened();
    await t.flush();
    t.set([summary(december, 3)]);
    t.events.localWriteHappened();
    await t.flush();
    expect(t.received.map((event) => event.periodKey)).toEqual(["2026-11", "2026-12"]);
  });

  it("coalesces bursts of changes into one evaluation", async () => {
    let reads = 0;
    const timers = manualTimers();
    const events = createGoalReachedEvents({
      listActiveProgress: async () => {
        reads += 1;
        return [];
      },
      subscribe: () => () => undefined,
      timers,
    });
    events.onGoalReached(() => undefined);
    await events.settle();
    events.localWriteHappened();
    events.localWriteHappened();
    events.localWriteHappened();
    expect(timers.pending()).toBe(1);
    timers.run();
    await events.settle();
    expect(reads).toBe(2);
  });

  it("only watches while someone listens", async () => {
    const t = setup([summary(goal, 2)]);
    t.events.localWriteHappened();
    expect(t.timers.pending()).toBe(0);
    const stop = t.listen();
    expect(t.listeners.size).toBe(1);
    stop();
    expect(t.listeners.size).toBe(0);
  });

  it("keeps watching after a failed read", async () => {
    let fail = true;
    const timers = manualTimers();
    const received: GoalReached[] = [];
    let state = [summary(goal, 2)];
    const events = createGoalReachedEvents({
      listActiveProgress: async () => {
        if (fail) throw new Error("idb closed");
        return state;
      },
      subscribe: () => () => undefined,
      timers,
    });
    events.onGoalReached((event) => received.push(event));
    await events.settle();
    fail = false;
    events.localWriteHappened();
    timers.run();
    await events.settle();
    state = [summary(goal, 3)];
    events.localWriteHappened();
    timers.run();
    await events.settle();
    expect(received).toHaveLength(1);
  });
});

describe("« Annuler » and goals (028 FR-018)", () => {
  it("takes back a goal it leaves below its target, before it returns", async () => {
    const t = setup([summary(goal, 2)]);
    t.listen();
    await t.flush();
    t.set([summary(goal, 3)]);
    t.events.localWriteHappened();
    await t.flush();
    expect(t.received).toHaveLength(1);

    await t.undo([summary(goal, 2)]);
    expect(t.undone).toEqual([{ goalId: goal.id, periodKey: "2026-11" }]);
    expect(t.timers.pending()).toBe(0);
  });

  it("lets the goal be celebrated again later", async () => {
    const t = setup([summary(goal, 2)]);
    t.listen();
    await t.flush();
    t.set([summary(goal, 3)]);
    t.events.localWriteHappened();
    await t.flush();
    await t.undo([summary(goal, 2)]);
    t.set([summary(goal, 3)]);
    t.events.localWriteHappened();
    await t.flush();
    expect(t.received.map((event) => event.origin)).toEqual(["local", "local"]);
  });

  it("celebrates nothing when it puts a goal back above its target", async () => {
    const t = setup([summary(goal, 3)]);
    t.listen();
    await t.flush();
    t.set([summary(goal, 2)]);
    t.events.localWriteHappened();
    await t.flush();
    await t.undo([summary(goal, 3)]);
    await t.flush();
    expect(t.received).toEqual([]);
    expect(t.undone).toEqual([]);
  });

  it("celebrates nothing either when the change and its undo are read together", async () => {
    const t = setup([summary(goal, 3)]);
    t.listen();
    await t.flush();
    t.set([summary(goal, 2)]);
    t.events.localWriteHappened();
    await t.undo([summary(goal, 3)]);
    await t.flush();
    expect(t.received).toEqual([]);
  });

  it("stays an undo however many times a long one is read", async () => {
    const t = setup([summary(goal, 2)]);
    t.listen();
    await t.flush();
    await t.events.asUndo(async () => {
      for (const count of [1, 3]) {
        t.set([summary(goal, count)]);
        t.events.localWriteHappened();
        await t.flush();
      }
    });
    expect(t.received).toEqual([]);
  });

  it("speaks for the user again once the undo is over", async () => {
    const t = setup([summary(goal, 1)]);
    t.listen();
    await t.flush();
    await t.undo([summary(goal, 2)]);
    t.set([summary(goal, 3)]);
    t.events.localWriteHappened();
    await t.flush();
    expect(t.received.map((event) => event.origin)).toEqual(["local"]);
  });

  it("gives back the undo's result or error, watched or not", async () => {
    const t = setup([]);
    expect(await t.events.asUndo(async () => 3)).toBe(3);
    t.listen();
    await expect(
      t.events.asUndo(async () => {
        throw new Error("storage full");
      }),
    ).rejects.toThrow("storage full");
  });

  it("a target lowered to what is counted, then undone: silent, and announced once reached", async () => {
    const t = setup([summary(goal, 2)]);
    t.listen();
    await t.flush();
    t.set([summary({ ...goal, targetCount: 2 }, 2)]);
    t.events.localWriteHappened();
    await t.flush();
    await t.undo([summary(goal, 2)]);
    expect(t.received).toEqual([]);
    t.set([summary(goal, 3)]);
    t.events.localWriteHappened();
    await t.flush();
    expect(t.received).toHaveLength(1);
  });

  it("a goal lowered by hand keeps its celebration", async () => {
    const t = setup([summary(goal, 2)]);
    t.listen();
    await t.flush();
    for (const count of [3, 2]) {
      t.set([summary(goal, count)]);
      t.events.localWriteHappened();
      await t.flush();
    }
    expect(t.undone).toEqual([]);
  });
});
