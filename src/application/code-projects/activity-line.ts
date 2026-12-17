import { latestDay, type PracticeActivity } from "@/application/practices/practice-activity";
import type { CodeProgress } from "@/domain/code-progress";
import type { CodeProject } from "@/domain/code-project";
import type { Item } from "@/domain/item";
import { daysByProject } from "./project-days";

/**
 * The Pratiques › Projets line (020 FR-023): « Avancé aujourd'hui » · « Dernière avancée : il y a
 * 3 jours » · « Pas encore d'avancée » · « Note tes projets de code ». Read from the device only.
 * Archived projects count (their progress is real); deleted ones and removed days do not. A
 * realized idea's day counts as a progress of its project (024).
 */
export function codeProjectsActivity(
  projects: readonly CodeProject[],
  progress: readonly CodeProgress[],
  today: string,
  ideas: readonly Item[] = [],
): PracticeActivity {
  const live = new Set(
    projects.filter((project) => project.deletedAt === null).map((project) => project.id),
  );
  if (live.size === 0) return { kind: "none" };
  const days: string[] = [];
  for (const [projectId, byDay] of daysByProject(progress, ideas)) {
    if (live.has(projectId)) days.push(...byDay.keys());
  }
  const last = latestDay(days, today);
  return last === null ? { kind: "count", count: live.size } : { kind: "last", date: last };
}

export type CodeProjectsActivityReaders = {
  projects: { listProjects(): Promise<CodeProject[]> };
  progress: { listProgress(): Promise<CodeProgress[]> };
  /** The device's ideas (024); without it, only recorded days count. */
  ideas?: { listIdeas(): Promise<Item[]> };
};

export async function readCodeProjectsActivity(
  readers: CodeProjectsActivityReaders,
  today: string,
): Promise<PracticeActivity> {
  const [projects, progress, ideas] = await Promise.all([
    readers.projects.listProjects(),
    readers.progress.listProgress(),
    readers.ideas?.listIdeas() ?? Promise.resolve([]),
  ]);
  return codeProjectsActivity(projects, progress, today, ideas);
}
