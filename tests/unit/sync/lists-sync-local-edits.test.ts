import { describe, expect, it } from "vitest";

import { createItemUseCases } from "@/application/items";
import { createBookQuoteUseCases } from "@/application/books/book-quotes";
import { createCookbookUseCases } from "@/application/cookbooks/cookbook-use-cases";
import { createCookbookSyncEngine } from "@/application/cookbook-sync";
import { createBookQuotesSyncEngine } from "@/application/sync/book-quotes-engine";
import { createSyncEngine } from "@/application/sync/engine";
import { recordRecipeCooked } from "@/application/recipes/record-cooked";
import type { ItemRepository } from "@/application/ports/item-repository";
import type { CookbookRepository } from "@/application/ports/cookbook-repository";
import type { PullResult, RemoteStore } from "@/application/ports/remote-store";
import { itemToWire, type ItemWire } from "@/domain/item";
import type { BookQuoteWire } from "@/domain/book-quote";
import { cookbookToWire, type CookbookWire } from "@/domain/cookbook";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { InMemoryBookQuoteRepository } from "../../helpers/in-memory-book-quote-repository";
import { createMemoryCookbookRepository } from "../../helpers/memory-cookbook-repository";
import { deferred } from "../../helpers/memory-synced-store";

/**
 * A list item, quote or cookbook written while a sync request is in flight must survive the
 * response, and stay queued until the server holds it.
 */

