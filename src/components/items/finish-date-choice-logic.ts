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

/** `change`: each real day typed is saved at once. `leave`: only once the field is left (028). */
export type SaveOn = "change" | "leave";

export type LeftFinishDay =
  | "nothing_typed"
  /** Given to `save`, or already the stored day. */
  | "saved"
  /** Emptied: the stored day is back. */
  | "emptied"
  /** Not a day between 1900 and today: it stays, with its message. */
  | "refused";

/** The day being typed in « Une autre date ». iOS sends a change at every turn of its wheels. */
export function createFinishDayTyping(deps: {
  saveOn: SaveOn;
  todayKey(): string;
  /** The stored day; empty without one. */
  storedDay(): string;
  save(day: string): void;
}) {
  let typed: string | null = null;
  return {
    /** Typed and not left yet: the stored answer must not replace it on screen. */
    get pending() {
      return typed !== null;
    },
    type(input: string): void {
      if (deps.saveOn === "leave") {
        typed = input;
        return;
      }
      const read = typedFinishDay(input, deps.todayKey());
      if (read.kind === "ok") deps.save(read.date);
    },
    /** Every way out: the field left, Return, the page gone. Saves once. */
    leave(): LeftFinishDay {
      if (typed === null) return "nothing_typed";
      const input = typed;
      const read = typedFinishDay(input, deps.todayKey());
      if (input !== "" && read.kind !== "ok") return "refused";
      typed = null;
      if (read.kind !== "ok") return "emptied";
      if (read.date !== deps.storedDay()) deps.save(read.date);
      return "saved";
    },
    /** Another answer was chosen: the typed day goes. */
    forget(): void {
      typed = null;
    },
  };
}
