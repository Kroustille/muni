import type { DjSet } from "@/domain/dj-set";
import type { LearningPiece } from "@/domain/learning-piece";
import {
  musicCompositionToWire,
  type MusicComposition,
  type MusicCompositionWire,
} from "@/domain/music-composition";
import type { PracticeExercise } from "@/domain/practice-exercise";
import type { PracticeInstrument } from "@/domain/practice-instrument";
import type { PracticeLog } from "@/domain/practice-log";
import type { PracticePlan, PlanAssignment } from "@/domain/practice-plan";

const STAMP = "2026-01-01T12:00:00.000Z-0-dev";

export function buildMusicComposition(overrides: Partial<MusicComposition> = {}): MusicComposition {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    title: "Test composition",
    status: "idea",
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
    fieldsUpdatedAt: { title: STAMP },
    ...overrides,
  };
}

export function buildDjSet(overrides: Partial<DjSet> = {}): DjSet {
  return {
    id: "22222222-2222-4222-8222-222222222222",
    title: "Club night",
    status: "planned",
    performedAt: null,
    venue: null,
    durationMinutes: null,
    genreStyle: null,
    bpmRange: null,
    mood: null,
    notes: null,
    setlist: [],
    externalUrl: null,
    deletedAt: null,
    fieldsUpdatedAt: { title: STAMP },
    ...overrides,
  };
}

export function buildPracticeInstrument(
  overrides: Partial<PracticeInstrument> = {},
): PracticeInstrument {
  return {
    id: "33333333-3333-4333-8333-333333333333",
    name: "Piano",
    notes: null,
    deletedAt: null,
    fieldsUpdatedAt: { name: STAMP },
    ...overrides,
  };
}

export function buildPracticeExercise(overrides: Partial<PracticeExercise> = {}): PracticeExercise {
  return {
    id: "44444444-4444-4444-8444-444444444444",
    title: "Gamme do majeur",
    instrumentId: null,
    category: "gamme",
    notes: null,
    deletedAt: null,
    fieldsUpdatedAt: { title: STAMP },
    ...overrides,
  };
}

export function buildPlanAssignment(overrides: Partial<PlanAssignment> = {}): PlanAssignment {
  return {
    id: "55555555-5555-4555-8555-555555555555",
    exerciseId: "44444444-4444-4444-8444-444444444444",
    weekdays: [1, 3, 5],
    specificDates: null,
    sortOrder: 0,
    ...overrides,
  };
}

export function buildPracticePlan(overrides: Partial<PracticePlan> = {}): PracticePlan {
  return {
    id: "66666666-6666-4666-8666-666666666666",
    name: "Plan semaine",
    isActive: true,
    assignments: [buildPlanAssignment()],
    deletedAt: null,
    fieldsUpdatedAt: { name: STAMP },
    ...overrides,
  };
}

export function buildPracticeLog(overrides: Partial<PracticeLog> = {}): PracticeLog {
  return {
    id: "77777777-7777-4777-8777-777777777777",
    practicedAt: "2026-01-01",
    practiceKind: "structured",
    instrumentId: null,
    exerciseIds: [],
    learningPieceId: null,
    durationMinutes: null,
    notes: null,
    deletedAt: null,
    fieldsUpdatedAt: { practicedAt: STAMP },
    ...overrides,
  };
}

export function buildLearningPiece(overrides: Partial<LearningPiece> = {}): LearningPiece {
  return {
    id: "88888888-8888-4888-8888-888888888888",
    title: "Für Elise",
    instrumentId: null,
    status: "learning",
    linkedTrackId: null,
    startedAt: null,
    lastPracticedAt: null,
    notes: null,
    deletedAt: null,
    fieldsUpdatedAt: { title: STAMP },
    ...overrides,
  };
}

// ─── 022 Suivi de composition ────────────────────────────────────────────────────────────────
//
// Release 1 ships no new field: the fixtures below describe rows as release 2 writes them
// (data-model.md), so release-1 readers can be tested against them, and later phases reuse them.
// Until release 2 adds the tracking fields to `MusicComposition`, they ride along as extra keys.

/** A valid HLC field stamp (`wallMs-counter-device`) at `iso`. */
export function hlcAt(iso: string, counter = 0, device = "device-a"): string {
  return `${Date.parse(iso)}-${counter}-${device}`;
}

