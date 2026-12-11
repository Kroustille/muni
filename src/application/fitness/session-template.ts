import type { FitnessScheduledSessionRepository } from "@/application/ports/fitness-scheduled-session-repository";
import type { FitnessSessionTemplateRepository } from "@/application/ports/fitness-session-template-repository";
import type { MetaStore } from "@/application/ports/item-repository";
import type { IdGenerator } from "@/application/ports/id-generator";
import {
  fitnessSessionTemplateSchema,
  type FitnessSessionTemplate,
  type TemplateExercise,
} from "@/domain/fitness/session-template";
import {
  ensureRowKeys,
  rowWithTarget,
  TARGET_LIMITS,
  targetIssues,
  type ExerciseTarget,
  type TargetIssue,
} from "@/domain/fitness/exercise-target";
import { createFitnessHlc } from "./hlc";
import { localCalendarDate } from "./today";

export type FitnessSessionTemplateUseCasesDeps = {
  templates: FitnessSessionTemplateRepository;
  /** 019: deleting a séance also removes its planned séances from today on (FR-002). */
  scheduled?: FitnessScheduledSessionRepository;
  meta: MetaStore;
  idGenerator: IdGenerator;
  now: () => number;
};

export type FitnessSessionTemplateUseCases = {
  listTemplates(): Promise<FitnessSessionTemplate[]>;
  getTemplate(id: string): Promise<FitnessSessionTemplate | undefined>;
  createTemplate(input: {
    title: string;
    templateExercises?: TemplateExercise[];
  }): Promise<FitnessSessionTemplate>;
  updateTemplate(
    id: string,
    patch: { title?: string; templateExercises?: TemplateExercise[]; sortOrder?: number },
  ): Promise<FitnessSessionTemplate>;
  /** Soft delete, with the planned séances dated today or later (FR-002): undo restores both. */
  deleteTemplate(id: string): Promise<{ plannedIds: string[] }>;
  restoreTemplate(id: string, options?: { plannedIds?: string[] }): Promise<FitnessSessionTemplate>;
  /** 019 (FR-011): checked field by field; an invalid target writes nothing. */
  setExerciseTarget(
    templateId: string,
    index: number,
    target: ExerciseTarget,
  ): Promise<SetExerciseTargetResult>;
  /** The row's note, shown under the exercise in a workout (at most 500 characters). */
  setExerciseNotes(
    templateId: string,
    index: number,
    notes: string,
  ): Promise<FitnessSessionTemplate>;
  addExercise(templateId: string, exerciseId: string): Promise<FitnessSessionTemplate>;
  /** Any edit of the rows, as one stamped write (a suggestion applied or dismissed, its undo). */
  editExerciseRows(
    templateId: string,
    edit: (rows: TemplateExercise[]) => TemplateExercise[],
  ): Promise<FitnessSessionTemplate>;
  removeExercise(templateId: string, index: number): Promise<RemovedTemplateRow | undefined>;
  restoreExercise(templateId: string, removed: RemovedTemplateRow): Promise<FitnessSessionTemplate>;
  moveExercise(
    templateId: string,
    index: number,
    direction: -1 | 1,
  ): Promise<FitnessSessionTemplate>;
  /** A copy with new row keys, titled by `copyTitle` (« Haut du corps (copie) »). */
  duplicateTemplate(
    id: string,
    copyTitle: (title: string) => string,
  ): Promise<FitnessSessionTemplate>;
  /** « Monter » / « Descendre » in the séance list. */
  moveTemplate(id: string, direction: -1 | 1): Promise<void>;
  /**
   * Saves the séance library as edited (« Enregistrer », or leaving the page). A séance is
   * written under its draft id, so saving again never duplicates it, and only with the fields
   * changed since the library was opened (`loaded`). A blank title writes nothing and names the
   * séance; with `skipUntitled` the other séances are saved, and an untitled one already stored
   * keeps its title.
   */
  saveTemplateLibrary(
    drafts: TemplateDraft[],
    options: { loaded: TemplateDraft[]; skipUntitled?: boolean },
  ): Promise<SaveTemplateLibraryResult>;
};

