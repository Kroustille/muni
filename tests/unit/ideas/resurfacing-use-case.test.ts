import { beforeEach, describe, expect, it, vi } from "vitest";

import { createIdeaUseCases } from "@/application/ideas/idea-use-cases";
import {
  createResurfacingUseCase,
  type ResurfacingUseCase,
} from "@/application/ideas/resurfacing-use-case";
import { createItemUseCases } from "@/application/items";
import type { Item } from "@/domain/item";

import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { addDays, FIXED_NOW, TODAY } from "./fixtures";

/**
 * 021 T2137: the resurfacing use case reads every idea row (deleted ones included), claims a new
 * pick with one write, and answers the card with one write each, undo included.
 */

function setup() {
  const repository = new InMemoryItemRepository();
  let clock = FIXED_NOW;
  let counter = 0;
  const items = createItemUseCases({
    repository,
    idGenerator: {
      newId: () => `00000021-0000-4000-8000-${String(++counter).padStart(12, "0")}`,
    },
    now: () => clock,
  });
  const ideas = createIdeaUseCases({ items });
  const updateItem = vi.spyOn(items, "updateItem");
  const resurfacing = createResurfacingUseCase({ ideas, items, timeZone: "Europe/Paris" });

  async function note(text: string, createdAt: string): Promise<Item> {
    const saved = clock;
    clock = Date.parse(createdAt);
    const idea = await ideas.createIdea({ text });
    clock = saved;
    return idea;
  }

  /** Every item row, deleted ones included: what Aujourd'hui reads. */
  const allRows = () => repository.query({ includeDeleted: true });

  return { repository, items, ideas, resurfacing, updateItem, note, allRows };
}

let ctx: ReturnType<typeof setup>;
let resurfacing: ResurfacingUseCase;

beforeEach(async () => {
  ctx = setup();
  resurfacing = ctx.resurfacing;
  await ctx.repository.meta.set("deviceId", "device-a");
});

/** Patches written through `updateItem`, as lists of field names. */
function writtenFields(): string[][] {
  return ctx.updateItem.mock.calls.map(([, patch]) => Object.keys(patch).sort());
}

describe("resurface", () => {
  it("shows the rule's pick, claims it with one write, then shows it again without writing", async () => {
    await ctx.note("Trop jeune", `${addDays(TODAY, -10)}T10:00:00.000Z`);
    const older = await ctx.note("Randonnée du lac", `${addDays(TODAY, -50)}T10:00:00.000Z`);
    await ctx.note("Plus récente", `${addDays(TODAY, -35)}T10:00:00.000Z`);

    const first = await resurfacing.resurface(await ctx.allRows(), TODAY);
    expect(first).toMatchObject({ ageDays: 50, notedOn: addDays(TODAY, -50), today: TODAY });
    expect(first!.item.id).toBe(older.id);
    expect(first!.item.resurfacedOn).toBe(TODAY);
    expect(writtenFields()).toEqual([["resurfacedOn"]]);
    expect((await ctx.items.getItem(older.id))!.resurfacedOn).toBe(TODAY);

    ctx.updateItem.mockClear();
    const second = await resurfacing.resurface(await ctx.allRows(), TODAY);
    expect(second!.item.id).toBe(older.id);
    expect(ctx.updateItem).not.toHaveBeenCalled();
  });

  it("writes nothing when the rule says none", async () => {
    await ctx.note("Trop jeune", `${addDays(TODAY, -10)}T10:00:00.000Z`);
    expect(await resurfacing.resurface(await ctx.allRows(), TODAY)).toBeNull();
    expect(ctx.updateItem).not.toHaveBeenCalled();
  });

  it("ignores items that are not ideas", async () => {
    await ctx.items.createItem("book", "Dune");
    expect(await resurfacing.resurface(await ctx.allRows(), TODAY)).toBeNull();
    expect(ctx.updateItem).not.toHaveBeenCalled();
  });

  it("dates an idea on its Europe/Paris day: 23:30 UTC is already the next day", async () => {
    // 2026-11-19 23:30 UTC is 2026-11-20 00:30 in Paris: 20 days before D, too young.
    await ctx.note("Noté tard le soir", "2026-11-19T23:30:00.000Z");
    expect(await resurfacing.resurface(await ctx.allRows(), TODAY)).toBeNull();
    // The next day it is 21 days old.
    const next = await resurfacing.resurface(await ctx.allRows(), addDays(TODAY, 1));
    expect(next).toMatchObject({ ageDays: 21, notedOn: "2026-11-20" });
  });

  it("counts deleted rows: an idea deleted after it was claimed today leaves the day empty", async () => {
    const shown = await ctx.note("Montrée puis supprimée", `${addDays(TODAY, -40)}T10:00:00.000Z`);
    await ctx.note("Autre", `${addDays(TODAY, -45)}T10:00:00.000Z`);
    await ctx.ideas.claimResurfacedIdea(shown.id, TODAY);
    await ctx.items.deleteItem(shown.id);
    ctx.updateItem.mockClear();

    expect(await resurfacing.resurface(await ctx.allRows(), TODAY)).toBeNull();
    expect(ctx.updateItem).not.toHaveBeenCalled();
    // Without the deleted row the other idea would have been claimed.
    const liveOnly = (await ctx.allRows()).filter((item) => item.deletedAt === null);
    expect(await resurfacing.resurface(liveOnly, TODAY)).not.toBeNull();
  });
});