const T0 = Date.parse("2026-01-01T10:00:00.000Z");
const SERVED_AT = "2026-01-01T10:00:05.000Z";
let counter = 0;
const idGenerator = {
  newId: () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`,
};
const now = () => T0 + counter;

function itemSync(repository: ItemRepository, remote: RemoteStore) {
  const items = createItemUseCases({ repository, idGenerator, now });
  const engine = createSyncEngine({
    repository,
    remote,
    items,
    pullLimit: 50,
    now,
    sleep: async () => {},
  });
  return { items, engine };
}

const noPull = async (): Promise<PullResult> => ({ items: [], cursor: "" });

describe("list items and local edits made during a request", () => {
  it("keeps an item renamed while its push was in flight, and queued to push again", async () => {
    const repository = new InMemoryItemRepository();
    const pushed = deferred<ItemWire[]>();
    const onTheWire = deferred<void>();
    const sent: ItemWire[][] = [];
    const { items, engine } = itemSync(repository, {
      push: async (wires) => {
        sent.push(wires);
        if (sent.length > 1) return wires;
        onTheWire.resolve();
        return pushed.promise;
      },
      pull: noPull,
    });
    const book = await items.createItem("book", "La Peste");

    const run = engine.run();
    await onTheWire.promise;
    await items.updateItem(book.id, { title: "La Peste (relu)" });
    pushed.resolve(sent[0]!.map((wire) => ({ ...wire, server_updated_at: SERVED_AT })));
    await run;

    expect((await repository.get(book.id))?.title).toBe("La Peste (relu)");
    expect(await repository.outbox()).toEqual([book.id]);

    await engine.run();
    expect(sent[1]?.[0]?.title).toBe("La Peste (relu)");
    expect(await repository.outbox()).toEqual([]);
  });

  it("keeps a recipe marked cooked while a pulled row is written", async () => {
    const repository = new InMemoryItemRepository();
    let pulled = false;
    const { items, engine } = itemSync(
      // The person taps « Cuisinée aujourd'hui » as the pulled recipe is written: the sync has
      // already read the recipe, the tap writes it, then the sync writes its answer.
      racingRepository(
        repository,
        () => pulled,
        () => cook(),
      ),
      {
        push: async (wires) => wires,
        pull: async () => {
          pulled = true;
          return { items: [fromOtherDevice], cursor: "c1" };
        },
      },
    );
    const recipe = await items.createRecipe("Ratatouille");
    await repository.clearOutbox([recipe.id]);
    const fromOtherDevice: ItemWire = {
      ...itemToWire(recipe, SERVED_AT),
      notes: "Plus d'ail",
      fields_updated_at: { ...recipe.fieldsUpdatedAt, notes: `${T0 + 9000}-0-device-b` },
    };
    // Another tab's item use cases: the tap is not queued behind this sync's writes.
    const otherTab = createItemUseCases({ repository, idGenerator, now });
    let cooking: Promise<unknown> | undefined;
    const cook = () =>
      (cooking ??= recordRecipeCooked(otherTab, { itemId: recipe.id, cookedOn: "2026-01-01" }));

    await engine.run();
    await cooking;

    expect((await repository.get(recipe.id))?.cookedDates).toEqual(["2026-01-01"]);
    expect(await repository.outbox()).toEqual([recipe.id]);
  });
});

/**
 * `repository`, where the first read or resolve of a pulled row lets the person write first:
 * a sync that reads, then writes later, overwrites that write; one that resolves in a single
 * step does not.
 */
function racingRepository(
  repository: InMemoryItemRepository,
  pulling: () => boolean,
  write: () => Promise<unknown>,
): ItemRepository {
  return {
    meta: repository.meta,
    get: async (id) => {
      const row = await repository.get(id);
      if (pulling()) await write();
      return row;
    },
    put: (item, options) => repository.put(item, options),
    query: (query) => repository.query(query),
    outbox: () => repository.outbox(),
    clearOutbox: (ids) => repository.clearOutbox(ids),
    subscribe: (listener) => repository.subscribe(listener),
    resolveRemote: async (id, resolve) => {
      if (pulling()) void write();
      await repository.resolveRemote(id, resolve);
    },
  };
}

describe("quotes and cookbooks and local edits made during a request", () => {
  it("keeps a quote edited while its push was in flight, and queued to push again", async () => {
    const items = new InMemoryItemRepository();
    const quotes = new InMemoryBookQuoteRepository();
    const book = await createItemUseCases({ repository: items, idGenerator, now }).createItem(
      "book",
      "L'Étranger",
    );
    const useCases = createBookQuoteUseCases({ quotes, items, idGenerator, now });
    const pushed = deferred<BookQuoteWire[]>();
    const onTheWire = deferred<void>();
    const sent: BookQuoteWire[][] = [];
    const engine = createBookQuotesSyncEngine({
      repository: quotes,
      meta: items.meta,
      remote: {
        push: async (wires) => {
          sent.push(wires);
          if (sent.length > 1) return wires;
          onTheWire.resolve();
          return pushed.promise;
        },
        pull: async () => ({ quotes: [], cursor: "" }),
      },
      quotes: useCases,
      pullLimit: 50,
      sleep: async () => {},
    });
    const quote = await useCases.addQuote(book.id, { text: "Aujourd'hui, maman est morte." });

    const run = engine.run();
    await onTheWire.promise;
    await useCases.updateQuote(quote.id, { page: 9 });
    pushed.resolve(sent[0]!.map((wire) => ({ ...wire, server_updated_at: SERVED_AT })));
    await run;

    expect((await quotes.get(quote.id))?.page).toBe(9);
    expect(await quotes.outbox()).toEqual([quote.id]);

    await engine.run();
    expect(sent[1]?.[0]?.page).toBe(9);
    expect(await quotes.outbox()).toEqual([]);
  });

  it("keeps a cookbook renamed while a pulled row is written", async () => {
    const meta = new InMemoryItemRepository().meta;
    const repository = createMemoryCookbookRepository();
    const deps = { meta, idGenerator, now };
    const cookbooks = createCookbookUseCases({ repository, ...deps });
    const book = await cookbooks.upsertCookbook({ title: "Simple", author: "Ottolenghi" });
    await repository.clearOutbox([book.id]);
    const fromOtherDevice: CookbookWire = {
      ...cookbookToWire(book, SERVED_AT),
      isbn: "9781785031168",
      fields_updated_at: { ...book.fieldsUpdatedAt, isbn: `${T0 + 9000}-0-device-b` },
    };
    let pulled = false;
    let renaming: Promise<unknown> | undefined;
    const rename = () =>
      (renaming ??= cookbooks.upsertCookbook({ id: book.id, title: "Simple (Ottolenghi)" }));
    const racing: CookbookRepository = {
      ...repository,
      get: async (id) => {
        const row = await repository.get(id);
        if (pulled) await rename();
        return row;
      },
      resolveRemote: async (id, resolve) => {
        if (pulled) void rename();
        await repository.resolveRemote(id, resolve);
      },
    };
    const engine = createCookbookSyncEngine({
      repository: racing,
      meta,
      remote: {
        push: async (wires) => wires,
        pull: async () => {
          pulled = true;
          return { cookbooks: [fromOtherDevice], cursor: "c1" };
        },
      },
      cookbooks: createCookbookUseCases({ repository: racing, ...deps }),
      pullLimit: 50,
      sleep: async () => {},
    });

    await engine.run();
    await renaming;

    expect((await repository.get(book.id))?.title).toBe("Simple (Ottolenghi)");
    expect(await repository.outbox()).toEqual([book.id]);
  });
});
