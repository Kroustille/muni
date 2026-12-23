import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FieldEdit } from "@/application/direct-edit/types";
import { QuoteDirect, type QuoteDirectProps } from "@/components/items/quote-direct";
import { quoteEdit, quoteName, shownQuotes } from "@/components/items/quote-edits";
import type { BookQuote } from "@/domain/book-quote";
import type { MovieQuote } from "@/domain/movie-quote";
import { t } from "@/i18n";

import { editWorld } from "../direct-edit/fixtures";

const scope = vi.hoisted(() => ({ openField: null as string | null }));

vi.mock("@/composition/client", () => ({
  getDirectEdits: async () => ({}),
  getUnfinishedTexts: () => ({ keep() {}, flush() {}, forget() {}, leftovers: async () => [] }),
}));
vi.mock("@/components/direct-edit/direct-edit-scope", () => ({
  DirectEditScope: ({ children }: { children: unknown }) => children,
  useDirectEdit: () => ({
    owner: { kind: "book_quote", id: "q1" },
    openField: scope.openField,
    open() {},
    shut() {},
    show() {},
  }),
  useFieldTools: () => ({ resumed: undefined, applyEdit: async () => null, tell() {} }),
}));

/** 028 T2853: a citation and its page, edited where they are read. */

const BOOK = { kind: "book_quote", id: "q1" } as const;
const FILM = { kind: "movie_quote", id: "q1" } as const;

const patchOf = (edit: ReturnType<typeof quoteEdit>) => {
  if ("error" in edit) return edit;
  return (edit.change as (current: BookQuote & MovieQuote) => unknown)(
    {} as BookQuote & MovieQuote,
  );
};

describe("the words and the page of a citation", () => {
  it("are one edit, trimmed, with an empty page left empty", () => {
    expect(patchOf(quoteEdit(BOOK, " Un\ndeux ", " 112 "))).toEqual({
      text: "Un\ndeux",
      page: 112,
    });
    expect(patchOf(quoteEdit(BOOK, "Un", ""))).toEqual({ text: "Un", page: null });
    expect(patchOf(quoteEdit(FILM, "Un", " Au bar "))).toEqual({ text: "Un", context: "Au bar" });
    expect(patchOf(quoteEdit(FILM, "Un", " "))).toEqual({ text: "Un", context: null });
  });

  it("without words, the old ones are back", () => {
    expect(quoteEdit(BOOK, " \n ", "112")).toEqual({
      error: t("edit.quote.blank"),
      giveBack: true,
    });
  });

  it("keep what was typed when it can't be saved, and say why", () => {
    expect(quoteEdit(BOOK, "a".repeat(4_001), "")).toEqual({ error: t("edit.quote.tooLong") });
    expect(quoteEdit(FILM, "Un", "a".repeat(501))).toEqual({
      error: t("edit.quote.contextTooLong"),
    });
    for (const page of ["0", "-3", "douze", "12,5"])
      expect(quoteEdit(BOOK, "Un", page)).toEqual({ error: t("edit.quote.page") });
  });

  it("are saved together, put back together, and come back once deleted", async () => {
    const { edits, items, bookQuotes } = editWorld();
    const book = await items.createItem("book", "L'Anomalie");
    const { id } = await bookQuotes.addQuote(book.id, { text: "Avant", page: 3 });
    const owner = { kind: "book_quote", id } as const;
    const stored = async () =>
      (await bookQuotes.listQuotes(book.id)).map(({ text, page }) => ({ text, page }));

    const applied = await edits.apply(quoteEdit(owner, "Après", "4") as FieldEdit);
    expect(await stored()).toEqual([{ text: "Après", page: 4 }]);
    expect(await edits.apply(quoteEdit(owner, "Après ", "4") as FieldEdit)).toBeNull();

    const removal = await edits.remove(owner);
    expect(await stored()).toEqual([]);
    await edits.undo(removal);
    expect(await stored()).toEqual([{ text: "Après", page: 4 }]);
    await edits.undo(applied!.undo);
    expect(await stored()).toEqual([{ text: "Avant", page: 3 }]);
  });
});

