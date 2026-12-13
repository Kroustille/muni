import type { MusicPracticeCompositionRepository } from "@/application/ports/music-practice-composition-repository";
import type { MetaStore } from "@/application/ports/item-repository";
import type { IdGenerator } from "@/application/ports/id-generator";
import {
  compositionTrackingDefaults,
  musicCompositionSchema,
  validateMusicComposition,
  type MusicComposition,
  type MusicCompositionStatus,
} from "@/domain/music-composition";
import {
  addOwnItem,
  removeOwnItem,
  toggleChecklistItem,
} from "@/domain/music-practice/composition-checklist";
import { compositionDayKey } from "@/domain/music-practice/composition-day";
import {
  effectiveStage,
  releaseFinishedAt,
  type CompositionStage,
  type LifeStatus,
} from "@/domain/music-practice/composition-stage";
import { createMusicPracticeHlc } from "./hlc";

export type MusicCompositionUseCasesDeps = {
  compositions: MusicPracticeCompositionRepository;
  meta: MetaStore;
  idGenerator: IdGenerator;
  now: () => number;
};

export type CompositionPatch = Partial<
  Pick<
    MusicComposition,
    | "title"
    | "status"
    | "startedAt"
    | "finishedAt"
    | "lastWorkedAt"
    | "genreStyle"
    | "tempoBpm"
    | "mood"
    | "notes"
    | "externalUrl"
    | "linkedTrackIds"
  >
>;

/** Fields an undo can write back (data-model: « Undo writes the previous values »). */
export type RestorableCompositionFields = Partial<
  Pick<
    MusicComposition,
    | "title"
    | "status"
    | "finishedAt"
    | "stage"
    | "releasedOn"
    | "checklist"
    | "nextObjective"
    | "focusPinnedAt"
    | "stallRemindedOn"
    | "stallSnoozedUntil"
    | "lastWorkedAt"
    | "startedAt"
  >
>;

/** The pins a « Épingler » changed, as they were: « Annuler » writes them back. */
export type PinSnapshot = { id: string; focusPinnedAt: string | null }[];

export type MusicCompositionUseCases = {
  /** Called after any local or synced change of a composition. */
  subscribe(listener: () => void): () => void;
  listCompositions(): Promise<MusicComposition[]>;
  /** Live and deleted rows (a deleted row's stall claim still counts, contract rule S2). */
  listAllCompositions(): Promise<MusicComposition[]>;
  getComposition(id: string): Promise<MusicComposition | undefined>;
  upsertComposition(composition: MusicComposition): Promise<MusicComposition>;
  deleteComposition(id: string): Promise<MusicComposition>;
  restoreComposition(id: string): Promise<MusicComposition>;
  /** The quick add (FR-003): a title, « Idée », « En cours ». */
  createComposition(input: { title: string }): Promise<MusicComposition>;
  updateComposition(id: string, patch: CompositionPatch): Promise<MusicComposition>;
  /** Any stage but « Sorti », forward or back (FR-004); the release date is cleared (FR-008). */
  setStage(id: string, stage: Exclude<CompositionStage, "released">): Promise<MusicComposition>;
  /** « Sorti » with its date (FR-007): finishes the piece unless it already is. */
  release(id: string, input: { releasedOn: string }): Promise<MusicComposition>;
  setStatus(
    id: string,
    status: LifeStatus,
    options?: { finishedAt?: string },
  ): Promise<MusicComposition>;
  setFinishedAt(id: string, date: string): Promise<MusicComposition>;
  pin(id: string): Promise<{ composition: MusicComposition; previous: PinSnapshot }>;
  unpin(id: string): Promise<MusicComposition>;
  restorePins(previous: PinSnapshot): Promise<void>;
  setNextObjective(id: string, text: string | null): Promise<MusicComposition>;
  toggleChecklistItem(id: string, key: string): Promise<MusicComposition>;
  addOwnItem(
    id: string,
    stage: CompositionStage,
    label: string,
  ): Promise<{ composition: MusicComposition; ownId: string }>;
  removeOwnItem(id: string, ownId: string): Promise<MusicComposition>;
  claimStallReminder(id: string, day: string): Promise<MusicComposition>;
  snoozeStall(id: string, until: string): Promise<MusicComposition>;
  /**
   * After a session is saved (FR-030): `lastWorkedAt` when the day is later, `startedAt` when
   * none, and « Prochaine séance » when given (FR-029). Writes nothing when nothing changes.
   */
  recordSessionWork(
    id: string,
    input: { day: string; nextObjective?: string | null },
  ): Promise<MusicComposition>;
  /** Old notes without the converted ones (FR-042): the whole field, one stamp. */
  replaceSessionNotes(
    id: string,
    notes: MusicComposition["sessionNotes"],
  ): Promise<MusicComposition>;
  /** Writes previous values back under one new stamp (every « Annuler »). */
  restoreFields(id: string, fields: RestorableCompositionFields): Promise<MusicComposition>;
};