/** The fixed clock of the 022 tests: Thursday 10 December 2026, 20:00 in Paris. */
export const COMPOSITION_NOW = "2026-12-10T19:00:00.000Z";
/** The Europe/Paris day of `COMPOSITION_NOW`. */
export const COMPOSITION_TODAY = "2026-12-10";

/**
 * Instants and their Europe/Paris day (every 022 day key is a Paris day, research R6). In 2026 the
 * clocks go forward on Sunday 29 March and back on Sunday 25 October, both at 01:00 UTC.
 */
export const PARIS_DAY_CASES: readonly { label: string; instant: string; day: string }[] = [
  { label: "23:40, winter", instant: "2026-12-10T22:40:00.000Z", day: "2026-12-10" },
  { label: "00:50, winter (next day)", instant: "2026-12-10T23:50:00.000Z", day: "2026-12-11" },
  { label: "23:40, summer", instant: "2026-07-10T21:40:00.000Z", day: "2026-07-10" },
  { label: "00:50, summer (next day)", instant: "2026-07-10T22:50:00.000Z", day: "2026-07-11" },
  { label: "UTC midnight, winter (01:00)", instant: "2026-12-11T00:00:00.000Z", day: "2026-12-11" },
  { label: "UTC midnight, summer (02:00)", instant: "2026-07-11T00:00:00.000Z", day: "2026-07-11" },
  {
    label: "Sat. 28 March, 23:40 (winter)",
    instant: "2026-03-28T22:40:00.000Z",
    day: "2026-03-28",
  },
  {
    label: "Sun. 29 March, 00:30 (before)",
    instant: "2026-03-28T23:30:00.000Z",
    day: "2026-03-29",
  },
  {
    label: "Sun. 29 March, 23:40 (summer)",
    instant: "2026-03-29T21:40:00.000Z",
    day: "2026-03-29",
  },
  { label: "Sat. 24 Oct., 23:40 (summer)", instant: "2026-10-24T21:40:00.000Z", day: "2026-10-24" },
  { label: "Sun. 25 Oct., 00:50 (before)", instant: "2026-10-24T22:50:00.000Z", day: "2026-10-25" },
  { label: "Sun. 25 Oct., 23:40 (winter)", instant: "2026-10-25T22:40:00.000Z", day: "2026-10-25" },
];

/** A session from 23:40 to 00:50 in Paris (SC-012): dated the day it started, 70 minutes. */
export const MIDNIGHT_SESSION = {
  startedAt: "2026-12-10T22:40:00.000Z",
  endedAt: "2026-12-10T23:50:00.000Z",
  date: "2026-12-10",
  durationMinutes: 70,
} as const;

/** The server's day (release 1, contract § 1c): 23:30 UTC on 10 Dec is 00:30 in Paris on 11 Dec. */
export const SERVER_DAY_CASE = {
  now: "2026-12-10T23:30:00.000Z",
  parisToday: "2026-12-11",
  /** Paris today + 1 day of tolerance: the latest day the server accepts. */
  latestAccepted: "2026-12-12",
  /** Paris today + 2: refused. */
  firstRefused: "2026-12-13",
} as const;

export const COMPOSITION_STAGE_FIXTURES = [
  "idea",
  "development",
  "sound_design",
  "arrangement",
  "mixing",
  "mastering",
  "released",
] as const;
export type CompositionStageFixture = (typeof COMPOSITION_STAGE_FIXTURES)[number];

/** The seven fields release 2 adds to a composition (data-model § New fields), camelCase. */
export type CompositionTrackingFixture = {
  stage: CompositionStageFixture | null;
  releasedOn: string | null;
  checklist: {
    done: string[];
    own: { id: string; stage: CompositionStageFixture; label: string }[];
  };
  nextObjective: string | null;
  focusPinnedAt: string | null;
  stallRemindedOn: string | null;
  stallSnoozedUntil: string | null;
};

/** A composition fixture: a pre-022 row carries none of the tracking fields. */
export type CompositionFixture = MusicComposition & Partial<CompositionTrackingFixture>;

export type CompositionFixtureState =
  | "legacy_idea"
  | "legacy_in_progress"
  | "legacy_paused"
  | "legacy_finished"
  | "legacy_archived"
  | `stage_${Exclude<CompositionStageFixture, "released">}`
  | "released"
  | "release_planned"
  | "pinned"
  | "reminded"
  | "snoozed"
  | "deleted"
  | "old_notes";

export const COMPOSITION_FIXTURE_IDS = {
  composition: "c0000000-0000-4000-8000-000000000001",
  deletedComposition: "c0000000-0000-4000-8000-000000000002",
  ownItem: "c0000000-0000-4000-8000-0000000000a1",
} as const;

