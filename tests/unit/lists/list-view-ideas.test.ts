import { describe, expect, it } from "vitest";

import {
  advanceAction,
  buildListGroups,
  defaultListTab,
  filterOptionsFor,
  itemsInTab,
  listTabsFor,
  rowIndicator,
  rowMetaParts,
  statusChangePatch,
  statusOptionsFor,
} from "@/application/lists/list-view";
import { groupLabelKey, LIST_TAB_KEY } from "@/components/lists/list-config";
import { formatRowMeta } from "@/components/rows/row-parts";
import type { Item } from "@/domain/item";
import { filterItemsForListLocalSearch } from "@/domain/list-local-search";
import { t } from "@/i18n";

import { buildIdea, instantDaysBefore, TODAY } from "../ideas/fixtures";

/** 021 US2 (T2125): the Idées list — tabs, order, meta, swipes and search. */

const PARIS = "Europe/Paris";
const sortDateDesc = { field: "date", order: "desc" } as const;

/** An HLC stamp at 10:00 UTC, `days` before today. */
function stampDaysBefore(days: number, counter = 0): string {
  return `${Date.parse(instantDaysBefore(days))}-${counter}-dev1`;
}

function idea(
  notes: string,
  options: { status?: Item["status"]; notedDaysAgo?: number; stateDaysAgo?: number } = {},
): Item {
  const built = buildIdea({
    notes,
    status: options.status === undefined ? "open" : options.status,
    createdAt: instantDaysBefore(options.notedDaysAgo ?? 0),
  });
  const stateStamp = stampDaysBefore(options.stateDaysAgo ?? options.notedDaysAgo ?? 0);
  return { ...built, fieldsUpdatedAt: { ...built.fieldsUpdatedAt, status: stateStamp } };
}

describe("tabs (FR-018, FR-019)", () => {
  it("are Ouvertes · Réalisées · Archivées", () => {
    expect(listTabsFor("idea").map((tab) => tab.id)).toEqual(["open", "realized", "archived"]);
    expect(listTabsFor("idea").map((tab) => t(LIST_TAB_KEY[tab.id]))).toEqual([
      "Ouvertes",
      "Réalisées",
      "Archivées",
    ]);
  });

  it("always open on « Ouvertes », even after leaving the list on another tab", () => {
    const archived = idea("Archivée", { status: "archived" });
    expect(defaultListTab("idea", [archived], "archived")).toBe("open");
    expect(defaultListTab("idea", [archived], null)).toBe("open");
    expect(defaultListTab("idea", [], "realized")).toBe("open");
  });

  it("puts an idea without a state in « Ouvertes »", () => {
    const open = idea("Ouverte");
    const nullStatus = idea("Sans état", { status: null });
    const realized = idea("Réalisée", { status: "realized" });
    const archived = idea("Archivée", { status: "archived" });
    const all = [open, nullStatus, realized, archived];
    expect(itemsInTab("idea", all, "open")).toEqual([open, nullStatus]);
    expect(itemsInTab("idea", all, "realized")).toEqual([realized]);
    expect(itemsInTab("idea", all, "archived")).toEqual([archived]);
  });
});

describe("order and groups (FR-020)", () => {
  it("lists open ideas newest first, in one group without a heading", () => {
    const older = idea("Plus ancienne", { notedDaysAgo: 9 });
    const newer = idea("Plus récente", { notedDaysAgo: 1 });
    const groups = buildListGroups("idea", "open", [older, newer], sortDateDesc);
    expect(groups).toEqual([{ id: "all", items: [newer, older], showHeader: false }]);
  });

  it("groups réalisées under « Récemment réalisées », by the day they were realised", () => {
    const realisedLongAgo = idea("Réalisée il y a longtemps", {
      status: "realized",
      notedDaysAgo: 2,
      stateDaysAgo: 2,
    });
    const realisedYesterday = idea("Réalisée hier", {
      status: "realized",
      notedDaysAgo: 40,
      stateDaysAgo: 1,
    });
    const groups = buildListGroups(
      "idea",
      "realized",
      [realisedLongAgo, realisedYesterday],
      sortDateDesc,
    );
    expect(groups).toHaveLength(1);
    expect(groups[0]!.id).toBe("recentlyDone");
    expect(groups[0]!.showHeader).toBe(true);
    expect(groups[0]!.items.map((item) => item.notes)).toEqual([
      "Réalisée hier",
      "Réalisée il y a longtemps",
    ]);
    expect(t(groupLabelKey("idea", "recentlyDone")!)).toBe("Récemment réalisées");
  });

  it("lists archivées newest first", () => {
    const older = idea("Archivée ancienne", { status: "archived", notedDaysAgo: 30 });
    const newer = idea("Archivée récente", { status: "archived", notedDaysAgo: 3 });
    const groups = buildListGroups("idea", "archived", [older, newer], sortDateDesc);
    expect(groups[0]!.items).toEqual([newer, older]);
  });

  it("keeps only the date sort in Filtres", () => {
    expect(filterOptionsFor("idea", [idea("Une")])).toMatchObject({
      sortFields: ["date"],
      discovery: false,
      mediaKind: false,
      tags: [],
      collections: [],
      loans: false,
    });
  });
});

