import { describe, expect, it, vi } from "vitest";

import { openPull, pullCursor, readPage } from "@/application/server/pull-cursor";
import { createServerClock } from "@/application/server/server-clock";

const at = (second: number, ms = 0) =>
  new Date(Date.UTC(2026, 0, 1, 0, 0, second, ms)).toISOString();
const row = (stamp: string) => ({ server_updated_at: stamp });
const LATER = at(59);

/** Pages of tables read to their end. */
const read = (...tables: string[][]) =>
  tables.map((stamps) => ({ rows: stamps.map(row), resumeAt: null }));
/** A page of a table that has more rows. */
const full = (...stamps: string[]) => ({ rows: stamps.map(row), resumeAt: stamps.at(-1)! });

describe("pullCursor", () => {
  it("uses the latest stamp when every table was read to its end", () => {
    expect(pullCursor(read([at(1)], [at(3)]), null, LATER)).toEqual({
      cursor: at(3),
      hasMore: false,
    });
  });

  it("does not pass where another table resumes", () => {
    expect(pullCursor([full(at(1), at(2)), ...read([at(9)])], null, LATER)).toEqual({
      cursor: at(2),
      hasMore: true,
    });
  });

  it("keeps the previous cursor when nothing changed", () => {
    expect(pullCursor(read([], []), at(0), LATER)).toEqual({ cursor: at(0), hasMore: false });
    expect(pullCursor(read([]), null, LATER)).toEqual({ cursor: "", hasMore: false });
  });

  it("stops at the horizon: a row may exist beyond it that this pull could not see", () => {
    expect(pullCursor(read([at(1)], [at(5)]), at(0), at(3))).toEqual({
      cursor: at(3),
      hasMore: false,
    });
  });

  it("stops at the horizon inside a full page too, and still moves on", () => {
    expect(pullCursor([full(at(2), at(5))], at(1), at(3))).toEqual({
      cursor: at(3),
      hasMore: true,
    });
  });

  it("never takes a device back, when the server's clock went back", () => {
    expect(pullCursor(read([at(9)]), at(8), at(3))).toEqual({ cursor: at(8), hasMore: false });
  });

  it("moves past a full page even then, or the device would ask for it for ever", () => {
    expect(pullCursor([full(at(9), at(10))], at(8), at(3))).toEqual({
      cursor: at(10),
      hasMore: true,
    });
  });
});

describe("readPage", () => {
  const table = (...stamps: string[]) =>
    vi.fn(async (limit: number) => stamps.map(row).slice(0, limit));

  it("says the table is read to its end, even when the page is exactly full", async () => {
    expect(await readPage(2, table(at(1), at(2)))).toEqual({
      rows: [row(at(1)), row(at(2))],
      resumeAt: null,
    });
  });

  it("resumes at its last row when the table has more", async () => {
    expect(await readPage(2, table(at(1), at(2), at(3)))).toEqual({
      rows: [row(at(1)), row(at(2))],
      resumeAt: at(2),
    });
  });

  it("resumes before two rows of the same server time that the page would part", async () => {
    // Still a full page: the items and quotes clients stop at a shorter one.
    expect(await readPage(3, table(at(1), at(2), at(3), at(3), at(4)))).toEqual({
      rows: [row(at(1)), row(at(2)), row(at(3))],
      resumeAt: at(2),
    });
  });

  it("reads on when more rows than a page share one server time", async () => {
    const same = Array.from({ length: 7 }, () => at(1));
    const read = table(...same, at(2), at(3));
    expect(await readPage(2, read)).toEqual({ rows: [...same, at(2)].map(row), resumeAt: at(2) });
    expect(read.mock.calls).toEqual([[3], [5], [9]]);
  });
});

describe("openPull", () => {
  it("reads the horizon before it waits: a push may start as soon as the wait ends", async () => {
    let nowMs = Date.parse(at(10));
    const clock = createServerClock(() => new Date(nowMs));
    const settled = vi.fn(async () => {
      nowMs = Date.parse(at(20));
    });
    expect(await openPull({ settled }, "user-1", clock)).toBe(at(9, 999));
    expect(settled).toHaveBeenCalledExactlyOnceWith("user-1");
  });
});

describe("createServerClock", () => {
  it("never gives the same stamp twice within a millisecond", () => {
    const clock = createServerClock(() => new Date(at(1)));
    expect([clock.nextStamp(), clock.nextStamp(), clock.nextStamp()]).toEqual([
      at(1),
      at(1, 1),
      at(1, 2),
    ]);
  });

  it("puts every later stamp after the horizon, even when the host's clock goes back", () => {
    let nowMs = Date.parse(at(10));
    const clock = createServerClock(() => new Date(nowMs));
    const horizon = clock.horizon();
    nowMs = Date.parse(at(5));
    expect(clock.nextStamp() > horizon).toBe(true);
  });

  it("waits until the horizon has reached a batch's last stamp before the push answers", async () => {
    let nowMs = Date.parse(at(1));
    const sleep = vi.fn(async (ms: number) => void (nowMs += ms));
    const clock = createServerClock(() => new Date(nowMs), sleep);
    await clock.catchUp();
    expect(sleep).not.toHaveBeenCalled();

    const stamps = Array.from({ length: 50 }, () => clock.nextStamp());
    await clock.catchUp();
    expect(sleep).toHaveBeenCalledExactlyOnceWith(50);
    await clock.catchUp();
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(clock.horizon() >= stamps.at(-1)!).toBe(true);
  });

  it("does not wait out a host's clock that went back", async () => {
    let nowMs = Date.parse(at(50));
    const sleep = vi.fn(async () => undefined);
    const clock = createServerClock(() => new Date(nowMs), sleep);
    clock.nextStamp();
    nowMs = Date.parse(at(10));
    await clock.catchUp();
    expect(sleep).not.toHaveBeenCalled();
  });

  it("keeps the horizon behind the current time while a large batch's stamps run ahead", () => {
    const clock = createServerClock(() => new Date(at(1)));
    for (let i = 0; i < 500; i++) clock.nextStamp();
    // Another process stamping right now would use the current time.
    expect(clock.horizon()).toBe(at(0, 999));
  });
});
