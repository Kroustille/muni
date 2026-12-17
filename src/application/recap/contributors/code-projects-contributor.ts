import type { RecapAchievement } from "@/domain/recap";
import { recapDateInRange } from "@/application/recap/period";
import type { DomainRecapContributor } from "@/application/recap/contributor-types";

/**
 * « Code » (020 US5): one line per day of code on a live project. The title is the project, the
 * subtitle its note for that day, or « Avancée ». 024: the line counts the project ideas realized
 * on that day, for the summary « 12 jours de code, 5 idées réalisées » (FR-021).
 */
export const codeProjectsRecapContributor: DomainRecapContributor = {
  domainId: "code",
  async collectAchievements(deps, range) {
    if (deps.codeProjects === undefined) return [];
    const rows = await deps.codeProjects.listProgressInRange(range.startDate, range.endDate);
    const achievements: RecapAchievement[] = [];
    for (const row of rows) {
      if (row.parentDeleted) continue;
      if (!recapDateInRange(row.progressOn, range.startDate, range.endDate)) continue;
      const ideas = row.realizedIdeas?.length ?? 0;
      achievements.push({
        domainId: "code",
        occurredOn: row.progressOn,
        sortInstant: `${row.progressOn}T12:00:00.000Z`,
        title: row.projectName,
        ...(row.note ? { subtitle: row.note } : { subtitleKey: "recap.code.line" }),
        sourceCodeProgressId: row.id,
        sourceCodeProjectId: row.projectId,
        deepLinkHref: `/projects/${row.projectId}`,
        ...(ideas > 0 ? { codeIdeasRealized: ideas } : {}),
      });
    }
    return achievements;
  },
};
