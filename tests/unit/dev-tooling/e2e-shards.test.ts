import { describe, expect, it } from "vitest";

import {
  type E2eDurations,
  listSpecs,
  loadDurations,
  planShards,
  readDurations,
} from "../../../scripts/e2e-shards.mjs";

/** `scripts/e2e-shards.mjs`: which spec files each e2e shard of CI runs. */

const load = (shard: string[], durations: E2eDurations) =>
  shard.reduce((sum, spec) => sum + (durations[spec] ?? 0), 0);

describe("planShards", () => {
  const durations = {
    "tests/e2e/a.spec.ts": 90,
    "tests/e2e/b.spec.ts": 50,
    "tests/e2e/c.spec.ts": 40,
    "tests/e2e/d.spec.ts": 30,
    "tests/e2e/e.spec.ts": 30,
  };

  it("spreads the measured time, whole files only", () => {
    const shards = planShards(Object.keys(durations), durations, 3);
    expect(shards.map((shard) => load(shard, durations))).toEqual([90, 80, 70]);
  });

  it("gives an unmeasured spec the average weight, so it never lands for free", () => {
    const shards = planShards([...Object.keys(durations), "tests/e2e/new.spec.ts"], durations, 2);
    // Average 48 s: placed right after the 90 s and 50 s files, not last.
    expect(shards).toEqual([
      ["tests/e2e/a.spec.ts", "tests/e2e/c.spec.ts"],
      [
        "tests/e2e/b.spec.ts",
        "tests/e2e/d.spec.ts",
        "tests/e2e/e.spec.ts",
        "tests/e2e/new.spec.ts",
      ],
    ]);
  });

  it("answers the same plan whatever the order of the files (each job computes its own)", () => {
    const files = Object.keys(durations);
    expect(planShards([...files].reverse(), durations, 3)).toEqual(planShards(files, durations, 3));
  });

  it("runs every spec of the repo in exactly one shard, and leaves none empty", () => {
    const specs = listSpecs();
    expect(specs.length).toBeGreaterThan(100);
    const shards = planShards(specs, loadDurations(), 8);
    expect(shards).toHaveLength(8);
    expect(shards.flat().sort()).toEqual([...specs].sort());
    for (const shard of shards) expect(shard.length).toBeGreaterThan(0);
  });
});

describe("readDurations", () => {
  const line = (mark: string, rest: string) =>
    `E2E (shard 1/8)\tEnd-to-end tests (shard)\t2026-12-22T19:55:03.5132817Z   \u001b[32m${mark}\u001b[39m  12 [chromium] › tests/e2e/${rest}`;

  it("adds up the tests of each file, in whole seconds", () => {
    const log = [
      line("✓", "a.spec.ts:43:5 › one (1.6s)"),
      line("✓", "a.spec.ts:60:5 › two (900ms)"),
      line("✓", "b.spec.ts:10:5 › slow (1.5m)"),
      line("-", "b.spec.ts:20:5 › skipped"),
      "E2E (shard 1/8)\tEnd-to-end tests (shard)\t2026-12-22T19:55:03Z Running 4 tests",
    ].join("\n");
    expect(readDurations(log)).toEqual({ "tests/e2e/a.spec.ts": 3, "tests/e2e/b.spec.ts": 90 });
  });

  it("counts a retried test once, by its passing run", () => {
    const log = [
      line("✘", "a.spec.ts:43:5 › one (27.0s)"),
      line("✓", "a.spec.ts:43:5 › one (retry #1) (4.0s)"),
    ].join("\n");
    expect(readDurations(log)).toEqual({ "tests/e2e/a.spec.ts": 4 });
  });
});
