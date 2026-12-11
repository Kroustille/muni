import { describe, expect, it, vi } from "vitest";

import { createIdeaUseCases } from "@/application/ideas/idea-use-cases";
import { createItemUseCases } from "@/application/items";
import {
  createQuickAddActions,
  QuickAddInputError,
  statusChoicesFor,
  type QuickAddIdeaPort,
} from "@/application/quick-add/quick-add-actions";
import type { QuickAddCatalogPort } from "@/application/quick-add/quick-add-catalog";
import {
  availableChips,
  catalogKindsFor,
  chipOffersIsbnScan,
  createCatalogSearch,
  flattenPastedText,
  itemTypesForChip,
  localMatches,
  manualKindsFor,
  QUICK_ADD_CHIPS,
  returnKeyAction,
} from "@/application/quick-add/quick-add-query";
import {
  chipFromPreset,
  itemTypeFromPath,
  quickAddChipFromPath,
} from "@/components/quick-add/item-type-from-path";
import { chipLabel, manualRowText, ideaSaveRowText } from "@/components/quick-add/quick-add-labels";
import { ITEM_TEXT_MAX_LENGTH, newItem } from "@/domain/item";

import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { buildIdea } from "../ideas/fixtures";

/** 021 US1 (T2119): the « Idée » chip, its rows, the raw text and the Return key. */

const NOW = Date.parse("2026-12-10T09:00:00.000Z");

function fakeCatalog(): QuickAddCatalogPort {
  return {
    searchBooks: vi.fn(async () => []),
    lookupIsbn: vi.fn(async () => null),
    searchMovies: vi.fn(async () => []),
    movieDetail: vi.fn(async () => null),
    searchArtists: vi.fn(async () => []),
    searchTracks: vi.fn(async () => []),
  };
}

function setup(ideas?: QuickAddIdeaPort) {
  const repository = new InMemoryItemRepository();
  let counter = 0;
  const items = createItemUseCases({
    repository,
    idGenerator: { newId: () => `00000021-0000-4000-8000-${String(++counter).padStart(12, "0")}` },
    now: () => NOW,
  });
  const actions = createQuickAddActions({
    items,
    catalog: { lookupIsbn: vi.fn(async () => null), movieDetail: vi.fn(async () => null) },
    ideas: ideas ?? createIdeaUseCases({ items }),
    now: () => NOW,
  });
  return { repository, items, actions };
}

describe("the « Idée » chip (FR-002)", () => {
  it("comes second, right after « Tout »", () => {
    expect(QUICK_ADD_CHIPS).toEqual([
      "all",
      "idea",
      "book",
      "movie",
      "music",
      "recipe",
      "shopping",
      "souvenir",
    ]);
    expect(availableChips({ souvenirs: false }).slice(0, 2)).toEqual(["all", "idea"]);
    expect(chipLabel("idea")).toBe("Idée");
  });

  it("searches no catalog, offers no scanner and shows no local match", async () => {
    expect(catalogKindsFor("Dune de Frank Herbert", "idea")).toEqual([]);
    expect(catalogKindsFor("9782070360024", "idea")).toEqual([]);
    expect(chipOffersIsbnScan("idea")).toBe(false);
    expect(itemTypesForChip("idea")).toEqual([]);
    const book = newItem({
      id: "00000021-0000-4000-8000-0000000000b1",
      type: "book",
      title: "Idées noires",
      createdAt: "2026-11-01T10:00:00.000Z",
    });
    const library = { items: [book, buildIdea({ notes: "Idées pour Noël" })], souvenirs: [] };
    expect(localMatches("idées", "idea", library)).toEqual([]);

    const catalog = fakeCatalog();
    const result = await createCatalogSearch(catalog).run("Dune de Frank Herbert", "idea");
    expect(result?.failed).toEqual([]);
    for (const search of Object.values(catalog)) expect(search).not.toHaveBeenCalled();
  });
});

describe("idea rows (FR-005, FR-006)", () => {
  it("lists « Idée « … » » right after the souvenir row under « Tout »", () => {
    expect(manualKindsFor("Essayer le lac", "all", { souvenirs: true })).toEqual([
      "souvenir",
      "idea",
      "shopping",
      "book",
      "movie",
      "recipe",
      "music_artist",
      "music_track",
    ]);
    expect(manualKindsFor("Essayer le lac", "all", { souvenirs: false }).slice(0, 2)).toEqual([
      "idea",
      "shopping",
    ]);
  });

  it("offers only the save row on the idea chip, for a text with a non-blank character", () => {
    expect(manualKindsFor("Une ligne", "idea", { souvenirs: true })).toEqual(["idea"]);
    expect(manualKindsFor("\n\n  x", "idea", { souvenirs: true })).toEqual(["idea"]);
    expect(manualKindsFor("", "idea", { souvenirs: true })).toEqual([]);
    expect(manualKindsFor(" \n\t \n", "idea", { souvenirs: true })).toEqual([]);
  });

  it("hides the save row above 50 000 characters, counted on the saved text", () => {
    const longest = "a".repeat(ITEM_TEXT_MAX_LENGTH);
    expect(manualKindsFor(longest, "idea", { souvenirs: true })).toEqual(["idea"]);
    expect(manualKindsFor(`  ${longest}\n\n`, "idea", { souvenirs: true })).toEqual(["idea"]);
    expect(manualKindsFor(`${longest}b`, "idea", { souvenirs: true })).toEqual([]);
    expect(manualKindsFor(`${longest}b`, "all", { souvenirs: true })).not.toContain("idea");
  });

  it("names the rows from the first line", () => {
    expect(manualRowText("idea", "  Essayer le lac\nen partant tôt").title).toBe(
      "Idée « Essayer le lac »",
    );
    expect(ideaSaveRowText("  Essayer le lac\nen partant tôt")).toEqual({
      title: "Noter l'idée",
      meta: "Essayer le lac",
    });
  });
});

