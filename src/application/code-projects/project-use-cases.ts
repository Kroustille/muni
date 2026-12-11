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

export type CodeProjectPatch = { name?: string; url?: string | null };

export type CodeProjectUseCases = {
  /** Live projects (archived included), in store order; `includeDeleted` for undo windows. */
  listProjects(options?: { includeDeleted?: boolean }): Promise<CodeProject[]>;
  getProject(id: string, options?: { includeDeleted?: boolean }): Promise<CodeProject | undefined>;
  createProject(input: { name: string; url?: string | null }): Promise<CodeProject>;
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

export function createCodeProjectUseCases(deps: CodeProjectsUseCaseDeps): CodeProjectUseCases {
  const hlc = createFitnessHlc(deps.meta, deps.idGenerator, deps.now);
  const { projects } = deps.stores;
  const nowIso = () => new Date(deps.now()).toISOString();

  async function existing(id: string, includeDeleted: boolean): Promise<CodeProject> {
    const project = await projects.get(id);
    if (project === undefined || (!includeDeleted && project.deletedAt !== null)) {
      throw new CodeProjectError("not_found");
    }
    return project;
  }

  /** Writes `changes` with one fresh stamp on each changed field; unchanged writes nothing. */
  async function write(
    project: CodeProject,
    changes: Partial<Pick<CodeProject, "name" | "url" | "links" | "archivedAt" | "deletedAt">>,
  ): Promise<CodeProject> {
    const changed = (Object.keys(changes) as (keyof typeof changes)[]).filter(
      (field) => JSON.stringify(changes[field]) !== JSON.stringify(project[field]),
    );
    if (changed.length === 0) return project;
    const stamp = await hlc.nextFieldStamp();
    const next: CodeProject = {
      ...project,
      ...changes,
      fieldsUpdatedAt: {
        ...project.fieldsUpdatedAt,
        ...Object.fromEntries(changed.map((field) => [field, stamp])),
      },
    };
    return projects.upsert(next);
  }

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

    async updateProject(id, patch) {
      const project = await existing(id, false);
      const changes: CodeProjectPatch = {};
      if (patch.name !== undefined) changes.name = cleanCodeProjectName(patch.name);
      if (patch.url !== undefined) changes.url = cleanCodeProjectUrl(patch.url);
      return write(project, changes);
    },

    async setProjectLinks(id, links) {
      const project = await existing(id, false);
      return write(project, { links: cleanCodeProjectLinks(links) });
    },

    async archiveProject(id) {
      const project = await existing(id, false);
      if (project.archivedAt !== null) return project;
      return write(project, { archivedAt: nowIso() });
    },

    async unarchiveProject(id) {
      return write(await existing(id, false), { archivedAt: null });
    },

    async deleteProject(id) {
      const project = await existing(id, true);
      if (project.deletedAt !== null) return project;
      return write(project, { deletedAt: nowIso() });
    },

    async restoreProject(id) {
      return write(await existing(id, true), { deletedAt: null });
    },

    subscribe: (listener) => projects.subscribe(listener),
  };
}
