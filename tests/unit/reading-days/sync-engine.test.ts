import { describe, expect, it, vi } from "vitest";

import type { ReadingDaysRemoteStore } from "@/application/ports/reading-days-repositories";
import { RemoteStoreError, RequestTimeoutError } from "@/application/ports/remote-store";
import { recordDay, removeDay, setDayPage } from "@/application/reading-days/reading-day-changes";
import { createReadingDaysSyncEngine } from "@/application/reading-days/sync-engine";
import { formatHlc, parseHlc, tickHlc } from "@/domain/clock";
import { readingDayToWire, type ReadingDay, type ReadingDayWire } from "@/domain/reading-day";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { runningClock } from "../../helpers/running-clock";
import { inMemoryReadingDaysRemote } from "../../helpers/in-memory-reading-days-server";
import {
  BOOK_ID,
  DEVICE_ONE,
  DEVICE_TWO,
  buildReadingDay,
  memoryReadingDayStore,
  removedReadingDay,
  stampAt,
} from "./fixtures";

/** 026 T2616: the reading-days sync group (plan § Sync). */

const NOW = Date.parse("2026-12-16T21:00:00.000Z");
const DAY = "2026-12-16";
const FIRST_OPEN = "2026-12-16T08:00:00.000Z";

type Remote = ReturnType<typeof inMemoryReadingDaysRemote>;

function device(
  options: {
    remote?: ReadingDaysRemoteStore;
    deviceId?: string;
    now?: () => number;
    rows?: ReadingDay[];
    pullLimit?: number;
  } = {},
) {
  const { deviceId = DEVICE_ONE, now = () => NOW, pullLimit = 500 } = options;
  const remote = options.remote ?? inMemoryReadingDaysRemote({ now: runningClock(new Date(NOW)) });
  const days = memoryReadingDayStore(options.rows);
  for (const row of options.rows ?? []) days.queued.add(row.id);
  const { meta } = new InMemoryItemRepository();
  const sleep = vi.fn(async () => undefined);
  const engine = createReadingDaysSyncEngine({
    meta,
    remote,
    days,
    idGenerator: { newId: () => deviceId },
    pullLimit,
    now,
    sleep,
  });
  /** A local gesture's stamp: the clock ticks, as in the use cases. */
  const stamp = async () => {
    const stored = await meta.get("hlcState");
    const next = formatHlc(tickHlc(stored ? parseHlc(stored) : null, deviceId, now()));
    await meta.set("hlcState", next);
    return next;
  };
  return { days, meta, engine, sleep, stamp };
}

const books = (count: number): Promise<ReadingDay[]> =>
  Promise.all(
    Array.from({ length: count }, (_, n) =>
      buildReadingDay({ bookId: `b0000000-0000-4000-8000-${String(n).padStart(12, "0")}` }),
    ),
  );

const serverRows = (remote: Remote): ReadingDayWire[] => [...remote.repository.days.values()];
const sizes = (remote: Remote) => remote.pushes.map((body) => body.days.length);

const serverRemote = () => inMemoryReadingDaysRemote({ now: runningClock(new Date(NOW)) });

