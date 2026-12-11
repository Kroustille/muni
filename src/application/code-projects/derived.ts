import { safeExternalUrl } from "@/domain/external-url";
import type { CodeProject } from "@/domain/code-project";
import type { CodeProgress } from "@/domain/code-progress";
import { localCalendarDate } from "@/domain/music-practice-dates";

/**
 * Values derived from the device store, never stored (020 research R6): « Dernière avancée »,
 * whether today is recorded, the day counts and the list order (FR-012).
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

const isLive = (row: CodeProgress) => row.deletedAt === null;

export function lastProgressOn(rows: readonly CodeProgress[]): string | null {
  let latest: string | null = null;
  for (const row of rows) {
    if (isLive(row) && (latest === null || row.progressOn > latest)) latest = row.progressOn;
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
 * project, or removed progress, counts nowhere (FR-017).
 */
export function summarizeProjects(
  projects: readonly CodeProject[],
  progress: readonly CodeProgress[],
  today: string,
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
  for (const row of progress) {
    const facts = byProject.get(row.projectId);
    if (facts === undefined || !isLive(row)) continue;
    facts.total += 1;
    if (row.progressOn.startsWith(month)) facts.month += 1;
    if (row.progressOn === today) facts.today = true;
    if (facts.last === null || row.progressOn > facts.last) facts.last = row.progressOn;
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
