import Link from "next/link";

import type { GoalListEntry } from "@/application/memories-growth/goal-use-cases";
import { domainColor, domainTint } from "@/components/list-type-visual";
import { t } from "@/i18n";
import {
  goalEntryHref,
  goalEntryTitle,
  goalGaugeColor,
  goalPeriodLabel,
  goalResultLine,
  goalVisual,
} from "./goal-format";
import { GoalProgressBar } from "./goal-progress-bar";

/** « Objectif annuel »: a quiet label, not a colour signal. */
export function AnnualBadge() {
  return (
    <span
      className="inline-flex shrink-0 items-center rounded-full border border-trait bg-brume px-2.5 py-1 text-xs font-semibold text-sourdine"
      data-testid="goal-annual-badge"
    >
      {t("progression.goals.annual")}
    </span>
  );
}

/**
 * One goal of the Objectifs tab: icon, title, period, a neutral gauge and the progress line.
 * Opens the goal, or the existing 002/003 screen for an annual goal.
 */
export function GoalCard({ entry, today }: { entry: GoalListEntry; today: string }) {
  const { goal, progress, phase } = entry;
  const visual = goalVisual(goal);
  const Icon = visual.icon;
  const iconColor =
    visual.domain === "souvenirs" ? "var(--aube-texte)" : domainColor(visual.domain);
  const reflectionDue = entry.source === "goal" && entry.reflectionDue;
  return (
    <Link
      href={goalEntryHref(entry)}
      className="flex flex-col gap-3 rounded-card border border-trait bg-carte p-4 text-encre transition-colors duration-150 hover:border-sourdine"
      data-testid="goal-card"
      data-goal-id={goal.id}
      data-source={entry.source}
    >
      <span className="flex items-start gap-3">
        <span
          aria-hidden
          className="flex size-9 shrink-0 items-center justify-center rounded-[10px]"
          style={{ backgroundColor: domainTint(visual.domain, 16), color: iconColor }}
        >
          <Icon className="size-[1.125rem]" strokeWidth={1.75} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span
            className="line-clamp-2 text-[0.9375rem] leading-snug font-semibold break-words"
            data-testid="goal-card-title"
          >
            {goalEntryTitle(entry)}
          </span>
          <span className="text-[0.8125rem] font-medium text-sourdine">
            {goalPeriodLabel(goal, today)}
          </span>
        </span>
        {entry.source === "annual" ? <AnnualBadge /> : null}
      </span>
      <GoalProgressBar progress={progress} color={goalGaugeColor(goal)} />
      <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="text-sm font-semibold tabular-nums" data-testid="goal-card-progress">
          {goalResultLine(goal, progress, phase)}
        </span>
        {reflectionDue ? (
          <span className="text-[0.8125rem] font-semibold text-aube-texte">
            {t("progression.goals.reflection.prompt")}
          </span>
        ) : null}
      </span>
    </Link>
  );
}
