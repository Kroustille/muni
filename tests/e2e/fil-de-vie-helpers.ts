import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";

import { ACHIEVEMENT_RULES } from "../../src/application/memories-growth/achievement-rules";
import { achievementId } from "../../src/application/memories-growth/evaluate-achievements";
import type { Achievement } from "../../src/domain/achievement";
import type { DjSet } from "../../src/domain/dj-set";
import type { Item } from "../../src/domain/item";
import type { MusicComposition } from "../../src/domain/music-composition";
import type { CompositionStage } from "../../src/domain/music-practice/composition-stage";
import type { CompositionSession } from "../../src/domain/music-practice/composition-session";
import type { Plant } from "../../src/domain/plant";
import type { PlantCareEvent } from "../../src/domain/plant-care-event";
import type { PracticeExercise } from "../../src/domain/practice-exercise";
import type { PracticeLog } from "../../src/domain/practice-log";
import { souvenirToWire, type Souvenir } from "../../src/domain/souvenir";
import type { VegetableCulture } from "../../src/domain/vegetable-culture";
import type { VegetableMilestone } from "../../src/domain/vegetable-milestone";
import { buildProgress, buildProject } from "../unit/code-projects/fixtures";
import { workoutLog } from "../unit/fitness/fixtures";
import { buildAchievement, buildGoal, buildGoalCheckin } from "../unit/memories-growth/fixtures";
import { fiveYears } from "../unit/memories-growth/life-fixtures";
import { buildReadingDay } from "../unit/reading-days/fixtures";
import { signInReady } from "./ideas-helpers";
import { buildItem, buildSouvenir, parisDateKey, seedLocal } from "./today-helpers";

/**
 * 027 e2e data, written straight into the device (`seedLocal`): the app reads it on the next page
 * load. Every line is dated by the data itself, never by the day the test runs.
 */

type Rows = Parameters<typeof seedLocal>[1];

const noon = (day: string): string => `${day}T11:00:00.000Z`;
/** The base of a row that nothing else describes. */
const row = () => ({ id: randomUUID(), deletedAt: null, fieldsUpdatedAt: {} });

// ---------------------------------------------------------------------------------------------
// One row of each source, on one day
// ---------------------------------------------------------------------------------------------

export const souvenir = (title: string, day: string, more: Partial<Souvenir> = {}): Souvenir => ({
  ...buildSouvenir(title, day),
  createdAt: noon(day),
  ...more,
});

export const film = (title: string, day: string): Item =>
  buildItem({ type: "movie", title, status: "watched", mediaKind: "film", watchedAt: day });

export const finishedBook = (title: string, day: string): Item =>
  buildItem({ type: "book", title, status: "read", finishedOn: day });

export const recipe = (title: string, cookedDates: string[]): Item =>
  buildItem({ type: "recipe", title, cookedDates });

/** An idea noted on `notedOn`, and realised on `realizedOn` when given. */
export function idea(
  title: string,
  notedOn: string,
  realizedOn?: string,
  projectId?: string,
): Item {
  const stamp = noon(realizedOn ?? notedOn);
  return buildItem(
    {
      type: "idea",
      title,
      notes: title,
      createdAt: noon(notedOn),
      status: realizedOn === undefined ? "open" : "realized",
      realizedOn: realizedOn ?? null,
      projectId: projectId ?? null,
    },
    { status: stamp, ...(realizedOn === undefined ? {} : { realizedOn: stamp }) },
  );
}

export const workout = (title: string, day: string) =>
  workoutLog({ title, calendarDate: day, completedAt: noon(day) });

const plant = (title: string): Plant => ({
  ...row(),
  title,
  locationTag: "indoor",
  notes: null,
  careProfileId: null,
  seasonalHints: [],
});

const watering = (plantId: string, day: string): PlantCareEvent => ({
  ...row(),
  plantId,
  eventType: "water",
  occurredAt: day,
  notes: null,
  seasonalHintId: null,
});

/**
 * Every réalisation the app could earn from the seeded data, already deleted: it never earns them
 * again, so no line appears that the seed did not write.
 */
async function noEarnedAchievements(): Promise<Achievement[]> {
  const rows = ACHIEVEMENT_RULES.flatMap(({ ruleId, thresholds }) =>
    thresholds.map(async (threshold) =>
      buildAchievement({
        id: await achievementId(ruleId, threshold),
        ruleId,
        threshold,
        earnedOn: "2020-01-01",
        createdAt: noon("2020-01-01"),
        deletedAt: noon("2020-01-02"),
      }),
    ),
  );
  return Promise.all(rows);
}