const CREATED = "2026-11-02T18:00:00.000Z";
const EDITED = "2026-12-01T19:30:00.000Z";

/** Old 012 session notes, two of them identical (same day, same text). */
export const OLD_SESSION_NOTES: MusicComposition["sessionNotes"] = [
  { date: "2026-11-02", text: "Boucle de basse trouvée" },
  { date: "2026-11-02", text: "Boucle de basse trouvée" },
  { date: "2026-11-20", text: "Le break respire mieux sans la nappe" },
];

function emptyChecklist(): CompositionTrackingFixture["checklist"] {
  return { done: [], own: [] };
}

/** Tracking fields as a release-2 write leaves them, each pair under one stamp. */
function tracked(
  fields: Partial<CompositionTrackingFixture>,
  stamp: string = hlcAt(EDITED),
): Pick<CompositionFixture, keyof CompositionTrackingFixture | "fieldsUpdatedAt"> {
  const values: CompositionTrackingFixture = {
    stage: "idea",
    releasedOn: null,
    checklist: emptyChecklist(),
    nextObjective: null,
    focusPinnedAt: null,
    stallRemindedOn: null,
    stallSnoozedUntil: null,
    ...fields,
  };
  return {
    ...values,
    fieldsUpdatedAt: {
      title: hlcAt(CREATED),
      status: hlcAt(CREATED),
      stage: stamp,
      releasedOn: stamp,
      ...Object.fromEntries(Object.keys(fields).map((field) => [field, stamp])),
    },
  };
}

/** A composition in one of the states 022 reads (data-model § Effective read). */
export function buildComposition(
  state: CompositionFixtureState,
  overrides: Partial<CompositionFixture> = {},
): CompositionFixture {
  const base = buildMusicComposition({
    id: COMPOSITION_FIXTURE_IDS.composition,
    title: "Nuit claire",
    status: "in_progress",
    startedAt: "2026-11-02",
    fieldsUpdatedAt: { title: hlcAt(CREATED), status: hlcAt(CREATED) },
  });
  const legacy = (status: MusicComposition["status"], extra: Partial<MusicComposition> = {}) => ({
    ...base,
    status,
    ...extra,
  });
  const byState: Record<CompositionFixtureState, () => CompositionFixture> = {
    legacy_idea: () => legacy("idea", { startedAt: null }),
    legacy_in_progress: () => legacy("in_progress"),
    legacy_paused: () => legacy("paused"),
    legacy_finished: () => legacy("finished", { finishedAt: "2026-12-05" }),
    legacy_archived: () => legacy("archived"),
    stage_idea: () => ({ ...base, ...tracked({ stage: "idea" }) }),
    stage_development: () => ({
      ...base,
      ...tracked({
        stage: "development",
        checklist: { done: ["development.melody", "development.drums"], own: [] },
      }),
    }),
    stage_sound_design: () => ({ ...base, ...tracked({ stage: "sound_design" }) }),
    stage_arrangement: () => ({
      ...base,
      ...tracked({
        stage: "arrangement",
        nextObjective: "Finir le break",
        checklist: {
          done: ["arrangement.structure", COMPOSITION_FIXTURE_IDS.ownItem],
          own: [
            { id: COMPOSITION_FIXTURE_IDS.ownItem, stage: "arrangement", label: "Couper la nappe" },
          ],
        },
      }),
    }),
    stage_mixing: () => ({ ...base, ...tracked({ stage: "mixing" }) }),
    stage_mastering: () => ({ ...base, ...tracked({ stage: "mastering" }) }),
    // « Sorti » on an unfinished composition: stage, date, status and finishedAt under one stamp.
    released: () => {
      const release = tracked({ stage: "released", releasedOn: "2026-12-01" });
      return {
        ...base,
        status: "finished",
        finishedAt: "2026-12-01",
        ...release,
        fieldsUpdatedAt: {
          ...release.fieldsUpdatedAt,
          status: hlcAt(EDITED),
          finishedAt: hlcAt(EDITED),
        },
      };
    },
    // FR-007a: a release scheduled in ten days; finishedAt is the earlier of that day and today.
    release_planned: () => ({
      ...base,
      status: "finished",
      finishedAt: COMPOSITION_TODAY,
      ...tracked({ stage: "released", releasedOn: "2026-12-20" }),
    }),
    pinned: () => ({
      ...base,
      ...tracked({ stage: "arrangement", focusPinnedAt: "2026-12-09T20:00:00.000Z" }),
    }),
    reminded: () => ({
      ...base,
      lastWorkedAt: "2026-11-20",
      ...tracked({ stage: "mixing", stallRemindedOn: "2026-12-08" }),
    }),
    snoozed: () => ({
      ...base,
      lastWorkedAt: "2026-11-20",
      ...tracked({ stage: "mixing", stallSnoozedUntil: "2027-01-09" }),
    }),
    deleted: () => {
      const development = tracked({ stage: "development" });
      return {
        ...base,
        id: COMPOSITION_FIXTURE_IDS.deletedComposition,
        title: "Esquisse mise de côté",
        deletedAt: EDITED,
        ...development,
        fieldsUpdatedAt: { ...development.fieldsUpdatedAt, deletedAt: hlcAt(EDITED, 1) },
      };
    },
    old_notes: () => ({
      ...base,
      lastWorkedAt: "2026-11-20",
      sessionNotes: structuredClone(OLD_SESSION_NOTES),
      fieldsUpdatedAt: {
        ...base.fieldsUpdatedAt,
        sessionNotes: hlcAt("2026-11-20T21:00:00.000Z"),
        lastWorkedAt: hlcAt("2026-11-20T21:00:00.000Z"),
      },
    }),
  };
  return { ...byState[state](), ...overrides };
}

