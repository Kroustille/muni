import type { RecapAchievement, RecapPeriodResolved } from "@/domain/recap";

/**
 * The « Code » section's summary line (020 FR-026): « 12 jours de code ce mois-ci » (distinct
 * days, with the phrase of the period when it is the current one), or « 2 projets avancés » for
 * one day.
 */
export type CodeRecapSummary =
  | { kind: "days"; count: number; current: "week" | "month" | "year" | null }
  | { kind: "projects"; count: number };

export function codeRecapSummary(
  lines: readonly RecapAchievement[],
  period: Pick<RecapPeriodResolved, "granularity" | "startDate" | "endDate">,
  today: string,
): CodeRecapSummary | null {
  const code = lines.filter((line) => line.domainId === "code");
  if (code.length === 0) return null;
  if (period.granularity === "day") {
    return {
      kind: "projects",
      count: new Set(code.map((line) => line.sourceCodeProjectId ?? line.title)).size,
    };
  }
  const current = today >= period.startDate && today <= period.endDate;
  return {
    kind: "days",
    count: new Set(code.map((line) => line.occurredOn)).size,
    current: current ? period.granularity : null,
  };
}
