import { createBookQuoteUseCases } from "@/application/books/book-quotes";
import { createReadingSettings } from "@/application/books/reading-settings";
import { createCookbookUseCases } from "@/application/cookbooks/cookbook-use-cases";
import { createDirectEdits } from "@/application/direct-edit/direct-edits";
import { createRemoveIfUnused } from "@/application/direct-edit/remove-if-unused";
import { createCodeProgressUseCases } from "@/application/code-projects/progress-use-cases";
import { createCodeProjectUseCases } from "@/application/code-projects/project-use-cases";
import { createFitnessWorkoutUseCases } from "@/application/fitness/workout";
import { createIdeaUseCases } from "@/application/ideas/idea-use-cases";
import { createItemUseCases } from "@/application/items";
import { createAchievementUseCases } from "@/application/memories-growth/achievement-use-cases";
import { createGoalUseCases } from "@/application/memories-growth/goal-use-cases";
import { createSouvenirUseCases } from "@/application/memories-growth/souvenir-use-cases";
import { createDjSetUseCases } from "@/application/music-practice/dj-set";
import { createLearningPieceUseCases } from "@/application/music-practice/learning-piece";
import { createMusicCompositionUseCases } from "@/application/music-practice/composition";
import { createCompositionSessionUseCases } from "@/application/music-practice/composition-session";
import { createMovieQuoteUseCases } from "@/application/movies/movie-quotes";
import { createPracticeExerciseUseCases } from "@/application/music-practice/exercise";
import { createFitnessSessionTemplateUseCases } from "@/application/fitness/session-template";
import { createPeoplePlacesUseCases } from "@/application/people-places/people-places-use-cases";
import { createCultureUseCases } from "@/application/plants-garden/culture-use-cases";
import { createPlantUseCases } from "@/application/plants-garden/plant-use-cases";
import type { Achievement } from "@/domain/achievement";
import type { DjSet } from "@/domain/dj-set";
import type { FitnessSessionTemplate } from "@/domain/fitness/session-template";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import type { Goal, GoalCheckin } from "@/domain/goal";
import type { LearningPiece } from "@/domain/learning-piece";
import type { MusicComposition } from "@/domain/music-composition";
import type { CompositionSession } from "@/domain/music-practice/composition-session";
import type { Person } from "@/domain/person";
import type { Place } from "@/domain/place";
import type { Plant } from "@/domain/plant";
import type { PracticeExercise } from "@/domain/practice-exercise";
import type { Souvenir } from "@/domain/souvenir";
import type { VegetableCulture } from "@/domain/vegetable-culture";
import type { VegetableMilestone } from "@/domain/vegetable-milestone";

import { InMemoryBookQuoteRepository } from "../../helpers/in-memory-book-quote-repository";
import { InMemoryItemRepository } from "../../helpers/in-memory-item-repository";
import { InMemoryMovieQuoteRepository } from "../../helpers/in-memory-movie-quote-repository";
import { createMemoryCookbookRepository } from "../../helpers/memory-cookbook-repository";
import { memoryAnnualGoals } from "../../helpers/memory-annual-goals";
import { memorySyncedStore } from "../../helpers/memory-synced-store";
import { memoryCodeProjectStores } from "../code-projects/fixtures";
import { memoryReadingDayStore } from "../reading-days/fixtures";

export const NOW = Date.parse("2026-12-22T10:00:00.000Z");
export const TODAY = "2026-12-22";