const TRACKING_SNAKE: Record<keyof CompositionTrackingFixture, string> = {
  stage: "stage",
  releasedOn: "released_on",
  checklist: "checklist",
  nextObjective: "next_objective",
  focusPinnedAt: "focus_pinned_at",
  stallRemindedOn: "stall_reminded_on",
  stallSnoozedUntil: "stall_snoozed_until",
};

/**
 * The composition as a release-2 server sends it on pull: the 012 wire, plus the tracking fields
 * and their stamps in snake_case (contract § Release 2). A pre-022 row gets the defaults, as a
 * release-2 server pulls every key.
 */
export function compositionFixtureToWire(
  fixture: CompositionFixture,
  serverUpdatedAt: string | null = "2026-12-10T19:00:01.000Z",
): MusicCompositionWire & Record<string, unknown> {
  const tracking = Object.keys(TRACKING_SNAKE) as (keyof CompositionTrackingFixture)[];
  const base = Object.fromEntries(
    Object.entries(fixture).filter(([key]) => !tracking.includes(key as never)),
  ) as MusicComposition;
  const stampOf = (field: string) => fixture.fieldsUpdatedAt[field];
  const wire = musicCompositionToWire(
    {
      ...base,
      fieldsUpdatedAt: Object.fromEntries(
        Object.entries(fixture.fieldsUpdatedAt).filter(([key]) => !tracking.includes(key as never)),
      ),
    },
    serverUpdatedAt,
  );
  const extra: Record<string, unknown> = {};
  const extraStamps: Record<string, string> = {};
  for (const field of tracking) {
    extra[TRACKING_SNAKE[field]] =
      fixture[field] ?? (field === "checklist" ? emptyChecklist() : null);
    const stamp = stampOf(field);
    if (stamp !== undefined) extraStamps[TRACKING_SNAKE[field]] = stamp;
  }
  return {
    ...wire,
    ...extra,
    fields_updated_at: { ...wire.fields_updated_at, ...extraStamps },
  };
}

export const COMPOSITION_APPROACH_FIXTURES = [
  "loop_eight_bars",
  "reference_track",
  "other_element",
  "separate_sound_design",
  "take_break",
] as const;

/** A composition session (data-model § Composition session), camelCase. */
export type CompositionSessionFixture = {
  id: string;
  compositionId: string;
  date: string;
  startedAt: string | null;
  endedAt: string | null;
  durationMinutes: number | null;
  objective: string | null;
  objectiveReached: boolean | null;
  stage: CompositionStageFixture | null;
  approach: (typeof COMPOSITION_APPROACH_FIXTURES)[number] | null;
  note: string | null;
  deletedAt: string | null;
  fieldsUpdatedAt: Record<string, string>;
};

export type CompositionSessionFixtureState =
  | "running"
  | "left_running"
  | "ended"
  | "manual"
  | "with_approach"
  | "deleted"
  | "of_deleted_composition";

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

/** Every field of a new session under one stamp, as `startSession` / `logSession` write it. */
function sessionStamps(iso: string): Record<string, string> {
  return Object.fromEntries(SESSION_FIELDS.map((field) => [field, hlcAt(iso)]));
}

