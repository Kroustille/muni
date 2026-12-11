"use client";

import { useId } from "react";

/** A labelled on/off switch (same drawing as the « Ce jour-là » setting). */
export function SwitchRow({
  label,
  hint,
  checked,
  onChange,
  testId,
  disabled = false,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  testId?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <span id={`${id}-label`} className="block font-semibold text-encre">
          {label}
        </span>
        {hint ? (
          <span id={`${id}-hint`} className="mt-0.5 block text-sm text-sourdine">
            {hint}
          </span>
        ) : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        aria-describedby={hint ? `${id}-hint` : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="relative inline-flex h-11 w-[3.25rem] shrink-0 items-center justify-center rounded-full"
        data-testid={testId}
      >
        <span
          aria-hidden
          className={`relative h-7 w-12 rounded-full border transition-colors duration-150 ${
            checked ? "border-plume bg-plume" : "border-[var(--controle)] bg-brume"
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 size-[1.375rem] rounded-full shadow-sm transition-transform duration-150 motion-reduce:transition-none ${
              checked ? "translate-x-5 bg-carte" : "translate-x-0 bg-[var(--controle)]"
            }`}
          />
        </span>
      </button>
    </div>
  );
}
