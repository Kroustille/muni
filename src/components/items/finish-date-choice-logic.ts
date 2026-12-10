import { finishDateIsAfter, isValidFinishDate, type FinishDateChoice } from "@/domain/item-finish";

/** Which chip of « Terminé quand ? » shows selected. */
export type FinishChip = "today" | "other" | "unknown";

/**
 * Selected chip: the stored answer, or « Une autre date » while the user is picking a day.
 * Nothing is selected for a book finished before the question existed.
 */
export function selectedFinishChip(
  value: FinishDateChoice | null,
  pickingOther: boolean,
): FinishChip | null {
  if (pickingOther) return "other";
  if (value === null) return null;
  return value.kind === "date" ? "other" : value.kind;
}

export type TypedFinishDay =
  { kind: "ok"; date: string } | { kind: "future" } | { kind: "incomplete" };

/**
 * A day typed in the native date input: saved only once it is a real day between 1900 and today
 * (the year passes through 0002, 0020… while it is typed, so those are just incomplete).
 */
export function typedFinishDay(input: string, todayKey: string): TypedFinishDay {
  if (!isValidFinishDate(input)) return { kind: "incomplete" };
  if (finishDateIsAfter(input, todayKey)) return { kind: "future" };
  return { kind: "ok", date: input };
}
