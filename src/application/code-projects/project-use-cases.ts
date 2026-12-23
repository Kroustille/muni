import { createFitnessHlc } from "@/application/fitness/hlc";
import type {
  CodeProjectsLocalStores,
  Unsubscribe,
} from "@/application/ports/code-projects-repositories";
import type { IdGenerator } from "@/application/ports/id-generator";
import type { MetaStore } from "@/application/ports/item-repository";
import {
  CodeProjectError,
  cleanCodeProjectLinks,
  cleanCodeProjectName,
  cleanCodeProjectUrl,
  codeProjectSchema,
  type CodeProject,
  type CodeProjectLink,
} from "@/domain/code-project";
import { localCalendarDate } from "@/domain/music-practice-dates";
import { createWriteQueue } from "./write-queue";

/**
 * Projets de code (020 US1, US3): create with a name (and an optional link), rename, change the
 * link, archive, delete with undo. IndexedDB is the source of truth; the composition root wraps
 * every write so it schedules a background sync. Each write stamps only the fields it changes.
 */

export type CodeProjectsUseCaseDeps = {
  stores: CodeProjectsLocalStores;
  meta: MetaStore;
  idGenerator: IdGenerator;
  now: () => number;
  /** The device's local calendar day (`YYYY-MM-DD`) of a tap; injectable for tests. */
  today?: () => string;
};

/** What it doesn't name stays. */
export type CodeProjectPatch = {
  name?: string;
  url?: string | null;
  links?: readonly CodeProjectLink[];
};

export type CodeProjectUseCases = {
  /** Live projects (archived included), in store order; `includeDeleted` for undo windows. */
  listProjects(options?: { includeDeleted?: boolean }): Promise<CodeProject[]>;
  getProject(id: string, options?: { includeDeleted?: boolean }): Promise<CodeProject | undefined>;
  createProject(input: { name: string; url?: string | null }): Promise<CodeProject>;
  /**
   * Changes a live project as it is now, in the transaction that queues it, and returns the row it
   * replaced (028: « Annuler » puts it back). `change` may run twice and must not await: keep it a
   * pure function. When nothing changed, nothing is written and `after` is `before`.
   */
  editProject(
    id: string,
    change: (current: CodeProject) => CodeProjectPatch,
  ): Promise<{ before: CodeProject; after: CodeProject }>;
  updateProject(id: string, patch: CodeProjectPatch): Promise<CodeProject>;
  /** Replaces the project's own links (items; people and places with 017), deduplicated. */
  setProjectLinks(id: string, links: readonly CodeProjectLink[]): Promise<CodeProject>;
  archiveProject(id: string): Promise<CodeProject>;
  unarchiveProject(id: string): Promise<CodeProject>;
  /** Soft delete; its progress stays stored but hidden until `restoreProject` (FR-017). */
  deleteProject(id: string): Promise<CodeProject>;
  restoreProject(id: string): Promise<CodeProject>;
  subscribe(listener: () => void): Unsubscribe;
};

export function deviceToday(deps: Pick<CodeProjectsUseCaseDeps, "now" | "today">): string {
  return deps.today?.() ?? localCalendarDate(deps.now());
}

type ProjectFields = Partial<
  Pick<CodeProject, "name" | "url" | "links" | "archivedAt" | "deletedAt">
>;

const changedFields = (current: CodeProject, fields: ProjectFields) =>
  (Object.keys(fields) as (keyof ProjectFields)[]).filter(
    (field) => JSON.stringify(fields[field]) !== JSON.stringify(current[field]),
  );

/** `current` with `fields`, one fresh stamp on each that changed; null when none did. */
function withChanges(
  current: CodeProject,
  fields: ProjectFields,
  stamp: string,
): CodeProject | null {
  const changed = changedFields(current, fields);
  if (changed.length === 0) return null;
  return {
    ...current,
    ...fields,
    fieldsUpdatedAt: {
      ...current.fieldsUpdatedAt,
      ...Object.fromEntries(changed.map((field) => [field, stamp])),
    },
  };
}

export function createCodeProjectUseCases(deps: CodeProjectsUseCaseDeps): CodeProjectUseCases {
  const hlc = createFitnessHlc(deps.meta, deps.idGenerator, deps.now);
  const { projects } = deps.stores;
  const nowIso = () => new Date(deps.now()).toISOString();

  const serialized = createWriteQueue();

  /**
   * Every write to an existing project, as `people-places-use-cases.ts` does: the first read draws
   * no stamp when nothing changes, then the store's transaction applies `fieldsOf` again to the row
   * as it is then, so what a sync or another tab wrote meanwhile stays.
   */
  const write = (
    id: string,
    fieldsOf: (current: CodeProject) => ProjectFields,
  ): Promise<{ before: CodeProject; after: CodeProject }> =>
    serialized(async () => {
      const seen = await projects.get(id);
      if (seen === undefined) throw new CodeProjectError("not_found");
      if (changedFields(seen, fieldsOf(seen)).length === 0) return { before: seen, after: seen };
      const stamp = await hlc.nextFieldStamp();
      const written = await projects.update(id, (current) =>
        withChanges(current, fieldsOf(current), stamp),
      );
      if (written === undefined) throw new CodeProjectError("not_found");
      return written;
    });

  /** `write`, refused on a deleted project. */
  const writeLive = (id: string, fieldsOf: (current: CodeProject) => ProjectFields) =>
    write(id, (current) => {
      if (current.deletedAt !== null) throw new CodeProjectError("not_found");
      return fieldsOf(current);
    });

  const editProject: CodeProjectUseCases["editProject"] = (id, change) =>
    writeLive(id, (current) => {
      const { name, url, links } = change(current);
      return {
        ...(name === undefined ? {} : { name: cleanCodeProjectName(name) }),
        ...(url === undefined ? {} : { url: cleanCodeProjectUrl(url) }),
        ...(links === undefined ? {} : { links: cleanCodeProjectLinks(links) }),
      };
    });

  return {
    listProjects: (options = {}) => projects.list(options.includeDeleted ?? false),

    async getProject(id, options = {}) {
      const project = await projects.get(id);
      if (project === undefined) return undefined;
      return project.deletedAt === null || options.includeDeleted ? project : undefined;
    },

    async createProject(input) {
      const name = cleanCodeProjectName(input.name);
      const url = cleanCodeProjectUrl(input.url);
      const stamp = await hlc.nextFieldStamp();
      const project = codeProjectSchema.parse({
        id: deps.idGenerator.newId(),
        name,
        url,
        links: [],
        archivedAt: null,
        createdAt: nowIso(),
        deletedAt: null,
        fieldsUpdatedAt: {
          name: stamp,
          url: stamp,
          links: stamp,
          archivedAt: stamp,
          deletedAt: stamp,
        },
      });
      return projects.upsert(project);
    },

    editProject,

    updateProject: async (id, patch) => (await editProject(id, () => patch)).after,

    setProjectLinks: async (id, links) => (await editProject(id, () => ({ links }))).after,

    async archiveProject(id) {
      const archivedAt = nowIso();
      const { after } = await writeLive(id, (current) =>
        current.archivedAt === null ? { archivedAt } : {},
      );
      return after;
    },

    unarchiveProject: async (id) => (await writeLive(id, () => ({ archivedAt: null }))).after,

    async deleteProject(id) {
      const deletedAt = nowIso();
      const { after } = await write(id, (current) =>
        current.deletedAt === null ? { deletedAt } : {},
      );
      return after;
    },

    restoreProject: async (id) => (await write(id, () => ({ deletedAt: null }))).after,

    subscribe: (listener) => projects.subscribe(listener),
  };
}