describe("reading days sync: the push", () => {
  it("sends 450 queued rows in three requests, 200 at most each", async () => {
    const remote = serverRemote();
    const { days, engine } = device({ remote, rows: await books(450) });

    expect(await engine.run()).toEqual({ quarantined: [] });

    expect(sizes(remote)).toEqual([200, 200, 50]);
    expect(serverRows(remote)).toHaveLength(450);
    expect(await days.outbox()).toEqual([]);
  });

  it("sends nothing when nothing waits and the start date is known", async () => {
    const remote = serverRemote();
    const { engine, meta } = device({ remote });
    await engine.run();
    await meta.set("readingDaysFirstOpen", FIRST_OPEN);
    await meta.set("readingDaysStart", FIRST_OPEN);
    await engine.run();
    expect(remote.pushes).toEqual([]);
    expect(remote.pulls).toHaveLength(2);
  });

  it("sets aside the rows a 422 names, still queued, and sends the others", async () => {
    const remote = serverRemote();
    const rows = await books(250);
    // Two days the server refuses: one in each request.
    const [early, late] = await Promise.all([
      buildReadingDay({ bookId: rows[3]!.bookId, readOn: "2026-12-30" }),
      buildReadingDay({ bookId: rows[220]!.bookId, readOn: "2026-12-30" }),
    ]);
    rows[3] = early;
    rows[220] = late;
    const { days, engine } = device({ remote, rows });

    const result = await engine.run();

    expect(result.quarantined).toEqual([
      { id: early.id, message: "read_on is in the future" },
      { id: late.id, message: "read_on is in the future" },
    ]);
    expect(sizes(remote)).toEqual([200, 199, 50, 49]);
    expect(serverRows(remote)).toHaveLength(248);
    expect(await days.outbox()).toEqual([early.id, late.id]);

    // The next run tries them again: another build, or another day, may be able to send them.
    await engine.run();
    expect(remote.pushes).toHaveLength(5);
    expect(remote.pushes[4]?.days.map((row) => row.id)).toEqual([early.id, late.id]);
  });

  it("finds a refused row by its index when the answer gives no id", async () => {
    const [first, second] = await books(2);
    const push = vi
      .fn<ReadingDaysRemoteStore["push"]>()
      .mockRejectedValueOnce(new RemoteStoreError("validation", [{ index: 0, message: "no" }]))
      .mockImplementation(async (body) => ({ days: body.days, started_at: null }));
    const pull = vi.fn(async () => ({ days: [], cursor: "", hasMore: false, started_at: null }));
    const { days, engine } = device({ remote: { push, pull }, rows: [first!, second!] });

    expect(await engine.run()).toEqual({ quarantined: [{ id: first!.id, message: "no" }] });
    expect(await days.outbox()).toEqual([first!.id]);
  });

  it("goes on with the next request, then pulls, when a 422 names none of its rows", async () => {
    const push = vi
      .fn<ReadingDaysRemoteStore["push"]>()
      .mockRejectedValueOnce(new RemoteStoreError("validation", [{ message: "batch" }]))
      .mockImplementation(async (body) => ({ days: body.days, started_at: null }));
    const pull = vi.fn(async () => ({ days: [], cursor: "", hasMore: false, started_at: null }));
    const { days, engine } = device({ remote: { push, pull }, rows: await books(201) });

    expect(await engine.run()).toEqual({ quarantined: [] });

    expect(push).toHaveBeenCalledTimes(2);
    expect(await days.outbox()).toHaveLength(200);
    expect(pull).toHaveBeenCalledTimes(1);
  });

  it("keeps a day edited during its push queued, with the edit", async () => {
    const remote = serverRemote();
    const [row] = await books(1);
    const { days, engine, stamp } = device({ remote, rows: [row!] });
    const push = remote.push;
    remote.push = async (body) => {
      const answer = await push(body);
      if (remote.pushes.length === 1) {
        await days.write([
          await setDayPage({ bookId: row!.bookId, readOn: DAY, stamp: await stamp(), page: 212 }),
        ]);
      }
      return answer;
    };

    await engine.run();
    expect((await days.get(row!.id))?.page).toBe(212);
    expect(await days.outbox()).toEqual([row!.id]);

    await engine.run();
    expect(serverRows(remote)[0]?.page).toBe(212);
    expect(await days.outbox()).toEqual([]);
  });

  it("sends a removal the server lacks at an equal stamp, and keeps it queued until it holds it", async () => {
    const remote = serverRemote();
    const recorded = await buildReadingDay();
    await remote.push({ days: [readingDayToWire(recorded)] });
    // Removed under the very stamp of the record the server holds.
    const removed = await removedReadingDay({ fieldsUpdatedAt: recorded.fieldsUpdatedAt });
    const { days, engine } = device({ remote, rows: [removed] });
    const push = remote.push;
    remote.push = async () => {
      throw new RemoteStoreError("validation", [{ id: removed.id, message: "not now" }]);
    };

    await engine.run(); // the push is refused, then the pull brings the server's record
    expect((await days.get(removed.id))?.deletedAt).toBe(removed.deletedAt);
    expect(await days.outbox()).toEqual([removed.id]);

    remote.push = push;
    await engine.run();
    expect(serverRows(remote)[0]?.deleted_at).toBe(removed.deletedAt);
    expect(await days.outbox()).toEqual([]);
  });
});

