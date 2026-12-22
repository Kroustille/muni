import type { CodeProject } from "@/domain/code-project";
import { codeProgressId, type CodeProgress } from "@/domain/code-progress";
import { updateStoredRow } from "../../helpers/memory-synced-store";

/** Fixtures for 020 Projets de code (T2002). */

export const CREATED = "2026-11-01T10:00:00.000Z";
export const PROJECT_ID = "00000000-0000-4000-8000-000000000001";
export const OTHER_PROJECT_ID = "00000000-0000-4000-8000-000000000002";
export const ITEM_ID = "a7d10000-0000-4000-8000-000000000001";

/** Two simulated devices' HLC stamps (`${wallMs}-${counter}-${device}`). */
export const DEVICE_ONE = "11111111-1111-4111-8111-111111111111";
export const DEVICE_TWO = "22222222-2222-4222-8222-222222222222";
export const stampOn = (device: string, wallMs: number, counter = 0): string =>
  `${wallMs}-${counter}-${device}`;

export function buildProject(overrides: Partial<CodeProject> = {}): CodeProject {
  return {
    id: PROJECT_ID,
    name: "Carnet de recettes",
    url: null,
    links: [],
    archivedAt: null,
    createdAt: CREATED,
    deletedAt: null,
    fieldsUpdatedAt: {},
    ...overrides,
  };
}

export const projectWithLink = (overrides: Partial<CodeProject> = {}): CodeProject =>
  buildProject({ url: "https://forge.example/someone/carnet", ...overrides });

export const archivedProject = (overrides: Partial<CodeProject> = {}): CodeProject =>
  buildProject({ archivedAt: "2026-11-20T10:00:00.000Z", ...overrides });

export const deletedProject = (overrides: Partial<CodeProject> = {}): CodeProject =>
  buildProject({ deletedAt: "2026-11-21T10:00:00.000Z", ...overrides });

/** A progress row with its derived id (async: the id is a UUIDv5 over WebCrypto). */
export async function buildProgress(
  overrides: Partial<CodeProgress> & { projectId?: string; progressOn?: string } = {},
): Promise<CodeProgress> {
  const projectId = overrides.projectId ?? PROJECT_ID;
  const progressOn = overrides.progressOn ?? "2026-12-10";
  return {
    id: await codeProgressId(projectId, progressOn),
    projectId,
    progressOn,
    note: null,
    createdAt: `${progressOn}T20:00:00.000Z`,
    deletedAt: null,
    fieldsUpdatedAt: {},
    ...overrides,
  };
}

/** One live progress per day, for `projectId`, on each of `days`. */
export function buildHistory(projectId: string, days: readonly string[]): Promise<CodeProgress[]> {
  return Promise.all(days.map((progressOn) => buildProgress({ projectId, progressOn })));
}

/** In-memory 020 stores with their outboxes (unit tests of the use cases). */
export function memoryCodeProjectStores(
  initial: { projects?: CodeProject[]; progress?: CodeProgress[] } = {},
) {
  function store<T extends { id: string; deletedAt: string | null }>(rows: T[]) {
    const byId = new Map(rows.map((row) => [row.id, structuredClone(row)]));
    const queued = new Set<string>();
    const listeners = new Set<() => void>();
    let writes = 0;
    return {
      rows: byId,
      queued,
      writes: () => writes,
      get: async (id: string) => structuredClone(byId.get(id)),
      list: async (includeDeleted = false) =>
        [...byId.values()]
          .filter((row) => includeDeleted || row.deletedAt === null)
          .map((row) => structuredClone(row)),
      upsert: async (row: T, options: { enqueue?: boolean } = {}) => {
        writes += 1;
        byId.set(row.id, structuredClone(row));
        if (options.enqueue !== false) queued.add(row.id);
        for (const listener of [...listeners]) listener();
        return row;
      },
      update: async (id: string, change: (current: T) => T | null) =>
        updateStoredRow(byId, id, change, () => {
          writes += 1;
          queued.add(id);
          for (const listener of [...listeners]) listener();
        }),
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      outbox: async () => [...queued],
      clearOutbox: async (ids: string[]) => ids.forEach((id) => queued.delete(id)),
    };
  }
  const projects = store<CodeProject>(initial.projects ?? []);
  const progressBase = store<CodeProgress>(initial.progress ?? []);
  const progress = {
    ...progressBase,
    listByProject: async (projectId: string, includeDeleted = false) =>
      (await progressBase.list(includeDeleted)).filter((row) => row.projectId === projectId),
  };
  return { projects, progress };
}

export function memoryMeta() {
  const data = new Map<string, unknown>();
  return {
    get: async (key: string) => data.get(key) as never,
    set: async (key: string, value: unknown) => {
      data.set(key, value);
    },
  };
}

/** Calendar days going back from `from` (inclusive), one every `step` days. */
export function daysBack(from: string, count: number, step = 1): string[] {
  const [y, m, d] = from.split("-").map(Number) as [number, number, number];
  return Array.from({ length: count }, (_, index) =>
    new Date(Date.UTC(y, m - 1, d - index * step)).toISOString().slice(0, 10),
  );
}
