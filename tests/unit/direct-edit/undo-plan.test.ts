import { describe, expect, it } from "vitest";

import { mergeUndo } from "@/application/direct-edit/direct-edits";
import type { OwnerRef, UndoStep } from "@/application/direct-edit/types";

const dinner: OwnerRef = { kind: "souvenir", id: "s1" };
const book: OwnerRef = { kind: "item", id: "s1" };
const fields = (owner: OwnerRef, values: Record<string, unknown>): UndoStep => ({
  kind: "fields",
  owner,
  values,
});
const unused = (id: string): UndoStep => ({ kind: "remove_if_unused", entity: "person", id });

describe("mergeUndo", () => {
  it("keeps the first value of each field, one step per thing", () => {
    expect(
      mergeUndo(
        [fields(dinner, { title: "Dîner", mood: null })],
        [fields(dinner, { title: "Dîner chez", body: "…" }), fields(book, { title: "La Peste" })],
      ),
    ).toEqual([
      fields(dinner, { title: "Dîner", mood: null, body: "…" }),
      fields(book, { title: "La Peste" }),
    ]);
  });

  it("adds up what was created, removed after the values that named it are back", () => {
    expect(
      mergeUndo(
        [fields(dinner, { links: [] }), unused("p1")],
        [fields(dinner, { links: ["p1"] }), unused("p2"), unused("p1")],
      ),
    ).toEqual([fields(dinner, { links: [] }), unused("p1"), unused("p2")]);
  });

  it("brings a removed thing back before its values", () => {
    const restore: UndoStep = { kind: "restore", owner: dinner };
    expect(mergeUndo([fields(dinner, { title: "Dîner" })], [restore])).toEqual([
      restore,
      fields(dinner, { title: "Dîner" }),
    ]);
  });
});