describe("answer", () => {
  async function shownIdea(): Promise<Item> {
    await ctx.note("Randonnée du lac", `${addDays(TODAY, -50)}T10:00:00.000Z`);
    const today = await resurfacing.resurface(await ctx.allRows(), TODAY);
    ctx.updateItem.mockClear();
    return today!.item;
  }

  it("« Réalisée » writes the state, and its undo writes it back", async () => {
    const idea = await shownIdea();
    const undo = await resurfacing.answer(idea.id, "realize", TODAY);
    expect((await ctx.items.getItem(idea.id))!.status).toBe("realized");
    expect(await resurfacing.resurface(await ctx.allRows(), TODAY)).toBeNull();

    await undo();
    expect((await ctx.items.getItem(idea.id))!.status).toBe("open");
    expect(writtenFields()).toEqual([["status"], ["status"]]);
    // The card comes back, without a new claim.
    ctx.updateItem.mockClear();
    expect((await resurfacing.resurface(await ctx.allRows(), TODAY))!.item.id).toBe(idea.id);
    expect(ctx.updateItem).not.toHaveBeenCalled();
  });

  it("« Archiver » writes the state, and its undo writes it back", async () => {
    const idea = await shownIdea();
    const undo = await resurfacing.answer(idea.id, "archive", TODAY);
    expect((await ctx.items.getItem(idea.id))!.status).toBe("archived");
    await undo();
    expect((await ctx.items.getItem(idea.id))!.status).toBe("open");
    expect(writtenFields()).toEqual([["status"], ["status"]]);
  });

  it("« Plus tard » snoozes for 30 days, and its undo restores the previous value", async () => {
    const idea = await shownIdea();
    const undo = await resurfacing.answer(idea.id, "later", TODAY);
    expect((await ctx.items.getItem(idea.id))!.snoozedUntil).toBe(addDays(TODAY, 30));
    expect(await resurfacing.resurface(await ctx.allRows(), TODAY)).toBeNull();

    await undo();
    expect((await ctx.items.getItem(idea.id))!.snoozedUntil).toBeNull();
    expect(writtenFields()).toEqual([["snoozedUntil"], ["snoozedUntil"]]);
  });

  it("refuses an item that is not an idea", async () => {
    const book = await ctx.items.createItem("book", "Dune");
    await expect(resurfacing.answer(book.id, "later", TODAY)).rejects.toThrow();
  });
});
