"use client";

import { Circle, CircleCheck } from "lucide-react";

export type DoneTodayButtonProps = {
  pressed: boolean;
  label: string;
  /** Label of the done state (« Aujourd'hui »); `label` when omitted. The check icon marks it. */
  doneLabel?: string;
  onPress: () => void;
  /** Accessible name when the visible label is not enough (« Avancé aujourd'hui sur Carnet »). */
  ariaLabel?: string;
  disabled?: boolean;
  size?: "sm" | "md";
  fullWidth?: boolean;
  /** 44×44 icon button for list rows; `label` becomes its accessible name. */
  iconOnly?: boolean;
  /** The label may take two lines, and the button may shrink, in a narrow tile (026 FR-006). */
  wrap?: boolean;
  testId?: string;
};

const BASE =
  "select-none items-center justify-center rounded-control border font-semibold transition-[background-color,border-color,color] duration-150 disabled:pointer-events-none disabled:opacity-50";
const SIZE = { sm: "min-h-11 gap-2 px-3 text-sm", md: "min-h-12 gap-2 px-4 text-base" } as const;
/** `wrap`: the spaces keep their size when the text grows, so a long word stays whole (026 SC-007). */
const WRAP_SIZE = {
  sm: "min-h-11 gap-[min(0.5rem,8px)] px-[min(0.75rem,12px)] text-sm",
  md: "min-h-12 gap-[min(0.5rem,8px)] px-[min(1rem,16px)] text-base",
} as const;

/**
 * « Pratiqué aujourd'hui », « Avancé aujourd'hui », « Hier »: one tap notes the day (020 research
 * R8, shared by music practice and code projects). Outlined like a secondary button (the + tile
 * stays the screen's aube action); pressed reads as chosen (plume) with a check. What a tap in
 * the pressed state does is the caller's choice (music takes the day back, projects open the note).
 */
export function DoneTodayButton({
  pressed,
  label,
  doneLabel,
  onPress,
  ariaLabel,
  disabled = false,
  size = "md",
  fullWidth = false,
  iconOnly = false,
  wrap = false,
  testId,
}: DoneTodayButtonProps) {
  const Icon = pressed ? CircleCheck : Circle;
  const visible = pressed ? (doneLabel ?? label) : label;
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={iconOnly ? (ariaLabel ?? label) : ariaLabel}
      title={iconOnly ? (ariaLabel ?? label) : undefined}
      data-variant="secondary"
      disabled={disabled}
      onClick={onPress}
      data-testid={testId}
      className={[
        wrap ? "inline-flex min-w-0 py-1.5 leading-tight" : "inline-flex shrink-0",
        BASE,
        iconOnly ? "size-11 rounded-full" : (wrap ? WRAP_SIZE : SIZE)[size],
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
      <Icon className={wrap ? "size-5 shrink-0" : "size-5"} strokeWidth={1.75} aria-hidden />
      {iconOnly ? null : wrap ? (
        <span className="min-w-0 text-left text-balance break-words">{visible}</span>
      ) : (
        visible
      )}
    </button>
  );
}
