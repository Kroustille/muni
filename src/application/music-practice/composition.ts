import type { MusicPracticeCompositionRepository } from "@/application/ports/music-practice-composition-repository";
import type { MetaStore } from "@/application/ports/item-repository";
import type { IdGenerator } from "@/application/ports/id-generator";
import { safeExternalUrl } from "@/domain/external-url";
import {
  COMPOSITION_LIMITS,
  compositionTrackingDefaults,
  musicCompositionSchema,
  validateMusicComposition,
  type MusicComposition,
} from "@/domain/music-composition";
import { undoStamp } from "@/domain/music-practice/change-stamp";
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

/** What it doesn't name stays. */
export type CompositionPatch = Partial<
  Pick<
    MusicComposition,
    | "title"
    /** Clears the finish day unless « Terminée », and the pin unless « En cours » (FR-010). */
    | "status"
    /** Alone: « Date de fin » of a finished piece. */
    | "finishedAt"
    /** « Sorti » needs its `releasedOn`, and finishes the piece unless it already is (FR-007). */
    | "stage"
    | "releasedOn"
    | "checklist"
    | "nextObjective"
    | "focusPinnedAt"
    | "startedAt"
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
  Omit<MusicComposition, "id" | "deletedAt" | "fieldsUpdatedAt">
> & {
  /**
   * The stamp each field had before the undone change; null when it had none. A field named here
   * reads as if it had not changed since (028): an undo is no activity (FR-062).
   */
  fieldsUpdatedAt?: Readonly<Record<string, string | null>>;
};

export type CompositionWrite = { before: MusicComposition; after: MusicComposition };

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
  /**
   * `change` receives the composition as stored when the write happens, and may run twice: a pure
   * function. Only what changed is stamped, a pair (stage and release date, status and finish day)
   * as one. Nothing changed: nothing is written, and `after` is `before`. `restoring` (« Annuler »)
   * writes the values back as they are given.
   */
  editComposition(
    id: string,
    change: (current: MusicComposition) => CompositionPatch,
    options?: { restoring?: boolean },
  ): Promise<CompositionWrite>;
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

type Fields = Partial<Omit<MusicComposition, "id" | "fieldsUpdatedAt">>;
type Field = keyof Fields;

/** Trimmed, empty as none (FR-029). */
function cleanText(text: string | null, max: number): string | null {
  const trimmed = text?.trim() ?? "";
  if (trimmed.length > max) throw new Error("text too long");
  return trimmed === "" ? null : trimmed;
}

function cleanTitle(title: string): string {
  const trimmed = cleanText(title, COMPOSITION_LIMITS.title);
  if (trimmed === null) throw new Error("title required");
  return trimmed;
}

function cleanUrl(url: string | null): string | null {
  if ((url?.trim() ?? "") === "") return null;
  const address = safeExternalUrl(url);
  if (address === null) throw new Error("invalid web address");
  return address;
}

/** Merged field by field between devices: each pair must come from one write (FR-005, R7). */
const STAMPED_TOGETHER = [
  ["stage", "releasedOn"],
  ["status", "finishedAt"],
] as const satisfies readonly (readonly Field[])[];

/** The fields whose value changes, and the other one of their pair. */
function fieldsToStamp(current: MusicComposition, fields: Fields): Field[] {
  const named = (Object.keys(fields) as Field[]).filter((field) => fields[field] !== undefined);
  const changed = new Set(
    named.filter((field) => JSON.stringify(fields[field]) !== JSON.stringify(current[field])),
  );
  for (const pair of STAMPED_TOGETHER) {
    if (!pair.some((field) => changed.has(field))) continue;
    for (const field of pair) if (named.includes(field)) changed.add(field);
  }
  return [...changed];
}

/**
 * A legacy `idea` row without a stage reads « Idée » (research R1). A status write gives it that
 * stage in the same write, so it never turns into « Étape à choisir ».
 */
function stageKept(current: MusicComposition): Fields {
  if (current.status !== "idea" || current.stage !== null) return {};
  return { stage: effectiveStage(current), releasedOn: null };
}

function statusFields(
  current: MusicComposition,
  status: LifeStatus,
  finishedAt: string | null | undefined,
  today: string,
): Fields {
  return {
    ...stageKept(current),
    status,
    finishedAt: status === "finished" ? (finishedAt ?? current.finishedAt ?? today) : null,
    // FR-010: a paused, finished or archived piece leaves Aujourd'hui.
    ...(status === "in_progress" ? {} : { focusPinnedAt: null }),
  };
}

function stageFields(
  current: MusicComposition,
  stage: CompositionStage | null,
  releasedOn: string | null | undefined,
  today: string,
): Fields {
  if (stage !== "released") {
    return {
      stage,
      releasedOn: null,
      ...(current.status === "idea" ? { status: "in_progress" as const } : {}),
    };
  }
  if (typeof releasedOn !== "string") throw new Error("the release needs its date");
  return {
    ...(current.status === "finished"
      ? {}
      : statusFields(current, "finished", releaseFinishedAt(releasedOn, today), today)),
    stage,
    releasedOn,
  };
}

