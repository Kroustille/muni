import { describe, expect, it, vi } from "vitest";

import { followEdit, periodEdit } from "@/application/direct-edit/goal-edits";
import type { UndoPlan } from "@/application/direct-edit/types";
import { createGoalPicks } from "@/components/progression/goal-picks";

import { editWorld } from "../direct-edit/fixtures";
import { buildGoal } from "./fixtures";

/** 028 FR-015, FR-016: one opening of a goal's sheet, one toast. */
const goal = buildGoal({ startDate: "2026-12-01", endDate: "2026-12-31" });
const { id } = goal;

function opened() {
  const { edits, goalStore } = editWorld();
  goalStore.rows.set(id, goal);
  const show = vi.fn<(undo: UndoPlan, message: string) => void>();
  const picks = createGoalPicks({
    apply: async (edit) => (await edits.apply(edit))?.undo ?? null,
    show,
    stored: async () => goalStore.rows.get(id),
    message: "Suivi modifié",
  });
  return { picks, show, edits, stored: () => goalStore.rows.get(id)! };
}

const books = (target: string) =>
  followEdit(id, { targetKind: "domain_count", metric: "books", target });
const done = followEdit(id, { targetKind: "done", metric: "books", target: "" });

describe("a goal's sheet", () => {
  it("says it once, on closing, and undoes everything", async () => {
    const { picks, show, edits, stored } = opened();
    await picks.pick(done);
    await picks.pick(books("7"));
    expect(show).not.toHaveBeenCalled();
    await picks.closed();
    expect(show).toHaveBeenCalledTimes(1);
    const [undo, message] = show.mock.calls[0]!;
    expect(message).toBe("Suivi modifié");
    await edits.undo(undo);
    expect(stored()).toMatchObject({ targetKind: "domain_count", metric: "books", targetCount: 3 });
  });

  it("says nothing when the goal ends as it was", async () => {
    const { picks, show } = opened();
    await picks.pick(done);
    await picks.pick(books("3"));
    await picks.closed();
    await picks.pick(
      periodEdit(id, { periodKind: "custom", startDate: "2026-12-01", endDate: "2026-12-31" }),
    );
    await picks.pick(periodEdit(id, { periodKind: "month" }));
    await picks.closed();
    expect(show).not.toHaveBeenCalled();
  });

  it("refuses an incomplete group, keeps the last complete one, and goes on", async () => {
    const { picks, show, stored } = opened();
    await picks.pick(books("5"));
    await expect(picks.pick(books(""))).rejects.toMatchObject({ code: "target_required" });
    expect(stored().targetCount).toBe(5);
    await picks.pick(books("6"));
    await picks.closed();
    expect(stored().targetCount).toBe(6);
    expect(show).toHaveBeenCalledTimes(1);
  });

  it("waits for a pick given while it closes, and starts afresh after", async () => {
    const { picks, show, stored } = opened();
    const closing = picks.closed();
    void picks.pick(books("9"));
    await closing;
    expect(stored().targetCount).toBe(9);
    expect(show).toHaveBeenCalledTimes(1);
    await picks.closed();
    expect(show).toHaveBeenCalledTimes(1);
  });
});
