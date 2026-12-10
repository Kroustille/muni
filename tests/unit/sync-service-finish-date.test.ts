import { describe, expect, it } from "vitest";

import { createSyncService, SyncValidationError } from "@/application/server/sync-service";
import { itemToWire, newItem, type ItemWire } from "@/domain/item";
import { InMemoryServerItemRepository } from "../helpers/in-memory-server-item-repository";

const USER = "00000000-0000-4000-8000-000000000001";

function bookWire(finishedOn: string | null): ItemWire {
  const item = newItem({
    id: "22222222-2222-4222-8222-222222222222",
    type: "book",
    title: "Neuromancer",
    createdAt: "2026-01-01T00:00:00.000Z",
    status: "read",
    finishedOn,
  });
  return itemToWire({ ...item, fieldsUpdatedAt: { finishedOn: "1000-0-dev-a" } });
}

function setup(nowIso: string) {
  const repository = new InMemoryServerItemRepository();
  return createSyncService({ repository, now: () => new Date(nowIso) });
}

describe("push validation of the finish day", () => {
  it("stores a past finish day", async () => {
    const sync = setup("2026-12-10T12:00:00.000Z");
    const [stored] = await sync.push(USER, [bookWire("2019-03-12")]);
    expect(stored?.finished_on).toBe("2019-03-12");
  });

  it("accepts tomorrow in UTC (a phone east of UTC) but nothing later", async () => {
    const sync = setup("2026-12-10T23:00:00.000Z");
    await expect(sync.push(USER, [bookWire("2026-12-11")])).resolves.toHaveLength(1);
    const error = await sync.push(USER, [bookWire("2026-12-12")]).catch((caught) => caught);
    expect(error).toBeInstanceOf(SyncValidationError);
    expect((error as SyncValidationError).rowErrors[0]?.message).toMatch(/future/);
  });
});