function minutesBefore(iso: string, minutes: number): string {
  return new Date(Date.parse(iso) - minutes * 60_000).toISOString();
}

/** A composition session in one of the states 022 reads, relative to `COMPOSITION_NOW`. */
export function buildSession(
  state: CompositionSessionFixtureState,
  overrides: Partial<CompositionSessionFixture> = {},
): CompositionSessionFixture {
  const running = (minutes: number, id: string): CompositionSessionFixture => {
    const startedAt = minutesBefore(COMPOSITION_NOW, minutes);
    return {
      id,
      compositionId: COMPOSITION_FIXTURE_IDS.composition,
      date: COMPOSITION_TODAY,
      startedAt,
      endedAt: null,
      durationMinutes: null,
      objective: "Finir le break",
      objectiveReached: null,
      stage: "arrangement",
      approach: null,
      note: null,
      deletedAt: null,
      fieldsUpdatedAt: sessionStamps(startedAt),
    };
  };
  const ended = (): CompositionSessionFixture => {
    const startedAt = "2026-12-08T19:05:00.000Z";
    const endedAt = "2026-12-08T20:30:00.000Z";
    return {
      ...running(0, "5e550000-0000-4000-8000-000000000003"),
      date: "2026-12-08",
      startedAt,
      endedAt,
      durationMinutes: 85,
      objectiveReached: true,
      note: "Le break respire mieux sans la nappe",
      fieldsUpdatedAt: {
        ...sessionStamps(startedAt),
        // The stop: endedAt and durationMinutes under one stamp (research R7).
        endedAt: hlcAt(endedAt),
        durationMinutes: hlcAt(endedAt),
        objectiveReached: hlcAt(endedAt),
        note: hlcAt(endedAt),
      },
    };
  };
  const byState: Record<CompositionSessionFixtureState, () => CompositionSessionFixture> = {
    running: () => running(47, "5e550000-0000-4000-8000-000000000001"),
    // Six hours ago: beyond the 240-minute line, the end sheet asks for the duration.
    left_running: () => ({
      ...running(6 * 60, "5e550000-0000-4000-8000-000000000002"),
      date: "2026-12-10",
    }),
    ended,
    manual: () => ({
      ...ended(),
      id: "5e550000-0000-4000-8000-000000000004",
      date: "2026-12-06",
      startedAt: null,
      endedAt: null,
      durationMinutes: 45,
      objective: null,
      objectiveReached: null,
      note: "Basse refaite au casque",
      fieldsUpdatedAt: sessionStamps("2026-12-06T21:00:00.000Z"),
    }),
    with_approach: () => ({
      ...ended(),
      id: "5e550000-0000-4000-8000-000000000005",
      approach: "loop_eight_bars",
      objective: "Finir 8 mesures en boucle",
    }),
    deleted: () => ({
      ...ended(),
      id: "5e550000-0000-4000-8000-000000000006",
      deletedAt: "2026-12-09T08:00:00.000Z",
      fieldsUpdatedAt: {
        ...ended().fieldsUpdatedAt,
        deletedAt: hlcAt("2026-12-09T08:00:00.000Z"),
      },
    }),
    of_deleted_composition: () => ({
      ...ended(),
      id: "5e550000-0000-4000-8000-000000000007",
      compositionId: COMPOSITION_FIXTURE_IDS.deletedComposition,
    }),
  };
  return { ...byState[state](), ...overrides };
}

const SESSION_SNAKE: Record<string, string> = {
  compositionId: "composition_id",
  startedAt: "started_at",
  endedAt: "ended_at",
  durationMinutes: "duration_minutes",
  objectiveReached: "objective_reached",
  deletedAt: "deleted_at",
};

/** The session as a release-2 server sends it in `compositionSessions` (contract § Release 2). */
export function sessionFixtureToWire(
  session: CompositionSessionFixture,
  serverUpdatedAt: string | null = "2026-12-10T19:00:01.000Z",
): Record<string, unknown> {
  const { fieldsUpdatedAt, ...rest } = session;
  const snake = (key: string) => SESSION_SNAKE[key] ?? key;
  return {
    ...Object.fromEntries(Object.entries(rest).map(([key, value]) => [snake(key), value])),
    fields_updated_at: Object.fromEntries(
      Object.entries(fieldsUpdatedAt).map(([key, value]) => [snake(key), value]),
    ),
    server_updated_at: serverUpdatedAt,
  };
}
