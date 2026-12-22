import { describe, expect, it, vi } from "vitest";

import {
  createSouvenirUseCases,
  SouvenirError,
  type SouvenirPatch,
  type SouvenirUseCasesDeps,
} from "@/application/memories-growth/souvenir-use-cases";
import type { SouvenirStore } from "@/application/ports/memories-growth-repositories";
import { compareHlc } from "@/domain/clock";
import type { Souvenir, SouvenirLink } from "@/domain/souvenir";
import { updateStoredRow } from "../../helpers/memory-synced-store";
import { buildSouvenir } from "./fixtures";

/** 2026-11-11 at 23:30 UTC is already 2026-11-12 in Europe/Paris. */
const NOW = Date.parse("2026-11-11T23:30:00Z");
const PARIS_TODAY = "2026-11-12";

const BOOK_ID = "11111111-2222-4333-8444-555555555555";
const FILM_ID = "22222222-2222-4333-8444-555555555555";
const SHOPPING_ID = "33333333-2222-4333-8444-555555555555";
const PLANT_ID = "44444444-2222-4333-8444-555555555555";

function memoryMeta() {
  const data = new Map<string, unknown>();
  return {
    get: async (key: string) => data.get(key) as never,
    set: async (key: string, value: unknown) => {
      data.set(key, value);
    },
  };
}

function memoryStore(initial: Souvenir[] = []): SouvenirStore & { rows: Map<string, Souvenir> } {
  const rows = new Map(initial.map((row) => [row.id, row]));
  const listeners = new Set<() => void>();
  return {
    rows,
    get: async (id) => rows.get(id),
    list: async (includeDeleted = false) =>
      [...rows.values()].filter((row) => includeDeleted || row.deletedAt === null),
    upsert: async (row) => {
      rows.set(row.id, row);
      for (const listener of listeners) listener();
      return row;
    },
    update: async (id, change) =>
      updateStoredRow(rows, id, change, () => listeners.forEach((listener) => listener())),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    outbox: async () => [...rows.keys()],
    clearOutbox: async () => undefined,
  };
}

let nextId = 0;
const idGenerator = {
  newId: () => `aaaaaaaa-0000-4000-8000-${String(++nextId).padStart(12, "0")}`,
};

function setup(overrides: Partial<SouvenirUseCasesDeps> = {}, initial: Souvenir[] = []) {
  const souvenirs = memoryStore(initial);
  let clock = NOW;
  const useCases = createSouvenirUseCases({
    souvenirs,
    meta: memoryMeta(),
    idGenerator,
    now: () => clock,
    linkTargets: {
      getItem: async (id) =>
        id === SHOPPING_ID
          ? { title: "Lait", type: "shopping", deletedAt: null }
          : id === BOOK_ID
            ? { title: "L'Anomalie", type: "book", deletedAt: null }
            : undefined,
    },
    ...overrides,
  });
  return {
    souvenirs,
    useCases,
    tick: (ms = 1_000) => {
      clock += ms;
    },
  };
}

async function expectCode(promise: Promise<unknown>, code: SouvenirError["code"]) {
  await expect(promise).rejects.toBeInstanceOf(SouvenirError);
  await expect(promise).rejects.toMatchObject({ code });
}

