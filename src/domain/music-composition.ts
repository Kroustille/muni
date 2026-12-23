import { z } from "zod";

import { mergeLwwWire } from "@/domain/fitness/merge-lww";
import { knownFieldStamps } from "@/domain/wire-tolerance";

import {
  compositionChecklistSchema,
  emptyChecklist,
  validateChecklist,
  type CompositionChecklist,
} from "./music-practice/composition-checklist";
import {
  compositionStageSchema,
  validateReleaseDate,
  type CompositionStage,
} from "./music-practice/composition-stage";
import { validateDateNotFuture } from "./music-practice-dates";

const timestamp = z.iso.datetime({ offset: true });

/** What the owner can write in each field; `title` is wider on the wire (rows from before 022). */
export const COMPOSITION_LIMITS = {
  title: 200,
  genreStyle: 200,
  mood: 200,
  notes: 5_000,
  nextObjective: 200,
  tempoBpm: { min: 20, max: 400 },
} as const;
const { tempoBpm: TEMPO } = COMPOSITION_LIMITS;
export const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const musicCompositionStatusSchema = z.enum([
  "idea",
  "in_progress",
  "paused",
  "finished",
  "archived",
]);
export type MusicCompositionStatus = z.infer<typeof musicCompositionStatusSchema>;

const sessionNoteShape = {
  date: calendarDate,
  text: z.string().max(2000),
};

/**
 * Loose (022 R17, as 019 R13): the known keys are checked and a key written by a later version is
 * kept, so a rewrite of the notes by this version never drops it.
 */
export const sessionNoteSchema = z.looseObject(sessionNoteShape);

const sessionNoteKnownSchema = z.object(sessionNoteShape);

/** The keys this version reads; others ride along untouched. */
export type SessionNote = z.infer<typeof sessionNoteKnownSchema>;

export type MusicComposition = {
  id: string;
  title: string;
  status: MusicCompositionStatus;
  startedAt: string | null;
  /** Eligible for periodic recap (011 FR-006) when status is finished. */
  finishedAt: string | null;
  lastWorkedAt: string | null;
  genreStyle: string | null;
  tempoBpm: number | null;
  mood: string | null;
  notes: string | null;
  externalUrl: string | null;
  sessionNotes: SessionNote[];
  linkedTrackIds: string[] | null;
  deletedAt: string | null;
  fieldsUpdatedAt: Record<string, string>;
  // 022: where the piece is, its checklist, the next objective and the Aujourd'hui fields. Rows
  // written before 022 lack them: readers default them (null, the empty checklist).
  /** Null only for rows written before 022 (« Étape à choisir »). Written with `releasedOn`. */
  stage: CompositionStage | null;
  /** Non-null iff `stage` is `released`; a day after today is a scheduled release (FR-007a). */
  releasedOn: string | null;
  checklist: CompositionChecklist;
  nextObjective: string | null;
  /** « Épingler sur Aujourd'hui »: the latest pin wins. */
  focusPinnedAt: string | null;
  /** The stall reminder's claim (a Paris day). Never counts as activity. */
  stallRemindedOn: string | null;
  /** « Plus tard »: no stall reminder before this day. */
  stallSnoozedUntil: string | null;
};

/** The seven fields 022 adds, as a row stored before 022 reads them. */
export function compositionTrackingDefaults(): Pick<
  MusicComposition,
  | "stage"
  | "releasedOn"
  | "checklist"
  | "nextObjective"
  | "focusPinnedAt"
  | "stallRemindedOn"
  | "stallSnoozedUntil"
> {
  return {
    stage: null,
    releasedOn: null,
    checklist: emptyChecklist(),
    nextObjective: null,
    focusPinnedAt: null,
    stallRemindedOn: null,
    stallSnoozedUntil: null,
  };
}

/** A stored row (IndexedDB) as 022 reads it: the keys a pre-022 row lacks get their defaults. */
export function normalizeMusicComposition(row: MusicComposition): MusicComposition {
  const defaults = compositionTrackingDefaults();
  return {
    ...row,
    stage: row.stage ?? defaults.stage,
    releasedOn: row.releasedOn ?? defaults.releasedOn,
    checklist: row.checklist ?? defaults.checklist,
    nextObjective: row.nextObjective ?? defaults.nextObjective,
    focusPinnedAt: row.focusPinnedAt ?? defaults.focusPinnedAt,
    stallRemindedOn: row.stallRemindedOn ?? defaults.stallRemindedOn,
    stallSnoozedUntil: row.stallSnoozedUntil ?? defaults.stallSnoozedUntil,
  };
}

