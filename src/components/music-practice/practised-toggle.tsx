"use client";

import { DoneTodayButton } from "@/components/progress/done-today-button";

export type PractisedToggleProps = {
  pressed: boolean;
  label: string;
  onToggle: () => void;
  disabled?: boolean;
  size?: "sm" | "md";
  fullWidth?: boolean;
  /** 44×44 icon button for list rows; `label` becomes its accessible name. */
  iconOnly?: boolean;
  testId?: string;
};

/**
 * « Pratiqué aujourd'hui » / « Fait » / « Hier »: one tap notes it, a second tap takes it back.
 * The look is the shared `DoneTodayButton` (020 research R8).
 */
export function PractisedToggle({ onToggle, ...props }: PractisedToggleProps) {
  return <DoneTodayButton {...props} onPress={onToggle} />;
}
