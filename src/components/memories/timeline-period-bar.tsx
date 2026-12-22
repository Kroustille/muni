"use client";

import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useState, type ReactNode } from "react";

import {
  addCalendarDays,
  changeGranularity,
  periodHolding,
  resolvePeriodBounds,
  stepPeriod,
} from "@/application/recap/period";
import { Button } from "@/components/ui/Button";
import { FilterChip } from "@/components/ui/Chip";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import type { RecapPeriod, RecapPeriodGranularity } from "@/domain/recap";
import { t } from "@/i18n";

const GRANULARITIES: readonly RecapPeriodGranularity[] = ["day", "week", "month", "year"];

type TimelinePeriodBarProps = {
  period: RecapPeriod;
  /** Europe/Paris calendar day. */
  today: string;
  onChange(next: RecapPeriod): void;
  /** Opens « Aller à… ». */
  onOpenJump(): void;
  /** « Revenir à aujourd'hui », where showing it moves neither ◀ nor ▶. */
  wayBack?: ReactNode;
};

/** The period last shown, and what a screen reader was told about it. */
type Heard = { label: string; text: string };

/** « Période : novembre 2026 » once the period changes; nothing for the one the page opens on. */
export function periodHeard(heard: Heard, label: string): Heard {
  if (label === heard.label) return heard;
  const inSentence = label.charAt(0).toLowerCase() + label.slice(1);
  return { label, text: t("memories.period.announce", { label: inSentence }) };
}

/**
 * The period of the Fil de vie (027 FR-012 to FR-014): its granularity, ◀ and ▶, and its label,
 * which opens « Aller à… ». A change is announced and leaves the focus where it is.
 */
export function TimelinePeriodBar(props: TimelinePeriodBarProps): ReactNode {
  const { labelFr } = resolvePeriodBounds(props.period);
  const [heard, setHeard] = useState<Heard>({ label: labelFr, text: "" });
  const now = periodHeard(heard, labelFr);
  if (now !== heard) setHeard(now);
  return <TimelinePeriodBarView {...props} announcement={now.text} />;
}

export function TimelinePeriodBarView({
  period,
  today,
  onChange,
  onOpenJump,
  wayBack,
  announcement,
}: TimelinePeriodBarProps & { announcement: string }): ReactNode {
  const { startDate, endDate, labelFr } = resolvePeriodBounds(period);
  const next = stepPeriod(period, "next", today);
  const yesterday = addCalendarDays(today, -1);
  return (
    <div
      className="@container flex flex-col gap-3"
      data-testid="timeline-period"
      data-start={startDate}
      data-end={endDate}
    >
      {/* The label is for screen readers: « Semaine » says enough beside the dates below. */}
      <div className="flex flex-wrap items-center gap-2 [&_label]:sr-only">
        <Select
          label={t("recap.period.granularity.label")}
          options={GRANULARITIES.map((granularity) => ({
            value: granularity,
            label: t(`recap.period.granularity.${granularity}`),
          }))}
          value={period.granularity}
          onChange={(event) =>
            onChange(changeGranularity(period, event.target.value as RecapPeriodGranularity, today))
          }
          data-testid="timeline-period-granularity"
        />
        {period.granularity === "day" ? (
          <>
            <FilterChip
              selected={startDate === today}
              onClick={() => onChange(periodHolding(today, "day"))}
              data-testid="timeline-period-today"
            >
              {t("recap.period.dayToday")}
            </FilterChip>
            <FilterChip
              selected={startDate === yesterday}
              onClick={() => onChange(periodHolding(yesterday, "day"))}
              data-testid="timeline-period-yesterday"
            >
              {t("recap.period.dayYesterday")}
            </FilterChip>
          </>
        ) : (
          wayBack
        )}
      </div>
      {/* Large text on a phone leaves the label no room between ◀ and ▶: it goes above them. */}
      <div className="flex items-center justify-between gap-1 @max-[16rem]:flex-wrap">
        <IconButton
          label={t("recap.prev")}
          icon={<ChevronLeft className="size-6" strokeWidth={1.75} />}
          variant="secondary"
          onClick={() => onChange(stepPeriod(period, "prev", today)!)}
          data-testid="timeline-period-prev"
        />
        <Button
          variant="quiet"
          size="sm"
          className="min-w-0 @max-[16rem]:order-first @max-[16rem]:basis-full"
          aria-label={t("memories.period.jump", { label: labelFr })}
          onClick={onOpenJump}
          data-testid="timeline-period-label"
        >
          <span className="min-w-0 text-balance">{labelFr}</span>
          <ChevronDown aria-hidden className="size-4 shrink-0" strokeWidth={2} />
        </Button>
        {/* Not `disabled`, which would drop the focus of whoever just stepped to today. */}
        <IconButton
          label={t("recap.next")}
          icon={<ChevronRight className="size-6" strokeWidth={1.75} />}
          variant="secondary"
          className="aria-disabled:pointer-events-none aria-disabled:opacity-50"
          aria-disabled={next === null}
          onClick={() => {
            if (next !== null) onChange(next);
          }}
          data-testid="timeline-period-next"
        />
      </div>
      {/* The two chips of a day leave it no room above. */}
      {period.granularity === "day" ? wayBack : null}
      <p role="status" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
