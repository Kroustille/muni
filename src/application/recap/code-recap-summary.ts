import type { RecapAchievement, RecapPeriodResolved } from "@/domain/recap";

/**
 * The « Code » section's summary line (020 FR-026): « 12 jours de code ce mois-ci » (distinct
 * days, with the phrase of the period when it is the current one), or « 2 projets avancés » for
 * one day. 024 (FR-021): `ideas`, the project ideas realized in the period, when there are any.
 */
export type CodeRecapSummary = (
  | { kind: "days"; count: number; current: "week" | "month" | "year" | null }
  | { kind: "projects"; count: number }
) & { ideas?: number };

export function codeRecapSummary(
  lines: readonly RecapAchievement[],
  period: Pick<RecapPeriodResolved, "granularity" | "startDate" | "endDate">,
  today: string,
): CodeRecapSummary | null {
  const code = lines.filter((line) => line.domainId === "code");
  if (code.length === 0) return null;
  const ideas = code.reduce((sum, line) => sum + (line.codeIdeasRealized ?? 0), 0);
  const withIdeas = ideas > 0 ? { ideas } : {};
  if (period.granularity === "day") {
    return {
      kind: "projects",
      count: new Set(code.map((line) => line.sourceCodeProjectId ?? line.title)).size,
      ...withIdeas,
    };
  }
  const current = today >= period.startDate && today <= period.endDate;
  return {
    kind: "days",
    count: new Set(code.map((line) => line.occurredOn)).size,
    current: current ? period.granularity : null,
    ...withIdeas,
  };
}
