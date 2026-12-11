"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { FilterChip } from "@/components/ui/Chip";
import { Sheet } from "@/components/ui/Sheet";
import { addCalendarDays } from "@/application/recap/period";
import { t } from "@/i18n";

type Choice = "today" | "tomorrow" | "other";

/** « Planifier la séance » (FR-061): Aujourd'hui, Demain, or a date. */
export function PlanSheet({
  open,
  todayKey,
  onPlan,
  onClose,
}: {
  open: boolean;
  todayKey: string;
  onPlan: (calendarDate: string) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [choice, setChoice] = useState<Choice>("today");
  const [other, setOther] = useState("");
  const date =
    choice === "today"
      ? todayKey
      : choice === "tomorrow"
        ? addCalendarDays(todayKey, 1)
        : /^\d{4}-\d{2}-\d{2}$/.test(other)
          ? other
          : null;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("fitness.planned.sheetTitle")}
      testId="fitness-plan-sheet"
      footer={
        <Button
          fullWidth
          disabled={date === null}
          data-testid="fitness-plan-confirm"
          onClick={() => {
            if (date === null) return;
            onClose();
            onPlan(date);
          }}
        >
          {t("fitness.planned.confirm")}
        </Button>
      }
    >
      <div className="flex flex-col gap-3 pb-2">
        <div className="flex flex-wrap gap-2">
          <FilterChip selected={choice === "today"} onClick={() => setChoice("today")}>
            {t("fitness.planned.today")}
          </FilterChip>
          <FilterChip selected={choice === "tomorrow"} onClick={() => setChoice("tomorrow")}>
            {t("fitness.planned.tomorrow")}
          </FilterChip>
          <FilterChip selected={choice === "other"} onClick={() => setChoice("other")}>
            {t("fitness.planned.pickDate")}
          </FilterChip>
        </div>
        {choice === "other" ? (
          <div className="flex flex-col gap-1">
            <label htmlFor={`${id}-date`} className="text-sm text-sourdine">
              {t("fitness.planned.dateLabel")}
            </label>
            <input
              id={`${id}-date`}
              type="date"
              min={todayKey}
              value={other}
              data-testid="fitness-plan-date"
              onChange={(event) => setOther(event.target.value)}
              className="min-h-11 rounded-control border border-trait bg-carte px-3 text-base text-encre"
            />
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}
