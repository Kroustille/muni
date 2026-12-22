import { STALE_ISO, buildItem, buildSouvenir, parisDateKey, todayFixtures } from "./today-helpers";

/**
 * The library SC-010 (016) times Aujourd'hui with, for `seedLocal`: 1 000 items, 300 of them ideas
 * (021 SC-011), 200 souvenirs, 200 compositions and their 2 000 sessions (022 SC-014).
 */
export function todayLibrary() {
  const fixtures = todayFixtures();
  // 021 SC-011: 300 ideas noted over the past year; old enough ones may come back.
  const ideas = Array.from({ length: 300 }, (_, index) => {
    const createdAt = `${parisDateKey(-(index + 1))}T10:00:00.000Z`;
    return buildItem(
      {
        type: "idea",
        title: `Idée ${index}`,
        notes: `Idée ${index}\nune deuxième ligne`,
        status: index % 10 === 0 ? "realized" : "open",
        createdAt,
      },
      { title: createdAt, notes: createdAt, status: createdAt },
    );
  });
  const bulk = Array.from({ length: 1000 - fixtures.items.length - ideas.length }, (_, index) => {
    switch (index % 4) {
      case 0:
        return buildItem(
          { type: "book", title: `Livre ${index}`, status: "read", createdAt: STALE_ISO },
          { status: STALE_ISO },
        );
      case 1:
        return buildItem({
          type: "movie",
          title: `Film ${index}`,
          status: "to_watch",
          mediaKind: "film",
        });
      case 2:
        return buildItem({
          type: "recipe",
          title: `Recette ${index}`,
          cookedDates: ["2025-03-02"],
        });
      default:
        return buildItem({ type: "shopping", title: `Article ${index}` });
    }
  });
  const souvenirs = Array.from({ length: 200 }, (_, index) =>
    buildSouvenir(`Souvenir ${index}`, parisDateKey(-7 * (index + 1))),
  );
  // 022 SC-014: 200 compositions and 2 000 sessions, every one in progress worked on lately
  // (a focus tile, no resting card, so the 014 block still shows).
  const { compositions, compositionSessions } = compositionLibrary();
  return {
    items: [...fixtures.items, ...ideas, ...bulk],
    bookQuotes: [fixtures.quote],
    souvenirs,
    musicPracticeCompositions: compositions,
    musicPracticeCompositionSessions: compositionSessions,
  };
}

/** 022 SC-014: compositions as IndexedDB stores them, each in progress one worked on lately. */
function compositionLibrary() {
  const uuid = (prefix: number, n: number) =>
    `${String(prefix).padStart(8, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const stages = ["idea", "development", "sound_design", "arrangement", "mixing", "mastering"];
  const statuses = ["in_progress", "in_progress", "in_progress", "paused", "finished", "archived"];
  const old = `${Date.now() - 200 * 86_400_000}-0-perf-seed`;
  const compositions = Array.from({ length: 200 }, (_, index) => ({
    id: uuid(22, index),
    title: `Morceau ${index}`,
    status: statuses[index % statuses.length],
    startedAt: null,
    finishedAt: statuses[index % statuses.length] === "finished" ? parisDateKey(-300) : null,
    lastWorkedAt: parisDateKey(-(index % 15)),
    genreStyle: null,
    tempoBpm: null,
    mood: null,
    notes: null,
    externalUrl: null,
    sessionNotes: [],
    linkedTrackIds: null,
    deletedAt: null,
    stage: stages[index % stages.length],
    releasedOn: null,
    checklist: { done: [], own: [] },
    nextObjective: index % 3 === 0 ? "caler la basse" : null,
    focusPinnedAt: null,
    stallRemindedOn: null,
    stallSnoozedUntil: null,
    fieldsUpdatedAt: { title: old, status: old, stage: old },
  }));
  const compositionSessions = Array.from({ length: 2000 }, (_, index) => ({
    id: uuid(23, index),
    compositionId: uuid(22, index % 200),
    date: parisDateKey(-((index % 200) % 15) - 15 * Math.floor(index / 200)),
    startedAt: null,
    endedAt: null,
    durationMinutes: 30 + (index % 90),
    objective: null,
    objectiveReached: null,
    stage: stages[index % stages.length],
    approach: null,
    note: null,
    deletedAt: null,
    fieldsUpdatedAt: {},
  }));
  return { compositions, compositionSessions };
}
