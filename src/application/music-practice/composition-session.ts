import type { MetaStore } from "@/application/ports/item-repository";
import type { IdGenerator } from "@/application/ports/id-generator";
import type { MusicPracticeCompositionSessionRepository } from "@/application/ports/music-practice-composition-session-repository";
import type { CompositionApproach } from "@/domain/music-practice/composition-approaches";
import { compositionDayKey } from "@/domain/music-practice/composition-day";
import {
  compareSessionHistory,
  compositionSessionSchema,
  isRunningSession,
  oldNoteEntries,
  oldNotesAsSessions,
  proposedDurationMinutes,
  validateCompositionSession,
  type CompositionSession,
  type CompositionSessionView,
} from "@/domain/music-practice/composition-session";
import type { CompositionStage } from "@/domain/music-practice/composition-stage";
import type { MusicCompositionUseCases } from "./composition";
import { createMusicPracticeHlc } from "./hlc";

export type CompositionSessionUseCasesDeps = {
  sessions: MusicPracticeCompositionSessionRepository;
  compositions: MusicCompositionUseCases;
  meta: MetaStore;
  idGenerator: IdGenerator;
  now: () => number;
};

/** A session already runs on this device (FR-033): the UI offers « Reprendre » or « Terminer et commencer ». */
export class SessionBusyError extends Error {
  constructor(readonly running: CompositionSession) {
    super("a session is already running");
    this.name = "SessionBusyError";
  }
}

export type EndSessionInput = {
  /** Captured when « Terminer la séance » is tapped (FR-025). */
  stoppedAt: string;
  durationMinutes: number;
  objectiveReached?: boolean | null;
  stage?: CompositionStage | null;
  note?: string | null;
  /** « Prochaine séance »: written on the composition; omitted leaves it as is. */
  nextObjective?: string | null;
};

export type LogSessionInput = {
  date: string;
  durationMinutes?: number | null;
  objective?: string | null;
  objectiveReached?: boolean | null;
  stage?: CompositionStage | null;
  approach?: CompositionApproach | null;
  note?: string | null;
};

export type SessionPatch = Partial<
  Pick<
    CompositionSession,
    | "date"
    | "startedAt"
    | "endedAt"
    | "durationMinutes"
    | "objective"
    | "objectiveReached"
    | "stage"
    | "approach"
    | "note"
  >
>;

export type CompositionSessionUseCases = {
  /** Called after any local or synced change of a session. */
  subscribe(listener: () => void): () => void;
  getSession(id: string): Promise<CompositionSession | undefined>;
  /** A composition's history (FR-032): live sessions and old notes, newest first. */
  listSessions(compositionId: string): Promise<CompositionSessionView[]>;
  /** Every stored session, deleted ones included (the rules filter them). */
  listAllSessions(): Promise<CompositionSession[]>;
  /** Running sessions of live compositions, latest start first. */
  runningSessions(): Promise<CompositionSession[]>;
  proposedDuration(session: CompositionSession, stopMs: number): number | null;
  startSession(
    compositionId: string,
    input: {
      objective: string | null;
      stage: CompositionStage | null;
      approach?: CompositionApproach | null;
    },
  ): Promise<{ session: CompositionSession; previousNextObjective: string | null }>;
  /** « Annuler » on the start toast: deletes the session and gives the objective back. */
  undoStart(sessionId: string, previousNextObjective: string | null): Promise<void>;
  endSession(id: string, input: EndSessionInput): Promise<CompositionSession>;
  logSession(compositionId: string, input: LogSessionInput): Promise<CompositionSession>;
  updateSession(id: string, patch: SessionPatch): Promise<CompositionSession>;
  /** « J'essaie » during a session (FR-055): the approach, and its objective when none. */
  recordApproach(
    id: string,
    input: { approach: CompositionApproach; objective: string },
  ): Promise<CompositionSession>;
  deleteSession(id: string): Promise<CompositionSession>;
  restoreSession(id: string): Promise<CompositionSession>;
  /** Stores an old note as a session before its edit or delete (FR-042). */
  convertOldNote(compositionId: string, oldNoteId: string): Promise<CompositionSession>;
};

const SESSION_FIELDS = [
  "compositionId",
  "date",
  "startedAt",
  "endedAt",
  "durationMinutes",
  "objective",
  "objectiveReached",
  "stage",
  "approach",
  "note",
] as const;