/** What a patch writes, by the rules of 022. */
function patchedFields(current: MusicComposition, patch: CompositionPatch, today: string): Fields {
  const { status, finishedAt, stage, releasedOn, ...others } = patch;
  const { title, nextObjective, genreStyle, mood, notes, externalUrl } = patch;
  const { nextObjective: objectiveMax, genreStyle: styleMax } = COMPOSITION_LIMITS;
  const fields: Fields = { ...others };
  if (title !== undefined) fields.title = cleanTitle(title);
  if (nextObjective !== undefined) fields.nextObjective = cleanText(nextObjective, objectiveMax);
  if (genreStyle !== undefined) fields.genreStyle = cleanText(genreStyle, styleMax);
  if (mood !== undefined) fields.mood = cleanText(mood, COMPOSITION_LIMITS.mood);
  if (notes !== undefined) fields.notes = cleanText(notes, COMPOSITION_LIMITS.notes);
  if (externalUrl !== undefined) fields.externalUrl = cleanUrl(externalUrl);
  if (status !== undefined) {
    const life = status === "idea" ? "in_progress" : status;
    Object.assign(fields, statusFields(current, life, finishedAt, today));
  } else if (finishedAt !== undefined) {
    Object.assign(fields, { status: current.status, finishedAt });
  }
  if (stage !== undefined) {
    Object.assign(fields, stageFields({ ...current, ...fields }, stage, releasedOn, today));
  }
  return fields;
}

/** The values as they were; new code never writes the legacy status (FR-002). */
function restoredFields(current: MusicComposition, given: RestorableCompositionFields): Fields {
  const { fieldsUpdatedAt: _stamps, ...fields } = given;
  if (fields.status !== "idea") return fields;
  const stage = fields.stage === undefined ? current.stage : fields.stage;
  return {
    ...fields,
    status: "in_progress",
    ...(stage === null ? { stage: "idea" as const, releasedOn: null } : {}),
  };
}

function assertLive(current: MusicComposition): void {
  if (current.deletedAt !== null) throw new Error("composition not found");
}