describe("reading days sync: the account's first use", () => {
  it("sends this device's first opening until the server has answered, and stores the answer", async () => {
    const remote = serverRemote();
    remote.repository.starts.set("u1", "2026-12-14T08:00:00.000Z");
    const { engine, meta, days } = device({ remote, rows: await books(201) });
    await meta.set("readingDaysFirstOpen", FIRST_OPEN);
    const push = remote.push;
    remote.push = async () => {
      throw new RemoteStoreError("network");
    };
    await expect(engine.run()).rejects.toThrow();
    expect(await meta.get("readingDaysStart")).toBeUndefined();

    remote.push = push;
    await engine.run();
    // The first request brought the answer: the second no longer carries the date.
    expect(remote.pushes.map((body) => body.started_at)).toEqual([FIRST_OPEN, undefined]);
    expect(await meta.get("readingDaysStart")).toBe("2026-12-14T08:00:00.000Z");
    expect(await days.outbox()).toEqual([]);
  });

  it("sends it alone when no day waits", async () => {
    const remote = serverRemote();
    const { engine, meta } = device({ remote });
    await meta.set("readingDaysFirstOpen", FIRST_OPEN);
    await engine.run();
    expect(remote.pushes).toEqual([{ days: [], started_at: FIRST_OPEN }]);
    expect(await meta.get("readingDaysStart")).toBe(FIRST_OPEN);
  });

  it("still sends it when every waiting row is refused", async () => {
    const remote = serverRemote();
    const refused = await buildReadingDay({ readOn: "2026-12-30" });
    const { engine, meta } = device({ remote, rows: [refused] });
    await meta.set("readingDaysFirstOpen", FIRST_OPEN);
    expect((await engine.run()).quarantined).toHaveLength(1);
    expect(sizes(remote)).toEqual([1, 0]);
    expect(await meta.get("readingDaysStart")).toBe(FIRST_OPEN);
  });

  it("stores an earlier date another device brought later", async () => {
    const remote = serverRemote();
    const { engine, meta } = device({ remote });
    await meta.set("readingDaysFirstOpen", FIRST_OPEN);
    await engine.run();
    remote.repository.starts.set("u1", "2026-12-10T08:00:00.000Z");
    await engine.run();
    expect(await meta.get("readingDaysStart")).toBe("2026-12-10T08:00:00.000Z");
  });

  it("stores nothing while the server has no answer", async () => {
    const { engine, meta } = device();
    await engine.run();
    expect(await meta.get("readingDaysStart")).toBeUndefined();
  });
});

describe("reading days sync: the pull", () => {
  it("pulls page after page and keeps the cursor of the last one", async () => {
    const remote = serverRemote();
    await device({ remote, rows: await books(12) }).engine.run();
    const other = device({ remote, deviceId: DEVICE_TWO, pullLimit: 5 });
    remote.pulls.length = 0;

    await other.engine.run();

    expect(remote.pulls.map((pull) => pull.limit)).toEqual([5, 5, 5]);
    expect(await other.days.list()).toHaveLength(12);
    expect(await other.days.outbox()).toEqual([]);
    const cursor = await other.meta.get("readingDaysPullCursor");
    await other.engine.run();
    expect(remote.pulls.at(-1)?.since).toBe(cursor);
  });

  it("lets a removal made after a pull beat the pulled day, even with a slow clock", async () => {
    const remote = serverRemote();
    await device({ remote, rows: [await buildReadingDay()] }).engine.run();
    // This device's clock is a day late.
    const slow = device({ remote, deviceId: DEVICE_TWO, now: () => NOW - 86_400_000 });
    await slow.engine.run();
    expect(await slow.days.list()).toHaveLength(1);

    await slow.days.write([
      await removeDay({ bookId: BOOK_ID, readOn: DAY, stamp: await slow.stamp() }),
    ]);
    await slow.engine.run();

    expect(serverRows(remote)[0]?.deleted_at).not.toBeNull();
    expect(await slow.days.list()).toEqual([]);
    expect(await slow.days.outbox()).toEqual([]);
  });

  it("advances the clock before the pulled day can be seen", async () => {
    const remote = serverRemote();
    await device({ remote, rows: [await buildReadingDay()] }).engine.run();
    const slow = device({ remote, deviceId: DEVICE_TWO, now: () => NOW - 86_400_000 });
    let seen: Promise<string | undefined> | undefined;
    slow.days.subscribe(() => (seen ??= slow.meta.get("hlcState")));
    await slow.engine.run();
    expect(parseHlc((await seen)!).wallMs).toBe(Date.parse(`${DAY}T20:00:00.000Z`));
  });

  it("also advances the clock with the rows a push answers", async () => {
    const remote = serverRemote();
    const ahead = stampAt("2026-12-16T20:59:00.000Z", DEVICE_TWO);
    await remote.push({
      days: [
        readingDayToWire(
          await buildReadingDay({ page: 9, fieldsUpdatedAt: { page: ahead, deletedAt: ahead } }),
        ),
      ],
    });
    const slow = device({
      remote,
      now: () => NOW - 86_400_000,
      rows: [await buildReadingDay()],
    });
    remote.pull = async () => ({ days: [], cursor: "", hasMore: false, started_at: null });
    await slow.engine.run();
    await slow.days.write([
      await recordDay({ bookId: BOOK_ID, readOn: DAY, stamp: await slow.stamp(), page: 10 }),
    ]);
    expect((await slow.days.list())[0]?.page).toBe(10);
  });

  it("creates the device id once, and keeps the one there", async () => {
    const remote = serverRemote();
    await device({ remote, rows: [await buildReadingDay()] }).engine.run();
    const other = device({ remote, deviceId: DEVICE_TWO });
    await other.meta.set("deviceId", "device-already-there");
    await other.engine.run();
    expect(parseHlc((await other.meta.get("hlcState"))!).deviceId).toBe("device-already-there");
    const fresh = device({ remote, deviceId: DEVICE_TWO });
    await fresh.engine.run();
    expect(await fresh.meta.get("deviceId")).toBe(DEVICE_TWO);
  });

  it("merges two devices that recorded and removed offline", async () => {
    const remote = serverRemote();
    const one = device({ remote });
    const two = device({ remote, deviceId: DEVICE_TWO, now: () => NOW + 1_000 });
    await one.days.write([
      await recordDay({ bookId: BOOK_ID, readOn: DAY, stamp: await one.stamp(), page: 40 }),
    ]);
    await two.days.write([
      await removeDay({ bookId: BOOK_ID, readOn: DAY, stamp: await two.stamp() }),
    ]);
    await one.engine.run();
    await two.engine.run();
    await one.engine.run();

    const row = async (which: typeof one) =>
      (await which.days.list(undefined, { includeDeleted: true }))[0];
    expect(await row(one)).toEqual(await row(two));
    expect((await row(one))?.deletedAt).not.toBeNull();
    expect((await row(one))?.page).toBe(40);
  });
});

