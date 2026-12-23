import { isValidFinishDate } from "@/domain/item-finish";
import { addDaysToDay } from "@/domain/music-practice-dates";
import { t } from "@/i18n";

/** The days a field takes, both ends included. */
export type DayRange = { today: string; min: string; max: string };
export type DayChip = "today" | "yesterday";

export function dayChips({
  today,
  min,
  max,
  chips,
  value,
}: DayRange & { chips: readonly DayChip[]; value: string | null }): {
  chip: DayChip;
  day: string;
  selected: boolean;
}[] {
  return chips
    .map((chip) => ({ chip, day: chip === "today" ? today : addDaysToDay(today, -1) }))
    .filter(({ day }) => day >= min && day <= max)
    .map(({ chip, day }) => ({ chip, day, selected: day === value }));
}

export type DayRead =
  { kind: "none" } | { kind: "ok"; day: string } | { kind: "refused"; message: string };

/** What the date input holds: a desktop browser lets any day be typed. */
export function readDay(typed: string, { today, min, max }: DayRange): DayRead {
  if (typed === "") return { kind: "none" };
  if (isValidFinishDate(typed) && typed >= min && typed <= max) return { kind: "ok", day: typed };
  const future = typed > max && max === today;
  return {
    kind: "refused",
    message: t(future ? "finishDate.future" : "memories.error.invalidDate"),
  };
}

/**
 * One opening of the sheet: at most one day given, whatever the ways out that one gesture takes
 * (the input left, the sheet closed, the page gone).
 */
export function createDayPick(deps: {
  value: string | null;
  range(): DayRange;
  onPick(day: string): void;
}) {
  let typed: string | null = null;
  let over = false;
  const give = (day: string) => {
    over = true;
    if (day !== deps.value) deps.onPick(day);
  };
  return {
    /** iOS sends a change at every turn of a wheel: nothing is saved here. */
    type(next: string): void {
      typed = next;
    },
    choose(day: string): void {
      if (!over) give(day);
    },
    /** An answer without a day was chosen: the typed one goes. */
    drop(): void {
      over = true;
    },
    /** Gives the typed day, once. False when there is none to give: the sheet may stay open. */
    finish(): boolean {
      if (over || typed === null) return false;
      const read = readDay(typed, deps.range());
      if (read.kind === "ok") give(read.day);
      return read.kind === "ok";
    },
  };
}