describe("souvenir use cases — create", () => {
  it("creates a title-only souvenir dated today in Europe/Paris", async () => {
    const { useCases, souvenirs } = setup();
    const created = await useCases.createSouvenir({ title: "  Concert au Zénith  " });

    expect(created).toMatchObject({
      title: "Concert au Zénith",
      occurredOn: PARIS_TODAY,
      body: null,
      mood: null,
      place: null,
      favourite: false,
      links: [],
      deletedAt: null,
      createdAt: new Date(NOW).toISOString(),
    });
    expect(souvenirs.rows.get(created.id)).toEqual(created);
    expect(Object.keys(created.fieldsUpdatedAt).sort()).toEqual(
      ["body", "favourite", "links", "mood", "occurredOn", "place", "title"].sort(),
    );
  });

  it("exposes today's calendar day", () => {
    expect(setup().useCases.today()).toBe(PARIS_TODAY);
    expect(setup({ timeZone: "UTC" }).useCases.today()).toBe("2026-11-11");
  });

  it("keeps optional fields, trims them and turns blanks into null", async () => {
    const { useCases } = setup();
    const created = await useCases.createSouvenir({
      title: "Pique-nique",
      occurredOn: "2024-06-01",
      body: "  On a ri toute l'après-midi.  ",
      mood: "joyeux",
      place: "   ",
      favourite: true,
    });
    expect(created).toMatchObject({
      occurredOn: "2024-06-01",
      body: "On a ri toute l'après-midi.",
      mood: "joyeux",
      place: null,
      favourite: true,
    });
  });

  it("refuses a blank title and saves nothing", async () => {
    const { useCases, souvenirs } = setup();
    await expectCode(useCases.createSouvenir({ title: "    " }), "title_required");
    expect(souvenirs.rows.size).toBe(0);
  });

  it("refuses an overlong title, body or place", async () => {
    const { useCases } = setup();
    await expectCode(useCases.createSouvenir({ title: "x".repeat(201) }), "title_too_long");
    await expectCode(
      useCases.createSouvenir({ title: "Ok", body: "x".repeat(10_001) }),
      "body_too_long",
    );
    await expectCode(
      useCases.createSouvenir({ title: "Ok", place: "x".repeat(201) }),
      "place_too_long",
    );
  });

  it("allows backdating but not a future day or an invalid date", async () => {
    const { useCases } = setup();
    await expect(
      useCases.createSouvenir({ title: "Mariage de Léa", occurredOn: "2019-02-28" }),
    ).resolves.toMatchObject({ occurredOn: "2019-02-28" });
    await expectCode(
      useCases.createSouvenir({ title: "Demain", occurredOn: "2026-11-13" }),
      "future_date",
    );
    await expectCode(
      useCases.createSouvenir({ title: "Jamais", occurredOn: "2026-02-30" }),
      "invalid_date",
    );
    await expectCode(
      useCases.createSouvenir({ title: "Jamais", occurredOn: "hier" }),
      "invalid_date",
    );
  });

  it("creates with links, deduplicated", async () => {
    const { useCases } = setup();
    const link: SouvenirLink = { kind: "item", id: BOOK_ID };
    const created = await useCases.createSouvenir({
      title: "Week-end à Biarritz",
      links: [link, { ...link }, { kind: "plant", id: PLANT_ID }],
    });
    expect(created.links).toEqual([link, { kind: "plant", id: PLANT_ID }]);
  });

  it("refuses more than 20 links (017), malformed links and shopping items", async () => {
    const { useCases } = setup();
    const links = Array.from({ length: 21 }, (_, index) => ({
      kind: "item" as const,
      id: `bbbbbbbb-0000-4000-8000-${String(index).padStart(12, "0")}`,
    }));
    await expectCode(useCases.createSouvenir({ title: "Trop", links }), "too_many_links");
    await expectCode(
      useCases.createSouvenir({ title: "Mal", links: [{ kind: "item", id: "nope" }] }),
      "invalid_link",
    );
    await expectCode(
      useCases.createSouvenir({ title: "Courses", links: [{ kind: "item", id: SHOPPING_ID }] }),
      "invalid_link",
    );
  });

  it("accepts any well-formed link when no target lookup is wired", async () => {
    const { useCases } = setup({ linkTargets: undefined });
    const created = await useCases.createSouvenir({
      title: "Sans vérification",
      links: [{ kind: "item", id: SHOPPING_ID }],
    });
    expect(created.links).toHaveLength(1);
  });
});

