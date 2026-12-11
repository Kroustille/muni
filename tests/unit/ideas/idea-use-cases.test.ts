import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createIdeaUseCases,
  IdeaTextError,
  type IdeaUseCases,
} from "@/application/ideas/idea-use-cases";
import { createItemUseCases, type ItemUseCases } from "@/application/items";

import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { FIXED_NOW, TODAY } from "./fixtures";

/** 021 T2112: the idea use cases are local item writes (offline), with the text pair stamped together. */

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
  const updateItem = vi.spyOn(items, "updateItem");
  const ideas = createIdeaUseCases({ items });
  return {
    repository,
    items,
    ideas,
    updateItem,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

let ctx: ReturnType<typeof setup>;
let ideas: IdeaUseCases;
let items: ItemUseCases;

beforeEach(async () => {
  ctx = setup();
  ideas = ctx.ideas;
  items = ctx.items;
  await ctx.repository.meta.set("deviceId", "device-a");
});

describe("createIdea", () => {
  it("stores the normalised text, the derived title and the open state, offline", async () => {
    const idea = await ideas.createIdea({ text: "\n  Repeindre le banc\r\n\r\nen bleu  \n" });
    expect(idea).toMatchObject({
      type: "idea",
      title: "Repeindre le banc",
      notes: "Repeindre le banc\n\nen bleu",
      status: "open",
      resurfacedOn: null,
      snoozedUntil: null,
      createdAt: new Date(FIXED_NOW).toISOString(),
    });
    expect(await items.getItem(idea.id)).toEqual(idea);
    expect(await ctx.repository.outbox()).toEqual([idea.id]);
  });

  it("stamps the title and the text with one stamp", async () => {
    const idea = await ideas.createIdea({ text: "Un titre\nun corps" });
    expect(idea.fieldsUpdatedAt.title).toBeDefined();
    expect(idea.fieldsUpdatedAt.notes).toBe(idea.fieldsUpdatedAt.title);
  });

  it.each([
    ["", "empty"],
    [" \n\t ", "empty"],
    ["x".repeat(50_001), "too_long"],
  ])("refuses %j (%s) and stores nothing", async (text, code) => {
    await expect(ideas.createIdea({ text })).rejects.toMatchObject({ code });
    await expect(ideas.createIdea({ text })).rejects.toBeInstanceOf(IdeaTextError);
    expect(await ctx.repository.query({ includeDeleted: true })).toEqual([]);
  });
});

describe("updateIdeaText", () => {
  it("stamps the title and the text together even when the first line is unchanged (FR-014)", async () => {
    const idea = await ideas.createIdea({ text: "Titre\nancien corps" });
    ctx.advance(60_000);
    const updated = await ideas.updateIdeaText(idea.id, "Titre\nnouveau corps");
    expect(updated.title).toBe("Titre");
    expect(updated.notes).toBe("Titre\nnouveau corps");
    expect(updated.fieldsUpdatedAt.notes).not.toBe(idea.fieldsUpdatedAt.notes);
    expect(updated.fieldsUpdatedAt.title).toBe(updated.fieldsUpdatedAt.notes);
  });

  it("follows the new first line", async () => {
    const idea = await ideas.createIdea({ text: "Ancien titre\ncorps" });
    const updated = await ideas.updateIdeaText(idea.id, "Nouveau titre\ncorps");
    expect(updated.title).toBe("Nouveau titre");
  });

  it("writes nothing when the normalised text is unchanged", async () => {
    const idea = await ideas.createIdea({ text: "Titre\ncorps" });
    await ctx.repository.clearOutbox([idea.id]);
    const outboxBefore = await ctx.repository.outbox();
    const same = await ideas.updateIdeaText(idea.id, "  Titre\r\ncorps \n");
    expect(same).toEqual(idea);
    expect(await ctx.repository.outbox()).toEqual(outboxBefore);
  });

  it.each([
    ["  \n", "empty"],
    ["y".repeat(50_001), "too_long"],
  ])("refuses %j (%s) and keeps the text", async (text, code) => {
    const idea = await ideas.createIdea({ text: "Titre" });
    await expect(ideas.updateIdeaText(idea.id, text)).rejects.toMatchObject({ code });
    expect((await items.getItem(idea.id))?.notes).toBe("Titre");
  });

  it("never touches the state, the date noted or the resurfacing marks", async () => {
    const idea = await ideas.createIdea({ text: "Titre" });
    await ideas.setIdeaStatus(idea.id, "archived");
    await ideas.claimResurfacedIdea(idea.id, TODAY);
    await ideas.snoozeIdea(idea.id, TODAY);
    const before = (await items.getItem(idea.id))!;
    const updated = await ideas.updateIdeaText(idea.id, "Autre texte");
    expect(updated).toMatchObject({
      status: "archived",
      createdAt: before.createdAt,
      resurfacedOn: before.resurfacedOn,
      snoozedUntil: before.snoozedUntil,
    });
    expect(updated.fieldsUpdatedAt.status).toBe(before.fieldsUpdatedAt.status);
  });

  it("refuses an item that is not an idea", async () => {
    const book = await items.createItem("book", "Dune");
    await expect(ideas.updateIdeaText(book.id, "Texte")).rejects.toThrow();
  });
});

describe("state and resurfacing writes", () => {
  it("setIdeaStatus writes only the status through updateItem", async () => {
    const idea = await ideas.createIdea({ text: "Titre" });
    ctx.updateItem.mockClear();
    const realized = await ideas.setIdeaStatus(idea.id, "realized");
    expect(ctx.updateItem).toHaveBeenCalledWith(idea.id, { status: "realized" });
    expect(realized.status).toBe("realized");
    expect(realized.fieldsUpdatedAt.notes).toBe(idea.fieldsUpdatedAt.notes);
  });

  it("claimResurfacedIdea writes only resurfacedOn", async () => {
    const idea = await ideas.createIdea({ text: "Titre" });
    ctx.updateItem.mockClear();
    const claimed = await ideas.claimResurfacedIdea(idea.id, TODAY);
    expect(ctx.updateItem).toHaveBeenCalledWith(idea.id, { resurfacedOn: TODAY });
    expect(claimed.resurfacedOn).toBe(TODAY);
  });

  it("snoozeIdea writes today + 30 days, unsnoozeIdea the previous value", async () => {
    const idea = await ideas.createIdea({ text: "Titre" });
    ctx.updateItem.mockClear();
    const snoozed = await ideas.snoozeIdea(idea.id, TODAY);
    expect(ctx.updateItem).toHaveBeenLastCalledWith(idea.id, { snoozedUntil: "2027-01-09" });
    expect(snoozed.snoozedUntil).toBe("2027-01-09");
    const back = await ideas.unsnoozeIdea(idea.id, null);
    expect(ctx.updateItem).toHaveBeenLastCalledWith(idea.id, { snoozedUntil: null });
    expect(back.snoozedUntil).toBeNull();
  });

  it("all work offline: each write is queued for the next sync", async () => {
    const idea = await ideas.createIdea({ text: "Titre" });
    await ideas.setIdeaStatus(idea.id, "realized");
    await ideas.claimResurfacedIdea(idea.id, TODAY);
    await ideas.snoozeIdea(idea.id, TODAY);
    const queued = await ctx.repository.outbox();
    expect(queued).toEqual([idea.id]);
  });
});
