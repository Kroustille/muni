import { beforeEach, describe, expect, it } from "vitest";

import type { Celebration } from "@/application/celebrations/celebration";
import { createCelebrationQueue } from "@/application/celebrations/celebration-queue";
import { createCompositionCelebrations } from "@/application/celebrations/composition-celebrations";
import {
  createMusicCompositionUseCases,
  type CompositionPatch,
} from "@/application/music-practice/composition";
import type { MetaStore } from "@/application/ports/item-repository";
import { celebrationHref, celebrationTitle } from "@/components/celebration/celebration-copy";
import type { MusicComposition } from "@/domain/music-composition";
import { memorySyncedStore } from "../../helpers/memory-synced-store";
import { createFakeClock, createMemorySeenStore } from "./fake-clock";

/** 022 FR-081, FR-007a, SC-011 (unit part). */

/** Thursday 10 December 2026, 10:00 in Paris. */
let nowMs = Date.parse("2026-12-10T09:00:00.000Z");

function memoryMeta(): MetaStore {
  const data = new Map<string, unknown>();
  return {
    get: async (key) => data.get(key) as never,
    set: async (key, value) => {
      data.set(key, value);
    },
  };
}

function setup(meta: MetaStore = memoryMeta()) {
  const compositions = memorySyncedStore<MusicComposition>();
  let ids = 0;
  const raw = createMusicCompositionUseCases({
    compositions: compositions as never,
    meta,
    idGenerator: { newId: () => `cccccccc-0000-4000-8000-${String(++ids).padStart(12, "0")}` },
    now: () => nowMs,
  });
  const time = createFakeClock(nowMs);
  const seen = createMemorySeenStore();
  const queue = createCelebrationQueue({ seen: seen.store, clock: time.clock, settleMs: 0 });
  const shown: Celebration[] = [];
  queue.subscribe(() => {
    const current = queue.current();
    if (current !== null && !shown.includes(current)) shown.push(current);
  });
  const celebrations = createCompositionCelebrations({ queue, meta, now: () => nowMs });
  const uc = celebrations.wrap(raw);
  const settle = async () => {
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  };
  return { raw, uc, celebrations, queue, shown, settle, meta, advance: time.advance };
}

let ctx: ReturnType<typeof setup>;

beforeEach(() => {
  nowMs = Date.parse("2026-12-10T09:00:00.000Z");
  ctx = setup();
});

describe("composition_finished", () => {
  it("one toast « Composition terminée : {titre}. » that opens the composition", async () => {
    const { id } = await ctx.uc.createComposition({ title: "Lumière basse" });
    await ctx.uc.setStatus(id, "finished");
    await ctx.settle();
    expect(ctx.shown.map((c) => [c.kind, c.key, celebrationTitle(c), celebrationHref(c)])).toEqual([
      [
        "composition_finished",
        `composition_finished:${id}`,
        "Composition terminée : Lumière basse.",
        `/music-practice/compositions/${id}`,
      ],
    ]);
  });

  it("finished → reopened → finished in one session: still one", async () => {
    const { id } = await ctx.uc.createComposition({ title: "Lumière basse" });
    await ctx.uc.setStatus(id, "finished");
    await ctx.settle();
    await ctx.uc.setStatus(id, "in_progress");
    await ctx.settle();
    await ctx.uc.setStatus(id, "finished");
    await ctx.settle();
    expect(ctx.shown).toHaveLength(1);
  });

  it("« Annuler » retracts a celebration still waiting", async () => {
    const { id } = await ctx.uc.createComposition({ title: "Lumière basse" });
    ctx.queue.setBlocked(true);
    await ctx.uc.setStatus(id, "finished");
    await ctx.uc.restoreFields(id, { status: "in_progress", finishedAt: null });
    await ctx.settle();
    ctx.queue.setBlocked(false);
    await ctx.settle();
    expect(ctx.shown).toEqual([]);
  });
});

