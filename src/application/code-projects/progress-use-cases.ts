import { createFitnessHlc } from "@/application/fitness/hlc";
import type { Unsubscribe } from "@/application/ports/code-projects-repositories";
import {
  CodeProgressError,
  cleanCodeProgressNote,
  codeProgressId,
  codeProgressSchema,
  validateProgressDay,
  type CodeProgress,
} from "@/domain/code-progress";
import type { CodeProject } from "@/domain/code-project";
import type { Item } from "@/domain/item";
import type { ProjectDayPatch, ProjectDayRow } from "@/domain/project-day";
import { ideaProgressDay, ideasOfProject } from "./project-days";
import { deviceToday, type CodeProjectsUseCaseDeps } from "./project-use-cases";
import { createWriteQueue } from "./write-queue";

/**
 * « Avancé aujourd'hui » (020 US1, US2; data-model § Recording rules). One row per project and
 * day, with a derived id: a tap creates it, or restores it when it was removed (keeping its note);
 * a tap on a day already recorded writes nothing. « Annuler » removes what the tap recorded.
 */

export type RecordResult = {
  /** What the tap did: `already_recorded` wrote nothing (the UI opens the note instead). */
  kind: "created" | "restored" | "already_recorded";
  progress: CodeProgress;
};

export type CodeProgressUseCases = {
  /** The device's calendar day: the default and the latest day a progress can take. */
  today(): string;
  /** Records `day` (today by default) on a live project, archived included. */
  recordProgress(projectId: string, day?: string): Promise<RecordResult>;
  /** « Annuler » after a tap: removes the row it created or restored; nothing otherwise. */
  undoRecord(result: RecordResult): Promise<void>;
  /** « Retirer cette avancée »: soft delete, with `restoreProgress` as its undo. */
  removeProgress(projectId: string, day: string): Promise<CodeProgress>;
  restoreProgress(projectId: string, day: string): Promise<CodeProgress>;
  /** Sets the day's note (blank clears it), recorded or removed. */
  setNote(projectId: string, day: string, note: string | null): Promise<CodeProgress>;
  /** 028: a day as its page shows it; undefined when its project isn't on this device. */
  getDay(projectId: string, day: string): Promise<ProjectDayRow | undefined>;
  /**
   * 028: changes a day as it is now, in the transaction that queues it, and returns what it
   * replaced. A first note records a day held only by ideas, and « Annuler » takes that record
   * back. `change` may run twice and must not await. `undoing`: a note put back records nothing.
   */
  editDay(
    projectId: string,
    day: string,
    change: (current: ProjectDayRow) => ProjectDayPatch,
    options?: { undoing?: boolean },
  ): Promise<{ before: ProjectDayRow; after: ProjectDayRow }>;
  /** Live progress of live projects (FR-017), for one project or all of them. */
  listProgress(projectId?: string): Promise<CodeProgress[]>;
  subscribe(listener: () => void): Unsubscribe;
};

export type CodeProgressUseCaseDeps = CodeProjectsUseCaseDeps & {
  /** 024: the device's live ideas, whose realization days are days of their project. */
  ideas?: { list(): Promise<Item[]> };
};

type RowFields = Partial<Pick<CodeProgress, "note" | "deletedAt">>;

const changedFields = (row: CodeProgress, fields: RowFields) =>
  (Object.keys(fields) as (keyof RowFields)[]).filter((field) => fields[field] !== row[field]);

/** `row` with `fields`, one fresh stamp on each that changed; null when none did. */
function withChanges(row: CodeProgress, fields: RowFields, stamp: string): CodeProgress | null {
  const changed = changedFields(row, fields);
  if (changed.length === 0) return null;
  return {
    ...row,
    ...fields,
    fieldsUpdatedAt: {
      ...row.fieldsUpdatedAt,
      ...Object.fromEntries(changed.map((field) => [field, stamp])),
    },
  };
}

/** A day of `project`; `held`: one of its ideas was realized on it. `now`: since when, unknown. */
function dayRow(
  project: CodeProject,
  row: CodeProgress | undefined,
  held: boolean,
  now: string,
): ProjectDayRow {
  const recorded = row !== undefined && row.deletedAt === null;
  const gone = recorded || held ? null : (row?.deletedAt ?? now);
  return {
    deletedAt: project.deletedAt ?? gone,
    recorded,
    note: recorded ? row.note : null,
    keptNote: recorded ? null : (row?.note ?? null),
  };
}