describe("reading days sync: failures", () => {
  const failing = (error: unknown) => {
    const push = vi.fn<ReadingDaysRemoteStore["push"]>(async () => {
      throw error;
    });
    const pull = vi.fn<ReadingDaysRemoteStore["pull"]>(async () => ({
      days: [],
      cursor: "",
      hasMore: false,
      started_at: null,
    }));
    return { push, pull };
  };

  it("ends the run on a push out of time: no retry, no pull, the rows still queued", async () => {
    const remote = failing(new RequestTimeoutError());
    const { engine, days, sleep } = device({ remote, rows: await books(201) });
    await expect(engine.run()).rejects.toBeInstanceOf(RequestTimeoutError);
    expect(remote.push).toHaveBeenCalledTimes(1);
    expect(remote.pull).not.toHaveBeenCalled();
    expect(sleep).not.toHaveBeenCalled();
    expect(await days.outbox()).toHaveLength(201);
  });

  it("tries a failed push twice, a second apart, then ends the run", async () => {
    const remote = failing(new RemoteStoreError("network"));
    const { engine, days, sleep } = device({ remote, rows: await books(1) });
    await expect(engine.run()).rejects.toBeInstanceOf(RemoteStoreError);
    expect(remote.push).toHaveBeenCalledTimes(2);
    expect(sleep.mock.calls).toEqual([[1_000]]);
    expect(await days.outbox()).toHaveLength(1);
  });

  it("goes on when the second try passes", async () => {
    const remote = failing(new RemoteStoreError("network"));
    const { engine, days } = device({ remote, rows: await books(1) });
    remote.push
      .mockRejectedValueOnce(new RemoteStoreError("network"))
      .mockImplementation(async (body) => ({ days: body.days, started_at: null }));
    await engine.run();
    expect(await days.outbox()).toEqual([]);
  });

  it("pauses on a 401 from a push, and starts again once resumed", async () => {
    const remote = failing(new RemoteStoreError("unauthenticated"));
    const { engine, days } = device({ remote, rows: await books(1) });
    expect(await engine.run()).toEqual({ quarantined: [] });
    expect(engine.paused).toBe(true);
    expect(remote.pull).not.toHaveBeenCalled();

    await engine.run();
    expect(remote.push).toHaveBeenCalledTimes(1);

    remote.push.mockImplementation(async (body) => ({ days: body.days, started_at: null }));
    engine.resume();
    expect(engine.paused).toBe(false);
    await engine.run();
    expect(await days.outbox()).toEqual([]);
  });

  it("pauses on a 401 from a pull, and passes any other pull failure on", async () => {
    const remote = failing(new Error("unused"));
    const { engine } = device({ remote });
    remote.pull.mockRejectedValueOnce(new RemoteStoreError("network"));
    await expect(engine.run()).rejects.toThrow();
    expect(engine.paused).toBe(false);
    remote.pull.mockRejectedValueOnce(new RemoteStoreError("unauthenticated"));
    await engine.run();
    expect(engine.paused).toBe(true);
  });

  it("runs once at a time", async () => {
    const remote = failing(new Error("unused"));
    const { engine } = device({ remote });
    await Promise.all([engine.run(), engine.run()]);
    expect(remote.pull).toHaveBeenCalledTimes(1);
  });
});