describe("composition_released", () => {
  it("« Sorti » on an unfinished composition: only « Morceau sorti »", async () => {
    const { id } = await ctx.uc.createComposition({ title: "Nuit claire" });
    await ctx.uc.release(id, { releasedOn: "2026-12-10" });
    await ctx.settle();
    expect(ctx.shown.map((c) => [c.kind, celebrationTitle(c)])).toEqual([
      ["composition_released", "Morceau sorti : Nuit claire."],
    ]);
  });

  it("a future release date: nothing now, one on the first start-up on or after the day", async () => {
    const { id } = await ctx.uc.createComposition({ title: "Nuit claire" });
    await ctx.uc.release(id, { releasedOn: "2026-12-12" });
    await ctx.settle();
    expect(ctx.shown).toEqual([]);

    // Start-up the day before: still nothing.
    nowMs = Date.parse("2026-12-11T09:00:00.000Z");
    let next = setup(ctx.meta);
    await copyRows(ctx, next);
    await next.celebrations.appStarted(next.raw);
    await next.settle();
    expect(next.shown).toEqual([]);

    // On the day: one; the next start-up: none.
    nowMs = Date.parse("2026-12-12T09:00:00.000Z");
    next = setup(ctx.meta);
    await copyRows(ctx, next);
    await next.celebrations.appStarted(next.raw);
    await next.settle();
    expect(next.shown.map((c) => c.key)).toEqual([`composition_released:${id}`]);

    const later = setup(ctx.meta);
    await copyRows(ctx, later);
    await later.celebrations.appStarted(later.raw);
    await later.settle();
    expect(later.shown).toEqual([]);
  });

  it("none for a release day more than 7 days past at start-up", async () => {
    const { id } = await ctx.uc.createComposition({ title: "Nuit claire" });
    await ctx.uc.release(id, { releasedOn: "2026-12-12" });
    nowMs = Date.parse("2026-12-20T09:00:00.000Z");
    const next = setup(ctx.meta);
    await copyRows(ctx, next);
    await next.celebrations.appStarted(next.raw);
    await next.settle();
    expect(next.shown).toEqual([]);
  });

  it("moving the stage back retracts a waiting release", async () => {
    const { id } = await ctx.uc.createComposition({ title: "Nuit claire" });
    ctx.queue.setBlocked(true);
    await ctx.uc.release(id, { releasedOn: "2026-12-10" });
    await ctx.uc.setStage(id, "mastering");
    await ctx.settle();
    ctx.queue.setBlocked(false);
    await ctx.settle();
    expect(ctx.shown).toEqual([]);
  });
});

describe("synced changes", () => {
  it("never celebrate: the raw use cases and the store are not wrapped", async () => {
    const { id } = await ctx.raw.createComposition({ title: "Nuit claire" });
    await ctx.raw.release(id, { releasedOn: "2026-12-10" });
    await ctx.raw.setStatus(id, "finished");
    await ctx.celebrations.appStarted(ctx.raw);
    await ctx.settle();
    expect(ctx.shown).toEqual([]);
  });
});

/** A later start-up of the same device: the same rows. */
async function copyRows(from: ReturnType<typeof setup>, to: ReturnType<typeof setup>) {
  for (const row of await from.raw.listAllCompositions()) await to.raw.upsertComposition(row);
}

describe("a change made in the page (028)", () => {
  const edit = (id: string, patch: CompositionPatch, restoring = false) =>
    ctx.uc.editComposition(id, () => patch, { restoring });
  const kinds = async () => {
    await ctx.settle();
    return ctx.shown.map((celebration) => celebration.kind);
  };

  it("« Terminée » and « Sorti » each celebrate once, the other fields never", async () => {
    const [a, b] = [
      await ctx.uc.createComposition({ title: "Lumière basse" }),
      await ctx.uc.createComposition({ title: "Nuit claire" }),
    ];
    await edit(a.id, { title: "Lumière" });
    expect(await kinds()).toEqual([]);
    await edit(a.id, { status: "finished" });
    await edit(a.id, { finishedAt: "2026-12-08" });
    expect(await kinds()).toEqual(["composition_finished"]);
    ctx.queue.dismiss();
    ctx.advance(1_000);
    await edit(b.id, { stage: "released", releasedOn: "2026-12-10" });
    expect(await kinds()).toEqual(["composition_finished", "composition_released"]);
  });

  it("waits for « Annuler » to go, and says nothing once undone", async () => {
    const { id } = await ctx.uc.createComposition({ title: "Lumière basse" });
    ctx.queue.setBlocked(true);
    await edit(id, { status: "finished" });
    expect(await kinds()).toEqual([]);
    await edit(id, { status: "in_progress", finishedAt: null }, true);
    ctx.queue.setBlocked(false);
    expect(await kinds()).toEqual([]);
  });

  it("undoing « Rouvrir » finishes nothing", async () => {
    const { id } = await ctx.raw.createComposition({ title: "Lumière basse" });
    await ctx.raw.setStatus(id, "finished");
    await edit(id, { status: "in_progress" });
    await edit(id, { status: "finished", finishedAt: "2026-12-10" }, true);
    expect(await kinds()).toEqual([]);
  });
});
