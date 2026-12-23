import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { RecipeReadView } from "@/components/items/recipe-read-view";
import { newCookbook, type Cookbook } from "@/domain/cookbook";
import { newItem, type Item, type NewItemInput } from "@/domain/item";

const page = vi.hoisted(() => ({
  openField: null as string | null,
  cookbook: undefined as unknown,
}));

vi.mock("@/composition/client", () => ({
  getDirectEdits: async () => ({}),
  getUnfinishedTexts: () => ({ keep() {}, flush() {}, forget() {}, leftovers: async () => [] }),
  getEditHint: () => ({}),
}));
vi.mock("@/composition/client-recap", () => ({}));
vi.mock("@/components/direct-edit/direct-edit-scope", () => ({
  DirectEditScope: ({ children }: { children: ReactNode }) => children,
  useDirectEdit: () => ({
    owner: { kind: "item", id: "00000000-0000-4000-8000-000000000001" },
    openField: page.openField,
    open() {},
    shut() {},
    apply: async () => null,
    show() {},
  }),
  useFieldTools: () => ({ resumed: undefined, applyEdit: async () => null, tell() {} }),
}));
vi.mock("@/components/links/linked-section", () => ({ LinkedSection: () => "[linked]" }));
vi.mock("@/components/recipe/use-cookbooks", () => ({
  useCookbook: () => page.cookbook,
  useCookbooks: () => [],
}));

/** 028 T2872: a recipe's page, in the order of FR-040. */

const COOKBOOK_ID = "00000000-0000-4000-8000-0000000000c1";
const recipe = (input: Partial<NewItemInput> = {}): Item =>
  newItem({
    id: "00000000-0000-4000-8000-000000000001",
    type: "recipe",
    title: "Crêpes",
    createdAt: "2026-01-01T00:00:00.000Z",
    ...input,
  });
const FULL = recipe({
  ingredients: [{ quantity: "250 g", name: "farine" }],
  steps: ["Mélanger", "Cuire"],
  notes: "Encore.",
  cookbookId: COOKBOOK_ID,
  sourcePage: "42",
});
const render = (item: Item) =>
  renderToStaticMarkup(
    createElement(RecipeReadView, {
      item,
      headingLevel: 1,
      onReload: async () => undefined,
      onDelete() {},
    }),
  );
const all = (html: string, pattern: RegExp) => [...html.matchAll(pattern)].map(([, name]) => name);
const adds = (html: string) => all(html, /data-add="([^"]+)"/gu);
const fields = (html: string) => all(html, /data-field="([^"]+)" data-pattern/gu);

beforeEach(() => {
  page.openField = null;
  page.cookbook = newCookbook({
    id: COOKBOOK_ID,
    title: "Grand Livre",
    createdAt: "2026-01-01T00:00:00.000Z",
  }) satisfies Cookbook;
});

describe("RecipeReadView", () => {
  it("reads the recipe in order, each field once", () => {
    const html = render(FULL);
    expect(fields(html)).toEqual(["title", "ingredients", "steps", "notes", "source"]);
    expect(adds(html)).toEqual([]);
    expect(html).toContain("Grand Livre, p. 42");
    expect(html).not.toMatch(/<input|<textarea/u);
  });

  it("names each step by its number, in the singular", () => {
    expect(all(render(FULL), /Modifier (l&#x27;étape \d+)/gu)).toEqual([
      "l&#x27;étape 1",
      "l&#x27;étape 2",
    ]);
  });

  it("offers what is empty on the « + » line, and no empty card", () => {
    const html = render(recipe());
    expect(fields(html)).toEqual(["title"]);
    expect(adds(html)).toEqual(["ingredients", "steps", "notes", "source"]);
    expect(html).not.toContain("recipe-ingredients");
    expect(html).not.toContain("edit-settings");
  });

  it("takes the list being started off the « + » line", () => {
    page.openField = "steps:new:0";
    const html = render(recipe());
    expect(adds(html)).toEqual(["ingredients", "notes", "source"]);
    expect(html).toContain("recipe-steps");
  });

  it("says an ouvrage this device hasn't received, and nothing while it is read", () => {
    page.cookbook = null;
    expect(render(FULL)).toContain("Ouvrage introuvable");
    page.cookbook = undefined;
    const html = render(FULL);
    expect(html).not.toContain("edit-settings");
    expect(adds(html)).toEqual([]);
  });
});
