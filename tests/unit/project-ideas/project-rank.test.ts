import { describe, expect, it } from "vitest";

import {
  PROJECT_RANK_MAX_LENGTH,
  compareProjectIdeas,
  isProjectRank,
  rankBetween,
  rankForSlot,
} from "@/domain/ideas/project-rank";
import { PROJECT_RANK_PATTERN } from "@/domain/item";

/**
 * 024 T2412 (plan § Order keys): base-62 fractional keys. `rankBetween` stays strictly between
 * its bounds; random insertions keep a strict order; keys stay short; ties break by id.
 */

/** mulberry32: a small seeded generator, so every run draws the same cases. */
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

const sorted = (keys: readonly string[]) => [...keys].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

function expectStrictlyIncreasing(keys: readonly string[]): void {
  for (let index = 1; index < keys.length; index += 1) {
    expect(keys[index - 1]! < keys[index]!, `${keys[index - 1]} < ${keys[index]}`).toBe(true);
  }
}

describe("rankBetween", () => {
  it("starts a list with one short key", () => {
    const first = rankBetween();
    expect(isProjectRank(first)).toBe(true);
    expect(first.length).toBeLessThanOrEqual(2);
  });

  it("appends after and prepends before a key", () => {
    const first = rankBetween();
    const after = rankBetween(first);
    const before = rankBetween(undefined, first);
    expectStrictlyIncreasing([before, first, after]);
  });

  it("stays strictly between its bounds, on random pairs of generated keys", () => {
    const random = mulberry32(2412);
    const keys = [rankBetween()];
    for (let step = 0; step < 2_000; step += 1) {
      const ordered = sorted(keys);
      const slot = Math.floor(random() * (ordered.length + 1));
      const before = ordered[slot - 1];
      const after = ordered[slot];
      const key = rankBetween(before, after);
      if (before !== undefined) expect(before < key).toBe(true);
      if (after !== undefined) expect(key < after).toBe(true);
      expect(key).toMatch(PROJECT_RANK_PATTERN);
      keys.push(key);
    }
  });

  it("keeps a strict order over 10 000 random insertions", () => {
    const random = mulberry32(24);
    const list: string[] = [];
    for (let step = 0; step < 10_000; step += 1) {
      const slot = Math.floor(random() * (list.length + 1));
      list.splice(slot, 0, rankBetween(list[slot - 1], list[slot]));
    }
    expectStrictlyIncreasing(list);
    expect(new Set(list).size).toBe(list.length);
    expect(Math.max(...list.map((key) => key.length))).toBeLessThanOrEqual(12);
  });

  it("grows slowly at the ends: 5 000 appends, then 5 000 « Mettre en haut »", () => {
    const list = [rankBetween()];
    for (let step = 0; step < 5_000; step += 1) list.push(rankBetween(list.at(-1)));
    for (let step = 0; step < 5_000; step += 1) list.unshift(rankBetween(undefined, list[0]));
    expectStrictlyIncreasing(list);
    expect(Math.max(...list.map((key) => key.length))).toBeLessThanOrEqual(4);
  });

  it("grows by at most one character per insertion at the same spot", () => {
    let low = rankBetween();
    const high = rankBetween(low);
    let previous = Math.max(low.length, high.length);
    // The documented bound: 300 insertions at one spot (a drag to the same place each time)
    // stay within the 64 characters the schema accepts.
    for (let step = 0; step < 300; step += 1) {
      const key = rankBetween(low, high);
      expect(key.length).toBeLessThanOrEqual(previous + 1);
      previous = Math.max(previous, key.length);
      low = key;
    }
    expect(previous).toBeLessThanOrEqual(PROJECT_RANK_MAX_LENGTH);
  });

  it("refuses bounds out of order", () => {
    const first = rankBetween();
    const second = rankBetween(first);
    expect(() => rankBetween(second, first)).toThrow();
    expect(() => rankBetween(first, first)).toThrow();
  });
});

describe("rankForSlot (a move among ordered open ideas)", () => {
  it("places at the top, between two ideas and at the end", () => {
    const ranks = [rankBetween()];
    ranks.push(rankBetween(ranks[0]));
    expect(rankForSlot(ranks, 0) < ranks[0]!).toBe(true);
    const middle = rankForSlot(ranks, 1);
    expectStrictlyIncreasing([ranks[0]!, middle, ranks[1]!]);
    expect(rankForSlot(ranks, 2) > ranks[1]!).toBe(true);
    expect(isProjectRank(rankForSlot([], 0))).toBe(true);
  });

  it("goes before a tie group when it keeps the following idea, after it when it keeps the previous one", () => {
    const low = rankBetween();
    const tie = rankBetween(low);
    const high = rankBetween(tie);
    const ranks = [low, tie, tie, high];
    const up = rankForSlot(ranks, 2, "keepAfter");
    expectStrictlyIncreasing([low, up, tie]);
    const down = rankForSlot(ranks, 2, "keepBefore");
    expectStrictlyIncreasing([tie, down, high]);
  });

  it("ignores ideas without a rank as bounds", () => {
    const low = rankBetween();
    const key = rankForSlot([low, null], 1);
    expect(key > low).toBe(true);
  });
});

describe("compareProjectIdeas", () => {
  const idea = (id: string, projectRank: string | null) => ({ id, projectRank });

  it("orders by rank, then by id when two devices wrote the same key", () => {
    const list = [
      idea("c", "a1"),
      idea("b", "a1"),
      idea("a", "a2"),
      idea("d", "a0"),
    ].sort(compareProjectIdeas);
    expect(list.map((row) => row.id)).toEqual(["d", "b", "c", "a"]);
  });

  it("puts ideas without a rank last, by id", () => {
    const list = [idea("b", null), idea("z", "a0"), idea("a", null)].sort(compareProjectIdeas);
    expect(list.map((row) => row.id)).toEqual(["z", "a", "b"]);
  });

  it("gives every device the same order whatever the input order", () => {
    const random = mulberry32(7);
    const rows = Array.from({ length: 50 }, (_, index) =>
      idea(`id-${String(index).padStart(2, "0")}`, random() < 0.2 ? null : `a${index % 7}`),
    );
    const once = [...rows].sort(compareProjectIdeas);
    const shuffled = [...rows].sort(() => random() - 0.5).sort(compareProjectIdeas);
    expect(shuffled).toEqual(once);
  });
});