describe("addIdea: the raw text goes to the idea use case (FR-004, FR-005)", () => {
  it("passes the field's value untouched, line breaks and spaces included", async () => {
    const createIdea = vi.fn(async ({ text }: { text: string }) =>
      buildIdea({ notes: text.trim() }),
    );
    const { actions } = setup({ createIdea });
    const raw = "  Essayer le lac\n\n   en partant   tôt  \n";
    const entry = await actions.addIdea(raw);
    expect(createIdea).toHaveBeenCalledWith({ text: raw });
    expect(entry).toMatchObject({ target: "item", itemType: "idea", status: "open" });
  });

  it("stores the text after the trim rule only, and its first line as the title", async () => {
    const { actions, repository } = setup();
    const entry = await actions.addIdea("  Essayer le lac\r\n\n   en partant   tôt  \n");
    const stored = await repository.get(entry.id);
    expect(stored).toMatchObject({
      type: "idea",
      status: "open",
      title: "Essayer le lac",
      notes: "Essayer le lac\n\n   en partant   tôt",
    });
    expect(entry.title).toBe("Essayer le lac");
  });

  it("saves the « Autre » row's raw text too, never the collapsed query", async () => {
    const createIdea = vi.fn(async ({ text }: { text: string }) =>
      buildIdea({ notes: text.trim() }),
    );
    const { actions } = setup({ createIdea });
    await actions.addManual("idea", "Ligne 1\nLigne 2");
    expect(createIdea).toHaveBeenCalledWith({ text: "Ligne 1\nLigne 2" });
  });

  it("refuses a blank text, and says when ideas are not wired", async () => {
    const { actions } = setup();
    await expect(actions.addIdea(" \n ")).rejects.toThrow(QuickAddInputError);
    const unwired = createQuickAddActions({
      items: setup().items,
      catalog: { lookupIsbn: vi.fn(), movieDetail: vi.fn() },
      now: () => NOW,
    });
    await expect(unwired.addIdea("Une idée")).rejects.toMatchObject({
      code: "ideas_unavailable",
    });
  });

  it("offers no status choice after an idea", () => {
    expect(statusChoicesFor({ itemType: "idea", mediaKind: null })).toEqual([]);
  });
});

describe("returnKeyAction (FR-003, FR-004)", () => {
  const press = (
    chip: Parameters<typeof returnKeyAction>[0]["chip"],
    extra: Partial<Omit<Parameters<typeof returnKeyAction>[0], "chip">> = {},
  ) =>
    returnKeyAction({
      chip,
      key: "Enter",
      metaKey: false,
      ctrlKey: false,
      isComposing: false,
      ...extra,
    });

  it("adds a line on Return and saves on ⌘ or Ctrl + Return in « Idée »", () => {
    expect(press("idea")).toEqual({ type: "newline" });
    expect(press("idea", { metaKey: true })).toEqual({ type: "save" });
    expect(press("idea", { ctrlKey: true })).toEqual({ type: "save" });
  });

  it("ignores Return while a composition (dictation, accents) is running", () => {
    expect(press("idea", { isComposing: true })).toEqual({ type: "ignore" });
    expect(press("idea", { isComposing: true, metaKey: true })).toEqual({ type: "ignore" });
    expect(press("shopping", { isComposing: true })).toEqual({ type: "ignore" });
  });

  it("ignores every other key", () => {
    expect(press("idea", { key: "a" })).toEqual({ type: "ignore" });
    expect(press("shopping", { key: "Tab" })).toEqual({ type: "ignore" });
  });

  it("keeps today's behaviour elsewhere: never a new line, Return adds where it did", () => {
    expect(press("shopping")).toEqual({ type: "add", kind: "shopping" });
    expect(press("recipe")).toEqual({ type: "add", kind: "recipe" });
    expect(press("souvenir")).toEqual({ type: "add", kind: "souvenir" });
    expect(press("shopping", { ctrlKey: true })).toEqual({ type: "add", kind: "shopping" });
    for (const chip of ["all", "book", "movie", "music"] as const) {
      expect(press(chip)).toEqual({ type: "block" });
    }
  });

  it("turns pasted line breaks into spaces outside « Idée »", () => {
    expect(flattenPastedText("Lait\nPain\r\n  Œufs")).toBe("Lait Pain Œufs");
    expect(flattenPastedText("Sans retour")).toBe("Sans retour");
  });
});

describe("quick add from the Idées list (FR-007)", () => {
  it("presets « Idée »", () => {
    expect(itemTypeFromPath("/lists/ideas")).toBe("idea");
    expect(quickAddChipFromPath("/lists/ideas")).toBe("idea");
    expect(chipFromPreset("idea")).toBe("idea");
  });
});
