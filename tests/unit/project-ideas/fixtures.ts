import type { CodeProject } from "@/domain/code-project";
import type { CodeProgress } from "@/domain/code-progress";
import { newItem, type IdeaStatus, type Item } from "@/domain/item";

import {
  archivedProject,
  buildProgress,
  buildProject,
  deletedProject,
  DEVICE_ONE,
  DEVICE_TWO,
  stampOn,
} from "../code-projects/fixtures";

/**
 * 024 fixtures (T2407): projects (live, archived, deleted), ideas in every state with and without
 * a project, realized ideas with and without `realizedOn` (an older tab's), progress rows with and
 * without notes, and a fixed clock. The suite runs in Pacific/Auckland and in UTC: a stamp's local
 * day is computed with `localCalendarDate`, never written by hand.
 */

export { DEVICE_ONE, DEVICE_TWO, stampOn };

/** 2026-12-17 12:00 UTC (13:00 in Paris). */
export const FIXED_NOW = Date.parse("2026-12-17T12:00:00.000Z");
export const TODAY = "2026-12-17";
export const YESTERDAY = "2026-12-16";

/** The day key `days` after `day` (negative: before), on UTC day numbers. */
export function addDays(day: string, days: number): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10);
}

/** Noon UTC on `day`, as epoch milliseconds (its local day depends on the zone). */
export const noonOf = (day: string): number => Date.parse(`${day}T12:00:00.000Z`);

export const LIVE_PROJECT_ID = "02400000-0000-4000-8000-000000000001";
export const OTHER_PROJECT_ID = "02400000-0000-4000-8000-000000000002";
export const ARCHIVED_PROJECT_ID = "02400000-0000-4000-8000-000000000003";
export const DELETED_PROJECT_ID = "02400000-0000-4000-8000-000000000004";
/** A project this device never saw (an orphan's project). */
export const UNKNOWN_PROJECT_ID = "02400000-0000-4000-8000-000000000005";

export const liveProject = (overrides: Partial<CodeProject> = {}): CodeProject =>
  buildProject({ id: LIVE_PROJECT_ID, name: "Muni", ...overrides });
export const otherProject = (overrides: Partial<CodeProject> = {}): CodeProject =>
  buildProject({ id: OTHER_PROJECT_ID, name: "Carnet", ...overrides });
export const archivedOne = (overrides: Partial<CodeProject> = {}): CodeProject =>
  archivedProject({ id: ARCHIVED_PROJECT_ID, name: "Vieux site", ...overrides });
export const deletedOne = (overrides: Partial<CodeProject> = {}): CodeProject =>
  deletedProject({ id: DELETED_PROJECT_ID, name: "Brouillon", ...overrides });

export function everyProject(): CodeProject[] {
  return [liveProject(), otherProject(), archivedOne(), deletedOne()];
}

let counter = 0;

/** A deterministic idea id; `seed` keeps ids ordered when a test needs it. */
export function projectIdeaId(seed?: string): string {
  if (seed !== undefined) return `${seed.padEnd(8, "0").slice(0, 8)}-0000-4000-8000-000000000024`;
  counter += 1;
  return `00000024-0000-4000-8000-${counter.toString(16).padStart(12, "0")}`;
}

const STAMP = stampOn(DEVICE_ONE, noonOf("2026-12-01"));

export type ProjectIdeaInput = {
  id?: string;
  text?: string;
  status?: IdeaStatus | null;
  projectId?: string | null;
  projectRank?: string | null;
  realizedOn?: string | null;
  deletedAt?: string | null;
  /** The status stamp (defaults to the creation stamp). */
  statusStamp?: string;
  createdAt?: string;
};

/** An idea, attached to `projectId` when given, with title, text and status stamped. */
export function buildProjectIdea(input: ProjectIdeaInput = {}): Item {
  const notes = input.text ?? "Export CSV des lectures";
  const item = newItem({
    id: input.id ?? projectIdeaId(),
    type: "idea",
    title: notes.split("\n")[0]!,
    createdAt: input.createdAt ?? "2026-12-01T12:00:00.000Z",
    notes,
    status: input.status === undefined ? "open" : input.status,
    projectId: input.projectId ?? null,
    projectRank: input.projectRank ?? null,
    realizedOn: input.realizedOn ?? null,
  });
  const stamped: Record<string, string> = { title: STAMP, notes: STAMP, status: STAMP };
  if (input.statusStamp !== undefined) stamped.status = input.statusStamp;
  for (const field of ["projectId", "projectRank", "realizedOn"] as const) {
    if ((input[field] ?? null) !== null) stamped[field] = stamped.status!;
  }
  return { ...item, deletedAt: input.deletedAt ?? null, fieldsUpdatedAt: stamped };
}

/** Ideas in every state, free and attached to the live project. */
export function projectIdeasInEveryState(): Record<
  | "freeOpen"
  | "freeRealized"
  | "openFirst"
  | "openSecond"
  | "realizedToday"
  | "realizedYesterday"
  | "realizedByOlderTab"
  | "archived"
  | "deleted"
  | "archivedProjectIdea"
  | "orphan",
  Item
> {
  return {
    freeOpen: buildProjectIdea({ text: "Une idée libre" }),
    freeRealized: buildProjectIdea({ text: "Une idée libre réalisée", status: "realized" }),
    openFirst: buildProjectIdea({
      text: "Tri par date dans les souvenirs",
      projectId: LIVE_PROJECT_ID,
      projectRank: "a0",
    }),
    openSecond: buildProjectIdea({
      text: "Export CSV des lectures",
      projectId: LIVE_PROJECT_ID,
      projectRank: "a1",
    }),
    realizedToday: buildProjectIdea({
      text: "Mode sombre",
      status: "realized",
      projectId: LIVE_PROJECT_ID,
      realizedOn: TODAY,
    }),
    realizedYesterday: buildProjectIdea({
      text: "Recherche plein texte",
      status: "realized",
      projectId: LIVE_PROJECT_ID,
      realizedOn: YESTERDAY,
    }),
    // An older tab realized it: no `realizedOn`, its day is its status stamp's local day.
    realizedByOlderTab: buildProjectIdea({
      text: "Icône de l'app",
      status: "realized",
      projectId: LIVE_PROJECT_ID,
      statusStamp: stampOn(DEVICE_TWO, noonOf("2026-12-12")),
    }),
    archived: buildProjectIdea({
      text: "Widget météo",
      status: "archived",
      projectId: LIVE_PROJECT_ID,
    }),
    deleted: buildProjectIdea({
      text: "Une idée supprimée",
      projectId: LIVE_PROJECT_ID,
      projectRank: "a2",
      deletedAt: "2026-12-15T12:00:00.000Z",
    }),
    archivedProjectIdea: buildProjectIdea({
      text: "Refaire le pied de page",
      projectId: ARCHIVED_PROJECT_ID,
      projectRank: "a0",
    }),
    orphan: buildProjectIdea({
      text: "Une idée venue d'ailleurs",
      projectId: UNKNOWN_PROJECT_ID,
      projectRank: "a0",
    }),
  };
}

/** A progress row on the live project, with or without a note. */
export function progressOn(
  day: string,
  overrides: Partial<CodeProgress> & { projectId?: string } = {},
): Promise<CodeProgress> {
  return buildProgress({ projectId: LIVE_PROJECT_ID, progressOn: day, ...overrides });
}

export const progressWithNote = (day: string, note = "Refonte du login") =>
  progressOn(day, { note });
