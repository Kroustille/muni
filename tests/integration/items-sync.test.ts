import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createPostgresItemRepository } from "@/adapters/postgres/item-repository";
import { createPostgresUserRepository } from "@/adapters/postgres/user-repository";
import { createSyncService, type SyncService } from "@/application/server/sync-service";
import { itemToWire, newItem, type Item, type ItemWire } from "@/domain/item";
import { createTestDatabase, type TestDatabase } from "../helpers/postgres-test-db";

/**
 * 024 release 1 (plan § Release 1, T2403): a tab on an older version reads a later row without
 * the keys it does not know, and without their stamps. When it edits that row, its push lacks
 * both, and the server's per-field merge keeps its own value for each such field. 017's `links`
 * on a book stands in for 024's `project_id` on an idea; release 2 adds the same case for it.
 */

const NOW = new Date("2026-12-17T12:00:00.000Z");
const DEVICE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const DEVICE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PERSON = "9e750000-0000-4000-8000-000000002403";
const PLACE = "91ace000-0000-4000-8000-000000002403";
const LINKS = [
  { kind: "place", id: PLACE },
  { kind: "person", id: PERSON },
] as const;

/** An HLC stamp `${wallMs}-0-${device}`. */
const hlc = (iso: string, device = DEVICE_A): string => `${Date.parse(iso)}-0-${device}`;
const CREATED = hlc("2026-12-01T10:00:00.000Z");
const LINKED = hlc("2026-12-02T10:00:00.000Z");
const EDITED_LATER = hlc("2026-12-16T18:00:00.000Z", DEVICE_B);

let testDb: TestDatabase | undefined;
let items: SyncService;
let userId: string;
let counter = 0;

function linkedBook(): Item {
  const book = newItem({
    id: `24030000-0000-4000-8000-${String(++counter).padStart(12, "0")}`,
    type: "book",
    title: "L'Étranger",
    author: "Albert Camus",
    createdAt: "2026-12-01T10:00:00.000Z",
    links: [...LINKS],
  });
  return { ...book, fieldsUpdatedAt: { title: CREATED, author: CREATED, links: LINKED } };
}

/** The row an older tab pushes: it never held `links`, so it sends neither the key nor the stamp. */
function fromOlderTab(wire: ItemWire): ItemWire {
  const { links, ...older } = wire;
  void links;
  const { links: stamp, ...stamps } = older.fields_updated_at;
  void stamp;
  return { ...older, fields_updated_at: stamps };
}

async function pulled(id: string): Promise<ItemWire> {
  const { items: rows } = await items.pull(userId, null, 500);
  return rows.find((row) => row.id === id)!;
}

describe("items sync: a push without a field keeps the server's value (024 release 1)", () => {
  beforeAll(async () => {
    testDb = await createTestDatabase();
    userId = (
      await createPostgresUserRepository(testDb.db).create({
        id: "20000000-0000-4000-8000-000000002403",
        email: "items-tolerance@test.local",
        googleSub: null,
        createdAt: NOW,
      })
    ).id;
    let clock = NOW.getTime();
    items = createSyncService({
      repository: createPostgresItemRepository(testDb.db),
      now: () => new Date((clock += 1000)),
    });
  });

  afterAll(async () => {
    await testDb?.destroy();
  });

  it("an older tab's later edit of another field leaves the links as they were", async () => {
    const book = linkedBook();
    await items.push(userId, [itemToWire(book)]);

    const edited = itemToWire({
      ...book,
      notes: "Relu à Noël",
      fieldsUpdatedAt: { ...book.fieldsUpdatedAt, notes: EDITED_LATER },
    });
    const [answer] = await items.push(userId, [fromOlderTab(edited)]);

    for (const row of [answer!, await pulled(book.id)]) {
      expect(row.notes).toBe("Relu à Noël");
      expect(row.links).toEqual(LINKS);
      expect(row.fields_updated_at).toMatchObject({ notes: EDITED_LATER, links: LINKED });
    }
  });

  it("an older tab's push of the row as it read it changes nothing", async () => {
    const book = linkedBook();
    const [stored] = await items.push(userId, [itemToWire(book)]);

    await items.push(userId, [fromOlderTab(itemToWire(book))]);

    const row = await pulled(book.id);
    expect(row.links).toEqual(LINKS);
    expect(row.fields_updated_at).toEqual(stored!.fields_updated_at);
  });

  it("the server still takes a links change a device stamps, even one set back to none", async () => {
    const book = linkedBook();
    await items.push(userId, [itemToWire(book)]);

    const cleared = itemToWire({
      ...book,
      links: null,
      fieldsUpdatedAt: { ...book.fieldsUpdatedAt, links: EDITED_LATER },
    });
    expect(cleared).not.toHaveProperty("links");
    const [answer] = await items.push(userId, [cleared]);

    expect(answer).not.toHaveProperty("links");
    expect(answer!.fields_updated_at.links).toBe(EDITED_LATER);
    expect(await pulled(book.id)).not.toHaveProperty("links");
  });
});
