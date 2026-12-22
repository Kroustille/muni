import type { UndoPlan, UndoStep } from "./types";

/** Two steps with the same key undo the same thing. */
const stepKey = (step: UndoStep): string =>
  step.kind === "remove_if_unused"
    ? `${step.kind}:${step.entity}:${step.id}`
    : `${step.kind}:${step.owner.kind}:${step.owner.id}`;

/** A thing comes back before its values, and a person goes once nothing names them any more. */
const ORDER: Record<UndoStep["kind"], number> = { restore: 0, fields: 1, remove_if_unused: 2 };

function withStep(plan: readonly UndoStep[], step: UndoStep): UndoStep[] {
  const at = plan.findIndex((known) => stepKey(known) === stepKey(step));
  if (at === -1) return [...plan, step];
  const known = plan[at]!;
  if (known.kind !== "fields" || step.kind !== "fields") return [...plan];
  const merged: UndoStep = { ...known, values: { ...step.values, ...known.values } };
  return plan.map((other, index) => (index === at ? merged : other));
}

/** A whole sheet, undone at once: the first value of each field wins, creations add up. */
export function mergeUndo(first: UndoPlan, next: UndoPlan): UndoPlan {
  return [...first, ...next]
    .reduce<UndoStep[]>(withStep, [])
    .sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
}
