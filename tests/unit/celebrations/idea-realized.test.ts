import { beforeEach, describe, expect, it } from "vitest";

import type { Celebration } from "@/application/celebrations/celebration";
import { createCelebrationQueue } from "@/application/celebrations/celebration-queue";
import { createItemCelebrations } from "@/application/celebrations/item-celebrations";
import {
  createCelebrationTriggers,
  doneKindOf,
  itemChange,
} from "@/application/celebrations/triggers";
import { createIdeaUseCases, type IdeaUseCases } from "@/application/ideas/idea-use-cases";
import { createItemUseCases } from "@/application/items";
import {
  celebrationHref,
  celebrationLine,
  celebrationTitle,
} from "@/components/celebration/celebration-copy";

import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { buildIdea } from "../ideas/fixtures";
import { createFakeClock, createMemorySeenStore } from "./fake-clock";

/** 021 T2141 (US4, SC-009): « Idée réalisée : {titre}. », once per idea and session. */

const NOW = Date.parse("2026-12-10T09:00:00.000Z");
const TODAY = ["2026-12-10"];

function setup() {
  const repository = new InMemoryItemRepository();
  let counter = 0;
  const raw = createItemUseCases({
    repository,
    idGenerator: { newId: () => `00000021-0000-4000-8000-${String(++counter).padStart(12, "0")}` },
    now: () => NOW,
  });
  const time = createFakeClock(NOW);
  const seen = createMemorySeenStore();
  // Timing belongs to celebration-queue.test.ts: here a celebration shows once pushed.
  const queue = createCelebrationQueue({ seen: seen.store, clock: time.clock, settleMs: 0 });
  const shown: Celebration[] = [];
  queue.subscribe(() => {
    const current = queue.current();
    if (current !== null && !shown.some((c) => c === current)) shown.push(current);
  });
  const triggers = createCelebrationTriggers({ queue, now: () => NOW });
  const celebrations = createItemCelebrations(triggers);
  const items = celebrations.wrap(raw);
  const ideas = createIdeaUseCases({ items });
  const settle = async () => {
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return {
    repository,
    raw,
    ideas,
    celebrations,
    triggers,
    queue,
    shown,
    settle,
    advance: time.advance,
  };
}

let ctx: ReturnType<typeof setup>;
let ideas: IdeaUseCases;

beforeEach(async () => {
  ctx = setup();
  ideas = ctx.ideas;
  await ctx.repository.meta.set("deviceId", "device-a");
});

describe("doneKindOf / itemChange for ideas", () => {
  it("names a realised idea, and nothing else", () => {
    expect(doneKindOf(buildIdea({ status: "realized" }))).toBe("idea_realized");
    expect(doneKindOf(buildIdea({ status: "open" }))).toBeNull();
    expect(doneKindOf(buildIdea({ status: "archived" }))).toBeNull();
    expect(
      doneKindOf(buildIdea({ status: "realized", deletedAt: "2026-12-10T08:00:00.000Z" })),
    ).toBeNull();
  });

  it("celebrates entering « Réalisée » from open or archived, retracts leaving it", () => {
    const open = buildIdea({ status: "open" });
    const archived = { ...open, status: "archived" as const };
    const realized = { ...open, status: "realized" as const };
    expect(itemChange(open, realized, TODAY)).toMatchObject({
      type: "celebrate",
      kind: "idea_realized",
      key: `idea_realized:${open.id}`,
    });
    expect(itemChange(archived, realized, TODAY)?.type).toBe("celebrate");
    expect(itemChange(realized, open, TODAY)).toEqual({
      type: "retract",
      key: `idea_realized:${open.id}`,
    });
    expect(itemChange(realized, undefined, TODAY)?.type).toBe("retract");
    expect(itemChange(open, archived, TODAY)).toBeNull();
  });
});

describe("idea_realized through the item use cases", () => {
  it("one celebration with the display title and the idea as target, no second line", async () => {
    const idea = await ideas.createIdea({
      text: "Repeindre le banc du jardin en bleu\nUn bleu passé",
    });
    await ideas.setIdeaStatus(idea.id, "realized");
    await ctx.settle();

    expect(ctx.queue.current()).toEqual({
      key: `idea_realized:${idea.id}`,
      kind: "idea_realized",
      title: "Repeindre le banc du jardin en bleu",
      target: { kind: "item", id: idea.id },
      line: null,
    });
  });

  it("undo before it shows withdraws it", async () => {
    const idea = await ideas.createIdea({ text: "Planter un cerisier" });
    ctx.queue.setBlocked(true);
    await ideas.setIdeaStatus(idea.id, "realized");
    await ideas.setIdeaStatus(idea.id, "open");
    await ctx.settle();
    ctx.queue.setBlocked(false);
    await ctx.settle();
    expect(ctx.queue.current()).toBeNull();
  });

  it("réalisée → ouverte → réalisée in one session shows one toast", async () => {
    const idea = await ideas.createIdea({ text: "Planter un cerisier" });
    await ideas.setIdeaStatus(idea.id, "realized");
    await ctx.settle();
    ctx.advance(10_000);
    await ideas.setIdeaStatus(idea.id, "open");
    await ideas.setIdeaStatus(idea.id, "realized");
    await ctx.settle();
    ctx.advance(10_000);
    await ctx.settle();
    expect(ctx.shown.filter((c) => c.kind === "idea_realized")).toHaveLength(1);
  });

  it("a bulk update and a synced change never celebrate", async () => {
    const first = await ideas.createIdea({ text: "Cours de poterie" });
    const second = await ideas.createIdea({ text: "Herbier" });
    await ctx.celebrations.withoutCelebrations(() => ideas.setIdeaStatus(first.id, "realized"));
    const before = await ctx.raw.getItem(second.id);
    const after = await ctx.raw.updateItem(second.id, { status: "realized" });
    await ctx.triggers.itemWritten(before, after, "sync");
    await ctx.settle();
    expect(ctx.shown).toEqual([]);
    expect(ctx.queue.current()).toBeNull();
  });
});

describe("copy", () => {
  it("« Idée réalisée : {titre}. », opening the idea, with no second line", () => {
    const celebration: Celebration = {
      key: "idea_realized:x",
      kind: "idea_realized",
      title: "Repeindre le banc du jardin en bleu",
      target: { kind: "item", id: "x" },
      line: null,
    };
    expect(celebrationTitle(celebration)).toBe(
      "Idée réalisée : Repeindre le banc du jardin en bleu.",
    );
    expect(celebrationTitle({ ...celebration, title: "Partir où ?" })).toBe(
      "Idée réalisée : Partir où ?",
    );
    expect(celebrationLine(celebration.line)).toBeNull();
    expect(celebrationHref(celebration)).toBe("/items/x");
  });
});