const compositionShape = {
  id: z.uuid(),
  title: z.string().trim().min(1).max(500),
  status: musicCompositionStatusSchema,
  startedAt: calendarDate.nullable(),
  finishedAt: calendarDate.nullable(),
  lastWorkedAt: calendarDate.nullable(),
  genreStyle: z.string().trim().max(COMPOSITION_LIMITS.genreStyle).nullable(),
  tempoBpm: z.number().int().min(TEMPO.min).max(TEMPO.max).nullable(),
  mood: z.string().trim().max(COMPOSITION_LIMITS.mood).nullable(),
  notes: z.string().max(COMPOSITION_LIMITS.notes).nullable(),
  externalUrl: z.string().nullable(),
  sessionNotes: z.array(sessionNoteSchema),
  linkedTrackIds: z.array(z.uuid()).nullable(),
  deletedAt: timestamp.nullable(),
  fieldsUpdatedAt: z.record(z.string(), z.string()),
  // 022: absent on rows written before it, read with their defaults.
  stage: compositionStageSchema.nullable().default(null),
  releasedOn: calendarDate.nullable().default(null),
  checklist: compositionChecklistSchema.default(emptyChecklist),
  nextObjective: z
    .string()
    .trim()
    .min(1)
    .max(COMPOSITION_LIMITS.nextObjective)
    .nullable()
    .default(null),
  focusPinnedAt: timestamp.nullable().default(null),
  stallRemindedOn: calendarDate.nullable().default(null),
  stallSnoozedUntil: calendarDate.nullable().default(null),
};

export const musicCompositionSchema = z.strictObject(compositionShape);

/** The pull-path reader: a top-level key from a later server is dropped (022 R17). */
const pulledCompositionSchema = z.object(compositionShape);
const COMPOSITION_FIELDS: ReadonlySet<string> = new Set(Object.keys(compositionShape));

const SNAKE: Partial<Record<keyof MusicComposition, string>> = {
  startedAt: "started_at",
  finishedAt: "finished_at",
  lastWorkedAt: "last_worked_at",
  genreStyle: "genre_style",
  tempoBpm: "tempo_bpm",
  sessionNotes: "session_notes",
  linkedTrackIds: "linked_track_ids",
  externalUrl: "external_url",
  deletedAt: "deleted_at",
  fieldsUpdatedAt: "fields_updated_at",
  releasedOn: "released_on",
  nextObjective: "next_objective",
  focusPinnedAt: "focus_pinned_at",
  stallRemindedOn: "stall_reminded_on",
  stallSnoozedUntil: "stall_snoozed_until",
};

const snakeOf = (field: string): string => SNAKE[field as keyof MusicComposition] ?? field;
const CAMEL = Object.fromEntries(Object.entries(SNAKE).map(([camel, snake]) => [snake, camel]));
const camelOf = (field: string): string => CAMEL[field] ?? field;

function mapKeys<T>(source: Record<string, T>, rename: (key: string) => string): Record<string, T> {
  return Object.fromEntries(Object.entries(source).map(([key, value]) => [rename(key), value]));
}

export const musicCompositionWireSchema = z.strictObject({
  id: compositionShape.id,
  title: compositionShape.title,
  status: compositionShape.status,
  started_at: compositionShape.startedAt,
  finished_at: compositionShape.finishedAt,
  last_worked_at: compositionShape.lastWorkedAt,
  genre_style: compositionShape.genreStyle,
  tempo_bpm: compositionShape.tempoBpm,
  mood: compositionShape.mood,
  notes: compositionShape.notes,
  external_url: compositionShape.externalUrl,
  session_notes: compositionShape.sessionNotes,
  linked_track_ids: compositionShape.linkedTrackIds,
  deleted_at: compositionShape.deletedAt,
  fields_updated_at: compositionShape.fieldsUpdatedAt,
  server_updated_at: timestamp.nullable().optional(),
  // 022: optional on push; an absent key carries no value and no stamp, so the server keeps its
  // own (a release-1 tab's push leaves them alone). Pulled rows always carry them.
  stage: compositionStageSchema.nullable().optional(),
  released_on: calendarDate.nullable().optional(),
  checklist: compositionChecklistSchema.optional(),
  next_objective: z.string().trim().min(1).max(200).nullable().optional(),
  focus_pinned_at: timestamp.nullable().optional(),
  stall_reminded_on: calendarDate.nullable().optional(),
  stall_snoozed_until: calendarDate.nullable().optional(),
});

