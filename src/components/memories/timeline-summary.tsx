import { ChevronRight, Feather, Flag, Sprout, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import type { PeriodSummary, SummaryPart } from "@/application/memories-growth/period-summary";
import {
  isOnlyChip,
  onlyChip,
  type TimelineFilter,
} from "@/application/memories-growth/timeline-filter";
import { stageLabel } from "@/components/music-practice/composition-format";
import type { HighlightRow } from "@/components/recap/recap-highlights-rows";
import type { MemoriesHighlights } from "@/domain/memories-highlights";
import type { CompositionRecapSummary } from "@/domain/recap";
import { t, tPlural } from "@/i18n";
import { formatDurationFr } from "@/i18n/format";
import { FavouriteMark } from "./souvenir-chips";
import {
  compositionLine,
  summaryHighlights,
  summaryPartKind,
  summaryPartSegments,
} from "./timeline-summary-text";

function PartText({ part }: { part: SummaryPart }) {
  return summaryPartSegments(part).map((segment, index) =>
    segment.strong ? (
      <strong key={index} className="font-semibold">
        {segment.text}
      </strong>
    ) : (
      <span key={index}>{segment.text}</span>
    ),
  );
}

/** One part: a button when a chip shows its lines, plain text otherwise. */
function Part({
  part,
  filter,
  onFilter,
}: {
  part: SummaryPart;
  filter: TimelineFilter;
  onFilter(filter: TimelineFilter): void;
}) {
  const { chip } = part;
  const kind = summaryPartKind(part);
  const box = "inline-flex min-h-11 min-w-0 items-center px-1 text-left";
  if (chip === null) {
    return (
      <span className={box} data-testid="timeline-summary-part" data-kind={kind}>
        <span>
          <PartText part={part} />
        </span>
      </span>
    );
  }
  const pressed = isOnlyChip(filter, chip);
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={() => onFilter(onlyChip(filter, chip))}
      className={`${box} group rounded-control focus-visible:-outline-offset-2`}
      data-testid="timeline-summary-part"
      data-kind={kind}
    >
      <span
        className={`rounded-md underline underline-offset-4 transition-colors duration-150 ${
          pressed
            ? "bg-plume-pale text-plume decoration-plume ring-4 ring-plume-pale"
            : "decoration-controle decoration-dotted group-hover:decoration-encre"
        }`}
      >
        <PartText part={part} />
      </span>
    </button>
  );
}

/**
 * « 4 souvenirs · 6 films vus · … »: one line that wraps between its parts. Each separator stands
 * before its part, in the margin: the first one of a line falls outside and is clipped, so a line
 * never starts nor ends with one.
 */
function Counts({
  parts,
  ...filtering
}: {
  parts: readonly SummaryPart[];
  filter: TimelineFilter;
  onFilter(filter: TimelineFilter): void;
}) {
  return (
    <p
      className="-ml-3.5 flex flex-wrap text-[0.9375rem] leading-snug [clip-path:inset(0_0_0_0.625rem)]"
      data-testid="timeline-summary-counts"
    >
      {parts.map((part, index) => (
        <span key={summaryPartKind(part)} className="inline-flex max-w-full items-center">
          <span className="w-2.5 shrink-0 text-center text-sourdine">
            {index > 0 ? " · " : null}
          </span>
          <Part part={part} {...filtering} />
        </span>
      ))}
    </p>
  );
}

const HIGHLIGHT_ICON: Record<HighlightRow["kind"], LucideIcon> = {
  souvenir: Feather,
  achievement: Sprout,
  goal: Flag,
};

/** Where large text leaves little room, the icon goes: the line under the title names the kind. */
function HighlightLink({ row }: { row: HighlightRow }) {
  const Icon = HIGHLIGHT_ICON[row.kind];
  return (
    <Link
      href={row.href}
      className="grid min-h-14 grid-cols-[2.25rem_minmax(0,1fr)_auto] @max-[14rem]:grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-control py-2 hover:bg-[color-mix(in_srgb,var(--aube-pale)_60%,transparent)]"
      data-testid="timeline-highlight"
      data-kind={row.kind}
    >
      <span
        aria-hidden
        className="flex size-9 items-center justify-center rounded-[10px] bg-carte text-aube-texte @max-[14rem]:hidden"
      >
        <Icon className="size-[1.125rem]" strokeWidth={1.75} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="font-semibold break-words text-encre">{row.title}</span>
        <span className="text-sm text-sourdine">{row.meta}</span>
      </span>
      {row.favourite ? <FavouriteMark /> : null}
    </Link>
  );
}

