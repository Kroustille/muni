"use client";

import { Minus, Plus } from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";

/**
 * A number field at 16 px (iOS never zooms), with − / + around it when `onStep` is given. The
 * text is kept as typed: the caller parses it and says whether it is refused.
 */
export function StepperInput({
  value,
  onChange,
  label,
  inputMode,
  testId,
  onStep,
  downLabel,
  upLabel,
  invalid = false,
  describedBy,
  placeholder,
  stepTestIds,
  className = "",
  onBlur,
}: {
  value: string;
  onChange: (raw: string) => void;
  label: string;
  inputMode: "numeric" | "decimal";
  testId?: string;
  onStep?: (direction: -1 | 1) => void;
  downLabel?: string;
  upLabel?: string;
  invalid?: boolean;
  describedBy?: string;
  placeholder?: string;
  stepTestIds?: { down: string; up: string };
  className?: string;
  onBlur?: () => void;
}) {
  const input = (
    <input
      type="text"
      inputMode={inputMode}
      pattern={inputMode === "numeric" ? "[0-9]*" : undefined}
      autoComplete="off"
      enterKeyHint="done"
      aria-label={label}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      placeholder={placeholder}
      value={value}
      data-testid={testId}
      onChange={(event) => onChange(event.target.value)}
      onBlur={onBlur}
      className={`min-h-11 w-full min-w-0 rounded-control border bg-carte px-2 text-center text-base font-semibold text-encre tabular-nums placeholder:font-medium placeholder:text-sourdine ${
        invalid ? "border-erreur" : "border-trait"
      } ${className}`}
    />
  );
  if (onStep === undefined) return input;
  return (
    <div className="flex items-center gap-1">
      <IconButton
        label={downLabel ?? ""}
        icon={<Minus className="size-5" strokeWidth={2} />}
        data-testid={stepTestIds?.down}
        onClick={() => onStep(-1)}
      />
      {input}
      <IconButton
        label={upLabel ?? ""}
        icon={<Plus className="size-5" strokeWidth={2} />}
        data-testid={stepTestIds?.up}
        onClick={() => onStep(1)}
      />
    </div>
  );
}
