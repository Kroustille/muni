"use client";

import { Circle, CircleCheck } from "lucide-react";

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

const BASE =
  "inline-flex shrink-0 select-none items-center justify-center gap-2 rounded-control border font-semibold transition-[background-color,border-color,color] duration-150 disabled:pointer-events-none disabled:opacity-50";
const SIZE = { sm: "min-h-11 px-3 text-sm", md: "min-h-12 px-4 text-base" } as const;

/**
 * « Pratiqué aujourd'hui » / « Fait » / « Hier »: one tap notes it, a second tap takes it back.
 * Outlined like a secondary button (the + tile stays the screen's aube action); pressed reads as
 * chosen (plume).
 */
export function PractisedToggle({
  pressed,
  label,
  onToggle,
  disabled = false,
  size = "md",
  fullWidth = false,
  iconOnly = false,
  testId,
}: PractisedToggleProps) {
  const Icon = pressed ? CircleCheck : Circle;
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={iconOnly ? label : undefined}
      title={iconOnly ? label : undefined}
      data-variant="secondary"
      disabled={disabled}
      onClick={onToggle}
      data-testid={testId}
      className={[
        BASE,
        iconOnly ? "size-11 rounded-full" : SIZE[size],
        fullWidth ? "w-full" : "",
        // In a row the icon alone carries the state: no box drawn inside the row's own border.
        iconOnly
          ? pressed
            ? "border-transparent bg-plume-pale text-plume"
            : "border-transparent text-sourdine hover:text-encre"
          : pressed
            ? "border-plume bg-plume-pale text-plume"
            : "border-trait bg-carte text-encre hover:border-sourdine",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <Icon className="size-5" strokeWidth={1.75} aria-hidden />
      {iconOnly ? null : label}
    </button>
  );
}
