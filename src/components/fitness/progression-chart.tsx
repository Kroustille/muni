"use client";

import { useId } from "react";
import type { ExerciseTarget } from "@/domain/fitness/exercise-target";
import type { SeriesPoint, TargetStep } from "@/domain/fitness/progression";
import { formatCalendarDateFr, formatMonthShortFr } from "@/i18n/format";
import { t } from "@/i18n";
import { fillMessage } from "./fitness-format";

const WIDTH = 340;
const HEIGHT = 200;
const PAD = { top: 16, right: 12, bottom: 26, left: 12 };
const DAY_MS = 86_400_000;

const dayOf = (dateKey: string) => Date.parse(`${dateKey}T12:00:00.000Z`) / DAY_MS;

/** The target in effect on `date`: the last step that started on or before it. */
function targetOn(steps: TargetStep[], date: string): TargetStep | null {
  let current: TargetStep | null = null;
  for (const step of steps) {
    if (step.fromDate > date) break;
    current = step;
  }
  return current;
}

/** First days of the months the chart spans (« oct. », « nov. »), as date keys. */
function monthStarts(first: string, last: string): string[] {
  const starts: string[] = [];
  let year = Number(first.slice(0, 4));
  let month = Number(first.slice(5, 7));
  for (;;) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    const key = `${year}-${String(month).padStart(2, "0")}-01`;
    if (key > last) return starts;
    starts.push(key);
  }
}

/**
 * The progression curve (019 FR-050, FR-053): a hand-built SVG with one point per séance, the
 * target in steps, month ticks, a text summary and a table for screen readers. Nothing moves,
 * so there is nothing to reduce for « reduced motion ».
 */
export function ProgressionChart({
  points,
  targetSteps,
  metricLabel,
  format,
  formatTarget,
  lowerIsBetter,
  todayKey,
}: {
  points: SeriesPoint[];
  targetSteps: TargetStep[];
  metricLabel: string;
  format: (value: number) => string;
  /**
   * The target as the séance states it (« 3 × 8–12 · 65 kg »). The line sits at what that target
   * is worth for the metric (91 kg of estimated max), but its label never shows that figure.
   */
  formatTarget: (target: ExerciseTarget) => string;
  lowerIsBetter: boolean;
  todayKey: string;
}) {
  const summaryId = useId();
  if (points.length === 0) {
    return <p className="text-sourdine">{t("fitness.progression.none")}</p>;
  }
  if (points.length === 1) {
    return (
      <p className="text-sourdine" data-testid="fitness-progression-chart-empty">
        {t("fitness.progression.empty")}
      </p>
    );
  }

  const first = points[0]!;
  const last = points.at(-1)!;
  const values = [...points.map((point) => point.value), ...targetSteps.map((step) => step.value)];
  let low = Math.min(...values);
  let high = Math.max(...values);
  if (low === high) {
    low -= 1;
    high += 1;
  }
  const margin = (high - low) * 0.1;
  low -= margin;
  high += margin;
  const startDay = dayOf(first.calendarDate);
  const span = Math.max(1, dayOf(last.calendarDate) - startDay);
  const innerWidth = WIDTH - PAD.left - PAD.right;
  const innerHeight = HEIGHT - PAD.top - PAD.bottom;
  const x = (date: string) => PAD.left + ((dayOf(date) - startDay) / span) * innerWidth;
  // Better is up: for assistance, less is drawn higher.
  const y = (value: number) => {
    const ratio = (value - low) / (high - low);
    return PAD.top + (lowerIsBetter ? ratio : 1 - ratio) * innerHeight;
  };

  const line = points.map((point) => `${x(point.calendarDate)},${y(point.value)}`).join(" ");
  const steps = targetSteps.filter((step) => last.calendarDate >= step.fromDate);
  const targetPath = steps
    .map((step, index) => {
      const from = Math.max(x(step.fromDate), PAD.left);
      const next = steps[index + 1];
      const to = next === undefined ? WIDTH - PAD.right : Math.max(x(next.fromDate), PAD.left);
      return `${index === 0 ? "M" : "L"}${from},${y(step.value)} L${to},${y(step.value)}`;
    })
    .join(" ");
  const currentTarget = steps.at(-1);
  const ticks = monthStarts(first.calendarDate, last.calendarDate);

  const summary =
    first.value === last.value
      ? fillMessage(t("fitness.progression.summarySame"), {
          value: format(last.value),
          date: formatCalendarDateFr(first.calendarDate, todayKey),
        })
      : fillMessage(t("fitness.progression.summary"), {
          from: format(first.value),
          to: format(last.value),
          date: formatCalendarDateFr(first.calendarDate, todayKey),
        });

  return (
    <figure className="m-0" data-testid="fitness-progression-chart">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="h-auto w-full"
        role="img"
        aria-label={fillMessage(t("fitness.progression.chartLabel"), { metric: metricLabel })}
        aria-describedby={summaryId}
      >
        <line
          x1={PAD.left}
          x2={WIDTH - PAD.right}
          y1={HEIGHT - PAD.bottom}
          y2={HEIGHT - PAD.bottom}
          stroke="var(--trait)"
          strokeWidth={1}
        />
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              x1={x(tick)}
              x2={x(tick)}
              y1={HEIGHT - PAD.bottom}
              y2={HEIGHT - PAD.bottom + 4}
              stroke="var(--controle)"
              strokeWidth={1}
            />
            <text
              x={x(tick)}
              y={HEIGHT - 6}
              textAnchor="middle"
              fontSize={11}
              fill="var(--sourdine)"
            >
              {formatMonthShortFr(tick, todayKey)}
            </text>
          </g>
        ))}
        {targetPath !== "" ? (
          <path
            d={targetPath}
            fill="none"
            stroke="var(--controle)"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            data-testid="fitness-progression-target"
          />
        ) : null}
        <polyline points={line} fill="none" stroke="var(--sport)" strokeWidth={2} />
        {points.map((point) => (
          <circle
            key={point.workoutId}
            cx={x(point.calendarDate)}
            cy={y(point.value)}
            r={4}
            fill="var(--sport)"
            data-testid="fitness-progression-point"
          />
        ))}
      </svg>
      {currentTarget !== undefined ? (
        <p
          className="mt-1 text-right text-sm text-sourdine"
          data-testid="fitness-progression-current"
        >
          {fillMessage(t("fitness.progression.target"), {
            value: formatTarget(currentTarget.target) || format(currentTarget.value),
          })}
        </p>
      ) : null}
      <figcaption
        id={summaryId}
        className="mt-2 text-encre"
        data-testid="fitness-progression-summary"
      >
        {summary}
      </figcaption>
      <table className="sr-only" data-testid="fitness-progression-table">
        <caption>
          {fillMessage(t("fitness.progression.chartLabel"), { metric: metricLabel })}
        </caption>
        <thead>
          <tr>
            <th scope="col">{t("fitness.progression.tableDate")}</th>
            <th scope="col">{t("fitness.progression.tableValue")}</th>
            <th scope="col">{t("fitness.progression.tableTarget")}</th>
          </tr>
        </thead>
        <tbody>
          {points.map((point) => {
            const goal = targetOn(targetSteps, point.calendarDate);
            return (
              <tr key={point.workoutId}>
                <td>{formatCalendarDateFr(point.calendarDate, todayKey)}</td>
                <td>{format(point.value)}</td>
                <td>{goal === null ? "" : formatTarget(goal.target) || format(goal.value)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </figure>
  );
}
