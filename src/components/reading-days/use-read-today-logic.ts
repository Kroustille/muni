import type { MarkResult } from "@/application/reading-days/reading-day-use-cases";
import { t } from "@/i18n";

/** What the last tap says of the button, until the day's own data says the same. */
export type Tap = {
  /** `tapKey`: a tap speaks for one book and one day. */
  key: string;
  pressed: boolean;
  /** The write is done: the data is about to follow. */
  saved: boolean;
};

export const tapKey = (bookId: string, day: string): string => `${bookId}:${day}`;

export function shownPressed(tap: Tap | null, key: string, recorded: boolean): boolean {
  return tap?.key === key ? tap.pressed : recorded;
}

/** The tap has nothing more to say: the data caught up, or the day changed. */
export function isSettled(tap: Tap, key: string, recorded: boolean): boolean {
  return tap.key !== key || (tap.saved && tap.pressed === recorded);
}

type PreviousStatus = Extract<MarkResult, { kind: "recorded" }>["previousStatus"];

export function recordedToast(title: string, previousStatus: PreviousStatus): string {
  return previousStatus === null
    ? t("readingDays.toast.today", { title })
    : t("readingDays.toast.started", { title });
}
