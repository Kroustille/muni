import { addCalendarDays } from "@/application/recap/period";
import type { CodeProject } from "@/domain/code-project";
import type { CodeProgress } from "@/domain/code-progress";
import type { Item } from "@/domain/item";
import { summarizeProjects, type ProjectSummary } from "./derived";

export const TODAY_PROJECTS_MAX = 3;
/** A project last touched (or created) further back than this is not offered in Aujourd'hui. */
export const TODAY_PROJECTS_WINDOW_DAYS = 30;

/** The projects Aujourd'hui reads (FR-024): both lists, deleted rows included or not. */
export type TodayCodeProjectsSource = {
  listProjects(): Promise<CodeProject[]>;
  listProgress(): Promise<CodeProgress[]>;
};

/**
 * Aujourd'hui « Projets » (FR-024): up to 3 live, non-archived projects whose last progress (or
 * creation, without any) is within the last 30 days, most recent first. A realized idea's day
 * counts as a progress (024).
 */
export function selectTodayProjects(
  projects: readonly CodeProject[],
  progress: readonly CodeProgress[],
  today: string,
  ideas: readonly Item[] = [],
): ProjectSummary[] {
  const since = addCalendarDays(today, -TODAY_PROJECTS_WINDOW_DAYS);
  return summarizeProjects(projects, progress, today, ideas)
    .filter((row) => row.project.archivedAt === null && row.sortDay >= since)
    .slice(0, TODAY_PROJECTS_MAX);
}

/** Whether the account holds a live project (Aujourd'hui's welcome card is for empty accounts). */
export function hasLiveProject(projects: readonly CodeProject[]): boolean {
  return projects.some((project) => project.deletedAt === null);
}
