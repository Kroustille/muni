import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RemoteStoreError } from "@/application/ports/remote-store";
import type { Item } from "@/domain/item";
import { itemToWire } from "@/domain/item";
import { InMemoryRemoteStore } from "../../helpers/in-memory-remote-store";
import { inMemoryReadingDaysRemote } from "../../helpers/in-memory-reading-days-server";
import { buildBook, DEVICE_ONE, OTHER_BOOK_ID, stampAt } from "./fixtures";

/**
 * 026 T2630: the app's own composition root on a real (fake) IndexedDB, against in-memory servers
 * for items and reading days. Every other sync group answers 503.
 */

type Client = typeof import("@/composition/client");
type ClientToday = typeof import("@/composition/client-today");

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/** The two servers behind `fetch`, and every reading-days or items request it saw. */
function server() {
  const items = new InMemoryRemoteStore();
  const days = inMemoryReadingDaysRemote();
  const state = { daysDown: false, requests: [] as string[] };

  async function answer(url: URL, body: unknown): Promise<Response> {
    const since = url.searchParams.get("since");
    const limit = Number(url.searchParams.get("limit"));
    switch (url.pathname) {
      case "/api/sync/push":
        return json({ items: await items.push((body as { items: never[] }).items) });
      case "/api/sync/pull":
        return json(await items.pull(since, limit));
      case "/api/sync/reading-days/push":
        return state.daysDown ? json({}, 500) : json(await days.push(body as never));
      case "/api/sync/reading-days/pull":
        return state.daysDown ? json({}, 500) : json(await days.pull(since, limit));
      default:
        return json({}, 503);
    }
  }

  const fetch = async (input: string, init?: RequestInit): Promise<Response> => {
    const url = new URL(input, "http://muni.test");
    state.requests.push(`${init?.method ?? "GET"} ${url.pathname}`);
    try {
      return await answer(url, init?.body ? JSON.parse(init.body as string) : undefined);
    } catch (error) {
      if (error instanceof RemoteStoreError) return json({ errors: error.rowErrors }, 422);
      throw error;
    }
  };

  return {
    fetch,
    state,
    items,
    days,
    pushedDays: () =>
      [...days.repository.days.values()].map((row) => [row.book_id, row.read_on, row.page]),
  };
}

async function openDb() {
  const { openMuniDb } = await import("@/adapters/indexeddb/db");
  return openMuniDb("muni");
}

async function waitingRows() {
  const db = await openDb();
  try {
    return { items: await db.count("outbox"), days: await db.count("readingDayOutbox") };
  } finally {
    db.close();
  }
}

/** Books already on the device before this build opened it. */
async function seedBooks(...books: Item[]): Promise<void> {
  const db = await openDb();
  for (const book of books) await db.put("items", book);
  db.close();
}

const isoDaysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const parisDay = (iso = new Date().toISOString()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(iso));

let online: ReturnType<typeof server>;
let client: Client;
let clientToday: ClientToday;

beforeEach(async () => {
  // The sync debounce and the first opening's pause take no real time.
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  vi.resetModules();
  vi.stubGlobal("indexedDB", new IDBFactory());
  online = server();
  vi.stubGlobal("fetch", online.fetch);
  vi.stubGlobal("navigator", { onLine: true });
  client = await import("@/composition/client");
  clientToday = await import("@/composition/client-today");
});

afterEach(() => {
  client.stopClientSync();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** Lets everything that waits on no timer (IndexedDB, the servers) go on. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 20; turn++) await new Promise((resolve) => setImmediate(resolve));
}

/** Retries `check` while up to 10 s go by on the app's timers. */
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

