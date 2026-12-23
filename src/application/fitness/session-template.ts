import type { FitnessScheduledSessionRepository } from "@/application/ports/fitness-scheduled-session-repository";
import type {
  FitnessSessionTemplateRepository,
  Unsubscribe,
} from "@/application/ports/fitness-session-template-repository";
import type { MetaStore } from "@/application/ports/item-repository";
import type { IdGenerator } from "@/application/ports/id-generator";
import {
  fitnessSessionTemplateSchema,
  SESSION_TEMPLATE_TITLE_MAX,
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

export type SessionTemplatePatch = Partial<
  Pick<FitnessSessionTemplate, "title" | "templateExercises" | "sortOrder">
>;
export type SessionTemplateWrite = {
  before: FitnessSessionTemplate;
  after: FitnessSessionTemplate;
};

/** An exercise of a séance: its key, which follows it when the order changes, or its place. */
export type TemplateRowRef = string | number;

export type FitnessSessionTemplateUseCases = {
  listTemplates(): Promise<FitnessSessionTemplate[]>;
  getTemplate(id: string): Promise<FitnessSessionTemplate | undefined>;
  createTemplate(input: {
    title: string;
    templateExercises?: TemplateExercise[];
  }): Promise<FitnessSessionTemplate>;
  updateTemplate(id: string, patch: SessionTemplatePatch): Promise<FitnessSessionTemplate>;
  /**
   * Changes a live séance as it is now, in the transaction that queues it, and returns the row it
   * replaced (028: « Annuler » puts it back). `change` may run twice and must not await: keep it a
   * pure function. When nothing changed, nothing is written and `after` is `before`.
   */
  editTemplate(
    id: string,
    change: (current: FitnessSessionTemplate) => SessionTemplatePatch,
  ): Promise<SessionTemplateWrite>;
  /** Soft delete, with the planned séances dated today or later (FR-002): undo restores both. */
  deleteTemplate(id: string): Promise<{ plannedIds: string[] }>;
  /** Without `plannedIds`: the planned séances deleted with it, on whatever device (028). */
  restoreTemplate(id: string, options?: { plannedIds?: string[] }): Promise<FitnessSessionTemplate>;
  /** 019 (FR-011): checked field by field; an invalid target writes nothing. */
  setExerciseTarget(
    templateId: string,
    row: TemplateRowRef,
    target: ExerciseTarget,
  ): Promise<SetExerciseTargetResult>;
  /** The row's note, shown under the exercise in a workout (at most 500 characters). */
  setExerciseNotes(
    templateId: string,
    row: TemplateRowRef,
    notes: string,
  ): Promise<FitnessSessionTemplate>;
  addExercise(templateId: string, exerciseId: string): Promise<FitnessSessionTemplate>;
  /**
   * Any edit of the rows, as one stamped write (a suggestion applied or dismissed, its undo).
   * `edit` gets them as they are now, may run twice and must not await.
   */
  editExerciseRows(
    templateId: string,
    edit: (rows: TemplateExercise[]) => TemplateExercise[],
  ): Promise<FitnessSessionTemplate>;
  removeExercise(templateId: string, row: TemplateRowRef): Promise<RemovedTemplateRow | undefined>;
  restoreExercise(templateId: string, removed: RemovedTemplateRow): Promise<FitnessSessionTemplate>;
  moveExercise(
    templateId: string,
    row: TemplateRowRef,
    direction: -1 | 1,
  ): Promise<FitnessSessionTemplate>;
  /** A copy with new row keys, titled by `copyTitle` (« Haut du corps (copie) »). */
  duplicateTemplate(
    id: string,
    copyTitle: (title: string) => string,
  ): Promise<FitnessSessionTemplate>;
  /** « Monter » / « Descendre » in the séance list. */
  moveTemplate(id: string, direction: -1 | 1): Promise<void>;
  /** Calls `listener` after each change of the device's séances, a pull included. */
  subscribeTemplates(listener: () => void): Unsubscribe;
};

export type SetExerciseTargetResult =
  { ok: true; template: FitnessSessionTemplate } | { ok: false; issues: TargetIssue[] };

export type RemovedTemplateRow = { index: number; row: TemplateExercise };

export function isValidTemplateTitle(title: string): boolean {
  const trimmed = title.trim();
  return trimmed.length > 0 && trimmed.length <= SESSION_TEMPLATE_TITLE_MAX;
}

/** Where an exercise is now; -1 when it was removed. */
export function templateRowIndex(rows: readonly TemplateExercise[], ref: TemplateRowRef): number {
  return typeof ref === "number" ? ref : rows.findIndex((row) => row.key === ref);
}

type TemplateFields = SessionTemplatePatch & Partial<Pick<FitnessSessionTemplate, "deletedAt">>;

/** What a patch stores: a trimmed title, and only what it names. */
const cleaned = ({
  title,
  templateExercises,
  sortOrder,
}: SessionTemplatePatch): SessionTemplatePatch => ({
  ...(title === undefined ? {} : { title: title.trim() }),
  ...(templateExercises === undefined ? {} : { templateExercises }),
  ...(sortOrder === undefined ? {} : { sortOrder }),
});

const changedFields = (current: FitnessSessionTemplate, fields: TemplateFields) =>
  (Object.keys(fields) as (keyof TemplateFields)[]).filter(
    (field) => JSON.stringify(fields[field]) !== JSON.stringify(current[field]),
  );

/** Writes only the fields whose value changed, each with a fresh stamp. */
function withChanges(
  current: FitnessSessionTemplate,
  fields: TemplateFields,
  stamp: string,
): FitnessSessionTemplate | null {
  const changed = changedFields(current, fields);
  if (changed.length === 0) return null;
  return fitnessSessionTemplateSchema.parse({
    ...current,
    ...Object.fromEntries(changed.map((field) => [field, fields[field]])),
    fieldsUpdatedAt: {
      ...current.fieldsUpdatedAt,
      ...Object.fromEntries(changed.map((field) => [field, stamp])),
    },
  }) as FitnessSessionTemplate;
}

export function createFitnessSessionTemplateUseCases(
  deps: FitnessSessionTemplateUseCasesDeps,
): FitnessSessionTemplateUseCases {
  const hlc = createFitnessHlc(deps.meta, deps.idGenerator, deps.now);

  /**
   * Every write to an existing séance, as `people-places-use-cases.ts` does: the first read draws
   * no stamp when nothing changes, then the store applies `fieldsOf` again to the row as it is
   * then, so what a sync or another tab wrote meanwhile stays.
   */
  async function write(
    id: string,
    fieldsOf: (current: FitnessSessionTemplate) => TemplateFields,
  ): Promise<SessionTemplateWrite> {
    const seen = await deps.templates.get(id);
    if (seen === undefined) throw new Error("template not found");
    if (changedFields(seen, fieldsOf(seen)).length === 0) return { before: seen, after: seen };
    const stamp = await hlc.nextFieldStamp();
    const written = await deps.templates.update(id, (current) =>
      withChanges(current, fieldsOf(current), stamp),
    );
    if (written === undefined) throw new Error("template not found");
    return written;
  }

  /** Edits the rows of a séance; rows without a key get one on the way (FR-015). */
  async function editRows(
    templateId: string,
    edit: (rows: TemplateExercise[]) => TemplateExercise[],
  ): Promise<FitnessSessionTemplate> {
    const { after } = await write(templateId, ({ templateExercises }) => {
      const keyed = ensureRowKeys(templateExercises, () => deps.idGenerator.newId());
      const rows = edit(keyed);
      return rows === keyed ? {} : { templateExercises: rows };
    });
    return after;
  }

  function withRow(
    rows: TemplateExercise[],
    ref: TemplateRowRef,
    edit: (row: TemplateExercise) => TemplateExercise,
  ): TemplateExercise[] {
    const index = templateRowIndex(rows, ref);
    if (rows[index] === undefined) return rows;
    return rows.map((current, i) => (i === index ? edit(current) : current));
  }

  /** « Supprimer » gives the séance and its planned dates the same instant. */
  async function plannedDeletedWith({ id, deletedAt }: FitnessSessionTemplate): Promise<string[]> {
    if (deletedAt === null) return [];
    const planned = (await deps.scheduled?.listAll()) ?? [];
    return planned
      .filter((row) => row.sessionTemplateId === id && row.deletedAt !== null)
      .filter((row) => Date.parse(row.deletedAt!) === Date.parse(deletedAt))
      .map((row) => row.id);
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

    updateTemplate: async (id, patch) => (await write(id, () => cleaned(patch))).after,

    editTemplate: (id, change) =>
      write(id, (current) => {
        if (current.deletedAt !== null) throw new Error("template not found");
        return cleaned(change(current));
      }),

    async deleteTemplate(id) {
      if ((await deps.templates.get(id)) === undefined) return { plannedIds: [] };
      const deletedAt = new Date(deps.now()).toISOString();
      await write(id, (current) => (current.deletedAt === null ? { deletedAt } : {}));
      const stamp = await hlc.nextFieldStamp();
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
      const { before, after } = await write(id, () => ({ deletedAt: null }));
      const plannedIds = options.plannedIds ?? (await plannedDeletedWith(before));
      const stamp = await hlc.nextFieldStamp();
      for (const plannedId of plannedIds) {
        const row = await deps.scheduled?.get(plannedId);
        if (row === undefined || row.deletedAt === null) continue;
        await deps.scheduled!.upsert({
          ...row,
          deletedAt: null,
          fieldsUpdatedAt: { ...row.fieldsUpdatedAt, deletedAt: stamp },
        });
      }
      return after;
    },

    async setExerciseTarget(templateId, ref, target) {
      const issues = targetIssues(target);
      if (issues.length > 0) return { ok: false, issues };
      const template = await editRows(templateId, (rows) =>
        withRow(rows, ref, (row) => rowWithTarget(row, target)),
      );
      return { ok: true, template };
    },

    setExerciseNotes: (templateId, ref, notes) =>
      editRows(templateId, (rows) =>
        withRow(rows, ref, (row) => {
          const next: TemplateExercise = { ...row };
          const trimmed = notes.trim().slice(0, TARGET_LIMITS.noteMax);
          if (trimmed.length === 0) delete next.notes;
          else next.notes = trimmed;
          return next;
        }),
      ),

    editExerciseRows: (templateId, edit) => editRows(templateId, edit),

    async addExercise(templateId, exerciseId) {
      const added: TemplateExercise = { exerciseId, key: deps.idGenerator.newId() };
      return editRows(templateId, (rows) => [...rows, added]);
    },

    async removeExercise(templateId, ref) {
      let removed: RemovedTemplateRow | undefined;
      await editRows(templateId, (rows) => {
        const index = templateRowIndex(rows, ref);
        const row = rows[index];
        removed = row === undefined ? undefined : { index, row };
        if (row === undefined) return rows;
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

    moveExercise: (templateId, ref, direction) =>
      editRows(templateId, (rows) => {
        const index = templateRowIndex(rows, ref);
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
          title: copyTitle(source.title).trim().slice(0, SESSION_TEMPLATE_TITLE_MAX),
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
        await write(template.id, () => ({ sortOrder: position }));
      }
    },

    subscribeTemplates: (listener) => deps.templates.subscribe(listener),
  };

  // Writes run one after the other: the stamps follow the order of the gestures.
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
  "editTemplate",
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
