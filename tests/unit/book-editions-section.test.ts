import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import {
  BookEditionsSection,
  type BookEditionsSectionProps,
} from "@/components/books/book-editions-section";

import { makeBookLibraryItem } from "../helpers/item-fixtures";

vi.mock("@/composition/client", () => ({
  getDirectEdits: async () => ({}),
  getItemUseCases: async () => ({}),
  getUnfinishedTexts: () => ({}),
}));
vi.mock("@/components/direct-edit/direct-edit-scope", () => ({
  giveFocusBack() {},
  useDirectEdit: () => ({ show() {} }),
}));

/** 028 T2854: the editions, on a page edited in place. */

const item = makeBookLibraryItem({ title: "Dune" }) as BookEditionsSectionProps["item"];
const html = (props: Partial<BookEditionsSectionProps>) =>
  renderToStaticMarkup(createElement(BookEditionsSection, { item, ...props }));

describe("BookEditionsSection", () => {
  it("shows nothing on a page without another edition, until « + Autre édition »", () => {
    expect(html({})).toBe("");
    const picker = html({ pickerOpen: true });
    expect(picker).toContain("<dialog");
    expect(picker).toContain("Titre du livre");
    expect(picker).not.toContain("Autres éditions");
  });
});
