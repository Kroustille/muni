import { latestDay, type PracticeActivity } from "@/application/practices/practice-activity";
import type { CodeProgress } from "@/domain/code-progress";
import type { CodeProject } from "@/domain/code-project";

/**
 * The Pratiques › Projets line (020 FR-023): « Avancé aujourd'hui » · « Dernière avancée : il y a
 * 3 jours » · « Pas encore d'avancée » · « Note tes projets de code ». Read from the device only.
 * Archived projects count (their progress is real); deleted ones and removed days do not.
 */
export function codeProjectsActivity(
  projects: readonly CodeProject[],
  progress: readonly CodeProgress[],
  today: string,
): PracticeActivity {
  const live = new Set(
    projects.filter((project) => project.deletedAt === null).map((project) => project.id),
  );
  if (live.size === 0) return { kind: "none" };
  const last = latestDay(
    progress
      .filter((row) => row.deletedAt === null && live.has(row.projectId))
      .map((row) => row.progressOn),
    today,
  );
  return last === null ? { kind: "count", count: live.size } : { kind: "last", date: last };
}

export type CodeProjectsActivityReaders = {
  projects: { listProjects(): Promise<CodeProject[]> };
  progress: { listProgress(): Promise<CodeProgress[]> };
};

export async function readCodeProjectsActivity(
  readers: CodeProjectsActivityReaders,
  today: string,
): Promise<PracticeActivity> {
  const [projects, progress] = await Promise.all([
    readers.projects.listProjects(),
    readers.progress.listProgress(),
  ]);
  return codeProjectsActivity(projects, progress, today);
}
