import { compareHlc } from "@/domain/clock";
import type { CodeProgress } from "@/domain/code-progress";
import { effectiveRealizedOn, type Item } from "@/domain/item";

/**
 * 024 « days of progress » (plan § Release 2 — days of progress): a project's day counts when the
 * owner recorded it (020's progress row) or when at least one of its live ideas is realized on it.
 * No progress row is written for an idea, so a day held only by ideas stops counting by itself
 * once no realized idea remains on it, and a recorded day is never removed by an idea (SC-004).
 * Every reader of « days » (last progress, counts, history, Aujourd'hui, Pratiques, récap) reads
 * this union, so each day counts once.
 */

export type ProjectDay = {
  /** Calendar day `YYYY-MM-DD`. */
  day: string;
  /** The live progress row of that day, when the owner recorded it. */
  progress?: CodeProgress;
  /** The project's live ideas realized on that day, in the order they were realized. */
  ideas: Item[];
};

/** The realization order: the status stamp, then the id (one order on every device). */
function byRealization(a: Item, b: Item): number {
  const left = a.fieldsUpdatedAt.status;
  const right = b.fieldsUpdatedAt.status;
  if (left !== undefined && right !== undefined && left !== right) {
    try {
      return compareHlc(left, right);
    } catch {
      // A malformed stamp falls back to the id.
    }
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** A live, realized idea's day, or null (open, archived, deleted, or not an idea). */
export function ideaProgressDay(idea: Item): string | null {
  if (idea.type !== "idea" || idea.deletedAt !== null) return null;
  return effectiveRealizedOn(idea);
}

function addRow(days: Map<string, ProjectDay>, row: CodeProgress): void {
  const day = days.get(row.progressOn);
  if (day === undefined)
    days.set(row.progressOn, { day: row.progressOn, progress: row, ideas: [] });
  else day.progress = row;
}

function addIdea(days: Map<string, ProjectDay>, idea: Item, on: string): void {
  const day = days.get(on);
  if (day === undefined) days.set(on, { day: on, ideas: [idea] });
  else day.ideas.push(idea);
}

function sortIdeas(days: Map<string, ProjectDay>): void {
  for (const day of days.values()) day.ideas.sort(byRealization);
}

/**
 * The days of one project: `progress` are its rows and `ideas` its ideas (the caller filters by
 * project). Removed rows, deleted ideas and ideas that are not realized are left out here.
 */
export function projectDays(
  progress: readonly CodeProgress[],
  ideas: readonly Item[],
): Map<string, ProjectDay> {
  const days = new Map<string, ProjectDay>();
  for (const row of progress) if (row.deletedAt === null) addRow(days, row);
  for (const idea of ideas) {
    const on = ideaProgressDay(idea);
    if (on !== null) addIdea(days, idea, on);
  }
  sortIdeas(days);
  return days;
}

/**
 * The days of every project at once, keyed by project id. Free ideas (no project) are left out;
 * an idea whose project is unknown here still files under its id (the caller decides).
 */
export function daysByProject(
  progress: readonly CodeProgress[],
  ideas: readonly Item[],
): Map<string, Map<string, ProjectDay>> {
  const byProject = new Map<string, Map<string, ProjectDay>>();
  const daysOf = (projectId: string) => {
    let days = byProject.get(projectId);
    if (days === undefined) {
      days = new Map();
      byProject.set(projectId, days);
    }
    return days;
  };
  for (const row of progress) if (row.deletedAt === null) addRow(daysOf(row.projectId), row);
  for (const idea of ideas) {
    const projectId = idea.projectId ?? null;
    if (projectId === null) continue;
    const on = ideaProgressDay(idea);
    if (on !== null) addIdea(daysOf(projectId), idea, on);
  }
  for (const days of byProject.values()) sortIdeas(days);
  return byProject;
}

/** Ideas that belong to `projectId` (for `projectDays`). */
export function ideasOfProject(ideas: readonly Item[], projectId: string): Item[] {
  return ideas.filter((idea) => idea.type === "idea" && idea.projectId === projectId);
}