/** Direct edits over the real use cases and in-memory stores. */
export function editWorld() {
  let ids = 0;
  let clock = NOW;
  const idGenerator = {
    newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, "0")}`,
  };
  const now = () => (clock += 1_000);
  const readingDays = memoryReadingDayStore();
  const repository = new InMemoryItemRepository(readingDays);
  const { meta } = repository;
  const bookQuoteRepository = new InMemoryBookQuoteRepository();
  const movieQuoteRepository = new InMemoryMovieQuoteRepository();
  const souvenirStore = memorySyncedStore<Souvenir>();
  const achievements = memorySyncedStore<Achievement>();

  const cookbookRepository = createMemoryCookbookRepository();
  const cookbooks = createCookbookUseCases({
    repository: cookbookRepository,
    meta,
    idGenerator,
    now,
  });
  const items = createItemUseCases({
    repository,
    idGenerator,
    now,
    cookbooks,
    recordsReadingDays: true,
  });
  const ideas = createIdeaUseCases({ items });
  const souvenirs = createSouvenirUseCases({ souvenirs: souvenirStore, meta, idGenerator, now });
  const achievementUseCases = createAchievementUseCases({
    achievements,
    meta,
    idGenerator,
    now,
  });
  const quoteDeps = { items: repository, idGenerator, now };
  const bookQuotes = createBookQuoteUseCases({ ...quoteDeps, quotes: bookQuoteRepository });
  const movieQuotes = createMovieQuoteUseCases({ ...quoteDeps, quotes: movieQuoteRepository });
  const { people, places } = createPeoplePlacesUseCases({
    stores: { persons: memorySyncedStore<Person>(), places: memorySyncedStore<Place>() },
    meta,
    idGenerator,
    now,
  });
  const projectStores = memoryCodeProjectStores();
  const projectDeps = { stores: projectStores, meta, idGenerator, now, today: () => TODAY };
  const projects = createCodeProjectUseCases(projectDeps);
  const projectDays = createCodeProgressUseCases({
    ...projectDeps,
    ideas: { list: () => repository.query({ type: "idea" }) },
  });
  const goalStore = memorySyncedStore<Goal>();
  const goals = createGoalUseCases({
    goals: goalStore,
    checkins: memorySyncedStore<GoalCheckin>(),
    souvenirs: souvenirStore,
    domainEvents: { list: async () => [] },
    meta,
    idGenerator,
    now,
  });
  const djSetStore = memorySyncedStore<DjSet>();
  const djSets = createDjSetUseCases({ djSets: djSetStore, meta, idGenerator, now });
  const pieceStore = memorySyncedStore<LearningPiece>();
  const learningPieces = createLearningPieceUseCases({
    learningPieces: pieceStore,
    meta,
    idGenerator,
    now,
  });
  const compositionStore = memorySyncedStore<MusicComposition>();
  const sessionStore = memorySyncedStore<CompositionSession>();
  const compositions = createMusicCompositionUseCases({
    compositions: compositionStore,
    meta,
    idGenerator,
    now,
  });
  const sessions = createCompositionSessionUseCases({
    sessions: sessionStore,
    compositions,
    meta,
    idGenerator,
    now,
  });
  const practiceExercises = createPracticeExerciseUseCases({
    exercises: memorySyncedStore<PracticeExercise>(),
    meta,
    idGenerator,
    now,
  });
  const plants = createPlantUseCases({
    plants: memorySyncedStore<Plant>(),
    meta,
    idGenerator,
    now,
  });
  const sessionTemplates = createFitnessSessionTemplateUseCases({
    templates: memorySyncedStore<FitnessSessionTemplate>(),
    meta,
    idGenerator,
    now,
  });
  const cultures = createCultureUseCases({
    cultures: memorySyncedStore<VegetableCulture>(),
    milestones: {
      ...memorySyncedStore<VegetableMilestone>(),
      listByCulture: async () => [],
      listInRange: async () => [],
    },
    meta,
    idGenerator,
    now,
  });
  const readingGoals = createReadingSettings({
    repository: memoryAnnualGoals(),
    now,
  });
  const workoutStore = memorySyncedStore<FitnessWorkoutLog>();
  const noStore = { get: async () => undefined, list: async () => [] } as never;
  const workouts = createFitnessWorkoutUseCases({
    workouts: { ...workoutStore, getInProgress: async () => undefined },
    templates: noStore,
    scheduled: noStore,
    skips: noStore,
    settings: noStore,
    catalog: noStore,
    meta,
    idGenerator,
    now,
    titles: { freeWorkout: "Séance libre", untitled: "Séance" },
  });
  /** Whether « without celebrations » is running, seen at each item write. */
  const quiet = { now: false, atItemWrites: [] as boolean[] };
  const edits = createDirectEdits({
    items: {
      ...items,
      editItem: (id, change, options) => {
        quiet.atItemWrites.push(quiet.now);
        return items.editItem(id, change, options);
      },
    },
    ideas,
    souvenirs,
    achievements: achievementUseCases,
    projects,
    projectDays,
    compositions,
    cookbooks,
    people,
    places,
    goals: { ...goals, getGoal: (id) => goalStore.get(id) },
    djSets,
    learningPieces,
    sessions,
    bookQuotes: { ...bookQuotes, getQuote: (id) => bookQuoteRepository.get(id) },
    movieQuotes: { ...movieQuotes, getQuote: (id) => movieQuoteRepository.get(id) },
    practiceExercises,
    plants,
    cultures,
    readingGoals,
    sessionTemplates,
    workouts,
    removeIfUnused: createRemoveIfUnused({
      people,
      places,
      souvenirs: souvenirStore,
      items: { list: () => repository.query() },
      achievements,
    }),
    async withoutCelebrations(task) {
      quiet.now = true;
      try {
        return await task();
      } finally {
        quiet.now = false;
      }
    },
  });
  return {
    edits,
    items,
    ideas,
    souvenirs,
    bookQuotes,
    movieQuotes,
    projects,
    projectDays,
    projectStores,
    compositions,
    compositionStore,
    cookbooks,
    cookbookRepository,
    people,
    places,
    readingDays,
    repository,
    souvenirStore,
    goals,
    goalStore,
    practiceExercises,
    plants,
    cultures,
    readingGoals,
    sessionTemplates,
    bookQuoteRepository,
    achievements,
    achievementUseCases,
    djSets,
    djSetStore,
    learningPieces,
    pieceStore,
    sessions,
    sessionStore,
    workouts,
    workoutStore,
    quiet,
  };
}