describe("row meta and indicator (FR-021)", () => {
  it("says when the idea was noted, realised or archived", () => {
    const open = idea("Ouverte", { notedDaysAgo: 1 });
    const realized = idea("Réalisée", { status: "realized", notedDaysAgo: 30, stateDaysAgo: 0 });
    const archived = idea("Archivée", { status: "archived", notedDaysAgo: 30, stateDaysAgo: 3 });
    expect(formatRowMeta(rowMetaParts(open, "open", PARIS), TODAY)).toBe("notée hier");
    expect(formatRowMeta(rowMetaParts(realized, "realized", PARIS), TODAY)).toBe(
      "réalisée aujourd'hui",
    );
    expect(formatRowMeta(rowMetaParts(archived, "archived", PARIS), TODAY)).toBe(
      "archivée il y a 3 jours",
    );
    expect(
      formatRowMeta(rowMetaParts(idea("Ancienne", { notedDaysAgo: 40 }), "open", PARIS), TODAY),
    ).toBe("notée le 31 oct.");
  });

  it("falls back on the day it was noted when the state has no stamp", () => {
    const realized = idea("Réalisée", { status: "realized", notedDaysAgo: 2 });
    const unstamped = { ...realized, fieldsUpdatedAt: { title: "x", notes: "x" } };
    expect(formatRowMeta(rowMetaParts(unstamped, "realized", PARIS), TODAY)).toBe(
      "réalisée il y a 2 jours",
    );
  });

  it("shows no trailing indicator", () => {
    expect(rowIndicator({ ...idea("Une", { status: "realized" }), rating: 4 })).toBeNull();
  });
});

describe("swipes and the action sheet (FR-022, FR-023)", () => {
  it("swipes an open idea to « Réalisée », the others back to « Ouverte »", () => {
    expect(advanceAction(idea("Ouverte"))).toEqual({
      kind: "status",
      to: "realized",
      label: "realize",
    });
    expect(advanceAction(idea("Sans état", { status: null }))).toEqual({
      kind: "status",
      to: "realized",
      label: "realize",
    });
    for (const status of ["realized", "archived"] as const) {
      expect(advanceAction(idea("Fermée", { status }))).toEqual({
        kind: "status",
        to: "open",
        label: "reopen",
      });
    }
  });

  it("offers the three states in the action sheet", () => {
    expect(statusOptionsFor(idea("Une"))).toEqual(["open", "realized", "archived"]);
  });

  it("writes the state only, and undoes to the previous state", () => {
    expect(statusChangePatch(idea("Une"), "realized", TODAY)).toEqual({
      patch: { status: "realized" },
      undo: { status: "open" },
    });
    expect(statusChangePatch(idea("Une", { status: "archived" }), "open", TODAY)).toEqual({
      patch: { status: "open" },
      undo: { status: "archived" },
    });
  });
});

describe("list search (FR-024)", () => {
  it("matches any word of the text, accents and case ignored", () => {
    const fourthLine = idea("Week-end\nprévoir le train\nréserver\nrandonnée au Pic du Midi");
    const other = idea("Ranger la cave");
    expect(filterItemsForListLocalSearch([fourthLine, other], "pic du midi")).toEqual([fourthLine]);
    expect(filterItemsForListLocalSearch([fourthLine, other], "RANDONNEE")).toEqual([fourthLine]);
    expect(filterItemsForListLocalSearch([fourthLine, other], "cave")).toEqual([other]);
  });
});