/** Trimmed, empty as none (FR-029). */
function objectiveText(text: string | null): string | null {
  const trimmed = text?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

export function createMusicCompositionUseCases(
  deps: MusicCompositionUseCasesDeps,
): MusicCompositionUseCases {
  const hlc = createMusicPracticeHlc(deps.meta, deps.idGenerator, deps.now);
  const today = () => compositionDayKey(deps.now());

  async function save(composition: MusicComposition): Promise<MusicComposition> {
    const err = validateMusicComposition(composition, today());
    if (err !== null) throw new Error(err);
    return deps.compositions.upsert(musicCompositionSchema.parse(composition) as MusicComposition);
  }

  async function live(id: string): Promise<MusicComposition> {
    const current = await deps.compositions.get(id);
    if (current === undefined || current.deletedAt !== null) {
      throw new Error("composition not found");
    }
    return current;
  }

  /** Writes `fields` on the row under one new stamp. */
  async function write(
    current: MusicComposition,
    fields: Partial<MusicComposition>,
  ): Promise<MusicComposition> {
    const stamp = await hlc.nextFieldStamp();
    const fieldsUpdatedAt = { ...current.fieldsUpdatedAt };
    for (const key of Object.keys(fields)) fieldsUpdatedAt[key] = stamp;
    return save({ ...current, ...fields, fieldsUpdatedAt });
  }

  /**
   * A status write keeps the piece where it reads (research R1): a legacy `idea` row without a
   * stage gets its stage « Idée » in the same write, so it never turns into « Étape à choisir ».
   */
  function stageKept(current: MusicComposition): Partial<MusicComposition> {
    if (current.status === "idea" && current.stage === null) {
      return { stage: effectiveStage(current), releasedOn: null };
    }
    return {};
  }

  async function writeStatus(
    current: MusicComposition,
    status: LifeStatus,
    finishedAt?: string,
  ): Promise<MusicComposition> {
    const fields: Partial<MusicComposition> = {
      ...stageKept(current),
      status,
      finishedAt: status === "finished" ? (finishedAt ?? current.finishedAt ?? today()) : null,
    };
    // FR-010: a paused, finished or archived piece leaves Aujourd'hui.
    if (status !== "in_progress" && current.focusPinnedAt !== null) fields.focusPinnedAt = null;
    return write(current, fields);
  }

  return {
    subscribe: (listener) => deps.compositions.subscribe(listener),
    listCompositions: () => deps.compositions.list(),
    listAllCompositions: () => deps.compositions.listAll(),
    getComposition: (id) => deps.compositions.get(id),

    async upsertComposition(composition) {
      const err = validateMusicComposition(composition, today());
      if (err !== null) throw new Error(err);
      const stamp = await hlc.nextFieldStamp();
      const parsed = musicCompositionSchema.parse({
        ...composition,
        fieldsUpdatedAt: { ...composition.fieldsUpdatedAt, title: stamp, status: stamp },
      }) as MusicComposition;
      return deps.compositions.upsert(parsed);
    },

    async createComposition(input) {
      const stamp = await hlc.nextFieldStamp();
      return save({
        id: deps.idGenerator.newId(),
        title: input.title.trim(),
        status: "in_progress",
        startedAt: null,
        finishedAt: null,
        lastWorkedAt: null,
        genreStyle: null,
        tempoBpm: null,
        mood: null,
        notes: null,
        externalUrl: null,
        sessionNotes: [],
        linkedTrackIds: null,
        deletedAt: null,
        ...compositionTrackingDefaults(),
        stage: "idea",
        fieldsUpdatedAt: { title: stamp, status: stamp, stage: stamp, releasedOn: stamp },
      });
    },

    async updateComposition(id, patch) {
      const current = await live(id);
      const fields: Partial<MusicComposition> = {};
      for (const key of [
        "startedAt",
        "lastWorkedAt",
        "genreStyle",
        "tempoBpm",
        "mood",
        "notes",
        "externalUrl",
        "linkedTrackIds",
      ] as const) {
        if (patch[key] !== undefined) (fields as Record<string, unknown>)[key] = patch[key];
      }
      if (patch.title !== undefined) fields.title = patch.title.trim();
      if (patch.status !== undefined) {
        const status: MusicCompositionStatus =
          patch.status === "idea" ? "in_progress" : patch.status;
        Object.assign(fields, stageKept(current), { status });
        fields.finishedAt =
          status === "finished" ? (patch.finishedAt ?? today()) : (patch.finishedAt ?? null);
        if (status !== "in_progress" && current.focusPinnedAt !== null) {
          fields.focusPinnedAt = null;
        }
      } else if (patch.finishedAt !== undefined) {
        fields.finishedAt = patch.finishedAt;
      }
      return write(current, fields);
    },

    async setStage(id, stage) {
      if ((stage as CompositionStage) === "released") {
        throw new Error("the release needs its date");
      }
      const current = await live(id);
      const fields: Partial<MusicComposition> = { stage, releasedOn: null };
      if (current.status === "idea") fields.status = "in_progress";
      return write(current, fields);
    },

    async release(id, { releasedOn }) {
      const current = await live(id);
      const fields: Partial<MusicComposition> = { stage: "released", releasedOn };
      if (current.status !== "finished") {
        fields.status = "finished";
        fields.finishedAt = releaseFinishedAt(releasedOn, today());
        if (current.focusPinnedAt !== null) fields.focusPinnedAt = null;
      }
      return write(current, fields);
    },

    async setStatus(id, status, options = {}) {
      return writeStatus(await live(id), status, options.finishedAt);
    },

    async setFinishedAt(id, date) {
      return write(await live(id), { finishedAt: date });
    },

    async pin(id) {
      const target = await live(id);
      const others = (await deps.compositions.list()).filter(
        (row) => row.id !== id && row.focusPinnedAt !== null,
      );
      const previous: PinSnapshot = [
        { id, focusPinnedAt: target.focusPinnedAt },
        ...others.map((row) => ({ id: row.id, focusPinnedAt: row.focusPinnedAt })),
      ];
      for (const row of others) await write(row, { focusPinnedAt: null });
      const composition = await write(target, {
        focusPinnedAt: new Date(deps.now()).toISOString(),
      });
      return { composition, previous };
    },

    async unpin(id) {
      return write(await live(id), { focusPinnedAt: null });
    },

    async restorePins(previous) {
      for (const { id, focusPinnedAt } of previous) {
        const current = await deps.compositions.get(id);
        if (current === undefined || current.deletedAt !== null) continue;
        if (current.focusPinnedAt !== focusPinnedAt) await write(current, { focusPinnedAt });
      }
    },

    async setNextObjective(id, text) {
      return write(await live(id), { nextObjective: objectiveText(text) });
    },

    async toggleChecklistItem(id, key) {
      const current = await live(id);
      return write(current, { checklist: toggleChecklistItem(current.checklist, key) });
    },

    async addOwnItem(id, stage, label) {
      const current = await live(id);
      const ownId = deps.idGenerator.newId();
      const checklist = addOwnItem(current.checklist, { id: ownId, stage, label });
      return { composition: await write(current, { checklist }), ownId };
    },

    async removeOwnItem(id, ownId) {
      const current = await live(id);
      return write(current, { checklist: removeOwnItem(current.checklist, ownId) });
    },

    async claimStallReminder(id, day) {
      return write(await live(id), { stallRemindedOn: day });
    },

    async snoozeStall(id, until) {
      return write(await live(id), { stallSnoozedUntil: until });
    },

    async recordSessionWork(id, { day, nextObjective }) {
      const current = await live(id);
      const fields: Partial<MusicComposition> = {};
      if (current.lastWorkedAt === null || current.lastWorkedAt < day) fields.lastWorkedAt = day;
      if (current.startedAt === null) fields.startedAt = day;
      if (nextObjective !== undefined) {
        const next = objectiveText(nextObjective);
        if (next !== current.nextObjective) fields.nextObjective = next;
      }
      if (Object.keys(fields).length === 0) return current;
      return write(current, fields);
    },

    async replaceSessionNotes(id, notes) {
      return write(await live(id), { sessionNotes: notes });
    },

    async restoreFields(id, fields) {
      return write(await live(id), fields);
    },

    async deleteComposition(id) {
      const current = await deps.compositions.get(id);
      if (current === undefined) throw new Error("composition not found");
      const stamp = await hlc.nextFieldStamp();
      const fieldsUpdatedAt: Record<string, string> = {
        ...current.fieldsUpdatedAt,
        deletedAt: stamp,
      };
      if (current.focusPinnedAt !== null) fieldsUpdatedAt.focusPinnedAt = stamp;
      const deleted = musicCompositionSchema.parse({
        ...current,
        deletedAt: new Date(deps.now()).toISOString(),
        focusPinnedAt: null,
        fieldsUpdatedAt,
      }) as MusicComposition;
      return deps.compositions.upsert(deleted);
    },

    async restoreComposition(id) {
      const current = await deps.compositions.get(id);
      if (current === undefined) throw new Error("composition not found");
      const stamp = await hlc.nextFieldStamp();
      return save({
        ...current,
        deletedAt: null,
        fieldsUpdatedAt: { ...current.fieldsUpdatedAt, deletedAt: stamp },
      });
    },
  };
}
