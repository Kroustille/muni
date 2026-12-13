import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import type { MusicComposition } from "@/domain/music-composition";
import {
  isRunningSession,
  type CompositionSession,
} from "@/domain/music-practice/composition-session";
import type { Plant } from "@/domain/plant";
import type { PracticeLog } from "@/domain/practice-log";

/**
 * What a row of the Pratiques hub says under its name (016 ui-routes, amended 2026-12-10).
 * Read from the device store only, so it works offline; the UI turns it into French.
 */
export type PracticeActivity =
  /** Nothing worth saying yet: the row keeps its static hint. */
  | { kind: "none" }
  /** Something started and not finished (a workout in progress): the row offers to resume it. */
  | { kind: "ongoing"; id: string }
  /** The latest day with activity ("YYYY-MM-DD", never after today). */
  | { kind: "last"; date: string }
  /** How many things are looked after while no activity is noted yet. */
  | { kind: "count"; count: number };

const NONE: PracticeActivity = { kind: "none" };

/** The latest calendar day among `dates`, ignoring days after `today` (planned, or skewed clocks). */
export function latestDay(dates: Iterable<string | null>, today: string): string | null {
  let latest: string | null = null;
  for (const date of dates) {
    if (date === null || date > today) continue;
    if (latest === null || date > latest) latest = date;
  }
  return latest;
}

function lastOrNone(date: string | null): PracticeActivity {
  return date === null ? NONE : { kind: "last", date };
}

/** Sport: a workout in progress first (« Reprendre »), else the day of the last completed one. */
export function fitnessActivity(
  workouts: readonly FitnessWorkoutLog[],
  today: string,
): PracticeActivity {
  const live = workouts.filter((workout) => workout.deletedAt === null);
  const ongoing = live
    .filter((workout) => workout.status === "in_progress")
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
  if (ongoing) return { kind: "ongoing", id: ongoing.id };
  return lastOrNone(
    latestDay(
      live.filter((workout) => workout.status === "completed").map((w) => w.calendarDate),
      today,
    ),
  );
}

/**
 * Musique: a composition session running on a live composition first (022 FR-024, the row leads
 * to it), else the latest practice log or composition session.
 */
export function musicPracticeActivity(
  sources: {
    logs: readonly PracticeLog[];
    compositions: readonly MusicComposition[];
    sessions?: readonly CompositionSession[];
  },
  today: string,
): PracticeActivity {
  const live = new Set(
    sources.compositions
      .filter((composition) => composition.deletedAt === null)
      .map((composition) => composition.id),
  );
  const running = (sources.sessions ?? [])
    .filter((session) => isRunningSession(session) && live.has(session.compositionId))
    .sort((a, b) => (a.startedAt! < b.startedAt! ? 1 : a.startedAt! > b.startedAt! ? -1 : 0))[0];
  if (running !== undefined) return { kind: "ongoing", id: running.compositionId };
  const days = [
    ...sources.logs.filter((log) => log.deletedAt === null).map((log) => log.practicedAt),
    ...sources.compositions
      .filter((composition) => composition.deletedAt === null)
      .map((composition) => composition.lastWorkedAt),
  ];
  return lastOrNone(latestDay(days, today));
}

/** Plantes: the last watering across plants, else how many plants there are. */
export function plantsActivity(
  plants: readonly Plant[],
  lastWatered: ReadonlyMap<string, string | null>,
  today: string,
): PracticeActivity {
  const live = plants.filter((plant) => plant.deletedAt === null);
  if (live.length === 0) return NONE;
  const watered = latestDay(
    live.map((plant) => lastWatered.get(plant.id) ?? null),
    today,
  );
  return watered === null ? { kind: "count", count: live.length } : { kind: "last", date: watered };
}

export type FitnessActivityReader = { listWorkouts(): Promise<FitnessWorkoutLog[]> };

export async function readFitnessActivity(
  reader: FitnessActivityReader,
  today: string,
): Promise<PracticeActivity> {
  return fitnessActivity(await reader.listWorkouts(), today);
}

export type MusicPracticeActivityReaders = {
  logs: { listLogs(): Promise<PracticeLog[]> };
  compositions: { listCompositions(): Promise<MusicComposition[]> };
  sessions?: { listAllSessions(): Promise<CompositionSession[]> };
};

export async function readMusicPracticeActivity(
  readers: MusicPracticeActivityReaders,
  today: string,
): Promise<PracticeActivity> {
  const [logs, compositions, sessions] = await Promise.all([
    readers.logs.listLogs(),
    readers.compositions.listCompositions(),
    readers.sessions?.listAllSessions() ?? Promise.resolve([]),
  ]);
  return musicPracticeActivity({ logs, compositions, sessions }, today);
}

export type PlantsActivityReaders = {
  plants: { listPlants(): Promise<Plant[]> };
  care: { lastWateredForPlant(plantId: string): Promise<string | null> };
};

export async function readPlantsActivity(
  readers: PlantsActivityReaders,
  today: string,
): Promise<PracticeActivity> {
  const plants = (await readers.plants.listPlants()).filter((plant) => plant.deletedAt === null);
  const watered = await Promise.all(
    plants.map(
      async (plant) => [plant.id, await readers.care.lastWateredForPlant(plant.id)] as const,
    ),
  );
  return plantsActivity(plants, new Map(watered), today);
}
