"use client";

import { useId, useState } from "react";

import { FINISH_DATE_MIN, type FinishDateChoice, type FinishableType } from "@/domain/item-finish";
import { FilterChip } from "@/components/ui/Chip";
import { TextField } from "@/components/ui/TextField";
import { t } from "@/i18n";
import { selectedFinishChip, typedFinishDay, type FinishChip } from "./finish-date-choice-logic";

/** Slightly tighter chips so the three answers share one line on a 390 px phone. */
const COMPACT_CHIP = "px-2.5! text-[0.8125rem]!";

const CHIPS: readonly { chip: FinishChip; label: () => string }[] = [
  { chip: "today", label: () => t("finishDate.today") },
  { chip: "other", label: () => t("finishDate.other") },
  { chip: "unknown", label: () => t("finishDate.unknown") },
];

/**
 * « Terminé quand ? » / « Vu quand ? » (002/003): Aujourd'hui (the default, already applied),
 * Une autre date (native date input, up to today) or Je ne sais plus. Every answer is one write.
 */
export function FinishDateChoice({
  type,
  value,
  todayKey,
  onChange,
}: {
  type: FinishableType;
  /** The stored answer; null for an item finished before the question existed. */
  value: FinishDateChoice | null;
  todayKey: string;
  onChange: (choice: FinishDateChoice) => void;
}) {
  const labelId = useId();
  const [pickingOther, setPickingOther] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const selected = selectedFinishChip(value, pickingOther);
  const storedDay = value?.kind === "date" ? value.date : "";
  const day = draft ?? storedDay;
  const future = typedFinishDay(day, todayKey).kind === "future";

  function pick(chip: FinishChip) {
    if (chip === "other") {
      setPickingOther(true);
      return;
    }
    setPickingOther(false);
    setDraft(null);
    if (chip !== selected) onChange({ kind: chip });
  }

  /** Keeps « Une autre date » open while typing: the saved answer arrives a render later. */
  function typeDay(input: string) {
    setDraft(input);
    const typed = typedFinishDay(input, todayKey);
    if (typed.kind === "ok") onChange({ kind: "date", date: typed.date });
  }

  return (
    <div className="flex flex-col gap-2" data-testid="finish-date">
      <p id={labelId} className="text-sm font-semibold text-sourdine">
        {t(type === "book" ? "finishDate.question.book" : "finishDate.question.movie")}
      </p>
      <div role="group" aria-labelledby={labelId} className="flex flex-wrap gap-1.5">
        {CHIPS.map(({ chip, label }) => (
          <FilterChip
            key={chip}
            selected={selected === chip}
            className={COMPACT_CHIP}
            data-testid={`finish-date-${chip}`}
            onClick={() => pick(chip)}
          >
            {label()}
          </FilterChip>
        ))}
      </div>
      {selected === "other" ? (
        <TextField
          type="date"
          label={t(type === "book" ? "finishDate.day" : "movies.watchedAt")}
          data-testid="finish-date-day"
          min={FINISH_DATE_MIN}
          max={todayKey}
          value={day}
          error={future ? t("finishDate.future") : undefined}
          onChange={(event) => typeDay(event.target.value)}
        />
      ) : null}
    </div>
  );
}
