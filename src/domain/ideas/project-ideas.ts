import { compareHlc } from "../clock";
import { effectiveRealizedOn, type Item } from "../item";
import { compareProjectIdeas } from "./project-rank";

/**
 * 024: an idea's place relative to code projects. Pure rules shared by the use cases, the
 * Idées list, resurfacing, the récap and the glances (plan § Release 2 — use cases).
 */

/**
 * A free idea: no project, or a project that is not live here (deleted, or never seen on this
 * device: an idea another device added to a project this one deleted). Free ideas show in the
 * Idées list, its count, resurfacing and the ideas récap; the others only on their project's page
 * and in search (FR-010, FR-011, FR-021).
 */
export function isFreeIdea(idea: Item, liveProjectIds: ReadonlySet<string>): boolean {
  const projectId = idea.projectId ?? null;
  return projectId === null || !liveProjectIds.has(projectId);
}

/** Open: the status `open`, or none (021 reads a missing status as open). */
export function isOpenIdea(idea: Item): boolean {
  return idea.status === null || idea.status === "open";
}

export type ProjectIdeaLists = {
  /** Open ideas in the shared order: the first is « Prochaine ». */
  open: Item[];
  /** Realized ideas, newest day first. */
  realized: Item[];
  /** Archived ideas, most recently archived first. */
  archived: Item[];
};

export type ProjectIdeaGlance = {
  openCount: number;
  /** The first open idea (« Prochaine »), or null without open ideas. */
  next: Item | null;
};

/** Later status stamp first, then id: the order of the last state change. */
function newestStatusFirst(a: Item, b: Item): number {
  const left = a.fieldsUpdatedAt.status;
  const right = b.fieldsUpdatedAt.status;
  if (left !== undefined && right !== undefined && left !== right) {
    try {
      return compareHlc(right, left);
    } catch {
      // A malformed stamp falls back to the id.
    }
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function newestDayFirst(a: Item, b: Item): number {
  const left = effectiveRealizedOn(a) ?? "";
  const right = effectiveRealizedOn(b) ?? "";
  if (left !== right) return left < right ? 1 : -1;
  return newestStatusFirst(a, b);
}

/** A project's live ideas in its three sections (FR-008). `ideas` may hold any items. */
export function partitionProjectIdeas(
  ideas: readonly Item[],
  projectId: string,
): ProjectIdeaLists {
  const lists: ProjectIdeaLists = { open: [], realized: [], archived: [] };
  for (const idea of ideas) {
    if (idea.type !== "idea" || idea.deletedAt !== null || idea.projectId !== projectId) continue;
    if (idea.status === "realized") lists.realized.push(idea);
    else if (idea.status === "archived") lists.archived.push(idea);
    else lists.open.push(idea);
  }
  lists.open.sort(compareProjectIdeas);
  lists.realized.sort(newestDayFirst);
  lists.archived.sort(newestStatusFirst);
  return lists;
}

/** The glance of every project that has open ideas, keyed by project id (FR-018, FR-019). */
export function projectIdeaGlances(ideas: readonly Item[]): Map<string, ProjectIdeaGlance> {
  const openByProject = new Map<string, Item[]>();
  for (const idea of ideas) {
    const projectId = idea.projectId ?? null;
    if (idea.type !== "idea" || idea.deletedAt !== null || projectId === null) continue;
    if (!isOpenIdea(idea)) continue;
    const open = openByProject.get(projectId) ?? [];
    open.push(idea);
    openByProject.set(projectId, open);
  }
  const glances = new Map<string, ProjectIdeaGlance>();
  for (const [projectId, open] of openByProject) {
    open.sort(compareProjectIdeas);
    glances.set(projectId, { openCount: open.length, next: open[0] ?? null });
  }
  return glances;
}

/** One project's glance: its open ideas' count and the next one. */
export function projectIdeaGlanceOf(ideas: readonly Item[], projectId: string): ProjectIdeaGlance {
  return projectIdeaGlances(ideas).get(projectId) ?? { openCount: 0, next: null };
}
