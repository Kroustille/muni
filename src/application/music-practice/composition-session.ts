import type { MetaStore } from "@/application/ports/item-repository";
import type { IdGenerator } from "@/application/ports/id-generator";
import type { MusicPracticeCompositionSessionRepository } from "@/application/ports/music-practice-composition-session-repository";
import type { MusicComposition } from "@/domain/music-composition";
import type { CompositionApproach } from "@/domain/music-practice/composition-approaches";
import { compositionDayKey } from "@/domain/music-practice/composition-day";
import {
  compareSessionHistory,
  compositionSessionSchema,
  isRunningSession,
  oldNoteEntries,
  oldNotesAsSessions,
  proposedDurationMinutes,
  sessionTimingIssue,
  validateCompositionSession,
  type CompositionSession,
  type CompositionSessionView,
  type SessionTimingIssue,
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

/** The start and the duration, or the day, can't be written as given (028 FR-016). */
export class SessionTimingError extends Error {
  constructor(readonly issue: SessionTimingIssue) {
    super(issue);
    this.name = "SessionTimingError";
  }
}

/** « Dernière séance » and the first day of a composition, as its sessions move them (FR-030). */
export type CompositionDays = Pick<MusicComposition, "lastWorkedAt" | "startedAt">;

/** A session with the days its composition holds, so that « Annuler » puts both back. */
export type EditedSession = CompositionSession & { compositionDays: CompositionDays | null };

export type SessionEditWrite = { before: EditedSession; after: EditedSession };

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
  /**
   * A stored session, deleted ones included, or an old note read as one (FR-041), with the days of
   * its composition.
   */
  readSession(id: string): Promise<EditedSession | undefined>;
  /**
   * Changes a live session as it is now, in the transaction that queues it (028). `change` may run
   * twice and must not await: keep it a pure function. When nothing changed, nothing is written and
   * `after` is `before`. An old note is first stored as a session (FR-042). `restoring`
   * (« Annuler »): the composition gets back the days it is given, and no new one.
   */
  editSession(
    id: string,
    change: (current: EditedSession) => Partial<EditedSession>,
    options?: { restoring?: boolean },
  ): Promise<SessionEditWrite>;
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

const EDITABLE_FIELDS = SESSION_FIELDS.filter((field) => field !== "compositionId");
const TIMING_FIELDS = ["date", "startedAt", "endedAt", "durationMinutes"] as const;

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

  /** One write at a time on this page: the stamps follow the order of the gestures. */
  let queue: Promise<unknown> = Promise.resolve();
  function serialized<T>(task: () => Promise<T>): Promise<T> {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  }

  function checked(session: CompositionSession): CompositionSession {
    const err = validateCompositionSession(session, today());
    if (err !== null) throw new Error(err);
    return compositionSessionSchema.parse(session) as CompositionSession;
  }

  type Fields = Partial<CompositionSession>;

  /** Only what differs; the stop pair is written together, under one stamp (R7). */
  function changedFields(current: CompositionSession, wanted: Fields): Fields {
    const fields = Object.fromEntries(
      Object.entries(wanted).filter(
        ([field, value]) => value !== undefined && value !== current[field as keyof typeof current],
      ),
    ) as Fields;
    if ("endedAt" in fields || "durationMinutes" in fields) {
      if (!("endedAt" in fields)) fields.endedAt = current.endedAt;
      if (!("durationMinutes" in fields)) fields.durationMinutes = current.durationMinutes;
    }
    return fields;
  }

  /**
   * Every write to a stored row: the first read draws no stamp when nothing changes, then the
   * store's transaction applies `fieldsOf` again to the row as it is then, so what a sync or
   * another tab wrote meanwhile stays.
   */
  async function writeRow(
    id: string,
    fieldsOf: (current: CompositionSession) => Fields,
  ): Promise<{ before: CompositionSession; after: CompositionSession }> {
    const seen = await deps.sessions.get(id);
    if (seen === undefined) throw new Error("session not found");
    if (Object.keys(changedFields(seen, fieldsOf(seen))).length === 0) {
      return { before: seen, after: seen };
    }
    const stamp = await hlc.nextFieldStamp();
    const written = await deps.sessions.update(id, (current) => {
      const fields = changedFields(current, fieldsOf(current));
      const names = Object.keys(fields);
      if (names.length === 0) return null;
      return checked({
        ...current,
        ...fields,
        fieldsUpdatedAt: {
          ...current.fieldsUpdatedAt,
          ...Object.fromEntries(names.map((field) => [field, stamp])),
        },
      });
    });
    if (written === undefined) throw new Error("session not found");
    return written;
  }

  const write = (id: string, fieldsOf: (current: CompositionSession) => Fields) =>
    serialized(() => writeRow(id, fieldsOf)).then(({ after }) => after);

  /** A new session, every field under one stamp. */
  async function create(
    values: Omit<CompositionSession, "id" | "deletedAt" | "fieldsUpdatedAt">,
    id: string = deps.idGenerator.newId(),
  ): Promise<CompositionSession> {
    const stamp = await hlc.nextFieldStamp();
    return deps.sessions.upsert(
      checked({
        id,
        ...values,
        deletedAt: null,
        fieldsUpdatedAt: Object.fromEntries(SESSION_FIELDS.map((field) => [field, stamp])),
      }),
    );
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

  const remove = (id: string) => {
    const deletedAt = new Date(deps.now()).toISOString();
    return write(id, (current) => (current.deletedAt === null ? { deletedAt } : {}));
  };

  /** Stores an old note, with its identical twins, and takes them out of the composition. */
  async function convert(compositionId: string, oldNoteId: string): Promise<CompositionSession> {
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
  }

  /** The old note `id` reads as, when no session is stored under it. */
  async function oldNote(id: string): Promise<CompositionSession | undefined> {
    for (const composition of await deps.compositions.listCompositions()) {
      if (composition.deletedAt !== null || composition.sessionNotes.length === 0) continue;
      const views = await oldNotesAsSessions(composition, new Set());
      const found = views.find((view) => view.id === id);
      if (found === undefined) continue;
      const { legacy, ...session } = found;
      void legacy;
      return session;
    }
    return undefined;
  }

  async function storeOldNote(id: string): Promise<void> {
    if ((await deps.sessions.get(id)) !== undefined) return;
    const note = await oldNote(id);
    if (note !== undefined) await convert(note.compositionId, id);
  }

  async function liveComposition(id: string): Promise<MusicComposition | null> {
    const composition = await deps.compositions.getComposition(id);
    return composition === undefined || composition.deletedAt !== null ? null : composition;
  }

  async function compositionDays(compositionId: string): Promise<CompositionDays | null> {
    const composition = await liveComposition(compositionId);
    if (composition === null) return null;
    return { lastWorkedAt: composition.lastWorkedAt, startedAt: composition.startedAt };
  }

  async function readSession(id: string): Promise<EditedSession | undefined> {
    const session = (await deps.sessions.get(id)) ?? (await oldNote(id));
    if (session === undefined) return undefined;
    return { ...session, compositionDays: await compositionDays(session.compositionId) };
  }

  /** The latest day of the composition's sessions, the running ones left out. */
  async function lastSessionDay(compositionId: string): Promise<string | null> {
    const rows = await deps.sessions.listByComposition(compositionId);
    const days = rows
      .filter((row) => row.deletedAt === null && !isRunningSession(row))
      .map((row) => row.date);
    return days.sort().at(-1) ?? null;
  }

  /**
   * The composition's days follow the session's (FR-030). A day corrected to an earlier one takes
   * « Dernière séance » back with it, when it was the one that had set it.
   */
  async function moveDays(before: CompositionSession, after: CompositionSession): Promise<void> {
    if (isRunningSession(after)) return;
    const composition = await liveComposition(after.compositionId);
    if (composition === null) return;
    if (after.date < before.date && composition.lastWorkedAt === before.date) {
      const lastWorkedAt = await lastSessionDay(composition.id);
      if (lastWorkedAt !== null && lastWorkedAt < before.date) {
        await deps.compositions.restoreFields(composition.id, { lastWorkedAt });
      }
    }
    await deps.compositions.recordSessionWork(composition.id, { day: after.date });
  }

  async function restoreDays(compositionId: string, days: CompositionDays): Promise<void> {
    const current = await compositionDays(compositionId);
    if (current === null) return;
    const changed = Object.entries(days).filter(
      ([field, day]) => day !== current[field as keyof CompositionDays],
    );
    if (changed.length === 0) return;
    await deps.compositions.restoreFields(compositionId, Object.fromEntries(changed));
  }

  /** What `change` asks of the session itself, checked by the rules of the sheet. */
  function askedFields(
    current: CompositionSession,
    wanted: Partial<EditedSession>,
    restoring: boolean,
  ): Fields {
    const fields: Fields = {};
    for (const key of EDITABLE_FIELDS) {
      const value = wanted[key];
      if (value === undefined) continue;
      (fields as Record<string, unknown>)[key] =
        key === "objective" || key === "note" ? text(value as string | null) : value;
    }
    // « Objectif atteint ? » is asked about an objective only.
    if (fields.objective === null) fields.objectiveReached = null;
    if (restoring) return fields;
    if (TIMING_FIELDS.some((key) => key in fields && fields[key] !== current[key])) {
      const issue = sessionTimingIssue(
        { ...current, ...fields },
        { timer: current.startedAt !== null, nowMs: deps.now(), today: today() },
      );
      if (issue !== null) throw new SessionTimingError(issue);
    }
    return fields;
  }

  const editSession: CompositionSessionUseCases["editSession"] = (
    id,
    change,
    { restoring = false } = {},
  ) =>
    serialized(async () => {
      const seen = await readSession(id);
      if (seen === undefined) throw new Error("session not found");
      let days: CompositionDays | null | undefined;
      const fieldsOf = (current: CompositionSession): Fields => {
        if (current.deletedAt !== null) throw new Error("session not found");
        const wanted = change({ ...current, compositionDays: seen.compositionDays });
        days = wanted.compositionDays;
        return askedFields(current, wanted, restoring);
      };
      const asked = Object.keys(changedFields(seen, fieldsOf(seen))).length > 0;
      if (asked) await storeOldNote(id);
      const row = asked ? await writeRow(id, fieldsOf) : null;
      const written = row !== null && row.after !== row.before;
      if (restoring) {
        if (days) await restoreDays(seen.compositionId, days);
      } else if (written) {
        await moveDays(row.before, row.after);
      }
      if (row === null || !written) return { before: seen, after: seen };
      return {
        before: { ...row.before, compositionDays: seen.compositionDays },
        after: { ...row.after, compositionDays: await compositionDays(seen.compositionId) },
      };
    });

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
      const session = await remove(sessionId);
      if (previousNextObjective !== null) {
        await deps.compositions.setNextObjective(session.compositionId, previousNextObjective);
      }
    },

    async endSession(id, input) {
      if (!Number.isInteger(input.durationMinutes)) throw new Error("a duration is required");
      const answered: Fields = {};
      if (input.objectiveReached !== undefined) answered.objectiveReached = input.objectiveReached;
      if (input.stage !== undefined) answered.stage = input.stage;
      if (input.note !== undefined) answered.note = text(input.note);
      const ended = await write(id, () => ({
        ...answered,
        endedAt: input.stoppedAt,
        durationMinutes: input.durationMinutes,
      }));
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

    readSession,
    editSession,

    recordApproach(id, { approach, objective }) {
      return write(id, (current) => ({
        approach,
        ...(current.objective === null ? { objective: text(objective) } : {}),
      }));
    },

    async deleteSession(id) {
      await serialized(() => storeOldNote(id));
      return remove(id);
    },

    restoreSession: (id) => write(id, () => ({ deletedAt: null })),

    convertOldNote: (compositionId, oldNoteId) =>
      serialized(() => convert(compositionId, oldNoteId)),
  };
}