/** A réalisation written by hand, and a goal « fait » reached, both on `day`. */
export function milestones(day: string, achievement: string, goal: string) {
  const goalId = randomUUID();
  return {
    achievements: [
      buildAchievement({
        id: randomUUID(),
        origin: "manual",
        ruleId: null,
        ruleVersion: null,
        threshold: null,
        title: achievement,
        earnedOn: day,
        createdAt: noon(day),
      }),
    ],
    goals: [
      buildGoal({
        id: goalId,
        title: goal,
        periodKind: "custom",
        startDate: day,
        endDate: day,
        targetKind: "done",
        metric: null,
        targetCount: null,
        createdAt: noon(day),
      }),
    ],
    goalCheckins: [
      buildGoalCheckin({ id: randomUUID(), goalId, occurredOn: day, createdAt: noon(day) }),
    ],
  };
}

/** Writes `rows` on this device, without any réalisation the app would earn from them. */
export async function seedLife(page: Page, rows: Rows): Promise<void> {
  await seedLocal(page, {
    ...rows,
    achievements: [...(rows.achievements ?? []), ...(await noEarnedAchievements())],
  });
}

/** Signed in on the Fil de vie, on a clock that flows from `now`. */
export async function signInAt(page: Page, now: string): Promise<void> {
  await signInReady(page);
  await page.clock.install({ time: new Date(now) });
  await page.goto("/souvenirs");
  await expect(page.getByTestId("memories-timeline-empty")).toBeVisible();
}

/** A souvenir written on another device, brought to this one by its next sync. */
export async function pullSouvenir(page: Page, row: Souvenir): Promise<void> {
  const response = await page.request.post("/api/sync/memories-growth/push", {
    headers: { origin: new URL(page.url()).origin },
    data: { souvenirs: [souvenirToWire(row)] },
  });
  expect(response.ok(), await response.text()).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
}

// ---------------------------------------------------------------------------------------------
// Days with a known number of activities
// ---------------------------------------------------------------------------------------------

export type CountedDays = {
  /** The day holding each number of counted activities: `days[8]`. */
  days: Readonly<Record<number, string>>;
  /** Holds a réalisation and a goal reached, and nothing that counts. */
  milestonesOnly: string;
};

/**
 * One day per number of `counts` (8 at most, « 0 » is a day without anything), every three days
 * from a week ago, and a day with only a réalisation and a goal reached. The activities of a day
 * come in this order: a souvenir, a free idea realised, a film, a book finished, a recipe, a
 * workout, a plant watered, an evening of reading.
 */
export async function seedCountedDays(
  page: Page,
  counts: readonly number[] = [0, 1, 2, 4, 8],
): Promise<CountedDays> {
  const today = parisDateKey();
  const longAgo = parisDateKey(-400);
  const monstera = plant("Monstera");
  const reading = buildItem({ type: "book", title: "Livre du soir", status: "reading" });
  const rows = {
    items: [reading] as Item[],
    souvenirs: [] as Souvenir[],
    fitnessWorkoutLogs: [] as unknown[],
    plants: [monstera],
    plantCareEvents: [] as PlantCareEvent[],
    readingDays: [] as unknown[],
  };
  const activities: ((day: string, name: string) => unknown)[] = [
    (day, name) => rows.souvenirs.push(souvenir(`Souvenir ${name}`, day)),
    (day, name) => rows.items.push(idea(`Idée ${name}`, longAgo, day)),
    (day, name) => rows.items.push(film(`Film ${name}`, day)),
    (day, name) => rows.items.push(finishedBook(`Livre ${name}`, day)),
    (day, name) => rows.items.push(recipe(`Recette ${name}`, [day])),
    (day, name) => rows.fitnessWorkoutLogs.push(workout(`Séance ${name}`, day)),
    (day) => rows.plantCareEvents.push(watering(monstera.id, day)),
    async (day) =>
      rows.readingDays.push(await buildReadingDay({ bookId: reading.id, readOn: day })),
  ];
  const days: Record<number, string> = {};
  for (const [index, count] of counts.entries()) {
    if (count > activities.length) throw new Error(`${activities.length} activities at most`);
    const day = parisDateKey(-7 - 3 * index);
    days[count] = day;
    for (const add of activities.slice(0, count)) await add(day, `du ${day}`);
  }
  const milestonesOnly = parisDateKey(-7 - 3 * counts.length);
  const { achievements, ...goal } = milestones(milestonesOnly, "Premier 10 km", "Ranger la cave");
  await seedLocal(page, {
    ...rows,
    ...goal,
    achievements: [...achievements, ...(await noEarnedAchievements())],
  });
  // Midnight passed while seeding: the days above belong to the wrong « today ».
  if (parisDateKey() !== today) throw new Error("the day changed while seeding, run again");
  return { days, milestonesOnly };
}

// ---------------------------------------------------------------------------------------------
// A past month with everything
// ---------------------------------------------------------------------------------------------

