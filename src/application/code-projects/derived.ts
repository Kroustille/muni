import { safeExternalUrl } from "@/domain/external-url";
import type { CodeProject } from "@/domain/code-project";
import type { CodeProgress } from "@/domain/code-progress";
import type { Item } from "@/domain/item";
import { localCalendarDate } from "@/domain/music-practice-dates";
import { daysByProject, projectDays } from "./project-days";

/**
 * Values derived from the device store, never stored (020 research R6): « Dernière avancée »,
 * whether today is recorded, the day counts and the list order (FR-012). A day counts when it has
 * a live progress row or a realized idea of the project (024, `project-days.ts`), once.
 */

export type ProjectSummary = {
  project: CodeProject;
  /** Newest live progress day, or null. */
  lastProgressOn: string | null;
  /** Local calendar day the project was created on (« Ajouté hier »). */
  createdOn: string;
  /** `lastProgressOn ?? createdOn`: the list's sort key. */
  sortDay: string;
  recordedToday: boolean;
  daysTotal: number;
  daysThisMonth: number;
};

/** The device's calendar day of an instant (creation day of a project). */
export function localDayOfInstant(iso: string): string {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? iso.slice(0, 10) : localCalendarDate(ms);
}

/** Newest day of one project: its live rows and its realized ideas (`ideas`: that project's). */
export function lastProgressOn(
  rows: readonly CodeProgress[],
  ideas: readonly Item[] = [],
): string | null {
  let latest: string | null = null;
  for (const day of projectDays(rows, ideas).keys()) {
    if (latest === null || day > latest) latest = day;
  }
  return latest;
}

const collator = new Intl.Collator("fr", { sensitivity: "base" });

/** FR-012: last progress (else creation) day, newest first; ties by name in French order. */
export function compareSummaries(a: ProjectSummary, b: ProjectSummary): number {
  if (a.sortDay !== b.sortDay) return a.sortDay < b.sortDay ? 1 : -1;
  return (
    collator.compare(a.project.name, b.project.name) || a.project.id.localeCompare(b.project.id)
  );
}

/**
 * One summary per live project (archived included), sorted (FR-012). Progress of a deleted
 * project, or removed progress, counts nowhere (FR-017). `ideas` (024): the device's ideas; a
 * realized one adds its day to its project's days.
 */
export function summarizeProjects(
  projects: readonly CodeProject[],
  progress: readonly CodeProgress[],
  today: string,
  ideas: readonly Item[] = [],
): ProjectSummary[] {
  const month = today.slice(0, 7);
  const byProject = new Map<
    string,
    { last: string | null; total: number; month: number; today: boolean }
  >();
  for (const project of projects) {
    if (project.deletedAt === null) {
      byProject.set(project.id, { last: null, total: 0, month: 0, today: false });
    }
  }
  for (const [projectId, days] of daysByProject(progress, ideas)) {
    const facts = byProject.get(projectId);
    if (facts === undefined) continue;
    for (const day of days.keys()) {
      facts.total += 1;
      if (day.startsWith(month)) facts.month += 1;
      if (day === today) facts.today = true;
      if (facts.last === null || day > facts.last) facts.last = day;
    }
  }
  const summaries: ProjectSummary[] = [];
  for (const project of projects) {
    const facts = byProject.get(project.id);
    if (facts === undefined) continue;
    const createdOn = localDayOfInstant(project.createdAt);
    summaries.push({
      project,
      lastProgressOn: facts.last,
      createdOn,
      sortDay: facts.last ?? createdOn,
      recordedToday: facts.today,
      daysTotal: facts.total,
      daysThisMonth: facts.month,
    });
  }
  return summaries.sort(compareSummaries);
}

/**
 * A name proposed from a link (FR-003), parsed on the device: the last non-empty path segment,
 * decoded, without `.git`. `https://forge.example/someone/carnet` → « carnet ».
 */
export function proposeNameFromUrl(url: string): string | null {
  const safe = safeExternalUrl(url);
  if (safe === null) return null;
  const segments = new URL(safe).pathname.split("/").filter((segment) => segment !== "");
  const last = segments.at(-1);
  if (last === undefined) return null;
  let decoded = last;
  try {
    decoded = decodeURIComponent(last);
  } catch {
    // A malformed escape stays as typed.
  }
  const name = decoded.replace(/\.git$/i, "").trim();
  return name === "" ? null : name.slice(0, 100);
}