describe("026 wiring", () => {
  it("queues one item and one day for a page change, and one run pushes both", async () => {
    const items = await client.getItemUseCases();
    const book = await items.createItem("book", "Middlemarch", { status: "reading" });
    await items.updateItem(book.id, { pagesRead: 42 });
    expect(await waitingRows()).toEqual({ items: 1, days: 1 });

    await client.startClientSync();
    await eventually(async () => expect(await waitingRows()).toEqual({ items: 0, days: 0 }));

    expect(online.items.snapshot().map((row) => [row.id, row.pages_read])).toEqual([[book.id, 42]]);
    expect(online.pushedDays()).toEqual([[book.id, parisDay(), 42]]);
    const pushes = online.state.requests.filter((request) => request.startsWith("POST"));
    expect(pushes.filter((request) => request.endsWith("/api/sync/push"))).toHaveLength(1);
    expect(pushes.filter((request) => request.includes("reading-days"))).toHaveLength(1);
  });

  it("does not hold the items back when the reading-days group fails", async () => {
    online.state.daysDown = true;
    const items = await client.getItemUseCases();
    const book = await items.createItem("book", "Middlemarch", { status: "reading" });
    await items.updateItem(book.id, { pagesRead: 42 });

    await client.startClientSync();
    await eventually(async () => expect(await waitingRows()).toEqual({ items: 0, days: 1 }));
    expect(online.items.snapshot()).toHaveLength(1);
  });

  it("sends a day recorded alone by itself, a moment later", async () => {
    await seedBooks(buildBook({ status: "reading" }));
    const days = await client.getReadingDayUseCases();
    await client.startClientSync();
    await eventually(() =>
      expect(online.state.requests).toContain("GET /api/sync/reading-days/pull"),
    );

    const result = await days.markDay(buildBook().id);
    expect(result).toMatchObject({ kind: "recorded", previousStatus: null });
    await eventually(() =>
      expect(online.pushedDays()).toEqual([[buildBook().id, parisDay(), null]]),
    );
    expect(online.items.snapshot()).toEqual([]);
  });

  it("notes the first opening before it hands anything out, then keeps and sends the past", async () => {
    const paged = isoDaysAgo(9);
    const started = isoDaysAgo(4);
    await seedBooks(
      buildBook({
        status: "reading",
        pagesRead: 120,
        fieldsUpdatedAt: { pagesRead: stampAt(paged, DEVICE_ONE) },
      }),
      buildBook({
        id: OTHER_BOOK_ID,
        status: "reading",
        fieldsUpdatedAt: { status: stampAt(started, DEVICE_ONE) },
      }),
    );

    await client.getItemUseCases();
    const db = await openDb();
    const openedAt = (await db.get("meta", "readingDaysFirstOpen")) as string;
    expect(openedAt).toBe(new Date(openedAt).toISOString());
    expect(await db.get("meta", "readingDaysSnapshot")).toHaveLength(1);
    // The past waits until the first screen is shown, so its reads do not queue behind it.
    await settle();
    expect(await db.count("readingDays")).toBe(0);
    db.close();
    // Right from the first opening, before any answer.
    expect(await client.getReadingInsightDays()).toEqual(
      new Set([parisDay(paged), parisDay(started)]),
    );

    await client.startClientSync();
    // The status day waits for the account's start date, then leaves without another gesture.
    await eventually(() =>
      expect(online.pushedDays().sort()).toEqual([
        [buildBook().id, parisDay(paged), 120],
        [OTHER_BOOK_ID, parisDay(started), null],
      ]),
    );
    expect(online.days.pushes[0]!.started_at).toBe(openedAt);
  });

  it("keeps the page an older build noted before the first pull replaces it", async () => {
    const before = isoDaysAgo(9);
    const after = isoDaysAgo(2);
    await seedBooks(
      buildBook({
        status: "reading",
        pagesRead: 120,
        fieldsUpdatedAt: { pagesRead: stampAt(before, DEVICE_ONE) },
      }),
    );
    online.items.seed([
      itemToWire(
        buildBook({
          status: "reading",
          pagesRead: 200,
          fieldsUpdatedAt: { pagesRead: stampAt(after, DEVICE_ONE) },
        }),
      ),
    ]);

    await client.startClientSync();
    await eventually(() =>
      expect(online.pushedDays().sort()).toEqual([
        [buildBook().id, parisDay(before), 120],
        [buildBook().id, parisDay(after), 200],
      ]),
    );
  });

  it("feeds Aujourd'hui, the Fil de vie and the query, and wakes them", async () => {
    await seedBooks(buildBook({ status: "reading" }));
    const days = await client.getReadingDayUseCases();
    const [today, timeline, query] = await Promise.all([
      clientToday.getTodayUseCases(),
      client.getTimelineUseCases(),
      client.getReadingDaysQuery(),
    ]);
    const card = async () => (await today.load()).inProgress[0];
    expect(await card()).toMatchObject({ readToday: false });

    const woken = { today: vi.fn(), timeline: vi.fn(), query: vi.fn() };
    const stops = [
      await clientToday.subscribeToday(woken.today),
      timeline.subscribe(woken.timeline),
      query.subscribe(woken.query),
    ];
    await days.markDay(buildBook().id);
    for (const listener of Object.values(woken)) expect(listener).toHaveBeenCalled();
    stops.forEach((stop) => stop());

    expect(await card()).toMatchObject({ readToday: true });
    const day = parisDay();
    expect(await query.list({ startDate: day, endDate: day })).toEqual([
      expect.objectContaining({ bookId: buildBook().id, day, finished: false }),
    ]);
    const month = await timeline.listTimelineMonth({
      year: Number(day.slice(0, 4)),
      month: Number(day.slice(5, 7)),
      filter: await timeline.loadFilter(),
    });
    const kinds = month.days.flatMap(({ entries }) => entries.map(({ kind }) => kind));
    expect(kinds).toEqual(["reading"]);
  });

  it("does not hold back the first sync of a new device", async () => {
    await client.startClientSync();
    // No timer has run: nothing waited.
    await vi.waitFor(() => expect(online.days.pushes).toHaveLength(1), { interval: 0 });
  });

  it("suggests no book read lately, even on the first opening", async () => {
    const recent = isoDaysAgo(3);
    await seedBooks(
      // Read three days ago, and untouched since: only the reading day tells.
      buildBook({
        status: "reading",
        pagesRead: 120,
        createdAt: isoDaysAgo(200),
        fieldsUpdatedAt: {
          status: stampAt(isoDaysAgo(100), DEVICE_ONE),
          pagesRead: stampAt(recent, DEVICE_ONE),
        },
      }),
      buildBook({
        id: OTHER_BOOK_ID,
        title: "Oublié",
        status: "reading",
        createdAt: isoDaysAgo(200),
        fieldsUpdatedAt: { status: stampAt(isoDaysAgo(100), DEVICE_ONE) },
      }),
    );
    const suggestions = await client.getSuggestionsUseCases();
    const { slots } = await suggestions.buildDailySuggestions({ trigger: "accueil_first_visit" });
    expect(slots.map(({ candidate }) => candidate.itemId)).toEqual([OTHER_BOOK_ID]);
  });
});