/** Trimmed, empty as none. */
function text(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

export function createCompositionSessionUseCases(
  deps: CompositionSessionUseCasesDeps,
): CompositionSessionUseCases {
  const hlc = createMusicPracticeHlc(deps.meta, deps.idGenerator, deps.now);
  const today = () => compositionDayKey(deps.now());

  async function save(session: CompositionSession): Promise<CompositionSession> {
    const err = validateCompositionSession(session, today());
    if (err !== null) throw new Error(err);
    return deps.sessions.upsert(compositionSessionSchema.parse(session) as CompositionSession);
  }

  async function stored(id: string): Promise<CompositionSession> {
    const current = await deps.sessions.get(id);
    if (current === undefined) throw new Error("session not found");
    return current;
  }

  async function write(
    current: CompositionSession,
    fields: Partial<CompositionSession>,
  ): Promise<CompositionSession> {
    const stamp = await hlc.nextFieldStamp();
    const fieldsUpdatedAt = { ...current.fieldsUpdatedAt };
    for (const key of Object.keys(fields)) fieldsUpdatedAt[key] = stamp;
    return save({ ...current, ...fields, fieldsUpdatedAt });
  }

  /** A new session, every field under one stamp. */
  async function create(
    values: Omit<CompositionSession, "id" | "deletedAt" | "fieldsUpdatedAt">,
    id: string = deps.idGenerator.newId(),
  ): Promise<CompositionSession> {
    const stamp = await hlc.nextFieldStamp();
    return save({
      id,
      ...values,
      deletedAt: null,
      fieldsUpdatedAt: Object.fromEntries(SESSION_FIELDS.map((field) => [field, stamp])),
    });
  }

  async function liveCompositionIds(): Promise<Set<string>> {
    const rows = await deps.compositions.listCompositions();
    return new Set(rows.filter((row) => row.deletedAt === null).map((row) => row.id));
  }

  async function runningSessions(): Promise<CompositionSession[]> {
    const live = await liveCompositionIds();
    return (await deps.sessions.listAll())
      .filter((session) => isRunningSession(session) && live.has(session.compositionId))
      .sort((a, b) => (a.startedAt! < b.startedAt! ? 1 : a.startedAt! > b.startedAt! ? -1 : 0));
  }

  return {
    subscribe: (listener) => deps.sessions.subscribe(listener),
    getSession: (id) => deps.sessions.get(id),
    listAllSessions: () => deps.sessions.listAll(),
    runningSessions,

    async listSessions(compositionId) {
      const composition = await deps.compositions.getComposition(compositionId);
      if (composition === undefined || composition.deletedAt !== null) return [];
      const rows = await deps.sessions.listByComposition(compositionId);
      const notes = await oldNotesAsSessions(composition, new Set(rows.map((row) => row.id)));
      return [...rows.filter((row) => row.deletedAt === null), ...notes].sort(
        compareSessionHistory,
      );
    },

    proposedDuration(session, stopMs) {
      if (session.startedAt === null) return null;
      return proposedDurationMinutes(session.startedAt, stopMs);
    },

    async startSession(compositionId, input) {
      const [running] = await runningSessions();
      if (running !== undefined) throw new SessionBusyError(running);
      const composition = await deps.compositions.getComposition(compositionId);
      if (composition === undefined || composition.deletedAt !== null) {
        throw new Error("composition not found");
      }
      const nowIso = new Date(deps.now()).toISOString();
      const session = await create({
        compositionId,
        date: today(),
        startedAt: nowIso,
        endedAt: null,
        durationMinutes: null,
        objective: text(input.objective),
        objectiveReached: null,
        stage: input.stage,
        approach: input.approach ?? null,
        note: null,
      });
      const previousNextObjective = composition.nextObjective;
      if (previousNextObjective !== null) {
        await deps.compositions.setNextObjective(compositionId, null);
      }
      return { session, previousNextObjective };
    },

    async undoStart(sessionId, previousNextObjective) {
      const session = await stored(sessionId);
      await write(session, { deletedAt: new Date(deps.now()).toISOString() });
      if (previousNextObjective !== null) {
        await deps.compositions.setNextObjective(session.compositionId, previousNextObjective);
      }
    },

    async endSession(id, input) {
      if (!Number.isInteger(input.durationMinutes)) throw new Error("a duration is required");
      const current = await stored(id);
      const stop = await hlc.nextFieldStamp();
      const fieldsUpdatedAt: Record<string, string> = {
        ...current.fieldsUpdatedAt,
        endedAt: stop,
        durationMinutes: stop,
      };
      const answered: Partial<CompositionSession> = {};
      if (input.objectiveReached !== undefined) answered.objectiveReached = input.objectiveReached;
      if (input.stage !== undefined) answered.stage = input.stage;
      if (input.note !== undefined) answered.note = text(input.note);
      for (const key of Object.keys(answered)) fieldsUpdatedAt[key] = stop;
      const ended = await save({
        ...current,
        ...answered,
        endedAt: input.stoppedAt,
        durationMinutes: input.durationMinutes,
        fieldsUpdatedAt,
      });
      await deps.compositions.recordSessionWork(ended.compositionId, {
        day: ended.date,
        nextObjective: input.nextObjective,
      });
      return ended;
    },

    async logSession(compositionId, input) {
      const session = await create({
        compositionId,
        date: input.date,
        startedAt: null,
        endedAt: null,
        durationMinutes: input.durationMinutes ?? null,
        objective: text(input.objective),
        objectiveReached: input.objectiveReached ?? null,
        stage: input.stage ?? null,
        approach: input.approach ?? null,
        note: text(input.note),
      });
      await deps.compositions.recordSessionWork(compositionId, { day: session.date });
      return session;
    },

    async updateSession(id, patch) {
      const current = await stored(id);
      const fields: Partial<CompositionSession> = {};
      for (const key of Object.keys(patch) as (keyof SessionPatch)[]) {
        const value = key === "objective" || key === "note" ? text(patch[key]) : patch[key];
        if (value !== current[key]) (fields as Record<string, unknown>)[key] = value;
      }
      // The stop pair is written together (R7).
      if ("endedAt" in fields || "durationMinutes" in fields) {
        fields.endedAt = fields.endedAt ?? current.endedAt;
        fields.durationMinutes = fields.durationMinutes ?? current.durationMinutes;
      }
      if (Object.keys(fields).length === 0) return current;
      const updated = await write(current, fields);
      if (updated.deletedAt === null && !isRunningSession(updated)) {
        await deps.compositions.recordSessionWork(updated.compositionId, { day: updated.date });
      }
      return updated;
    },

    async recordApproach(id, { approach, objective }) {
      const current = await stored(id);
      const fields: Partial<CompositionSession> = { approach };
      if (current.objective === null) fields.objective = text(objective);
      return write(current, fields);
    },

    async deleteSession(id) {
      return write(await stored(id), { deletedAt: new Date(deps.now()).toISOString() });
    },

    async restoreSession(id) {
      return write(await stored(id), { deletedAt: null });
    },

    async convertOldNote(compositionId, oldNoteId) {
      const composition = await deps.compositions.getComposition(compositionId);
      if (composition === undefined) throw new Error("composition not found");
      const entries = await oldNoteEntries(composition);
      const target = entries.find((entry) => entry.id === oldNoteId);
      const existing = await deps.sessions.get(oldNoteId);
      if (target === undefined) {
        if (existing !== undefined) return existing;
        throw new Error("old note not found");
      }
      // Identical notes (same day, same text) are stored together: removing one from the array
      // would shift the rank, hence the id, of the next one onto the stored one (R9).
      const twins = entries.filter(
        (entry) => entry.date === target.date && entry.text === target.text,
      );
      let converted: CompositionSession | undefined;
      for (const twin of twins) {
        const already = await deps.sessions.get(twin.id);
        const session =
          already ??
          (await create(
            {
              compositionId,
              date: twin.date,
              startedAt: null,
              endedAt: null,
              durationMinutes: null,
              objective: null,
              objectiveReached: null,
              stage: null,
              approach: null,
              note: twin.text,
            },
            twin.id,
          ));
        if (twin.id === oldNoteId) converted = session;
      }
      const dropped = new Set(twins.map((twin) => twin.index));
      await deps.compositions.replaceSessionNotes(
        compositionId,
        composition.sessionNotes.filter((_, index) => !dropped.has(index)),
      );
      return converted!;
    },
  };
}