/** The month of `seedMixedMonth`: `/recap?period=month&date=2026-03-15`. */
export const MIXED_MONTH = "2026-03";
const march = (day: number): string => `${MIXED_MONTH}-${String(day).padStart(2, "0")}`;

/**
 * The title of every line the récap listed for `MIXED_MONTH` before 027, section by section, read
 * on its page (main d13cbf1). A title stands once per line.
 */
export const MIXED_MONTH_LINES: readonly string[] = [
  // « Moments forts »: the favourite souvenir, the other, the réalisation, the goal.
  "Carnaval de Nantes",
  "Pique-nique au bord de l'Erdre",
  "Semi-marathon de Nantes",
  "Repeindre la cuisine",
  // Livres; films, then the series' three episodes.
  "Le Grand Monde",
  "Le Règne animal",
  "Perfect Days",
  "Severance",
  "Severance",
  "Severance",
  // Musique: two pieces finished, two sessions, a set, a practice, an improvisation, a track.
  "Set du printemps",
  "Nuit claire",
  "Lumière basse",
  "Pratique",
  "Nuit claire",
  "Nuit claire",
  "Nightcall",
  "Arpèges",
  // Recettes, sport, plantes (an arrosage, a semis).
  "Tarte tatin",
  "Tarte tatin",
  "Course à pied",
  "Haut du corps",
  "Tomates",
  "Monstera",
  // Code: two recorded days, and the day held only by an idea.
  "Muni",
  "Muni",
  "Muni",
  // Idées réalisées.
  "Apprendre la linogravure",
  "Planter un cerisier",
];

/**
 * March 2026 with every kind of line. What it holds, for the summary's sentence: 2 souvenirs,
 * 2 films, 3 episodes, 1 book, 2 workouts, 2 recipes, 1 track, 2 practices, 2 compositions
 * finished (one of them released, « Nuit claire »), 2 composition sessions (1 h 30 of
 * développement, 1 h of mixage), 1 set, 2 plant lines, 3 days of code with 2 project ideas
 * realised, 2 free ideas noted and 2 realised, 4 days of reading (the finish day included).
 */
