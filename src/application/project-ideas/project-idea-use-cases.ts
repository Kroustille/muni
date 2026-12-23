import type { CodeProjectUseCases } from "@/application/code-projects/project-use-cases";
import type { IdeaUseCases } from "@/application/ideas/idea-use-cases";
import type { ItemUseCases } from "@/application/items";
import { validateProgressDay } from "@/domain/code-progress";
import {
  isFreeIdea,
  isOpenIdea,
  partitionProjectIdeas,
  projectIdeaGlanceOf,
  projectIdeaGlances,
  type ProjectIdeaGlance,
  type ProjectIdeaLists,
} from "@/domain/ideas/project-ideas";
import { rankForSlot } from "@/domain/ideas/project-rank";
import type { IdeaStatus, Item, ItemPatch } from "@/domain/item";

export { isFreeIdea, type ProjectIdeaGlance, type ProjectIdeaLists };

/**
 * 024 use cases (plan § Release 2 — use cases): ideas that belong to a code project. They compose
 * the items use cases (every write is a local item write, queued for sync, so all of them work
 * offline) with the code project use cases. Ideas never write a progress row: a realized idea's
 * day is a day of progress by `project-days.ts`.
 *
 * - **One stamp per gesture**: every change of status writes `status` and `realizedOn` together
 *   (`stampTogether`), so two devices converge on the later choice as one unit (FR-024).
 * - **One write per move**: a reorder writes only the moved idea's `projectRank`.
 * - **Undo** restores the idea's status, day, rank and project exactly as they were (FR-017).
 */

export type ProjectIdeaErrorCode =
  "idea_not_found" | "project_not_found" | "invalid_day" | "future_day";

export class ProjectIdeaError extends Error {
  constructor(readonly code: ProjectIdeaErrorCode) {
    super(`project idea: ${code}`);
    this.name = "ProjectIdeaError";
  }
}

/** What « Annuler » puts back: the idea's fields before the gesture. */
export type ProjectIdeaUndo = {
  readonly id: string;
  readonly previous: Readonly<Pick<Item, "status" | "realizedOn" | "projectRank" | "projectId">>;
};

export type ProjectIdeaChange = { idea: Item; undo: ProjectIdeaUndo };

/** What « Annuler » after a project's deletion restores: the project and the ideas it took. */
export type ProjectDeletion = { readonly projectId: string; readonly ideaIds: readonly string[] };

/** The drop neighbours of a move: the idea right above (`before`) and right below (`after`). */
export type ReorderNeighbours = { before?: string; after?: string };

export type ProjectIdeaUseCases = {
  /** The device's calendar day: the default realization day and the latest one allowed. */
  today(): string;
  /** « Ajouter une idée »: a new open idea at the end of the project's open ideas, one write. */
  addProjectIdea(projectId: string, text: string): Promise<Item>;
  /** « Rattacher à un projet »: at the end of its open ideas; a realized idea keeps its day. */
  attachIdea(id: string, projectId: string): Promise<ProjectIdeaChange>;
  /** « Changer de projet »: the same write as attaching. */
  moveIdea(id: string, projectId: string): Promise<ProjectIdeaChange>;
  /** « Détacher du projet »: a free idea again. */
  detachIdea(id: string): Promise<ProjectIdeaChange>;
  /** A drag: the idea lands between its drop neighbours (one of them may be missing). */
  reorderIdea(id: string, neighbours: ReorderNeighbours): Promise<Item>;
  /** « Mettre en haut »: the next idea. */
  moveToTop(id: string): Promise<Item>;
  /** « Monter » / « Descendre »: one step (nothing at the top or at the bottom). */
  moveUp(id: string): Promise<Item>;
  moveDown(id: string): Promise<Item>;
  /** The check (today) or « Réalisée un autre jour »; a future day is refused. */
  realizeIdea(id: string, day?: string): Promise<ProjectIdeaChange>;
  /** « Changer la date » of a realized idea; a future day is refused. */
  changeRealizedDay(id: string, day: string): Promise<ProjectIdeaChange>;
  /** « Rouvrir »: open, without a day, at the end of the open ideas. */
  reopenIdea(id: string): Promise<ProjectIdeaChange>;
  /** « Archiver »: archived, without a day. */
  archiveProjectIdea(id: string): Promise<ProjectIdeaChange>;
  /** « Annuler »: the idea's status, day, rank and project as before the gesture. */
  undo(token: ProjectIdeaUndo): Promise<Item>;
  /**
   * 021's status actions (read view, swipes): a project idea goes through realize, reopen and
   * archive, so its day and rank are written; a free idea keeps 021's `setIdeaStatus`.
   */
  setIdeaStatus(id: string, status: IdeaStatus): Promise<Item>;
  /** The project page's « Idées »: open (ordered), realized (newest day first), archived. */
  listProjectIdeas(projectId: string): Promise<ProjectIdeaLists>;
  /** « {n} idées · Prochaine : {titre} » for one project. */
  projectIdeaGlance(projectId: string): Promise<ProjectIdeaGlance>;
  /** The glances of every project with open ideas (the projects list, Aujourd'hui). */
  projectIdeaGlances(): Promise<Map<string, ProjectIdeaGlance>>;
  /** Live ideas that name a project (deleted projects' included): the readers of days. */
  listIdeasWithProject(): Promise<Item[]>;
  /** Ids of the live projects (archived included), for `isFreeIdea`. */
  liveProjectIds(): Promise<Set<string>>;
  /** Deletes the project, then each of its live ideas (FR-020). */
  deleteProjectWithIdeas(projectId: string): Promise<ProjectDeletion>;
  restoreProjectWithIdeas(token: ProjectDeletion): Promise<void>;
  /**
   * « Restaurer » (028): a project deleted on another device, with the ideas its deletion took:
   * they were deleted right after it, and none deleted before comes back.
   */
  restoreDeletedProject(projectId: string): Promise<void>;
};