export function createCodeProgressUseCases(deps: CodeProgressUseCaseDeps): CodeProgressUseCases {
  const hlc = createFitnessHlc(deps.meta, deps.idGenerator, deps.now);
  const { projects, progress } = deps.stores;
  const nowIso = () => new Date(deps.now()).toISOString();
  const today = () => deviceToday(deps);

  const serialized = createWriteQueue();

  type Written = { before: CodeProgress; after: CodeProgress };

  /**
   * Every write to an existing row, inside the queue: the first read draws no stamp when nothing
   * changes, then the store's transaction applies `fieldsOf` again to the row as it is then, so what
   * a sync or another tab wrote meanwhile stays.
   */
  async function update(
    seen: CodeProgress,
    fieldsOf: (current: CodeProgress) => RowFields,
  ): Promise<Written> {
    if (changedFields(seen, fieldsOf(seen)).length === 0) return { before: seen, after: seen };
    const stamp = await hlc.nextFieldStamp();
    const written = await progress.update(seen.id, (current) =>
      withChanges(current, fieldsOf(current), stamp),
    );
    if (written === undefined) throw new CodeProgressError("progress_not_found");
    return written;
  }

  async function create(
    { id, projectId, day }: { id: string; projectId: string; day: string },
    note: string | null,
  ): Promise<CodeProgress> {
    const stamp = await hlc.nextFieldStamp();
    return progress.upsert(
      codeProgressSchema.parse({
        id,
        projectId,
        progressOn: day,
        note,
        createdAt: nowIso(),
        deletedAt: null,
        fieldsUpdatedAt: { projectId: stamp, progressOn: stamp, note: stamp, deletedAt: stamp },
      }),
    );
  }

  /** Writes a day already recorded once, removed or not. */
  const writeRow = (
    projectId: string,
    day: string,
    fieldsOf: (current: CodeProgress) => RowFields,
  ): Promise<CodeProgress> =>
    serialized(async () => {
      const row = await progress.get(await codeProgressId(projectId, day));
      if (row === undefined) throw new CodeProgressError("progress_not_found");
      return (await update(row, fieldsOf)).after;
    });

  function checkDay(day: string): void {
    const dayError = validateProgressDay(day, today());
    if (dayError !== null) throw new CodeProgressError(dayError);
  }

  /** What tells how a day reads, besides its row. */
  async function dayOf(projectId: string, day: string) {
    const project = await projects.get(projectId);
    if (project === undefined) return undefined;
    const ideas = ideasOfProject((await deps.ideas?.list()) ?? [], projectId);
    const held = ideas.some((idea) => ideaProgressDay(idea) === day);
    const now = nowIso();
    return {
      id: await codeProgressId(projectId, day),
      read: (row: CodeProgress | undefined) => dayRow(project, row, held, now),
      now,
    };
  }

  const removed = (deletedAt: string) => (current: CodeProgress) =>
    current.deletedAt === null ? { deletedAt } : {};

  return {
    today,

    async recordProgress(projectId, day = today()) {
      checkDay(day);
      const project = await projects.get(projectId);
      if (project === undefined || project.deletedAt !== null) {
        throw new CodeProgressError("project_not_found");
      }
      const id = await codeProgressId(projectId, day);
      return serialized(async (): Promise<RecordResult> => {
        const current = await progress.get(id);
        if (current === undefined)
          return { kind: "created", progress: await create({ id, projectId, day }, null) };
        const { before, after } = await update(current, () => ({ deletedAt: null }));
        return { kind: after === before ? "already_recorded" : "restored", progress: after };
      });
    },

    async undoRecord({ kind, progress: { projectId, progressOn } }) {
      if (kind !== "already_recorded") await writeRow(projectId, progressOn, removed(nowIso()));
    },

    removeProgress: (projectId, day) => writeRow(projectId, day, removed(nowIso())),

    restoreProgress: (projectId, day) => writeRow(projectId, day, () => ({ deletedAt: null })),

    async setNote(projectId, day, note) {
      const cleaned = cleanCodeProgressNote(note);
      return writeRow(projectId, day, () => ({ note: cleaned }));
    },

    async getDay(projectId, day) {
      const known = await dayOf(projectId, day);
      return known?.read(await progress.get(known.id));
    },

    async editDay(projectId, day, change, { undoing = false } = {}) {
      return serialized(async () => {
        const known = await dayOf(projectId, day);
        if (known === undefined) throw new CodeProgressError("project_not_found");
        const { id, read, now } = known;
        /** Null: the day is left without a record, and stays so. */
        const wanted = (row: CodeProgress | undefined): RowFields | null => {
          const current = read(row);
          const { recorded, note, keptNote } = change(current);
          const typed = note === undefined ? undefined : cleanCodeProgressNote(note);
          if (recorded ?? (current.recorded || (!undoing && (typed ?? null) !== null)))
            return { deletedAt: null, ...(typed === undefined ? {} : { note: typed }) };
          if (!current.recorded) return null;
          // « Annuler » the record: the day keeps the note it had when it was removed.
          return {
            deletedAt: now,
            note: keptNote === undefined ? (typed ?? null) : cleanCodeProgressNote(keptNote),
          };
        };

        const seen = await progress.get(id);
        const before = read(seen);
        const first = wanted(seen);
        if (first === null) return { before, after: before };
        if (!before.recorded) checkDay(day);
        if (seen === undefined) {
          return { before, after: read(await create({ id, projectId, day }, first.note ?? null)) };
        }
        const written = await update(seen, (row) => wanted(row) ?? {});
        if (written.after === written.before) return { before, after: before };
        return { before: read(written.before), after: read(written.after) };
      });
    },

    async listProgress(projectId) {
      const live = new Set((await projects.list()).map((project) => project.id));
      const rows =
        projectId === undefined ? await progress.list() : await progress.listByProject(projectId);
      return rows.filter((row) => live.has(row.projectId));
    },

    subscribe: (listener) => progress.subscribe(listener),
  };
}