export function createMusicCompositionUseCases(
  deps: MusicCompositionUseCasesDeps,
): MusicCompositionUseCases {
  const hlc = createMusicPracticeHlc(deps.meta, deps.idGenerator, deps.now);
  const today = () => compositionDayKey(deps.now());

  function checked(composition: MusicComposition, day: string): MusicComposition {
    const err = validateMusicComposition(composition, day);
    if (err !== null) throw new Error(err);
    return musicCompositionSchema.parse(composition) as MusicComposition;
  }

  let queue: Promise<unknown> = Promise.resolve();
  const serialized = <T>(task: () => Promise<T>): Promise<T> => {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  };

  /**
   * Every write to an existing row, one at a time: the store's transaction applies `fieldsOf`
   * again to the row as it is then, so what a sync or another tab wrote since the first read
   * stays. The first read draws no stamp when nothing changes.
   */
  const write = (
    id: string,
    fieldsOf: (current: MusicComposition) => Fields,
    earlier: () => RestorableCompositionFields["fieldsUpdatedAt"] = () => undefined,
  ): Promise<CompositionWrite> =>
    serialized(async () => {
      const seen = await deps.compositions.get(id);
      if (seen === undefined) throw new Error("composition not found");
      if (fieldsToStamp(seen, fieldsOf(seen)).length === 0) return { before: seen, after: seen };
      const stamp = await hlc.nextFieldStamp();
      const day = today();
      const written = await deps.compositions.update(id, (current) => {
        const fields = fieldsOf(current);
        const stamped = fieldsToStamp(current, fields);
        if (stamped.length === 0) return null;
        const before = earlier() ?? {};
        const stampOf = (field: Field) => {
          const known = before[field];
          return known === undefined ? stamp : undoStamp(stamp, known);
        };
        return checked(
          {
            ...current,
            ...Object.fromEntries(stamped.map((field) => [field, fields[field]])),
            fieldsUpdatedAt: {
              ...current.fieldsUpdatedAt,
              ...Object.fromEntries(stamped.map((field) => [field, stampOf(field)])),
            },
          },
          day,
        );
      });
      if (written === undefined) throw new Error("composition not found");
      return written;
    });

  const writeLive = async (
    id: string,
    fieldsOf: (current: MusicComposition) => Fields,
  ): Promise<MusicComposition> => {
    const { after } = await write(id, (current) => {
      assertLive(current);
      return fieldsOf(current);
    });
    return after;
  };

  const editComposition: MusicCompositionUseCases["editComposition"] = (
    id,
    change,
    { restoring = false } = {},
  ) => {
    let earlier: RestorableCompositionFields["fieldsUpdatedAt"];
    return write(
      id,
      (current) => {
        assertLive(current);
        const wanted = change(current);
        if (!restoring) return patchedFields(current, wanted, today());
        earlier = (wanted as RestorableCompositionFields).fieldsUpdatedAt;
        return restoredFields(current, wanted);
      },
      () => earlier,
    );
  };
  const updateComposition = async (id: string, patch: CompositionPatch) =>
    (await editComposition(id, () => patch)).after;

  return {
    subscribe: (listener) => deps.compositions.subscribe(listener),
    listCompositions: () => deps.compositions.list(),
    listAllCompositions: () => deps.compositions.listAll(),
    getComposition: (id) => deps.compositions.get(id),

    async upsertComposition(composition) {
      const stamp = await hlc.nextFieldStamp();
      const fieldsUpdatedAt = { ...composition.fieldsUpdatedAt, title: stamp, status: stamp };
      return deps.compositions.upsert(checked({ ...composition, fieldsUpdatedAt }, today()));
    },

    async createComposition(input) {
      const stamp = await hlc.nextFieldStamp();
      const created: MusicComposition = {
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
      };
      return deps.compositions.upsert(checked(created, today()));
    },

    editComposition,
    updateComposition,

    async setStage(id, stage) {
      if ((stage as CompositionStage) === "released") {
        throw new Error("the release needs its date");
      }
      return updateComposition(id, { stage });
    },

    release: (id, { releasedOn }) => updateComposition(id, { stage: "released", releasedOn }),
    setStatus: (id, status, { finishedAt } = {}) => updateComposition(id, { status, finishedAt }),
    setFinishedAt: (id, date) => updateComposition(id, { finishedAt: date }),

    async pin(id) {
      const target = await deps.compositions.get(id);
      if (target === undefined) throw new Error("composition not found");
      assertLive(target);
      const others = (await deps.compositions.list()).filter(
        (row) => row.id !== id && row.focusPinnedAt !== null,
      );
      const previous: PinSnapshot = [
        { id, focusPinnedAt: target.focusPinnedAt },
        ...others.map((row) => ({ id: row.id, focusPinnedAt: row.focusPinnedAt })),
      ];
      for (const row of others) await updateComposition(row.id, { focusPinnedAt: null });
      const focusPinnedAt = new Date(deps.now()).toISOString();
      return { composition: await updateComposition(id, { focusPinnedAt }), previous };
    },

    unpin: (id) => updateComposition(id, { focusPinnedAt: null }),

    async restorePins(previous) {
      for (const { id, focusPinnedAt } of previous) {
        const current = await deps.compositions.get(id);
        if (current === undefined || current.deletedAt !== null) continue;
        await updateComposition(id, { focusPinnedAt });
      }
    },

    setNextObjective: (id, text) => updateComposition(id, { nextObjective: text }),

    toggleChecklistItem: (id, key) =>
      writeLive(id, ({ checklist }) => ({ checklist: toggleChecklistItem(checklist, key) })),

    async addOwnItem(id, stage, label) {
      const ownId = deps.idGenerator.newId();
      const composition = await writeLive(id, ({ checklist }) => ({
        checklist: addOwnItem(checklist, { id: ownId, stage, label }),
      }));
      return { composition, ownId };
    },

    removeOwnItem: (id, ownId) =>
      writeLive(id, ({ checklist }) => ({ checklist: removeOwnItem(checklist, ownId) })),

    claimStallReminder: (id, day) => writeLive(id, () => ({ stallRemindedOn: day })),
    snoozeStall: (id, until) => writeLive(id, () => ({ stallSnoozedUntil: until })),

    recordSessionWork: (id, { day, nextObjective }) =>
      writeLive(id, ({ lastWorkedAt, startedAt }) => ({
        ...(lastWorkedAt === null || lastWorkedAt < day ? { lastWorkedAt: day } : {}),
        ...(startedAt === null ? { startedAt: day } : {}),
        ...(nextObjective === undefined
          ? {}
          : { nextObjective: cleanText(nextObjective, COMPOSITION_LIMITS.nextObjective) }),
      })),

    replaceSessionNotes: (id, notes) => writeLive(id, () => ({ sessionNotes: notes })),

    restoreFields: async (id, fields) =>
      (await editComposition(id, () => fields as CompositionPatch, { restoring: true })).after,

    async deleteComposition(id) {
      const deletedAt = new Date(deps.now()).toISOString();
      const { after } = await write(id, (current) =>
        current.deletedAt === null ? { deletedAt, focusPinnedAt: null } : {},
      );
      return after;
    },

    restoreComposition: async (id) => (await write(id, () => ({ deletedAt: null }))).after,
  };
}
