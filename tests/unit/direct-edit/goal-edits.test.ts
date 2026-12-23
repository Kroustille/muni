import { beforeEach, describe, expect, it } from "vitest";

import { mergeUndo } from "@/application/direct-edit/direct-edits";
import {
  followEdit,
  goalEdit,
  periodEdit,
  type GoalFieldEdit,
} from "@/application/direct-edit/goal-edits";
import { EditTargetGoneError } from "@/application/direct-edit/types";
import type { Goal } from "@/domain/goal";

import { buildGoal } from "../memories-growth/fixtures";
import { editWorld } from "./fixtures";

/** 028 FR-016: a goal's page writes what its form wrote (SC-010), and undoes it exactly. TODAY is 2026-12-22. */

const goal = buildGoal({ startDate: "2026-12-01", endDate: "2026-12-31", reflection: "Le soir." });
const { id } = goal;

let world: ReturnType<typeof editWorld>;
beforeEach(() => {
  world = editWorld();
  world.goalStore.rows.set(id, goal);
});

const stored = () => world.goalStore.rows.get(id)!;
const values = ({ fieldsUpdatedAt: _stamps, ...rest }: Goal) => rest;
const seed = (more: Partial<Goal>) => world.goalStore.rows.set(id, { ...goal, ...more });

describe("a goal's page", () => {
  it.each<[string, GoalFieldEdit, Partial<Goal>]>([
    ["title", goalEdit(id, () => ({ title: " Lire " })), { title: "Lire" }],
    ["réflexion", goalEdit(id, () => ({ reflection: null })), { reflection: null }],
    ["status", goalEdit(id, () => ({ status: "archived" })), { status: "archived" }],
    [
      "period",
      periodEdit(id, { periodKind: "week" }),
      { periodKind: "week", startDate: "2026-12-21", endDate: "2026-12-27" },
    ],
    [
      "custom period",
      periodEdit(id, { periodKind: "custom", startDate: "2026-12-05", endDate: "2027-01-24" }),
      { periodKind: "custom", startDate: "2026-12-05", endDate: "2027-01-24" },
    ],
    [
      "metric and target",
      followEdit(id, { targetKind: "domain_count", metric: "movies", target: "5" }),
      { metric: "movies", targetCount: 5 },
    ],
    [
      "check-ins",
      followEdit(id, { targetKind: "checkin_count", metric: "books", target: "3" }),
      { targetKind: "checkin_count", metric: null },
    ],
    [
      "done",
      followEdit(id, { targetKind: "done", metric: "books", target: "3" }),
      { targetKind: "done", metric: null, targetCount: null },
    ],
  ])("changes its %s, stamps only that, and « Annuler » is exact", async (_, edit, after) => {
    const applied = (await world.edits.apply(edit))!;
    expect(values(stored())).toEqual({ ...values(goal), ...after });
    expect(Object.keys(stored().fieldsUpdatedAt).sort()).toEqual(Object.keys(after).sort());
    expect(await world.goalStore.outbox()).toEqual([id]);
    await world.edits.undo(applied.undo);
    expect(values(stored())).toEqual(values(goal));
  });

  it.each([
    ["one date", periodEdit(id, { periodKind: "custom", startDate: "2026-12-05", endDate: "" })],
    [
      "dates the wrong way round",
      periodEdit(id, { periodKind: "custom", startDate: "2027-01-05", endDate: "2026-12-31" }),
    ],
    ["no number", followEdit(id, { targetKind: "domain_count", metric: "movies", target: "" })],
    ["half a book", followEdit(id, { targetKind: "domain_count", metric: "books", target: "2.5" })],
    ["zero", followEdit(id, { targetKind: "checkin_count", metric: "books", target: "0" })],
  ])("writes nothing with %s", async (_, edit) => {
    await expect(world.edits.apply(edit)).rejects.toMatchObject({ name: "GoalError" });
    expect(stored()).toBe(goal);
    expect(await world.goalStore.outbox()).toEqual([]);
  });

  it("undoes a past preset period to its own dates, not to today's", async () => {
    seed({ startDate: "2026-07-01", endDate: "2026-07-31" });
    const before = values(stored());
    const applied = (await world.edits.apply(periodEdit(id, { periodKind: "week" })))!;
    expect(stored()).toMatchObject({ startDate: "2026-06-29", endDate: "2026-07-05" });
    await world.edits.undo(applied.undo);
    expect(values(stored())).toEqual(before);
  });

  it("undoes a group whole, whatever another device changed in it since", async () => {
    const applied = (await world.edits.apply(
      periodEdit(id, { periodKind: "custom", startDate: "2026-12-05", endDate: "2026-12-31" }),
    ))!;
    seed({ periodKind: "custom", startDate: "2026-12-05", endDate: "2027-02-28" });
    await world.edits.undo(applied.undo);
    expect(values(stored())).toEqual(values(goal));
  });

  it("undoes several changes of one sheet at once", async () => {
    const first = (await world.edits.apply(
      followEdit(id, { targetKind: "done", metric: "books", target: "3" }),
    ))!;
    const next = (await world.edits.apply(
      followEdit(id, { targetKind: "checkin_count", metric: "books", target: "8" }),
    ))!;
    await world.edits.undo(mergeUndo(first.undo, next.undo));
    expect(values(stored())).toEqual(values(goal));
  });

  it("is deleted, restored, and refused once gone", async () => {
    const owner = { kind: "goal" as const, id };
    const undo = await world.edits.remove(owner);
    expect(stored().deletedAt).not.toBeNull();
    await expect(world.edits.apply(goalEdit(id, () => ({ title: "x" })))).rejects.toBeInstanceOf(
      EditTargetGoneError,
    );
    expect(await world.edits.textOf({ owner, field: "reflection" })).toEqual({
      state: "deleted",
      text: "Le soir.",
    });
    await world.edits.undo(undo);
    expect(stored().deletedAt).toBeNull();
  });
});
