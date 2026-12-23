import { describe, expect, it } from "vitest";

import { EditTargetGoneError } from "@/application/direct-edit/types";
import { parseGoalTarget } from "@/components/books/reading-goal-section";
import { t } from "@/i18n";

import { editWorld } from "./fixtures";

/** 028 T2897: the year's reading goal, changed and undone through the one door of direct edits. */
const owner = { kind: "reading_goal" as const, id: "2026" };
const to = (targetCount: number | null) => ({ owner, change: () => ({ targetCount }) });

describe("the reading goal edited where it is read", () => {
  it("goes back to the number there was, with a new stamp", async () => {
    const { edits, readingGoals } = editWorld();
    const { fieldsUpdatedAt } = await readingGoals.setAnnualGoal(2026, 12);
    const applied = await edits.apply(to(20));
    expect(applied).toEqual({
      before: { targetCount: 12 },
      undo: [{ kind: "fields", owner, values: { targetCount: 12 } }],
    });
    expect((await readingGoals.getAnnualGoal(2026))!.targetCount).toBe(20);
    await edits.undo(applied!.undo);
    const back = (await readingGoals.getAnnualGoal(2026))!;
    expect(back.targetCount).toBe(12);
    expect(back.fieldsUpdatedAt.targetCount! > fieldsUpdatedAt.targetCount!).toBe(true);
  });

  it("goes with « Annuler » when it was the first one", async () => {
    const { edits, readingGoals } = editWorld();
    const applied = await edits.apply(to(12));
    await edits.undo(applied!.undo);
    expect(await readingGoals.getAnnualGoal(2026)).toBeUndefined();
  });

  it("writes nothing for the number it has, and refuses what isn't a year", async () => {
    const { edits, readingGoals } = editWorld();
    const goal = await readingGoals.setAnnualGoal(2026, 12);
    expect(await edits.apply(to(12))).toBeNull();
    expect(await readingGoals.getAnnualGoal(2026)).toEqual(goal);
    const elsewhere = { owner: { ...owner, id: "cette année" }, change: () => ({}) };
    await expect(edits.apply(elsewhere)).rejects.toBeInstanceOf(EditTargetGoneError);
    await expect(edits.remove(owner)).rejects.toThrow();
  });
});

describe("what is typed as the goal", () => {
  const refused = { error: t("books.insights.goal.invalid") };

  it("is a whole number, from 1", () => {
    expect(parseGoalTarget(" 12 ", null)).toBe(12);
    expect(parseGoalTarget("1", 12)).toBe(1);
  });

  it.each(["0", "-3", "2,5", "2.5", "douze", "1e3", "10000"])(
    "isn't « %s », and says so",
    (text) => {
      expect(parseGoalTarget(text, 12)).toEqual(refused);
      expect(parseGoalTarget(text, null)).toEqual(refused);
    },
  );

  it("isn't empty once there is a goal; a first one left empty is no goal", () => {
    expect(parseGoalTarget("  ", 12)).toEqual(refused);
    expect(parseGoalTarget("  ", null)).toBeNull();
  });
});
