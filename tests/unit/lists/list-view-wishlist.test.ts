import { describe, expect, it } from "vitest";

import {
  EMPTY_LIST_FILTERS,
  advanceAction,
  buildListGroups,
  defaultListTab,
  gotItPatch,
  isListTabId,
  itemsInTab,
  listTabsFor,
  notOwnedPatch,
  rowMetaParts,
} from "@/application/lists/list-view";
import type { Item } from "@/domain/item";

import { book, movie, wishlisted } from "../wishlist/fixtures";

const TZ = "Europe/Paris";

describe("« Pas chez moi » tab (018)", () => {
  it("sits between « Lus » and « Tous » for books only", () => {
    expect(listTabsFor("book").map((tab) => tab.id)).toEqual([
      "reading",
      "to_read",
      "read",
      "not_owned",
      "all",
    ]);
    expect(listTabsFor("movie").map((tab) => tab.id)).not.toContain("not_owned");
    expect(isListTabId("book", "not_owned")).toBe(true);
    expect(isListTabId("movie", "not_owned")).toBe(false);
  });

  it("lists every book carrying the mention, whatever its status", () => {
    const wished = [
      wishlisted({ status: "to_read" }),
      wishlisted({ status: "read" }),
      wishlisted({ status: "reading" }),
      wishlisted({ status: "paused" }),
    ];
    const others = [book({ status: "to_read" }), book({ status: "read" })];
    const inTab = itemsInTab("book", [...wished, ...others], "not_owned");
    expect(inTab.map((item) => item.id).sort()).toEqual(wished.map((item) => item.id).sort());
  });

  it("reads a stored book without the key as « chez moi »", () => {
    const stored = { ...book() } as Partial<Item>;
    delete stored.notOwned;
    expect(itemsInTab("book", [stored as Item], "not_owned")).toEqual([]);
  });

  it("keeps the other tabs on the status alone", () => {
    const items = [wishlisted({ status: "to_read" }), book({ status: "to_read" })];
    expect(itemsInTab("book", items, "to_read")).toHaveLength(2);
    expect(itemsInTab("book", items, "all")).toHaveLength(2);
  });

  it("opens the remembered « Pas chez moi » tab", () => {
    expect(defaultListTab("book", [book()], "not_owned")).toBe("not_owned");
  });

  it("sorts the tab by date added, newest first, in one group", () => {
    const older = wishlisted({ createdAt: "2026-11-01T10:00:00.000Z", status: "read" });
    const newer = wishlisted({ createdAt: "2026-11-20T10:00:00.000Z" });
    const groups = buildListGroups("book", "not_owned", [older, newer], EMPTY_LIST_FILTERS.sort);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.showHeader).toBe(false);
    expect(groups[0]!.items.map((item) => item.id)).toEqual([newer.id, older.id]);
  });
});

describe("row meta in « Pas chez moi »", () => {
  it("adds « Conseillé par » after the author", () => {
    const item = wishlisted({ author: "Delphine de Vigan", recommendedBy: "Camille" });
    expect(rowMetaParts(item, "not_owned", TZ)).toEqual([
      { kind: "text", value: "Delphine de Vigan" },
      { kind: "recommendedBy", name: "Camille" },
    ]);
  });

  it("shows either part alone when only one is known", () => {
    expect(rowMetaParts(wishlisted({ recommendedBy: "Camille" }), "not_owned", TZ)).toEqual([
      { kind: "recommendedBy", name: "Camille" },
    ]);
    expect(rowMetaParts(wishlisted({ author: "Annie Ernaux" }), "not_owned", TZ)).toEqual([
      { kind: "text", value: "Annie Ernaux" },
    ]);
  });

  it("leaves the other tabs as they were", () => {
    const item = wishlisted({ author: "Delphine de Vigan", recommendedBy: "Camille" });
    expect(rowMetaParts(item, "to_read", TZ)).toEqual([
      { kind: "text", value: "Delphine de Vigan" },
    ]);
  });
});

describe("« Je l'ai »", () => {
  it("is the swipe right of a wishlisted book in « Pas chez moi »", () => {
    expect(advanceAction(wishlisted({ status: "to_read" }), "not_owned")).toEqual({
      kind: "notOwned",
      value: false,
      label: "gotIt",
    });
  });

  it("leaves the swipe of other tabs on the status", () => {
    expect(advanceAction(wishlisted({ status: "to_read" }), "to_read")).toEqual({
      kind: "status",
      to: "reading",
      label: "start",
    });
    expect(advanceAction(wishlisted({ status: "to_read" }))).toMatchObject({ kind: "status" });
    expect(advanceAction(movie({ status: "to_watch" }), "not_owned")).toMatchObject({
      kind: "status",
    });
  });

  it("writes only the mention, with its undo", () => {
    const item = wishlisted({ status: "read", loanedTo: "Léa" });
    expect(gotItPatch(item)).toEqual({ patch: { notOwned: false }, undo: { notOwned: true } });
    expect(notOwnedPatch(book(), true)).toEqual({
      patch: { notOwned: true },
      undo: { notOwned: false },
    });
  });
});