export async function seedMixedMonth(page: Page): Promise<void> {
  const before = "2026-02-10";
  const muni = buildProject({ id: randomUUID(), name: "Muni", createdAt: noon(before) });
  const monstera = plant("Monstera");
  const tomatoes: VegetableCulture = {
    ...row(),
    title: "Tomates",
    locationNote: null,
    variety: null,
    notes: null,
    plantId: null,
  };
  const sowing: VegetableMilestone = {
    ...row(),
    cultureId: tomatoes.id,
    milestoneType: "sow",
    occurredAt: march(22),
    notes: null,
  };
  const book = finishedBook("Le Grand Monde", march(12));
  const reading = buildItem({ type: "book", title: "Dune", status: "reading" });
  const scales: PracticeExercise = {
    ...row(),
    title: "Arpèges",
    instrumentId: null,
    category: null,
    notes: null,
  };
  const practice = (day: string, more: Partial<PracticeLog>): PracticeLog => ({
    ...row(),
    practicedAt: day,
    practiceKind: "structured",
    instrumentId: null,
    exerciseIds: [],
    learningPieceId: null,
    durationMinutes: 30,
    notes: null,
    ...more,
  });
  const composition = (title: string, finishedAt: string, released: boolean): MusicComposition => ({
    ...row(),
    title,
    status: "finished",
    startedAt: null,
    finishedAt,
    lastWorkedAt: null,
    genreStyle: null,
    tempoBpm: null,
    mood: null,
    notes: null,
    externalUrl: null,
    sessionNotes: [],
    linkedTrackIds: null,
    stage: released ? "released" : "mastering",
    releasedOn: released ? finishedAt : null,
    checklist: { done: [], own: [] },
    nextObjective: null,
    focusPinnedAt: null,
    stallRemindedOn: null,
    stallSnoozedUntil: null,
  });
  const night = composition("Nuit claire", march(26), true);
  const session = (day: string, stage: CompositionStage, minutes: number): CompositionSession => ({
    ...row(),
    compositionId: night.id,
    date: day,
    startedAt: null,
    endedAt: null,
    durationMinutes: minutes,
    objective: null,
    objectiveReached: null,
    stage,
    approach: null,
    note: null,
  });
  const set: DjSet = {
    ...row(),
    title: "Set du printemps",
    status: "performed",
    performedAt: march(28),
    venue: null,
    durationMinutes: null,
    genreStyle: null,
    bpmRange: null,
    mood: null,
    notes: null,
    setlist: [],
    externalUrl: null,
  };
  const { achievements, ...goal } = milestones(
    march(29),
    "Semi-marathon de Nantes",
    "Repeindre la cuisine",
  );
  const rows: Rows = {
    souvenirs: [
      souvenir("Carnaval de Nantes", march(8), { favourite: true }),
      souvenir("Pique-nique au bord de l'Erdre", march(21)),
    ],
    items: [
      book,
      reading,
      film("Perfect Days", march(7)),
      film("Le Règne animal", march(20)),
      buildItem({
        type: "movie",
        title: "Severance",
        status: "in_progress",
        mediaKind: "series",
        episodeProgress: {
          S1E1: { watchedAt: march(4) },
          S1E2: { watchedAt: march(5) },
          S1E3: { watchedAt: march(5) },
        },
      }),
      buildItem(
        { type: "music_track", title: "Nightcall", artist: "Kavinsky", status: "listened" },
        { status: noon(march(6)) },
      ),
      recipe("Tarte tatin", [march(1), march(15)]),
      // Free ideas: two noted in March, one of them realised, and one noted before.
      idea("Planter un cerisier", march(5), march(23)),
      idea("Cours de poterie", march(9)),
      idea("Apprendre la linogravure", before, march(27)),
      // Muni's: one on a recorded day, one that holds its day alone.
      idea("Export CSV des lectures", before, march(10), muni.id),
      idea("Mode sombre des couvertures", march(3), march(25), muni.id),
    ],
    readingDays: await Promise.all([
      buildReadingDay({ bookId: book.id, readOn: march(11), page: 480 }),
      buildReadingDay({ bookId: book.id, readOn: march(12), page: 592 }),
      buildReadingDay({ bookId: reading.id, readOn: march(18), page: 212 }),
      buildReadingDay({ bookId: reading.id, readOn: march(19) }),
    ]),
    musicPracticeCompositions: [night, composition("Lumière basse", march(24), false)],
    musicPracticeCompositionSessions: [
      session(march(9), "development", 90),
      session(march(16), "mixing", 60),
    ],
    musicPracticeDjSets: [set],
    musicPracticeExercises: [scales],
    musicPracticeLogs: [
      practice(march(2), { exerciseIds: [scales.id] }),
      practice(march(17), { practiceKind: "improvisation" }),
    ],
    fitnessWorkoutLogs: [workout("Haut du corps", march(2)), workout("Course à pied", march(19))],
    plants: [monstera],
    plantCareEvents: [watering(monstera.id, march(13))],
    vegetableCultures: [tomatoes],
    vegetableMilestones: [sowing],
    codeProjects: [muni],
    codeProgress: await Promise.all([
      buildProgress({ projectId: muni.id, progressOn: march(10), note: "Refonte du login" }),
      buildProgress({ projectId: muni.id, progressOn: march(11) }),
    ]),
    ...goal,
    achievements: [...achievements, ...(await noEarnedAchievements())],
  };
  await seedLocal(page, rows);
}

// ---------------------------------------------------------------------------------------------
// Five years
// ---------------------------------------------------------------------------------------------

/** 015's five-year history (`fiveYears`), ending today: about 1 800 rows. */
export async function seedFiveYears(page: Page): Promise<void> {
  const { items, souvenirs, achievements } = fiveYears(parisDateKey());
  await seedLocal(page, {
    items,
    souvenirs,
    achievements: [...achievements, ...(await noEarnedAchievements())],
  });
}

// ---------------------------------------------------------------------------------------------
// Numbers read from the page
// ---------------------------------------------------------------------------------------------

/** Opens the Fil de vie and waits for what the device holds. */
export async function openLife(page: Page, query = ""): Promise<void> {
  await page.goto(`/souvenirs${query}`);
  await expect(page.getByTestId("timeline-squares")).toBeVisible();
}

/** Scrolls to the start of the history: every month of the thread is on the page. */
export async function showWholeThread(page: Page): Promise<void> {
  await expect(async () => {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(page.getByTestId("timeline-start")).toBeVisible({ timeout: 100 });
  }).toPass({ intervals: [20], timeout: 60_000 });
}

/** The number of each square, by day, days at 0 included. */
export function squareCounts(page: Page): Promise<Record<string, number>> {
  return page
    .getByTestId("timeline-square")
    .evaluateAll((squares) =>
      Object.fromEntries(
        squares.map((square) => [
          square.getAttribute("data-date") ?? "",
          Number(square.getAttribute("data-count")),
        ]),
      ),
    );
}

/** The counted lines of each day of the thread shown so far, days with none of them at 0. */
export function dayLineCounts(page: Page): Promise<Record<string, number>> {
  return page
    .getByTestId("timeline-day")
    .evaluateAll((days) =>
      Object.fromEntries(
        days.map((day) => [
          day.getAttribute("data-date") ?? "",
          day.querySelectorAll('[data-testid="timeline-entry"][data-counted="true"]').length,
        ]),
      ),
    );
}
