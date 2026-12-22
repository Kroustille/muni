import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { itemToWire, type Item } from "@/domain/item";
import { readingDayToWire, type ReadingDay } from "@/domain/reading-day";
import { inMemoryReadingDaysRemote } from "../../helpers/in-memory-reading-days-server";
import { InMemoryRemoteStore } from "../../helpers/in-memory-remote-store";
import { buildBook, buildReadingDay, DEVICE_TWO, stampAt } from "../reading-days/fixtures";

/**
 * The missed rows repair in the app's own composition, on a real (fake) IndexedDB: a device whose
 * stored cursors are past rows it never received. Every group but items and reading days
 * answers 503.
 */

type Client = typeof import("@/composition/client");

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const dayAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
/** Past every server time below: what the race left on the device. */
const PAST_EVERYTHING = "2026-06-01T00:00:00.000Z";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function server() {
  const items = new InMemoryRemoteStore();
  // A second goes by between two reads of the clock, so no push waits on a (fake) timer.
  let tick = Date.now() - 86_400_000;
  const days = inMemoryReadingDaysRemote({ now: () => new Date((tick += 1_000)) });
  const state = { requests: [] as string[], failFromItemsPull: Infinity };
  const itemPulls = () => state.requests.filter((r) => r.startsWith("GET /api/sync/pull"));

  const fetch = async (input: string, init?: RequestInit): Promise<Response> => {
    const url = new URL(input, "http://muni.test");
    state.requests.push(`${init?.method ?? "GET"} ${url.pathname}${url.search}`);
    const body = init?.body ? JSON.parse(init.body as string) : undefined;
    const since = url.searchParams.get("since");
    const limit = Number(url.searchParams.get("limit"));
    switch (url.pathname) {
      case "/api/sync/push":
        return json({ items: await items.push(body.items) });
      case "/api/sync/pull":
        if (itemPulls().length >= state.failFromItemsPull) return json({}, 503);
        return json(await items.pull(since, limit));
      case "/api/sync/reading-days/push":
        return json(await days.push(body));
      case "/api/sync/reading-days/pull":
        return json(await days.pull(since, limit));
      default:
        return json({}, 503);
    }
  };
  return {
    fetch,
    state,
    items,
    days,
    itemPulls,
    pushes: () => state.requests.filter((r) => r.startsWith("POST")),
  };
}

async function onDevice<T>(
  read: (
    db: Awaited<ReturnType<typeof import("@/adapters/indexeddb/db").openMuniDb>>,
  ) => Promise<T>,
): Promise<T> {
  const { openMuniDb } = await import("@/adapters/indexeddb/db");
  const db = await openMuniDb("muni");
  try {
    return await read(db);
  } finally {
    db.close();
  }
}

/** The device as the last build left it: its rows, and cursors past everything on the server. */
async function seedDevice(items: Item[], days: ReadingDay[] = []): Promise<void> {
  await onDevice(async (db) => {
    for (const item of items) await db.put("items", item);
    for (const day of days) await db.put("readingDays", day);
    await db.put("meta", PAST_EVERYTHING, "pullCursor");
    await db.put("meta", "2026-12-22T00:00:00.000Z", "readingDaysPullCursor");
    await db.put("meta", dayAgo(5), "readingDaysFirstOpen");
    await db.put("meta", dayAgo(5), "readingDaysStart");
    await db.put("meta", [], "readingDaysSnapshot");
  });
}

const deviceItems = () => onDevice((db) => db.getAll("items"));
const deviceMeta = (key: "pullCursor" | "readingDaysPullCursor" | "missedRowsRepair") =>
  onDevice((db) => db.get("meta", key));
const waiting = () =>
  onDevice(async (db) => ({
    items: await db.count("outbox"),
    days: await db.count("readingDayOutbox"),
  }));

let online: ReturnType<typeof server>;
let client: Client;

