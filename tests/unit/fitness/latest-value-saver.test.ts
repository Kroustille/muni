import { describe, expect, it } from "vitest";

import { createLatestValueSaver } from "@/application/fitness/latest-value-saver";

function deferred() {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((ok, ko) => {
    resolve = ok;
    reject = ko;
  });
  return { promise, resolve, reject };
}

describe("createLatestValueSaver", () => {
  it("saves one value at a time, then only the latest of those queued meanwhile", async () => {
    const saved: number[] = [];
    const first = deferred();
    const saver = createLatestValueSaver<number>({
      save: async (value) => {
        if (value === 1) await first.promise;
        saved.push(value);
      },
      onError: () => undefined,
    });

    const done = [saver.save(1)];
    await new Promise((resolve) => setTimeout(resolve, 0)); // the first write is on its way
    done.push(saver.save(2), saver.save(3));
    expect(saved).toEqual([]);
    first.resolve();
    await Promise.all(done);

    expect(saved).toEqual([1, 3]);
  });

  it("reports a failed save, keeps the value for « Réessayer », and goes on with the next", async () => {
    const errors: unknown[] = [];
    const saved: string[] = [];
    let failNext = true;
    const saver = createLatestValueSaver<string>({
      save: async (value) => {
        if (failNext) {
          failNext = false;
          throw new Error("quota");
        }
        saved.push(value);
      },
      onError: (error) => errors.push(error),
      onSaved: () => saved.push("ok"),
    });

    await saver.save("a");
    expect(errors).toHaveLength(1);
    expect(saved).toEqual([]);

    await saver.retry();
    expect(saved).toEqual(["a", "ok"]);

    await saver.save("b");
    expect(saved).toEqual(["a", "ok", "b", "ok"]);
    expect(errors).toHaveLength(1);
  });

  it("does nothing on retry before any save", async () => {
    let calls = 0;
    const saver = createLatestValueSaver<number>({
      save: async () => {
        calls += 1;
      },
      onError: () => undefined,
    });
    await saver.retry();
    expect(calls).toBe(0);
  });
});