/** « Moments forts » of a month or a year (015 US6), on the aube motif kept for moments. */
function Highlights({ highlights, today }: { highlights: MemoriesHighlights; today: string }) {
  const { rows, others } = summaryHighlights(highlights, today);
  return (
    <section
      aria-labelledby="timeline-highlights-title"
      className="flex flex-col gap-1 rounded-[1.125rem] border border-[color-mix(in_srgb,var(--aube)_40%,var(--trait))] bg-[linear-gradient(160deg,var(--aube-pale),var(--carte)_70%)] px-4 pt-3 pb-2"
      data-testid="timeline-highlights"
    >
      <h3 id="timeline-highlights-title" className="text-lg">
        {t("memories.highlights.title")}
      </h3>
      <ul className="@container flex flex-col">
        {rows.map((row) => (
          <li key={row.key} className="border-t border-trait first:border-t-0">
            <HighlightLink row={row} />
          </li>
        ))}
        {others > 0 ? (
          <li
            className="border-t border-trait py-2.5 text-sm text-sourdine"
            data-testid="timeline-highlights-more"
          >
            {tPlural("memories.highlights.others", others)}
          </li>
        ) : null}
      </ul>
    </section>
  );
}

const COMPOSITION_BOX = "rounded-card border border-trait bg-carte px-4";
const COMPOSITION_ROW = "flex min-h-12 items-center gap-3 py-2 text-[0.9375rem] font-semibold";

/** The « Composition » summary (022 US6): one folded line, open on the time per stage. */
function Composition({ summary }: { summary: CompositionRecapSummary }) {
  const { text, outcomes } = compositionLine(summary);
  const { minutesByStage } = summary;
  if (minutesByStage.length === 0 && outcomes === null) {
    return (
      <p className={`${COMPOSITION_BOX} ${COMPOSITION_ROW}`} data-testid="timeline-composition">
        {text}
      </p>
    );
  }
  const longest = Math.max(...minutesByStage.map((part) => part.minutes));
  return (
    <details className={`group ${COMPOSITION_BOX}`} data-testid="timeline-composition">
      <summary
        className={`${COMPOSITION_ROW} cursor-pointer list-none justify-between rounded-control [&::-webkit-details-marker]:hidden`}
      >
        <span className="min-w-0">{text}</span>
        <ChevronRight
          aria-hidden
          className="size-4 shrink-0 text-sourdine group-open:rotate-90 motion-safe:transition-transform motion-safe:duration-150"
          strokeWidth={2}
        />
      </summary>
      <div className="flex flex-col gap-3 pt-1 pb-4 text-sm">
        {minutesByStage.length > 0 ? (
          <div className="flex flex-col gap-2">
            <p className="text-sourdine">{t("recap.composition.byStage")}</p>
            <dl className="flex flex-col gap-2.5" data-testid="timeline-composition-stages">
              {minutesByStage.map(({ stage, minutes }) => (
                <div
                  key={stage ?? "none"}
                  className="flex flex-wrap justify-between gap-x-3 gap-y-1"
                >
                  <dt>{stage === null ? t("recap.composition.noStage") : stageLabel(stage)}</dt>
                  <dd className="tabular-nums">{formatDurationFr(minutes)}</dd>
                  <span
                    aria-hidden
                    className="h-1.5 basis-full overflow-hidden rounded-full bg-brume"
                  >
                    <span
                      className="block h-full rounded-full bg-musique"
                      style={{ width: `${Math.max(4, (minutes / longest) * 100)}%` }}
                    />
                  </span>
                </div>
              ))}
            </dl>
          </div>
        ) : null}
        {outcomes !== null ? <p data-testid="timeline-composition-outcomes">{outcomes}</p> : null}
      </div>
    </details>
  );
}

/**
 * The summary of the chosen period on the Fil de vie (027 US2): its counts, each a button that
 * filters the thread, « Moments forts » for a month or a year, and the composition line. Nothing
 * at all shows when the thread alone has something to say (a week with only a réalisation).
 */
export function TimelineSummary({
  summary,
  today,
  filter,
  onFilter,
}: {
  summary: PeriodSummary;
  today: string;
  filter: TimelineFilter;
  onFilter(filter: TimelineFilter): void;
}): ReactNode {
  const { parts, highlights, composition, empty } = summary;
  if (!empty && parts.length === 0 && highlights === null && composition === null) return null;
  return (
    <section
      aria-labelledby="timeline-summary-title"
      className="flex flex-col gap-3"
      data-testid="timeline-summary"
    >
      <h2 id="timeline-summary-title" className="sr-only">
        {t("memories.summary.title")}
      </h2>
      {empty ? (
        <p className="text-sourdine" data-testid="timeline-summary-empty">
          {t("recap.empty")}
        </p>
      ) : null}
      {parts.length > 0 ? <Counts parts={parts} filter={filter} onFilter={onFilter} /> : null}
      {highlights ? <Highlights highlights={highlights} today={today} /> : null}
      {composition ? <Composition summary={composition} /> : null}
    </section>
  );
}