describe("the list", () => {
  const [a, b, c] = [{ id: "a" }, { id: "b" }, { id: "c" }];

  it("keeps in its place a citation deleted elsewhere while it is edited", () => {
    expect(shownQuotes([a, c], [a, b, c], "b")).toEqual([a, b, c]);
    expect(shownQuotes([], [a], "a")).toEqual([a]);
  });

  it("is the stored one otherwise", () => {
    expect(shownQuotes([a, c], [a, b, c], null)).toEqual([a, c]);
    expect(shownQuotes([a, b, c], [a, b], "b")).toEqual([a, b, c]);
    expect(shownQuotes([a], [], "book")).toEqual([a]);
  });

  it("names each citation by its first words", () => {
    expect(quoteName("Le pire\nn'est jamais certain.")).toBe(
      "la citation « Le pire n'est jamais certain. »",
    );
    expect(quoteName("Il faut savoir veiller sur ce qui compte vraiment.")).toBe(
      "la citation « Il faut savoir veiller sur ce qui… »",
    );
  });
});

describe("a citation on the page", () => {
  const render = (
    quote: Partial<QuoteDirectProps["quote"]> = {},
    kind: QuoteDirectProps["kind"] = "book_quote",
  ) =>
    renderToStaticMarkup(
      createElement(QuoteDirect as FunctionComponent<QuoteDirectProps>, {
        kind,
        quote: { id: "q1", text: "Le pire", secondary: "112", ...quote },
        meta: (page) => (page === "" ? null : `p. ${page}`),
        color: "red",
        wordsLeft: false,
        onRemoved() {},
      }),
    );
  const count = (html: string, testId: string) => html.split(`data-testid="${testId}"`).length - 1;

  beforeEach(() => {
    scope.openField = null;
  });

  it("reads as today, with one button to edit it and no « Supprimer »", () => {
    const html = render();
    expect(html).toContain('data-field="quote:q1" data-pattern="pair"');
    expect(html.replace(/<[^>]*>/gu, "")).toContain("«\u00a0Le pire\u00a0»p. 112");
    expect(count(html, "edit-open")).toBe(1);
    expect(html).toContain("Modifier la citation « Le pire »");
    expect(html).not.toContain("edit-remove");
    expect(html).not.toContain("<textarea");
  });

  it("shows no page when it has none", () => {
    expect(render({ secondary: "" })).not.toContain("<figcaption");
  });

  it("opens on its words and its page, with « Supprimer » and « OK » under it", () => {
    scope.openField = "quote:q1";
    const html = render({ secondary: "" });
    expect(count(html, "edit-input")).toBe(2);
    expect(html).toMatch(/<textarea[^>]*aria-label="Citation"[^>]*>Le pire<\/textarea>/u);
    expect(html).toMatch(/<input[^>]*inputMode="numeric"[^>]*aria-label="Page"/u);
    expect(count(html, "edit-remove")).toBe(1);
    expect(count(html, "edit-ok")).toBe(1);
    expect(html).not.toContain('data-testid="edit-open"');
  });

  it("open, says « p. » beside the number, outside the value and for the eyes only", () => {
    const mark = /<span aria-hidden="true"[^>]*>p\.<\/span><input[^>]*aria-label="Page"/u;
    expect(render()).not.toMatch(mark);
    scope.openField = "quote:q1";
    const html = render();
    expect(html).toMatch(mark);
    expect(html).toMatch(/<input[^>]*value="112"/u);
    expect(render({ secondary: "" })).toMatch(mark);
    const film = render({ secondary: "Au bar" }, "movie_quote");
    expect(film).toContain('value="Au bar"');
    expect(film).not.toContain("p.</span>");
  });

  it("only the touched one is open", () => {
    scope.openField = "quote:other";
    expect(render()).not.toContain("edit-remove");
  });
});
