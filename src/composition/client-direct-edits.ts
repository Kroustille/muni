import type { MuniDb } from "../adapters/indexeddb/db";
import { createIndexedDbBookQuoteRepository } from "../adapters/indexeddb/book-quote-repository";
import { createIndexedDbMovieQuoteRepository } from "../adapters/indexeddb/movie-quote-repository";
import type { BookQuoteUseCases } from "../application/books/book-quotes";
import {
  createDirectEdits,
  type DirectEdits,
  type DirectEditsDeps,
} from "../application/direct-edit/direct-edits";
import { createRemoveIfUnused } from "../application/direct-edit/remove-if-unused";
import type { CookbookUseCases } from "../application/cookbooks/cookbook-use-cases";
import type { MovieQuoteUseCases } from "../application/movies/movie-quotes";
import type { PeoplePlacesUseCases } from "../application/people-places/people-places-use-cases";
import type { ItemRepository } from "../application/ports/item-repository";
import type { MemoriesGrowthLocalStores } from "../application/ports/memories-growth-repositories";

/**
 * 028: the one door of the edits made in a page, over the use cases handed to the screens, so each
 * write schedules a sync and celebrates as theirs do.
 */
export function wireClientDirectEdits(deps: {
  db: MuniDb;
  repository: ItemRepository;
  items: DirectEditsDeps["items"];
  ideas: DirectEditsDeps["ideas"];
  souvenirs: DirectEditsDeps["souvenirs"];
  achievements: DirectEditsDeps["achievements"];
  projects: DirectEditsDeps["projects"];
  projectDays: DirectEditsDeps["projectDays"];
  compositions: DirectEditsDeps["compositions"];
  sessions: DirectEditsDeps["sessions"];
  bookQuotes: BookQuoteUseCases;
  movieQuotes: MovieQuoteUseCases;
  cookbooks: CookbookUseCases;
  practiceExercises: DirectEditsDeps["practiceExercises"];
  plants: DirectEditsDeps["plants"];
  cultures: DirectEditsDeps["cultures"];
  readingGoals: DirectEditsDeps["readingGoals"];
  sessionTemplates: DirectEditsDeps["sessionTemplates"];
  goals: Omit<DirectEditsDeps["goals"], "getGoal">;
  djSets: DirectEditsDeps["djSets"];
  learningPieces: DirectEditsDeps["learningPieces"];
  workouts: DirectEditsDeps["workouts"];
  peoplePlaces: PeoplePlacesUseCases;
  stores: Pick<MemoriesGrowthLocalStores, "souvenirs" | "achievements" | "goals">;
  /** Runs « Annuler »: it celebrates nothing, and takes back a goal it had reached. */
  withoutCelebrations: DirectEditsDeps["withoutCelebrations"];
  /** A change was made in a page. */
  onApplied(): void;
}): DirectEdits {
  // Read only: a deleted citation is found by its id, which its use cases don't offer.
  const bookQuotes = createIndexedDbBookQuoteRepository(deps.db);
  const movieQuotes = createIndexedDbMovieQuoteRepository(deps.db);
  const edits = createDirectEdits({
    items: deps.items,
    ideas: deps.ideas,
    souvenirs: deps.souvenirs,
    achievements: deps.achievements,
    projects: deps.projects,
    projectDays: deps.projectDays,
    compositions: deps.compositions,
    sessions: deps.sessions,
    cookbooks: deps.cookbooks,
    people: deps.peoplePlaces.people,
    places: deps.peoplePlaces.places,
    goals: { ...deps.goals, getGoal: (id) => deps.stores.goals.get(id) },
    djSets: deps.djSets,
    learningPieces: deps.learningPieces,
    bookQuotes: { ...deps.bookQuotes, getQuote: (id) => bookQuotes.get(id) },
    movieQuotes: { ...deps.movieQuotes, getQuote: (id) => movieQuotes.get(id) },
    practiceExercises: deps.practiceExercises,
    plants: deps.plants,
    cultures: deps.cultures,
    readingGoals: deps.readingGoals,
    sessionTemplates: deps.sessionTemplates,
    workouts: deps.workouts,
    removeIfUnused: createRemoveIfUnused({
      people: deps.peoplePlaces.people,
      places: deps.peoplePlaces.places,
      souvenirs: deps.stores.souvenirs,
      items: { list: () => deps.repository.query() },
      achievements: deps.stores.achievements,
    }),
    withoutCelebrations: deps.withoutCelebrations,
  });
  return {
    ...edits,
    async apply(edit) {
      const applied = await edits.apply(edit);
      if (applied !== null) deps.onApplied();
      return applied;
    },
  };
}
