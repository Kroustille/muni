import { describe, expect, it, vi } from "vitest";

import { createSerialWriter } from "@/application/fitness/serial-writer";

/** T1922: per-key serialized writes (research R11). */

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("serial writer", () => {
  it("runs the writes of one key in order, each after the previous one resolved", async () => {
    const writer = createSerialWriter({ onError: vi.fn() });
    const log: string[] = [];
    const slow = deferred();
    const first = writer.enqueue("workout-1", async () => {
      log.push("start A");
      await slow.promise;
      log.push("end A");
    });
    const second = writer.enqueue("workout-1", async () => {
      log.push("B");
    });
    await tick();
    expect(log).toEqual(["start A"]);
    slow.resolve();
    await Promise.all([first, second]);
    expect(log).toEqual(["start A", "end A", "B"]);
  });

  it("lets two keys write side by side", async () => {
    const writer = createSerialWriter({ onError: vi.fn() });
    const slow = deferred();
    const log: string[] = [];
    void writer.enqueue("workout-1", async () => {
      await slow.promise;
      log.push("one");
    });
    await writer.enqueue("workout-2", async () => {
      log.push("two");
    });
    expect(log).toEqual(["two"]);
    slow.resolve();
    await writer.flush();
    expect(log).toEqual(["two", "one"]);
  });

  it("says whether a write is still the latest, so a late result never replaces newer typing", async () => {
    const writer = createSerialWriter({ onError: vi.fn() });
    const slow = deferred();
    const first = writer.enqueue("workout-1", async () => {
      await slow.promise;
      return "state after A";
    });
    const second = writer.enqueue("workout-1", async () => "state after B");
    slow.resolve();
    expect(await first).toEqual({ status: "written", value: "state after A", latest: false });
    expect(await second).toEqual({ status: "written", value: "state after B", latest: true });
  });

  it("coalesces waiting writes of the same field: only the newest one runs", async () => {
    const writer = createSerialWriter({ onError: vi.fn() });
    const slow = deferred();
    const ran: string[] = [];
    const running = writer.enqueue("workout-1", async () => {
      await slow.promise;
      ran.push("reps 1");
    });
    const typed8 = writer.enqueue("workout-1", async () => ran.push("charge 8"), {
      field: "set-1:charge",
    });
    const otherField = writer.enqueue("workout-1", async () => ran.push("reps 2"), {
      field: "set-2:reps",
    });
    const typed80 = writer.enqueue("workout-1", async () => ran.push("charge 80"), {
      field: "set-1:charge",
    });
    slow.resolve();
    await Promise.all([running, typed8, otherField, typed80]);

    expect(ran).toEqual(["reps 1", "reps 2", "charge 80"]);
    expect(await typed8).toEqual({ status: "replaced" });
  });

  it("never replaces a write that already started", async () => {
    const writer = createSerialWriter({ onError: vi.fn() });
    const slow = deferred();
    const ran: string[] = [];
    const started = writer.enqueue(
      "workout-1",
      async () => {
        await slow.promise;
        ran.push("charge 8");
      },
      { field: "set-1:charge" },
    );
    await tick();
    const next = writer.enqueue("workout-1", async () => ran.push("charge 80"), {
      field: "set-1:charge",
    });
    slow.resolve();
    await Promise.all([started, next]);
    expect(ran).toEqual(["charge 8", "charge 80"]);
  });

  it("hands an error to onError, resolves as failed and keeps writing", async () => {
    const onError = vi.fn();
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    try {
      const writer = createSerialWriter({ onError });
      const broken = new Error("quota");
      const failed = writer.enqueue("workout-1", async () => {
        throw broken;
      });
      const after = writer.enqueue("workout-1", async () => "ok");

      expect(await failed).toEqual({ status: "failed", error: broken });
      expect(await after).toEqual({ status: "written", value: "ok", latest: true });
      expect(onError).toHaveBeenCalledWith(broken, "workout-1");
      await tick();
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });

  it("flushes one key or every key", async () => {
    const writer = createSerialWriter({ onError: vi.fn() });
    const slow = deferred();
    let done = false;
    void writer.enqueue("workout-1", async () => {
      await slow.promise;
      done = true;
    });
    const flushed = writer.flush("workout-1");
    expect(writer.pending("workout-1")).toBe(1);
    slow.resolve();
    await flushed;
    expect(done).toBe(true);
    expect(writer.pending("workout-1")).toBe(0);
    await writer.flush();
  });
});
