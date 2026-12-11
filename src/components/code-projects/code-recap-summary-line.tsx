import { codeRecapSummary, type CodeRecapSummary } from "@/application/recap/code-recap-summary";
import { localTodayDateKey } from "@/application/recap/period";
import type { RecapAchievement, RecapPeriodResolved } from "@/domain/recap";
import { t, tPlural, type MessageKey } from "@/i18n";

const PERIOD_KEY: Record<"week" | "month" | "year", MessageKey> = {
  week: "recap.code.period.week",
  month: "recap.code.period.month",
  year: "recap.code.period.year",
};

/** « 12 jours de code ce mois-ci », « 9 jours de code », « 2 projets avancés ». */
export function codeRecapSummaryText(summary: CodeRecapSummary): string {
  if (summary.kind === "projects") return tPlural("recap.code.projects", summary.count);
  const days = tPlural("recap.code.days", summary.count);
  return summary.current === null ? days : `${days} ${t(PERIOD_KEY[summary.current])}`;
}

/** The « Code » section's summary line in Récap (020 FR-026). */
export function CodeRecapSummaryLine({
  lines,
  period,
}: {
  lines: readonly RecapAchievement[];
  period: RecapPeriodResolved;
}) {
  const summary = codeRecapSummary(lines, period, localTodayDateKey(period.timeZone));
  if (summary === null) return null;
  return (
    <p className="mb-2 text-sm text-sourdine" data-testid="recap-code-summary">
      {codeRecapSummaryText(summary)}
    </p>
  );
}
