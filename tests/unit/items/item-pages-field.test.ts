import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FieldEdit } from "@/application/direct-edit/types";
import type { DirectNumberProps } from "@/components/direct-edit/direct-number";
import { ItemPagesField, parsePage } from "@/components/items/item-pages-field";
import { newItem, type Item } from "@/domain/item";

const seen = vi.hoisted(() => ({
  props: null as DirectNumberProps | null,
  edits: [] as FieldEdit[],
  failure: null as Error | null,
}));

vi.mock("@/components/direct-edit/direct-number", () => ({
  DirectNumber: (props: DirectNumberProps) => {
    seen.props = props;
    return null;
  },
}));
vi.mock("@/components/direct-edit/direct-edit-scope", () => ({
  useDirectEdit: () => ({
    async apply(edit: FieldEdit) {
      if (seen.failure !== null) throw seen.failure;
      seen.edits.push(edit);
      return null;
    },
  }),
}));

/** 028 T2851: the page reached, typed in place. */

const book = (more: Partial<Item> = {}): Item => ({
  ...newItem({
    id: "00000000-0000-4000-8000-000000000001",
    type: "book",
    title: "Dune",
    createdAt: "2026-01-01T00:00:00.000Z",
  }),
  status: "reading",
  pagesRead: 212,
  pageCount: 336,
  ...more,
});

function field(item: Item): { props: DirectNumberProps; html: string } {
  const html = renderToStaticMarkup(createElement(ItemPagesField, { item }) as ReactElement);
  return { props: seen.props!, html };
}
/** What the last commit writes on `current`. */
const written = (current: Item) => {
  const edit = seen.edits.at(-1)!;
  if (edit.owner.kind !== "item") throw new Error("not an item");
  return (edit.change as (item: Item) => object)(current);
};
/** What is typed is parsed, then committed. */
async function type(item: Item, text: string): Promise<object> {
  const { props } = field(item);
  await props.onCommit(props.parse(text) as number);
  return written(item);
}

beforeEach(() => {
  seen.edits.length = 0;
  seen.failure = null;
});

describe("the page reached", () => {
  it("reads with the total and its bar, or alone when the total isn't known", () => {
    expect(field(book()).props.read(212)).toBe("p. 212 sur 336");
    expect(field(book()).html).toContain('aria-valuenow="63"');
    expect(field(book({ pageCount: null })).props.read(212)).toBe("p. 212");
    expect(field(book({ pageCount: null })).html).not.toContain("progressbar");
  });

  it("reads as page 0 before the first one, so it can be touched", () => {
    expect(field(book({ pagesRead: null })).props.value).toBe(0);
  });

  it("steps by one within the book", () => {
    expect(field(book()).props.step).toMatchObject({ less: 211, more: 213 });
    expect(field(book({ pagesRead: null })).props.step).toMatchObject({ less: null, more: 1 });
    expect(field(book({ pagesRead: 336 })).props.step).toMatchObject({ less: 335, more: null });
    expect(field(book({ pageCount: null })).props.step).toMatchObject({ more: 213 });
  });

  it("refuses a page above the total, or that isn't one, and says why", () => {
    expect(parsePage("336", 336)).toBe(336);
    expect(parsePage("337", 336)).toEqual({ error: "Ce livre a 336 pages." });
    expect(parsePage("9999", null)).toBe(9999);
    expect(parsePage("-1", 336)).toEqual({ error: "Nombre de pages invalide." });
    expect(parsePage("douze", 336)).toEqual({ error: "Nombre de pages invalide." });
  });

  it("writes the page typed", async () => {
    expect(await type(book(), " 240 ")).toEqual({ pagesRead: 240 });
  });

  it("clears the page when emptied, and writes « 0 » when typed", async () => {
    expect(await type(book(), "")).toEqual({ pagesRead: null });
    expect(await type(book(), "0")).toEqual({ pagesRead: 0 });
  });

  it("writes nothing for the same page, nor on a book that isn't being read any more", async () => {
    expect(await type(book(), "212")).toEqual({});
    await type(book(), "240");
    expect(written(book({ status: "to_read", pagesRead: null }))).toEqual({});
  });

  it("lets the field say that it failed", async () => {
    seen.failure = new Error("no room");
    await expect(field(book()).props.onCommit(213)).rejects.toThrow("no room");
  });
});