export type MusicCompositionWire = z.infer<typeof musicCompositionWireSchema>;

export function musicCompositionToWire(
  composition: MusicComposition,
  serverUpdatedAt: string | null = null,
): MusicCompositionWire {
  const { fieldsUpdatedAt, ...rest } = composition;
  return {
    ...(mapKeys(rest, snakeOf) as Omit<
      MusicCompositionWire,
      "fields_updated_at" | "server_updated_at"
    >),
    fields_updated_at: mapKeys(fieldsUpdatedAt, snakeOf),
    server_updated_at: serverUpdatedAt,
  };
}

/**
 * Reads a wire row, from a pull or the database. Keys and stamps of fields this version does not
 * know are dropped (022 R17): a later server may send them, and the next push must not claim them.
 */
export function wireToMusicComposition(wire: MusicCompositionWire): MusicComposition {
  const { fields_updated_at, server_updated_at, ...rest } = wire;
  void server_updated_at;
  return pulledCompositionSchema.parse({
    ...mapKeys(rest, camelOf),
    fieldsUpdatedAt: knownFieldStamps(mapKeys(fields_updated_at, camelOf), COMPOSITION_FIELDS),
  }) as MusicComposition;
}

export const MERGED_COMPOSITION_FIELDS = [
  "title",
  "status",
  "started_at",
  "finished_at",
  "last_worked_at",
  "genre_style",
  "tempo_bpm",
  "mood",
  "notes",
  "external_url",
  "session_notes",
  "linked_track_ids",
  "deleted_at",
  "stage",
  "released_on",
  "checklist",
  "next_objective",
  "focus_pinned_at",
  "stall_reminded_on",
  "stall_snoozed_until",
] as const satisfies readonly (keyof MusicCompositionWire)[];

/** The 022 keys a release-1 tab never sends (contract § Release 2: absent = no value). */
const TRACKING_WIRE_KEYS = [
  "stage",
  "released_on",
  "checklist",
  "next_objective",
  "focus_pinned_at",
  "stall_reminded_on",
  "stall_snoozed_until",
] as const;

/** An absent 022 key takes the other side's value: it never wins, even against an unstamped value. */
function withAbsentKeysFrom(
  row: MusicCompositionWire,
  other: MusicCompositionWire,
): MusicCompositionWire {
  const filled: Record<string, unknown> = { ...row };
  for (const key of TRACKING_WIRE_KEYS) {
    if (filled[key] === undefined && other[key] !== undefined) filled[key] = other[key];
  }
  return filled as MusicCompositionWire;
}

export function mergeMusicComposition(
  local: MusicCompositionWire,
  remote: MusicCompositionWire,
): MusicCompositionWire {
  return mergeLwwWire(
    withAbsentKeysFrom(local, remote),
    withAbsentKeysFrom(remote, local),
    MERGED_COMPOSITION_FIELDS,
  );
}

export function sortSessionNotesChronologically(notes: SessionNote[]): SessionNote[] {
  return [...notes].sort((a, b) => a.date.localeCompare(b.date));
}

export function validateMusicComposition(
  composition: MusicComposition,
  today?: string,
): string | null {
  if (composition.status === "finished" && composition.finishedAt === null) {
    return "finishedAt required when status is finished";
  }
  if (composition.status !== "finished" && composition.finishedAt !== null) {
    return "finishedAt must be null unless status is finished";
  }
  if (composition.finishedAt !== null && today !== undefined) {
    const future = validateDateNotFuture(composition.finishedAt, today);
    if (future !== null) return future;
  }
  if (composition.startedAt !== null && today !== undefined) {
    const future = validateDateNotFuture(composition.startedAt, today);
    if (future !== null) return future;
  }
  if (composition.lastWorkedAt !== null && today !== undefined) {
    const future = validateDateNotFuture(composition.lastWorkedAt, today);
    if (future !== null) return future;
  }
  // 022: the release pair, its horizon, and the own items of the checklist.
  const stage = composition.stage ?? null;
  const releasedOn = composition.releasedOn ?? null;
  if (stage === "released" && releasedOn === null) {
    return "releasedOn required when stage is released";
  }
  if (stage !== "released" && releasedOn !== null) {
    return "releasedOn must be null unless stage is released";
  }
  if (releasedOn !== null && today !== undefined) {
    const tooFar = validateReleaseDate(releasedOn, today);
    if (tooFar !== null) return tooFar;
  }
  if (composition.checklist !== undefined) {
    const checklist = validateChecklist(composition.checklist);
    if (checklist !== null) return checklist;
  }
  return null;
}
