import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import {
  BookEditionsSection,
  EditionsCard,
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

  it("offers one more edition quietly, as « Relier à… » does", () => {
    const siblings = [makeBookLibraryItem({ title: "Dune (poche)" }) as typeof item];
    const card = renderToStaticMarkup(
      createElement(EditionsCard, { item, siblings, onLink() {}, onUnlink() {} }),
    );
    const [, link] = /(<button[^>]*data-testid="edit-change".*?<\/button>)/u.exec(card)!;
    expect(link).toContain('data-variant="quiet"');
    expect(link).toContain("min-h-11");
    expect(link!.replace(/<[^>]*>/gu, "")).toBe("Lier à une édition…");
  });
});