describe("souvenir use cases — read", () => {
  it("lists newest first by date, then by creation, and skips deleted rows", async () => {
    const { useCases } = setup({}, [
      buildSouvenir({
        id: "c0000000-0000-4000-8000-000000000001",
        title: "Ancien",
        occurredOn: "2020-01-01",
      }),
      buildSouvenir({
        id: "c0000000-0000-4000-8000-000000000002",
        title: "Même jour, avant",
        occurredOn: "2026-11-08",
        createdAt: "2026-11-08T08:00:00.000Z",
      }),
      buildSouvenir({
        id: "c0000000-0000-4000-8000-000000000003",
        title: "Même jour, après",
        occurredOn: "2026-11-08",
        createdAt: "2026-11-08T20:00:00.000Z",
      }),
      buildSouvenir({
        id: "c0000000-0000-4000-8000-000000000004",
        title: "Supprimé",
        occurredOn: "2026-11-10",
        deletedAt: "2026-11-10T10:00:00.000Z",
      }),
    ]);
    const titles = (await useCases.listSouvenirs()).map((row) => row.title);
    expect(titles).toEqual(["Même jour, après", "Même jour, avant", "Ancien"]);
  });

  it("filters favourites", async () => {
    const { useCases } = setup({}, [
      buildSouvenir({
        id: "c0000000-0000-4000-8000-000000000001",
        title: "Favori",
        favourite: true,
      }),
      buildSouvenir({ id: "c0000000-0000-4000-8000-000000000002", title: "Autre" }),
    ]);
    const favourites = await useCases.listSouvenirs({ favouritesOnly: true });
    expect(favourites.map((row) => row.title)).toEqual(["Favori"]);
  });

  it("gets by id, hiding soft-deleted rows unless asked", async () => {
    const deleted = buildSouvenir({ deletedAt: "2026-11-10T10:00:00.000Z" });
    const { useCases } = setup({}, [deleted]);
    expect(await useCases.getSouvenir(deleted.id)).toBeUndefined();
    expect(await useCases.getSouvenir(deleted.id, { includeDeleted: true })).toEqual(deleted);
    expect(await useCases.getSouvenir("c0000000-0000-4000-8000-00000000ffff")).toBeUndefined();
  });

  it("searches title and place, ignoring case and accents", async () => {
    const { useCases } = setup({}, [
      buildSouvenir({ id: "c0000000-0000-4000-8000-000000000001", title: "Concert au Zénith" }),
      buildSouvenir({
        id: "c0000000-0000-4000-8000-000000000002",
        title: "Dîner",
        place: "Café de la Gare",
      }),
      buildSouvenir({ id: "c0000000-0000-4000-8000-000000000003", title: "Balade" }),
    ]);
    expect((await useCases.searchSouvenirs("zenith")).map((row) => row.title)).toEqual([
      "Concert au Zénith",
    ]);
    expect((await useCases.searchSouvenirs("CAFE")).map((row) => row.title)).toEqual(["Dîner"]);
    expect(await useCases.searchSouvenirs("   ")).toEqual([]);
  });

  it("also finds souvenirs linked to the places that match (017: the place is a link now)", async () => {
    const biarritz: SouvenirLink = { kind: "place", id: "91ace000-0000-4000-8000-000000000001" };
    const { useCases } = setup({}, [
      buildSouvenir({
        id: "c0000000-0000-4000-8000-000000000001",
        title: "Surf",
        occurredOn: "2026-07-02",
        links: [biarritz],
      }),
      buildSouvenir({ id: "c0000000-0000-4000-8000-000000000002", title: "Biarritz en hiver" }),
      buildSouvenir({ id: "c0000000-0000-4000-8000-000000000003", title: "Balade" }),
    ]);
    expect(
      (await useCases.searchSouvenirs("biarritz", [biarritz])).map((row) => row.title).sort(),
    ).toEqual(["Biarritz en hiver", "Surf"]);
    expect(await useCases.searchSouvenirs("  ", [biarritz])).toEqual([]);
  });

  it("lists souvenirs linked to a target, newest first", async () => {
    const book: SouvenirLink = { kind: "item", id: BOOK_ID };
    const { useCases } = setup({}, [
      buildSouvenir({
        id: "c0000000-0000-4000-8000-000000000001",
        title: "Lu à la plage",
        occurredOn: "2025-07-01",
        links: [book],
      }),
      buildSouvenir({
        id: "c0000000-0000-4000-8000-000000000002",
        title: "Relu",
        occurredOn: "2026-07-01",
        links: [{ kind: "plant", id: PLANT_ID }, book],
      }),
      buildSouvenir({
        id: "c0000000-0000-4000-8000-000000000003",
        title: "Même id, autre sorte",
        links: [{ kind: "plant", id: BOOK_ID }],
      }),
    ]);
    const linked = await useCases.listSouvenirsLinkedTo(book);
    expect(linked.map((row) => row.title)).toEqual(["Relu", "Lu à la plage"]);
  });

  it("notifies subscribers on writes", async () => {
    const { useCases } = setup();
    const listener = vi.fn();
    const unsubscribe = useCases.subscribe(listener);
    await useCases.createSouvenir({ title: "Un" });
    unsubscribe();
    await useCases.createSouvenir({ title: "Deux" });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("souvenir use cases — update", () => {
  it("edits fields and stamps only what changed with a newer HLC", async () => {
    const { useCases, tick } = setup();
    const created = await useCases.createSouvenir({ title: "Concert", place: "Paris" });
    tick();
    const updated = await useCases.updateSouvenir(created.id, {
      title: " Concert au Zénith ",
      occurredOn: "2026-11-08",
      mood: "intense",
      place: "Paris",
      body: "",
    });

    expect(updated).toMatchObject({
      title: "Concert au Zénith",
      occurredOn: "2026-11-08",
      mood: "intense",
      place: "Paris",
      body: null,
    });
    const before = created.fieldsUpdatedAt;
    const after = updated.fieldsUpdatedAt;
    for (const field of ["title", "occurredOn", "mood"]) {
      expect(compareHlc(after[field]!, before[field]!)).toBeGreaterThan(0);
    }
    for (const field of ["place", "body", "favourite", "links"]) {
      expect(after[field]).toBe(before[field]);
    }
    expect(updated.createdAt).toBe(created.createdAt);
  });

  it("validates edits like creation", async () => {
    const { useCases } = setup();
    const created = await useCases.createSouvenir({ title: "Concert" });
    await expectCode(useCases.updateSouvenir(created.id, { title: "  " }), "title_required");
    await expectCode(
      useCases.updateSouvenir(created.id, { occurredOn: "2027-01-01" }),
      "future_date",
    );
    expect((await useCases.getSouvenir(created.id))?.title).toBe("Concert");
  });

  it("refuses to edit a missing or deleted souvenir", async () => {
    const { useCases } = setup();
    await expectCode(
      useCases.updateSouvenir("c0000000-0000-4000-8000-00000000ffff", { title: "X" }),
      "not_found",
    );
    const created = await useCases.createSouvenir({ title: "Concert" });
    await useCases.deleteSouvenir(created.id);
    await expectCode(useCases.updateSouvenir(created.id, { title: "X" }), "not_found");
  });

  it("toggles the favourite flag", async () => {
    const { useCases } = setup();
    const created = await useCases.createSouvenir({ title: "Concert" });
    const updated = await useCases.updateSouvenir(created.id, { favourite: true });
    expect(updated.favourite).toBe(true);
  });
});

describe("souvenir use cases — writes that cross (028)", () => {
  /** A sync writes `row` right after the next read, before the use case writes. */
  function landAfterNextRead(
    souvenirs: ReturnType<typeof setup>["souvenirs"],
    change: (row: Souvenir) => Souvenir,
  ) {
    const read = souvenirs.get;
    souvenirs.get = async (id) => {
      souvenirs.get = read;
      const row = await read(id);
      souvenirs.rows.set(id, change(row!));
      return row;
    };
  }

  it("keeps two edits started together, each with its own stamp", async () => {
    const { useCases, souvenirs } = setup();
    const { id } = await useCases.createSouvenir({ title: "Concert" });
    await Promise.all([
      useCases.updateSouvenir(id, { title: "Concert au Zénith" }),
      useCases.updateSouvenir(id, { favourite: true }),
    ]);
    const stored = souvenirs.rows.get(id)!;
    expect(stored).toMatchObject({ title: "Concert au Zénith", favourite: true });
    expect(
      compareHlc(stored.fieldsUpdatedAt.favourite!, stored.fieldsUpdatedAt.title!),
    ).toBeGreaterThan(0);
  });

  it("keeps the last of two edits of one field, even when it puts the first value back", async () => {
    const { useCases, souvenirs } = setup();
    const { id } = await useCases.createSouvenir({ title: "Concert" });
    await Promise.all([
      useCases.updateSouvenir(id, { favourite: true }),
      useCases.updateSouvenir(id, { favourite: false }),
    ]);
    expect(souvenirs.rows.get(id)!.favourite).toBe(false);
  });

  it("keeps two links added together, an edit started with a removal, and one with a deletion", async () => {
    const { useCases, souvenirs } = setup();
    const { id } = await useCases.createSouvenir({ title: "Biarritz" });
    const film: SouvenirLink = { kind: "item", id: FILM_ID };
    const plant: SouvenirLink = { kind: "plant", id: PLANT_ID };
    await Promise.all([useCases.addSouvenirLink(id, film), useCases.addSouvenirLink(id, plant)]);
    expect(souvenirs.rows.get(id)!.links).toEqual([film, plant]);

    await Promise.all([
      useCases.removeSouvenirLink(id, film),
      useCases.updateSouvenir(id, { mood: "joyeux" }),
    ]);
    expect(souvenirs.rows.get(id)).toMatchObject({ links: [plant], mood: "joyeux" });

    await Promise.all([
      useCases.updateSouvenir(id, { body: "La mer." }),
      useCases.deleteSouvenir(id),
    ]);
    expect(await useCases.restoreSouvenir(id)).toMatchObject({ body: "La mer.", deletedAt: null });
  });

  it("keeps what a sync brought between the read and the write", async () => {
    const { useCases, souvenirs } = setup();
    const { id } = await useCases.createSouvenir({ title: "Biarritz" });
    const plant: SouvenirLink = { kind: "plant", id: PLANT_ID };
    const film: SouvenirLink = { kind: "item", id: FILM_ID };

    landAfterNextRead(souvenirs, (row) => ({ ...row, body: "Écrit ailleurs.", links: [plant] }));
    await useCases.addSouvenirLink(id, film);
    expect(souvenirs.rows.get(id)).toMatchObject({
      body: "Écrit ailleurs.",
      links: [plant, film],
    });
  });

  it("refuses an edit when a sync deletes the souvenir meanwhile", async () => {
    const { useCases, souvenirs } = setup();
    const { id } = await useCases.createSouvenir({ title: "Biarritz" });
    landAfterNextRead(souvenirs, (row) => ({ ...row, deletedAt: "2026-11-11T23:00:00.000Z" }));
    await expectCode(useCases.updateSouvenir(id, { favourite: true }), "not_found");
    expect(souvenirs.rows.get(id)!.favourite).toBe(false);
  });

  it("editSouvenir hands the row as it is to the change, and returns the one it replaced", async () => {
    const { useCases, souvenirs } = setup();
    const { id } = await useCases.createSouvenir({ title: "Biarritz" });
    const plant: SouvenirLink = { kind: "plant", id: PLANT_ID };
    const film: SouvenirLink = { kind: "item", id: FILM_ID };
    const [, edit] = await Promise.all([
      useCases.updateSouvenir(id, { title: "La plage" }),
      useCases.editSouvenir(id, ({ links }) => ({ favourite: true, links: [...links, film] })),
    ]);
    expect(edit.before).toMatchObject({ title: "La plage", favourite: false, links: [] });
    expect(edit.after).toEqual(souvenirs.rows.get(id));

    // « Annuler » must put back what a sync had just brought, not what the first read saw.
    landAfterNextRead(souvenirs, (row) => ({ ...row, body: "Ailleurs.", links: [plant] }));
    const synced = await useCases.editSouvenir(id, ({ links }) => ({
      body: "Ici.",
      links: [...links, film],
    }));
    expect(synced.before).toMatchObject({ body: "Ailleurs.", links: [plant] });
    expect(synced.after).toMatchObject({ body: "Ici.", links: [plant, film], favourite: true });
  });

  it("editSouvenir writes and stamps nothing when nothing changed (SC-005)", async () => {
    const meta = memoryMeta();
    const { useCases, souvenirs } = setup({ meta });
    const created = await useCases.createSouvenir({ title: "Biarritz", place: "La plage" });
    const clock = await meta.get("hlcState");
    let notified = 0;
    useCases.subscribe(() => notified++);
    for (const patch of [
      {},
      { title: " Biarritz " },
      { body: "  ", place: "La plage", links: [] },
    ]) {
      const { before, after } = await useCases.editSouvenir(created.id, () => patch);
      expect(after).toBe(before);
    }
    expect(souvenirs.rows.get(created.id)).toEqual(created);
    expect(await meta.get("hlcState")).toBe(clock);
    expect(notified).toBe(0);
  });

  it("editSouvenir refuses what updateSouvenir refuses, a deleted souvenir included", async () => {
    const { useCases } = setup();
    const { id } = await useCases.createSouvenir({ title: "Biarritz" });
    const edit = (patch: SouvenirPatch) => useCases.editSouvenir(id, () => patch);
    await expectCode(edit({ title: " " }), "title_required");
    await expectCode(edit({ occurredOn: "2027-01-01" }), "future_date");
    await expectCode(edit({ links: [{ kind: "item", id: SHOPPING_ID }] }), "invalid_link");
    await useCases.deleteSouvenir(id);
    await expectCode(edit({ favourite: true }), "not_found");
  });

  it("goes on after a refused edit", async () => {
    const { useCases } = setup();
    const { id } = await useCases.createSouvenir({ title: "Biarritz" });
    const [refused, saved] = await Promise.allSettled([
      useCases.updateSouvenir(id, { title: " " }),
      useCases.updateSouvenir(id, { favourite: true }),
    ]);
    expect(refused.status).toBe("rejected");
    expect(saved).toMatchObject({ status: "fulfilled", value: { favourite: true } });
  });
});

describe("souvenir use cases — delete and undo", () => {
  it("soft-deletes and restores with a newer deletedAt stamp each time", async () => {
    const { useCases, tick } = setup();
    const created = await useCases.createSouvenir({ title: "Concert" });
    tick();
    const deleted = await useCases.deleteSouvenir(created.id);
    expect(deleted.deletedAt).toBe(new Date(NOW + 1_000).toISOString());
    expect(await useCases.listSouvenirs()).toEqual([]);

    tick();
    const restored = await useCases.restoreSouvenir(created.id);
    expect(restored.deletedAt).toBeNull();
    expect(
      compareHlc(restored.fieldsUpdatedAt.deletedAt!, deleted.fieldsUpdatedAt.deletedAt!),
    ).toBe(1);
    expect((await useCases.listSouvenirs()).map((row) => row.id)).toEqual([created.id]);
  });

  it("is a no-op to delete twice or restore a live souvenir", async () => {
    const { useCases } = setup();
    const created = await useCases.createSouvenir({ title: "Concert" });
    const deleted = await useCases.deleteSouvenir(created.id);
    expect(await useCases.deleteSouvenir(created.id)).toEqual(deleted);
    const restored = await useCases.restoreSouvenir(created.id);
    expect(await useCases.restoreSouvenir(created.id)).toEqual(restored);
  });

  it("refuses to delete or restore an unknown id", async () => {
    const { useCases } = setup();
    const unknown = "c0000000-0000-4000-8000-00000000ffff";
    await expectCode(useCases.deleteSouvenir(unknown), "not_found");
    await expectCode(useCases.restoreSouvenir(unknown), "not_found");
  });
});

describe("souvenir use cases — links", () => {
  it("adds a link once and keeps the order", async () => {
    const { useCases } = setup();
    const created = await useCases.createSouvenir({ title: "Biarritz" });
    const book: SouvenirLink = { kind: "item", id: BOOK_ID };
    const plant: SouvenirLink = { kind: "plant", id: PLANT_ID };
    await useCases.addSouvenirLink(created.id, book);
    await useCases.addSouvenirLink(created.id, plant);
    const again = await useCases.addSouvenirLink(created.id, { ...book });
    expect(again.links).toEqual([book, plant]);
  });

  it("does not restamp links when adding a duplicate", async () => {
    const { useCases, tick } = setup();
    const book: SouvenirLink = { kind: "item", id: BOOK_ID };
    const created = await useCases.createSouvenir({ title: "Biarritz", links: [book] });
    tick();
    const again = await useCases.addSouvenirLink(created.id, book);
    expect(again.fieldsUpdatedAt.links).toBe(created.fieldsUpdatedAt.links);
  });

  it("refuses a 21st link (017), a shopping item and a malformed link", async () => {
    const links = Array.from({ length: 20 }, (_, index) => ({
      kind: "item" as const,
      id: `bbbbbbbb-0000-4000-8000-${String(index).padStart(12, "0")}`,
    }));
    const { useCases } = setup({ linkTargets: undefined }, [buildSouvenir({ links })]);
    const id = buildSouvenir().id;
    await expectCode(useCases.addSouvenirLink(id, { kind: "item", id: FILM_ID }), "too_many_links");

    const withLookup = setup();
    const created = await withLookup.useCases.createSouvenir({ title: "Courses" });
    await expectCode(
      withLookup.useCases.addSouvenirLink(created.id, { kind: "item", id: SHOPPING_ID }),
      "invalid_link",
    );
    await expectCode(
      withLookup.useCases.addSouvenirLink(created.id, { kind: "shopping", id: BOOK_ID } as never),
      "invalid_link",
    );
  });

  it("removes a link, ignoring links that are not there", async () => {
    const book: SouvenirLink = { kind: "item", id: BOOK_ID };
    const plant: SouvenirLink = { kind: "plant", id: PLANT_ID };
    const { useCases } = setup();
    const created = await useCases.createSouvenir({ title: "Biarritz", links: [book, plant] });
    const removed = await useCases.removeSouvenirLink(created.id, { ...book });
    expect(removed.links).toEqual([plant]);
    const unchanged = await useCases.removeSouvenirLink(created.id, book);
    expect(unchanged).toEqual(removed);
  });

  it("refuses link changes on a deleted souvenir", async () => {
    const { useCases } = setup();
    const created = await useCases.createSouvenir({ title: "Biarritz" });
    await useCases.deleteSouvenir(created.id);
    await expectCode(
      useCases.addSouvenirLink(created.id, { kind: "item", id: BOOK_ID }),
      "not_found",
    );
    await expectCode(
      useCases.removeSouvenirLink(created.id, { kind: "item", id: BOOK_ID }),
      "not_found",
    );
  });

  it("replaces the whole link set through an update", async () => {
    const book: SouvenirLink = { kind: "item", id: BOOK_ID };
    const plant: SouvenirLink = { kind: "plant", id: PLANT_ID };
    const { useCases } = setup();
    const created = await useCases.createSouvenir({ title: "Biarritz", links: [book] });
    const updated = await useCases.updateSouvenir(created.id, { links: [plant, plant] });
    expect(updated.links).toEqual([plant]);
  });
});
