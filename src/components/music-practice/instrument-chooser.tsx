"use client";

import { Button } from "@/components/ui/Button";
import { filterChipClasses } from "@/components/ui/chip-styles";
import { t } from "@/i18n";

export type InstrumentChooserProps = {
  /** In chooser order (last used first). */
  options: { id: string; name: string }[];
  onPick: (instrumentId: string) => void;
  onCancel: () => void;
  disabled?: boolean;
  testId?: string;
};

/** « Sur quel instrument ? » right at the tap: one chip per instrument, no extra screen. */
export function InstrumentChooser({
  options,
  onPick,
  onCancel,
  disabled = false,
  testId = "instrument-chooser",
}: InstrumentChooserProps) {
  return (
    <div
      role="group"
      aria-labelledby={`${testId}-label`}
      className="flex flex-col gap-2"
      data-testid={testId}
    >
      <p id={`${testId}-label`} className="text-sm font-medium text-sourdine">
        {t("musicPractice.exercise.whichInstrument")}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            className={filterChipClasses(false, "disabled:opacity-50")}
            disabled={disabled}
            onClick={() => onPick(option.id)}
            data-testid={`${testId}-${option.id}`}
          >
            {option.name}
          </button>
        ))}
        <Button variant="quiet" size="sm" onClick={onCancel} data-testid={`${testId}-cancel`}>
          {t("action.cancel")}
        </Button>
      </div>
    </div>
  );
}