/** Closes the page and opens the app again on the same device. */
async function openApp(): Promise<void> {
  client?.stopClientSync();
  vi.resetModules();
  client = await import("@/composition/client");
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  vi.stubGlobal("indexedDB", new IDBFactory());
  online = server();
  vi.stubGlobal("fetch", online.fetch);
  vi.stubGlobal("navigator", { onLine: true });
  await openApp();
});

afterEach(() => {
  client.stopClientSync();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function settle(): Promise<void> {
  for (let turn = 0; turn < 20; turn++) await new Promise((resolve) => setImmediate(resolve));
}

async function eventually(check: () => void | Promise<void>): Promise<void> {
  for (let step = 0; step < 100; step++) {
    await settle();
    try {
      return await check();
    } catch {
      await vi.advanceTimersByTimeAsync(100);
    }
  }
  await check();
}

const book = (n: number, overrides: Partial<Item> = {}): Item =>
  buildBook({
    id: id(n),
    title: `Livre ${n}`,
    fieldsUpdatedAt: { title: stampAt("2026-01-02T10:00:00.000Z", DEVICE_TWO) },
    ...overrides,
  });

describe("the first sync after the update", () => {
  it("brings the row this device missed, and keeps its unsent edit and unsent deletion", async () => {
    const [edited, deleted, missed] = [book(1), book(2), book(3)];
    online.items.seed([edited, deleted, missed].map((item) => itemToWire(item)));
    await seedDevice([edited, deleted]);
    const items = await client.getItemUseCases();
    await items.updateItem(edited.id, { notes: "Écrite hors ligne" });
    await items.deleteItem(deleted.id);
    // The writes wait while the server does not take them: the pull alone must not lose them.
    const push = vi.spyOn(online.items, "push").mockRejectedValue(new Error("down"));

    await client.startClientSync();
    await eventually(async () => expect((await waiting()).items).toBe(2));
    expect(await deviceItems()).toHaveLength(2);

    push.mockRestore();
    await eventually(async () => expect((await waiting()).items).toBe(0));
    await eventually(async () => expect(await deviceItems()).toHaveLength(3));

    const byId = new Map((await deviceItems()).map((item) => [item.id, item]));
    expect(byId.get(edited.id)).toMatchObject({ title: "Livre 1", notes: "Écrite hors ligne" });
    expect(byId.get(deleted.id)!.deletedAt).not.toBeNull();
    expect(byId.get(missed.id)!.title).toBe("Livre 3");
    const onServer = new Map(online.items.snapshot().map((row) => [row.id, row]));
    expect(onServer.get(edited.id)!.notes).toBe("Écrite hors ligne");
    expect(onServer.get(deleted.id)!.deleted_at).not.toBeNull();
  });

  it("merges an edit made while the old rows come back, and still sends it", async () => {
    const edited = book(1);
    online.items.seed([itemToWire(edited)]);
    await seedDevice([edited]);
    const items = await client.getItemUseCases();
    const pull = online.items.pull.bind(online.items);
    // The server has read its rows; the edit lands before the answer does.
    vi.spyOn(online.items, "pull").mockImplementationOnce(async (since, limit) => {
      const page = await pull(since, limit);
      await items.updateItem(edited.id, { notes: "Pendant le tirage" });
      return page;
    });

    await client.startClientSync();
    await eventually(() =>
      expect(online.items.snapshot()[0]).toMatchObject({ notes: "Pendant le tirage" }),
    );
    expect((await deviceItems())[0]).toMatchObject({ notes: "Pendant le tirage" });
  });

  it("happens once: the next run and the next opening ask only for what is new", async () => {
    online.items.seed([itemToWire(book(1))]);
    await seedDevice([book(1)]);

    await client.startClientSync();
    await eventually(async () => expect(await deviceMeta("missedRowsRepair")).toBe("done"));
    await eventually(async () =>
      expect(await deviceMeta("pullCursor")).toBe(online.items.snapshot()[0]!.server_updated_at),
    );
    expect(online.itemPulls()).toEqual(["GET /api/sync/pull?limit=100"]);

    await vi.advanceTimersByTimeAsync(60_000);
    await eventually(() => expect(online.itemPulls()).toHaveLength(2));
    await openApp();
    await client.startClientSync();
    await eventually(() => expect(online.itemPulls()).toHaveLength(3));
    expect(
      online
        .itemPulls()
        .slice(1)
        .every((request) => request.includes("since=")),
    ).toBe(true);
  });

  it("goes on from the last page received when the app closes in the middle", async () => {
    const all = Array.from({ length: 250 }, (_, n) => book(n + 1));
    online.items.seed(all.map((item) => itemToWire(item)));
    await seedDevice(all.slice(0, 249));
    // The second page never comes.
    online.state.failFromItemsPull = 2;
    await client.startClientSync();
    await eventually(() => expect(online.itemPulls().length).toBeGreaterThanOrEqual(2));
    await settle();
    const reached = await deviceMeta("pullCursor");
    expect(reached).toBe(online.items.snapshot()[99]!.server_updated_at);
    expect(await deviceItems()).toHaveLength(249);

    online.state.failFromItemsPull = Infinity;
    online.state.requests.length = 0;
    await openApp();
    await client.startClientSync();
    await eventually(async () => expect(await deviceItems()).toHaveLength(250));
    expect(online.itemPulls()[0]).toContain(encodeURIComponent(String(reached)));
    expect(online.itemPulls()).toHaveLength(2);
  });

  it("does nothing offline, then runs with the first sync that can", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    await openApp();
    online.items.seed([itemToWire(book(1)), itemToWire(book(2))]);
    await seedDevice([book(1)]);
    await client.startClientSync();
    await vi.advanceTimersByTimeAsync(60_000);
    await settle();
    expect(online.state.requests).toEqual([]);
    expect(await deviceMeta("pullCursor")).toBe(PAST_EVERYTHING);
    expect(await deviceMeta("missedRowsRepair")).toBeUndefined();

    vi.stubGlobal("navigator", { onLine: true });
    await vi.advanceTimersByTimeAsync(60_000);
    await eventually(async () => expect(await deviceItems()).toHaveLength(2));
  });

  it("opens the app without waiting for the repair, and before it", async () => {
    await seedDevice([book(1)]);
    const items = await client.getItemUseCases();
    expect(await items.listItems("book")).toHaveLength(1);
    expect(await deviceMeta("missedRowsRepair")).toBeUndefined();
    expect(await deviceMeta("pullCursor")).toBe(PAST_EVERYTHING);
  });
});

/** Noon two days ago: the same day in UTC and in Paris. */
const readAt = `${dayAgo(2).slice(0, 10)}T12:00:00.000Z`;
const readOn = readAt.slice(0, 10);
const removedAt = `${dayAgo(1).slice(0, 10)}T12:00:00.000Z`;

/** A book finished that day, on its last page. */
const finishedBook = (n: number) =>
  book(n, {
    status: "read",
    finishedOn: readOn,
    pagesRead: 200,
    fieldsUpdatedAt: {
      status: stampAt(readAt, DEVICE_TWO),
      finishedOn: stampAt(readAt, DEVICE_TWO),
      pagesRead: stampAt(readAt, DEVICE_TWO),
    },
  });

/** Its reading day, as the page change wrote it. */
const dayOf = (item: Item, removed: boolean) =>
  buildReadingDay({
    bookId: item.id,
    readOn,
    page: 200,
    createdAt: readAt,
    deletedAt: removed ? removedAt : null,
    fieldsUpdatedAt: {
      page: stampAt(readAt, DEVICE_TWO),
      deletedAt: stampAt(removed ? removedAt : readAt, DEVICE_TWO),
    },
  });

describe("what the rows received again set off", () => {
  const achievements = async () => (await onDevice((db) => db.getAll("achievements"))).length;
  const dayRows = () => onDevice((db) => db.getAll("readingDays"));
  const lists = async () => ({ items: await deviceItems(), days: await dayRows() });

  /**
   * The device holds nine finished books, their days (one removed) and a goal of ten; `extra`
   * is only on the server. Every toast of the opening has passed when the sync starts.
   */
  async function syncAgain(extra: Item[]) {
    const books = Array.from({ length: 9 }, (_, n) => finishedBook(n + 1));
    const days = await Promise.all(books.map((item, n) => dayOf(item, n === 0)));
    const extraDays = await Promise.all(extra.map((item) => dayOf(item, false)));
    online.items.seed([...books, ...extra].map((item) => itemToWire(item)));
    await online.days.push({ days: [...days, ...extraDays].map((day) => readingDayToWire(day)) });
    await seedDevice(books, days);

    const goals = await client.getGoalUseCases();
    await goals.createGoal({
      title: "Lire dix livres",
      periodKind: "custom",
      startDate: dayAgo(30).slice(0, 10),
      endDate: dayAgo(-30).slice(0, 10),
      targetKind: "domain_count",
      metric: "books",
      targetCount: 10,
    });
    await vi.advanceTimersByTimeAsync(5_000);
    await settle();
    const shown: string[] = [];
    await vi.advanceTimersByTimeAsync(60_000);
    const queue = client.getCelebrationQueue();
    queue.subscribe(() => {
      const current = queue.current();
      if (current !== null) shown.push(current.key);
    });
    const before = { ...(await lists()), achievements: await achievements() };
    const woken = vi.fn();
    (await client.getItemUseCases()).subscribe(woken);
    (await client.getReadingDaysQuery()).subscribe(woken);
    online.state.requests.length = 0;

    await client.startClientSync();
    // Both groups have written every row they received: the cursor comes last.
    const lastDay = [...online.days.repository.days.values()].at(-1)!;
    await eventually(async () => {
      expect(await deviceMeta("pullCursor")).toBe(
        online.items.snapshot().at(-1)!.server_updated_at,
      );
      expect(await deviceMeta("readingDaysPullCursor")).toBe(lastDay.server_updated_at);
    });
    expect(online.itemPulls()).toEqual(["GET /api/sync/pull?limit=100"]);
    await vi.advanceTimersByTimeAsync(20_000);
    await settle();
    return { before, shown, woken, goals };
  }

  it("unchanged: nobody hears of them, no toast, no réalisation, no reading day, nothing sent back", async () => {
    const { before, shown, woken } = await syncAgain([]);
    expect(before.achievements).toBeGreaterThan(0);

    // Every reader of the lists hears of a change this way: goals, réalisations, screens, days.
    expect(woken).not.toHaveBeenCalled();
    expect(shown).toEqual([]);
    expect(await achievements()).toBe(before.achievements);
    expect(await lists()).toEqual({
      // Only the server's own time is new on the rows.
      items: before.items.map((item) => expect.objectContaining({ ...item })),
      days: before.days.map((day) => expect.objectContaining({ ...day })),
    });
    expect(await waiting()).toEqual({ items: 0, days: 0 });
    expect(online.pushes().filter((r) => /sync\/(push|reading-days\/push)$/.test(r))).toEqual([]);

    // The toasts do work: this device's own gesture still celebrates.
    const items = await client.getItemUseCases();
    const next = await items.createItem("book", "Middlemarch", { status: "reading" });
    await items.updateItem(next.id, { status: "read" });
    await vi.advanceTimersByTimeAsync(20_000);
    await eventually(() => expect(shown.length).toBeGreaterThan(0));
  });

  it("a missed book that reaches a goal and earns a réalisation counts without a toast", async () => {
    const { before, shown, goals } = await syncAgain([finishedBook(10)]);

    expect(await deviceItems()).toHaveLength(10);
    expect((await goals.listActiveProgress())[0]!.progress.isComplete).toBe(true);
    await eventually(async () => expect(await achievements()).toBeGreaterThan(before.achievements));
    expect(shown).toEqual([]);
    expect(await dayRows()).toHaveLength(10);
    expect(await waiting()).toEqual({ items: 0, days: 0 });
  });
});
