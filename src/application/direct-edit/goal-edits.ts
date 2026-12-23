import type { Goal, GoalMetric, GoalPeriodKind, GoalTargetKind } from "@/domain/goal";

import type { GoalPatch } from "../memories-growth/goal-use-cases";
import type { FieldEdit } from "./types";

/** What a goal's page writes (028), by the rules of its form: the same gesture, the same row. */
export type GoalFieldEdit = Extract<FieldEdit, { owner: { kind: "goal" } }>;

/** `change` may run twice: a pure function. */
export const goalEdit = (id: string, change: (current: Goal) => GoalPatch): GoalFieldEdit => ({
  owner: { kind: "goal", id },
  change,
});

/** « Période »: a preset has its own dates, « Personnalisée » those given. */
export type GoalPeriodChoice =
  | { periodKind: Exclude<GoalPeriodKind, "custom"> }
  | { periodKind: "custom"; startDate: string; endDate: string };

export const periodEdit = (id: string, period: GoalPeriodChoice): GoalFieldEdit =>
  goalEdit(id, () => period);

/** « Comment suivre »: what a type doesn't use goes with it, as with the form. */
export type GoalFollow = {
  targetKind: GoalTargetKind;
  metric: GoalMetric;
  /** As typed: empty is no number. */
  target: string;
};

export function followEdit(id: string, { targetKind, metric, target }: GoalFollow): GoalFieldEdit {
  return goalEdit(id, () => ({
    targetKind,
    metric: targetKind === "domain_count" ? metric : null,
    targetCount: targetKind === "done" || target.trim() === "" ? null : Number(target),
  }));
}

/** Written and undone together (FR-016). */
export const GOAL_PERIOD_FIELDS = ["periodKind", "startDate", "endDate"] as const;
export const GOAL_FOLLOW_FIELDS = ["targetKind", "metric", "targetCount"] as const;

/** Each group `values` touches, whole: another device may have changed the rest of it since. */
export function wholeGoalGroups(
  before: Goal,
  values: Readonly<Record<string, unknown>>,
): Partial<Goal> {
  const groups = [GOAL_PERIOD_FIELDS, GOAL_FOLLOW_FIELDS].filter((fields) =>
    fields.some((field) => field in values),
  );
  return Object.fromEntries(groups.flat().map((field) => [field, before[field]]));
}
