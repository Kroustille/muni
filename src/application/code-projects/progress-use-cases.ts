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
import { deviceToday, type CodeProjectsUseCaseDeps } from "./project-use-cases";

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
  /** Live progress of live projects (FR-017), for one project or all of them. */
  listProgress(projectId?: string): Promise<CodeProgress[]>;
  subscribe(listener: () => void): Unsubscribe;
};

export function createCodeProgressUseCases(deps: CodeProjectsUseCaseDeps): CodeProgressUseCases {
  const hlc = createFitnessHlc(deps.meta, deps.idGenerator, deps.now);
  const { projects, progress } = deps.stores;
  const nowIso = () => new Date(deps.now()).toISOString();
  const today = () => deviceToday(deps);

  async function rowOf(projectId: string, day: string): Promise<CodeProgress> {
    const row = await progress.get(await codeProgressId(projectId, day));
    if (row === undefined) throw new CodeProgressError("progress_not_found");
    return row;
  }

  async function write(
    row: CodeProgress,
    changes: Partial<Pick<CodeProgress, "note" | "deletedAt">>,
  ): Promise<CodeProgress> {
    const changed = (Object.keys(changes) as (keyof typeof changes)[]).filter(
      (field) => changes[field] !== row[field],
    );
    if (changed.length === 0) return row;
    const stamp = await hlc.nextFieldStamp();
    return progress.upsert({
      ...row,
      ...changes,
      fieldsUpdatedAt: {
        ...row.fieldsUpdatedAt,
        ...Object.fromEntries(changed.map((field) => [field, stamp])),
      },
    });
  }

  return {
    today,

    async recordProgress(projectId, day = today()) {
      const dayError = validateProgressDay(day, today());
      if (dayError !== null) throw new CodeProgressError(dayError);
      const project = await projects.get(projectId);
      if (project === undefined || project.deletedAt !== null) {
        throw new CodeProgressError("project_not_found");
      }
      const id = await codeProgressId(projectId, day);
      const current = await progress.get(id);
      if (current === undefined) {
        const stamp = await hlc.nextFieldStamp();
        const created = codeProgressSchema.parse({
          id,
          projectId,
          progressOn: day,
          note: null,
          createdAt: nowIso(),
          deletedAt: null,
          fieldsUpdatedAt: { projectId: stamp, progressOn: stamp, note: stamp, deletedAt: stamp },
        });
        return { kind: "created", progress: await progress.upsert(created) };
      }
      if (current.deletedAt !== null) {
        return { kind: "restored", progress: await write(current, { deletedAt: null }) };
      }
      return { kind: "already_recorded", progress: current };
    },

    async undoRecord(result) {
      if (result.kind === "already_recorded") return;
      const row = await progress.get(result.progress.id);
      if (row !== undefined) await write(row, { deletedAt: nowIso() });
    },

    async removeProgress(projectId, day) {
      const row = await rowOf(projectId, day);
      if (row.deletedAt !== null) return row;
      return write(row, { deletedAt: nowIso() });
    },

    async restoreProgress(projectId, day) {
      return write(await rowOf(projectId, day), { deletedAt: null });
    },

    async setNote(projectId, day, note) {
      const cleaned = cleanCodeProgressNote(note);
      return write(await rowOf(projectId, day), { note: cleaned });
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
