"use client";

import { DoneTodayButton } from "@/components/progress/done-today-button";
import { t } from "@/i18n";

export type ReadTodayButtonProps = {
  /** The book's title, for the accessible name. */
  title: string;
  pressed: boolean;
  onPress(): void;
  fullWidth?: boolean;
  testId?: string;
};

/**
 * « J'ai lu aujourd'hui » / « ✓ Lu aujourd'hui » (026 FR-002, FR-006, FR-007), on a book's tile and
 * in its fiche. The label takes two lines in a half-width tile. What a tap does, pressed or not,
 * is the caller's.
 */
export function ReadTodayButton({
  title,
  pressed,
  onPress,
  fullWidth,
  testId = "read-today",
}: ReadTodayButtonProps) {
  return (
    <DoneTodayButton
      pressed={pressed}
      label={t("readingDays.today")}
      doneLabel={t("readingDays.todayDone")}
      ariaLabel={t("readingDays.todayA11y", { title })}
      onPress={onPress}
      size="sm"
      fullWidth={fullWidth}
      wrap
      testId={testId}
    />
  );
}