export type ProjectIdeaUseCasesDeps = {
  items: Pick<ItemUseCases, "getItem" | "updateItem" | "deleteItem" | "restoreItem" | "listItems">;
  ideas: Pick<IdeaUseCases, "createIdea" | "setIdeaStatus">;
  projects: Pick<
    CodeProjectUseCases,
    "getProject" | "listProjects" | "deleteProject" | "restoreProject"
  >;
  /** The device's deleted ideas; without it, « Restaurer » brings the project back alone. */
  deletedIdeas?: () => Promise<Item[]>;
  /** The device's calendar day (`YYYY-MM-DD`), as 020's progress uses. */
  today: () => string;
};

const snapshot = (idea: Item): ProjectIdeaUndo["previous"] => ({
  status: idea.status,
  realizedOn: idea.realizedOn ?? null,
  projectRank: idea.projectRank ?? null,
  projectId: idea.projectId ?? null,
});

export function createProjectIdeaUseCases(deps: ProjectIdeaUseCasesDeps): ProjectIdeaUseCases {
  const { items, ideas, projects } = deps;

  async function requireIdea(id: string): Promise<Item> {
    const idea = await items.getItem(id);
    if (idea === undefined || idea.type !== "idea" || idea.deletedAt !== null) {
      throw new ProjectIdeaError("idea_not_found");
    }
    return idea;
  }

  async function requireProject(projectId: string): Promise<void> {
    if ((await projects.getProject(projectId)) === undefined) {
      throw new ProjectIdeaError("project_not_found");
    }
  }

  function checkDay(day: string): void {
    const issue = validateProgressDay(day, deps.today());
    if (issue !== null) throw new ProjectIdeaError(issue);
  }

  const liveIdeas = () => items.listItems("idea");

  /** The project's open ideas in order, without `exceptId`. */
  async function openIdeas(projectId: string, exceptId?: string): Promise<Item[]> {
    return partitionProjectIdeas(await liveIdeas(), projectId).open.filter(
      (idea) => idea.id !== exceptId,
    );
  }

  /** A key after the project's last open idea (`exceptId` left out). */
  async function endRank(projectId: string, exceptId?: string): Promise<string> {
    const open = await openIdeas(projectId, exceptId);
    return rankForSlot(
      open.map((idea) => idea.projectRank ?? null),
      open.length,
      "keepBefore",
    );
  }

  /** One write, every field under one stamp; the change and its undo. */
  async function write(idea: Item, patch: ItemPatch): Promise<ProjectIdeaChange> {
    const updated = await items.updateItem(idea.id, patch, { stampTogether: true });
    return { idea: updated, undo: { id: idea.id, previous: snapshot(idea) } };
  }

  async function assignProject(id: string, projectId: string): Promise<ProjectIdeaChange> {
    const idea = await requireIdea(id);
    await requireProject(projectId);
    if (idea.projectId === projectId) return { idea, undo: { id, previous: snapshot(idea) } };
    const projectRank = isOpenIdea(idea) ? await endRank(projectId, id) : null;
    return write(idea, { projectId, projectRank });
  }

  /** Moves `id` into `slot` of its project's open ideas (the list without it). */
  async function moveToSlot(
    idea: Item,
    open: readonly Item[],
    slot: number,
    keep: "keepAfter" | "keepBefore",
  ): Promise<Item> {
    const projectRank = rankForSlot(
      open.map((row) => row.projectRank ?? null),
      slot,
      keep,
    );
    return items.updateItem(idea.id, { projectRank });
  }

  async function openPosition(id: string) {
    const idea = await requireIdea(id);
    const projectId = idea.projectId ?? null;
    if (projectId === null || !isOpenIdea(idea)) return null;
    const all = await openIdeas(projectId);
    const index = all.findIndex((row) => row.id === id);
    return { idea, index, others: all.filter((row) => row.id !== id) };
  }

  async function realize(id: string, day: string): Promise<ProjectIdeaChange> {
    checkDay(day);
    const idea = await requireIdea(id);
    return write(idea, { status: "realized", realizedOn: day });
  }

  async function reopen(id: string): Promise<ProjectIdeaChange> {
    const idea = await requireIdea(id);
    const projectId = idea.projectId ?? null;
    const projectRank = projectId === null ? null : await endRank(projectId, id);
    return write(idea, { status: "open", realizedOn: null, projectRank });
  }

  async function archive(id: string): Promise<ProjectIdeaChange> {
    const idea = await requireIdea(id);
    return write(idea, { status: "archived", realizedOn: null });
  }

  return {
    today: deps.today,

    async addProjectIdea(projectId, text) {
      await requireProject(projectId);
      const projectRank = await endRank(projectId);
      return ideas.createIdea({ text, projectId, projectRank });
    },

    attachIdea: assignProject,

    moveIdea: assignProject,

    async detachIdea(id) {
      const idea = await requireIdea(id);
      return write(idea, { projectId: null, projectRank: null });
    },

    async reorderIdea(id, { before, after }) {
      const position = await openPosition(id);
      if (position === null) return requireIdea(id);
      const { idea, index, others } = position;
      const afterIndex = after === undefined ? -1 : others.findIndex((row) => row.id === after);
      const beforeIndex = before === undefined ? -1 : others.findIndex((row) => row.id === before);
      const slot =
        afterIndex >= 0 ? afterIndex : beforeIndex >= 0 ? beforeIndex + 1 : others.length;
      return moveToSlot(idea, others, slot, slot <= index ? "keepAfter" : "keepBefore");
    },

    async moveToTop(id) {
      const position = await openPosition(id);
      if (position === null) return requireIdea(id);
      if (position.index === 0) return position.idea;
      return moveToSlot(position.idea, position.others, 0, "keepAfter");
    },

    async moveUp(id) {
      const position = await openPosition(id);
      if (position === null) return requireIdea(id);
      if (position.index <= 0) return position.idea;
      return moveToSlot(position.idea, position.others, position.index - 1, "keepAfter");
    },

    async moveDown(id) {
      const position = await openPosition(id);
      if (position === null) return requireIdea(id);
      if (position.index >= position.others.length) return position.idea;
      return moveToSlot(position.idea, position.others, position.index + 1, "keepBefore");
    },

    realizeIdea: (id, day = deps.today()) => realize(id, day),

    changeRealizedDay: (id, day) => realize(id, day),

    reopenIdea: reopen,

    archiveProjectIdea: archive,

    async undo({ id, previous }) {
      const idea = await items.getItem(id);
      if (idea === undefined || idea.type !== "idea") throw new ProjectIdeaError("idea_not_found");
      return items.updateItem(id, { ...previous }, { stampTogether: true });
    },

    async setIdeaStatus(id, status) {
      const idea = await requireIdea(id);
      if ((idea.projectId ?? null) === null) return ideas.setIdeaStatus(id, status);
      if (status === "realized") return (await realize(id, deps.today())).idea;
      if (status === "archived") return (await archive(id)).idea;
      return (await reopen(id)).idea;
    },

    listProjectIdeas: async (projectId) => partitionProjectIdeas(await liveIdeas(), projectId),

    projectIdeaGlance: async (projectId) => projectIdeaGlanceOf(await liveIdeas(), projectId),

    projectIdeaGlances: async () => projectIdeaGlances(await liveIdeas()),

    listIdeasWithProject: async () =>
      (await liveIdeas()).filter((idea) => (idea.projectId ?? null) !== null),

    liveProjectIds: async () =>
      new Set((await projects.listProjects()).map((project) => project.id)),

    async deleteProjectWithIdeas(projectId) {
      await projects.deleteProject(projectId);
      const ideaIds: string[] = [];
      for (const idea of await liveIdeas()) {
        if (idea.projectId !== projectId) continue;
        await items.deleteItem(idea.id);
        ideaIds.push(idea.id);
      }
      return { projectId, ideaIds };
    },

    async restoreProjectWithIdeas({ projectId, ideaIds }) {
      await projects.restoreProject(projectId);
      for (const id of ideaIds) await items.restoreItem(id);
    },

    async restoreDeletedProject(projectId) {
      const deletedAt = (await projects.getProject(projectId, { includeDeleted: true }))?.deletedAt;
      const deleted = (await deps.deletedIdeas?.()) ?? [];
      await projects.restoreProject(projectId);
      if (deletedAt == null) return;
      for (const idea of deleted) {
        if (idea.projectId !== projectId || idea.deletedAt === null) continue;
        if (Date.parse(idea.deletedAt) >= Date.parse(deletedAt)) await items.restoreItem(idea.id);
      }
    },
  };
}