export type SetExerciseTargetResult =
  { ok: true; template: FitnessSessionTemplate } | { ok: false; issues: TargetIssue[] };

export type RemovedTemplateRow = { index: number; row: TemplateExercise };

/** A séance as the library editor holds it. */
export type TemplateDraft = {
  id: string;
  title: string;
  sortOrder: number;
  templateExercises: TemplateExercise[];
};

export type SaveTemplateLibraryResult =
  { ok: true; savedIds: string[] } | { ok: false; untitledIds: string[] };

const TITLE_MAX = 200;

export function isValidTemplateTitle(title: string): boolean {
  const trimmed = title.trim();
  return trimmed.length > 0 && trimmed.length <= TITLE_MAX;
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function createFitnessSessionTemplateUseCases(
  deps: FitnessSessionTemplateUseCasesDeps,
): FitnessSessionTemplateUseCases {
  const hlc = createFitnessHlc(deps.meta, deps.idGenerator, deps.now);

  async function patchTemplate(
    id: string,
    patch: { title?: string; templateExercises?: TemplateExercise[]; sortOrder?: number },
  ): Promise<FitnessSessionTemplate> {
    const current = await deps.templates.get(id);
    if (current === undefined) throw new Error("template not found");
    const stamp = await hlc.nextFieldStamp();
    const fieldsUpdatedAt = { ...current.fieldsUpdatedAt };
    const next: FitnessSessionTemplate = { ...current };
    if (patch.title !== undefined) {
      next.title = patch.title.trim();
      fieldsUpdatedAt.title = stamp;
    }
    if (patch.templateExercises !== undefined) {
      next.templateExercises = patch.templateExercises;
      fieldsUpdatedAt.templateExercises = stamp;
    }
    if (patch.sortOrder !== undefined) {
      next.sortOrder = patch.sortOrder;
      fieldsUpdatedAt.sortOrder = stamp;
    }
    next.fieldsUpdatedAt = fieldsUpdatedAt;
    return deps.templates.upsert(
      fitnessSessionTemplateSchema.parse(next) as FitnessSessionTemplate,
    );
  }

  /** Edits the rows of a séance; rows without a key get one on the way (FR-015). */
  async function editRows(
    templateId: string,
    edit: (rows: TemplateExercise[]) => TemplateExercise[],
  ): Promise<FitnessSessionTemplate> {
    const current = await deps.templates.get(templateId);
    if (current === undefined) throw new Error("template not found");
    const keyed = ensureRowKeys(current.templateExercises, () => deps.idGenerator.newId());
    const rows = edit(keyed);
    if (rows === current.templateExercises) return current;
    return patchTemplate(templateId, { templateExercises: rows });
  }

  function withRow(
    rows: TemplateExercise[],
    index: number,
    edit: (row: TemplateExercise) => TemplateExercise,
  ): TemplateExercise[] {
    const row = rows[index];
    if (row === undefined) return rows;
    return rows.map((current, i) => (i === index ? edit(row) : current));
  }

  async function createFromDraft(draft: TemplateDraft): Promise<void> {
    const stamp = await hlc.nextFieldStamp();
    await deps.templates.upsert(
      fitnessSessionTemplateSchema.parse({
        id: draft.id,
        title: draft.title.trim(),
        sortOrder: draft.sortOrder,
        templateExercises: draft.templateExercises,
        deletedAt: null,
        fieldsUpdatedAt: { title: stamp, templateExercises: stamp, sortOrder: stamp },
      }) as FitnessSessionTemplate,
    );
  }

  const useCases: FitnessSessionTemplateUseCases = {
    listTemplates: () => deps.templates.list(),

    getTemplate: (id) => deps.templates.get(id),

    async createTemplate(input) {
      const stamp = await hlc.nextFieldStamp();
      const existing = await deps.templates.list();
      const template = fitnessSessionTemplateSchema.parse({
        id: deps.idGenerator.newId(),
        title: input.title.trim(),
        sortOrder: existing.length,
        templateExercises: input.templateExercises ?? [],
        deletedAt: null,
        fieldsUpdatedAt: { title: stamp, templateExercises: stamp, sortOrder: stamp },
      }) as FitnessSessionTemplate;
      return deps.templates.upsert(template);
    },

    updateTemplate: (id, patch) => patchTemplate(id, patch),

    async saveTemplateLibrary(drafts, { loaded, skipUntitled = false }) {
      const untitledIds = drafts
        .filter((draft) => !isValidTemplateTitle(draft.title))
        .map((draft) => draft.id);
      if (untitledIds.length > 0 && !skipUntitled) return { ok: false, untitledIds };

      const loadedById = new Map(loaded.map((draft) => [draft.id, draft]));
      const savedIds: string[] = [];
      for (const draft of drafts) {
        const titled = isValidTemplateTitle(draft.title);
        const stored = await deps.templates.get(draft.id);
        if (stored === undefined) {
          if (!titled) continue;
          await createFromDraft(draft);
          savedIds.push(draft.id);
          continue;
        }
        if (stored.deletedAt !== null) continue; // deleted meanwhile: never brought back
        // A séance created by an earlier save of this library compares with what was stored.
        const base = loadedById.get(draft.id) ?? stored;
        const patch: Parameters<typeof patchTemplate>[1] = {};
        if (titled && draft.title.trim() !== base.title.trim()) patch.title = draft.title;
        if (!sameJson(draft.templateExercises, base.templateExercises)) {
          patch.templateExercises = draft.templateExercises;
        }
        if (draft.sortOrder !== base.sortOrder) patch.sortOrder = draft.sortOrder;
        if (Object.keys(patch).length === 0) continue;
        await patchTemplate(draft.id, patch);
        savedIds.push(draft.id);
      }
      return { ok: true, savedIds };
    },

    async deleteTemplate(id) {
      const current = await deps.templates.get(id);
      if (current === undefined) return { plannedIds: [] };
      const stamp = await hlc.nextFieldStamp();
      const deletedAt = new Date(deps.now()).toISOString();
      await deps.templates.upsert({
        ...current,
        deletedAt,
        fieldsUpdatedAt: { ...current.fieldsUpdatedAt, deletedAt: stamp },
      });
      const today = localCalendarDate(deps.now());
      const planned = (await deps.scheduled?.list()) ?? [];
      const upcoming = planned.filter(
        (row) => row.sessionTemplateId === id && row.calendarDate >= today,
      );
      for (const row of upcoming) {
        await deps.scheduled!.upsert({
          ...row,
          deletedAt,
          fieldsUpdatedAt: { ...row.fieldsUpdatedAt, deletedAt: stamp },
        });
      }
      return { plannedIds: upcoming.map((row) => row.id) };
    },

    async restoreTemplate(id, options = {}) {
      const current = await deps.templates.get(id);
      if (current === undefined) throw new Error("template not found");
      const stamp = await hlc.nextFieldStamp();
      const restored = await deps.templates.upsert(
        fitnessSessionTemplateSchema.parse({
          ...current,
          deletedAt: null,
          fieldsUpdatedAt: { ...current.fieldsUpdatedAt, deletedAt: stamp },
        }) as FitnessSessionTemplate,
      );
      for (const plannedId of options.plannedIds ?? []) {
        const row = await deps.scheduled?.get(plannedId);
        if (row === undefined || row.deletedAt === null) continue;
        await deps.scheduled!.upsert({
          ...row,
          deletedAt: null,
          fieldsUpdatedAt: { ...row.fieldsUpdatedAt, deletedAt: stamp },
        });
      }
      return restored;
    },

    async setExerciseTarget(templateId, index, target) {
      const issues = targetIssues(target);
      if (issues.length > 0) return { ok: false, issues };
      const template = await editRows(templateId, (rows) =>
        withRow(rows, index, (row) => rowWithTarget(row, target)),
      );
      return { ok: true, template };
    },

    setExerciseNotes: (templateId, index, notes) =>
      editRows(templateId, (rows) =>
        withRow(rows, index, (row) => {
          const next: TemplateExercise = { ...row };
          const trimmed = notes.trim().slice(0, TARGET_LIMITS.noteMax);
          if (trimmed.length === 0) delete next.notes;
          else next.notes = trimmed;
          return next;
        }),
      ),

    editExerciseRows: (templateId, edit) => editRows(templateId, edit),

    addExercise: (templateId, exerciseId) =>
      editRows(templateId, (rows) => [...rows, { exerciseId, key: deps.idGenerator.newId() }]),

    async removeExercise(templateId, index) {
      let removed: RemovedTemplateRow | undefined;
      await editRows(templateId, (rows) => {
        const row = rows[index];
        if (row === undefined) return rows;
        removed = { index, row };
        return rows.filter((_, i) => i !== index);
      });
      return removed;
    },

    restoreExercise: (templateId, removed) =>
      editRows(templateId, (rows) => {
        const next = [...rows];
        next.splice(Math.min(removed.index, next.length), 0, removed.row);
        return next;
      }),

    moveExercise: (templateId, index, direction) =>
      editRows(templateId, (rows) => {
        const other = index + direction;
        if (rows[index] === undefined || rows[other] === undefined) return rows;
        const next = [...rows];
        [next[index], next[other]] = [next[other]!, next[index]!];
        return next;
      }),

    async duplicateTemplate(id, copyTitle) {
      const source = await deps.templates.get(id);
      if (source === undefined) throw new Error("template not found");
      const existing = await deps.templates.list();
      const stamp = await hlc.nextFieldStamp();
      const templateExercises = source.templateExercises.map((row) => {
        const copy: TemplateExercise = { ...row, key: deps.idGenerator.newId() };
        delete copy.dismissedSuggestionKey;
        return copy;
      });
      return deps.templates.upsert(
        fitnessSessionTemplateSchema.parse({
          id: deps.idGenerator.newId(),
          title: copyTitle(source.title).trim().slice(0, TITLE_MAX),
          sortOrder: existing.length,
          templateExercises,
          deletedAt: null,
          fieldsUpdatedAt: { title: stamp, templateExercises: stamp, sortOrder: stamp },
        }) as FitnessSessionTemplate,
      );
    },

    async moveTemplate(id, direction) {
      const ordered = [...(await deps.templates.list())].sort(
        (a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title, "fr"),
      );
      const index = ordered.findIndex((template) => template.id === id);
      const other = index + direction;
      if (index < 0 || ordered[other] === undefined) return;
      [ordered[index], ordered[other]] = [ordered[other]!, ordered[index]!];
      for (const [position, template] of ordered.entries()) {
        if (template.sortOrder === position) continue;
        await patchTemplate(template.id, { sortOrder: position });
      }
    },
  };

  // Writes run one after the other: two edits fired together each read what the other stored.
  let queue: Promise<unknown> = Promise.resolve();
  const serialized = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  };
  const writes: Record<string, unknown> = { ...useCases };
  for (const key of TEMPLATE_WRITES) {
    const write = useCases[key] as (...args: unknown[]) => Promise<unknown>;
    writes[key] = (...args: unknown[]) => serialized(() => write(...args));
  }
  return writes as FitnessSessionTemplateUseCases;
}

export const TEMPLATE_WRITES = [
  "createTemplate",
  "updateTemplate",
  "saveTemplateLibrary",
  "deleteTemplate",
  "restoreTemplate",
  "setExerciseTarget",
  "setExerciseNotes",
  "addExercise",
  "editExerciseRows",
  "removeExercise",
  "restoreExercise",
  "moveExercise",
  "duplicateTemplate",
  "moveTemplate",
] as const satisfies readonly (keyof FitnessSessionTemplateUseCases)[];
