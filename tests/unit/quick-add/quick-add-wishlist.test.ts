import { beforeEach, describe, expect, it, vi } from "vitest";

import { createItemUseCases } from "@/application/items";
import { createQuickAddActions, type AddedItem } from "@/application/quick-add/quick-add-actions";

import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";

/** 018 US1: « Pas encore chez moi » and « Conseillé par… » under a book just added. */

const NOW = Date.parse("2026-12-10T10:00:00.000Z");

function setup() {
  const repository = new InMemoryItemRepository();
  let counter = 0;
  const items = createItemUseCases({
    repository,
    idGenerator: { newId: () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}` },
    now: () => NOW,
  });
  const update = vi.spyOn(items, "updateItem");
  // No network in these tests: a call to the catalog would fail them.
  const catalog = {
    lookupIsbn: vi.fn(async () => {
      throw new Error("offline");
    }),
    movieDetail: vi.fn(async () => {
      throw new Error("offline");
    }),
  };
  // 017: « Conseillé par… » is a person (found by name, else created).
  const people = new Map<string, { id: string; name: string }>();
  const findOrCreate = vi.fn(async (name: string) => {
    const key = name.toLowerCase();
    const found = people.get(key) ?? {
      id: `9e750000-0000-4000-8000-${String(people.size + 1).padStart(12, "0")}`,
      name,
    };
    people.set(key, found);
    return found;
  });
  const actions = createQuickAddActions({
    items,
    catalog,
    people: { findOrCreate },
    now: () => NOW,
  });
  return { repository, items, update, catalog, actions, findOrCreate };
}

let ctx: ReturnType<typeof setup>;

beforeEach(async () => {
  ctx = setup();
  await ctx.repository.meta.set("deviceId", "device-a");
});

async function addBook(title = "Veiller sur elle"): Promise<AddedItem> {
  return (await ctx.actions.addManual("book", title)) as AddedItem;
}

describe("added entries", () => {
  it("carry the mention and the recommender", async () => {
    const added = await addBook();
    expect(added).toMatchObject({
      itemType: "book",
      notOwned: false,
      recommendedBy: null,
      recommendedByPersonId: null,
    });
  });
});

describe("setNotOwned", () => {
  it("writes only the mention, the status stays « À lire »", async () => {
    const added = await addBook();
    const before = (await ctx.repository.get(added.id))!.fieldsUpdatedAt;
    ctx.update.mockClear();
    const marked = await ctx.actions.setNotOwned(added, true);
    expect(marked).toMatchObject({ notOwned: true, status: "to_read" });
    expect(ctx.update).toHaveBeenCalledTimes(1);
    expect(ctx.update).toHaveBeenCalledWith(added.id, { notOwned: true });
    const stored = await ctx.repository.get(added.id);
    expect(stored).toMatchObject({ notOwned: true, status: "to_read" });
    const stamped = Object.keys(stored!.fieldsUpdatedAt).filter(
      (field) => stored!.fieldsUpdatedAt[field] !== before[field],
    );
    expect(stamped).toEqual(["notOwned"]);
  });

  it("clears it again on a second tap", async () => {
    const marked = await ctx.actions.setNotOwned(await addBook(), true);
    const cleared = await ctx.actions.setNotOwned(marked, false);
    expect(cleared.notOwned).toBe(false);
    expect((await ctx.repository.get(marked.id))?.notOwned).toBe(false);
  });

  it("keeps a status chosen before", async () => {
    const read = await ctx.actions.setStatus(await addBook(), "read");
    const marked = await ctx.actions.setNotOwned(read, true);
    expect(marked.status).toBe("read");
    expect((await ctx.repository.get(read.id))?.status).toBe("read");
  });

  it("refuses a film without writing", async () => {
    const film = (await ctx.actions.addManual("movie", "Alien")) as AddedItem;
    ctx.update.mockClear();
    expect(await ctx.actions.setNotOwned(film, true)).toEqual(film);
    expect(ctx.update).not.toHaveBeenCalled();
  });

  it("never touches the network", async () => {
    await ctx.actions.setNotOwned(await addBook(), true);
    expect(ctx.catalog.lookupIsbn).not.toHaveBeenCalled();
    expect(ctx.catalog.movieDetail).not.toHaveBeenCalled();
  });
});

describe("setRecommendedBy (017: a person)", () => {
  const typed = (name: string) => ({ personId: null, name });

  it("finds or creates the typed person and writes only the recommender", async () => {
    const added = await addBook();
    ctx.update.mockClear();
    const named = await ctx.actions.setRecommendedBy(added, typed("  Camille "));
    expect(ctx.findOrCreate).toHaveBeenCalledWith("Camille");
    expect(named.recommendedBy).toBe("Camille");
    expect(ctx.update).toHaveBeenCalledWith(added.id, {
      recommendedByPersonId: named.recommendedByPersonId,
      recommendedBy: null,
    });
    expect(await ctx.repository.get(added.id)).toMatchObject({
      recommendedByPersonId: named.recommendedByPersonId,
      recommendedBy: null,
      status: "to_read",
      notOwned: false,
    });
  });

  it("links a picked person without creating one", async () => {
    const id = "9e750000-0000-4000-8000-0000000000aa";
    const named = await ctx.actions.setRecommendedBy(await addBook(), {
      personId: id,
      name: "Léa",
    });
    expect(ctx.findOrCreate).not.toHaveBeenCalled();
    expect(named).toMatchObject({ recommendedBy: "Léa", recommendedByPersonId: id });
  });

  it("clears the recommender with an empty name", async () => {
    const named = await ctx.actions.setRecommendedBy(await addBook(), typed("Camille"));
    const cleared = await ctx.actions.setRecommendedBy(named, typed("   "));
    expect(cleared).toMatchObject({ recommendedBy: null, recommendedByPersonId: null });
    expect((await ctx.repository.get(named.id))?.recommendedByPersonId).toBeNull();
  });

  it("refuses a film without writing", async () => {
    const film = (await ctx.actions.addManual("movie", "Alien")) as AddedItem;
    ctx.update.mockClear();
    expect(await ctx.actions.setRecommendedBy(film, typed("Camille"))).toEqual(film);
    expect(ctx.update).not.toHaveBeenCalled();
  });
});
