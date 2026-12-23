import type { BookQuote } from "@/domain/book-quote";
import type { Cookbook } from "@/domain/cookbook";
import type { Goal } from "@/domain/goal";
import { ideaFullText } from "@/domain/ideas/idea-text";
import type { Item } from "@/domain/item";
import type { MovieQuote } from "@/domain/movie-quote";
import type { MusicComposition } from "@/domain/music-composition";
import type { Person } from "@/domain/person";
import type { Place } from "@/domain/place";
import { projectDayOf } from "@/domain/project-day";
import { numberWithUnit } from "@/domain/shopping/item-quantity";

import type { BookQuoteUseCases } from "../books/book-quotes";
import type { CodeProgressUseCases } from "../code-projects/progress-use-cases";
import type { CodeProjectUseCases } from "../code-projects/project-use-cases";
import type { CookbookUseCases } from "../cookbooks/cookbook-use-cases";
import type { FitnessWorkoutUseCases } from "../fitness/workout";
import { workoutTexts, type WorkoutTextsPatch } from "../fitness/workout-texts";
import type { IdeaUseCases } from "../ideas/idea-use-cases";
import type { ReadingSettingsUseCases } from "../books/reading-settings";
import type { ItemUseCases } from "../items";
import type { AchievementUseCases } from "../memories-growth/achievement-use-cases";
import type { GoalUseCases } from "../memories-growth/goal-use-cases";
import type { SouvenirUseCases } from "../memories-growth/souvenir-use-cases";
import type { DjSetUseCases } from "../music-practice/dj-set";
import type { LearningPieceUseCases } from "../music-practice/learning-piece";
import type {
  CompositionSessionUseCases,
  EditedSession,
} from "../music-practice/composition-session";
import type { MovieQuoteUseCases } from "../movies/movie-quotes";
import type { MusicCompositionUseCases } from "../music-practice/composition";
import type { FitnessSessionTemplateUseCases } from "../fitness/session-template";
import type { PracticeExerciseUseCases } from "../music-practice/exercise";
import type { NamedEntityUseCases } from "../people-places/people-places-use-cases";
import type { CultureUseCases } from "../plants-garden/culture-use-cases";
import type { PlantUseCases } from "../plants-garden/plant-use-cases";
import type { AnnualGoalEdit } from "../shared/annual-goal";
import { derivedFinishDayPatch } from "../shared/finish-day";
import { compositionUndoValues } from "./composition-edits";
import { wholeGoalGroups } from "./goal-edits";
import { rowAsRead } from "./row-as-read";
import { wholeSessionGroups } from "./session-edits";
import { storedText } from "./text-rules";
import {
  EditTargetGoneError,
  type AppliedEdit,
  type CookbookChange,
  type FieldEdit,
  type FieldRef,
  type IdeaText,
  type OwnerKind,
  type OwnerRef,
  type RecipeSourceChange,
  type UndoPlan,
  type UndoStep,
} from "./types";

export { mergeUndo } from "./undo-plan";

export type DirectEdits = {
  /** Null when nothing changed: nothing was written. */
  apply(edit: FieldEdit): Promise<AppliedEdit | null>;
  remove(owner: OwnerRef): Promise<UndoPlan>;
  undo(plan: UndoPlan): Promise<void>;
  textOf(ref: FieldRef): Promise<{ state: "live" | "deleted"; text: string } | null>;
};

type QuoteEdits<
  Q,
  U extends { editQuote: unknown; deleteQuote: unknown; restoreQuote: unknown },
> = Pick<U, "editQuote" | "deleteQuote" | "restoreQuote"> & {
  /** Deleted ones included. */
  getQuote(id: string): Promise<Q | undefined>;
};

type EntityEdits<T extends Person | Place> = Pick<
  NamedEntityUseCases<T>,
  "get" | "edit" | "remove" | "restore" | "unmerge"
>;

export type DirectEditsDeps = {
  /** As the screens write them: each write schedules a sync, and « Lu » celebrates. */
  items: Pick<ItemUseCases, "getItem" | "editItem" | "updateRecipe" | "deleteItem" | "restoreItem">;
  ideas: Pick<IdeaUseCases, "editIdeaText">;
  souvenirs: Pick<
    SouvenirUseCases,
    "getSouvenir" | "editSouvenir" | "deleteSouvenir" | "restoreSouvenir"
  >;
  achievements: Pick<
    AchievementUseCases,
    "getAchievement" | "editManualAchievement" | "deleteAchievement" | "restoreAchievement"
  >;
  bookQuotes: QuoteEdits<BookQuote, BookQuoteUseCases>;
  movieQuotes: QuoteEdits<MovieQuote, MovieQuoteUseCases>;
  projects: Pick<CodeProjectUseCases, "getProject" | "editProject"> & {
    /** With its ideas, both ways (024 FR-020). */
    deleteProject(id: string): Promise<unknown>;
    restoreProject(id: string): Promise<unknown>;
  };
  projectDays: Pick<
    CodeProgressUseCases,
    "getDay" | "editDay" | "removeProgress" | "recordProgress"
  >;
  cookbooks: Pick<CookbookUseCases, "getCookbook" | "upsertCookbook">;
  people: EntityEdits<Person>;
  places: EntityEdits<Place>;
  goals: Pick<GoalUseCases, "editGoal" | "deleteGoal" | "restoreGoal"> & {
    /** The stored row alone, deleted ones included. */
    getGoal(id: string): Promise<Goal | undefined>;
  };
  djSets: Pick<DjSetUseCases, "getDjSet" | "editDjSet" | "deleteDjSet" | "restoreDjSet">;
  learningPieces: Pick<
    LearningPieceUseCases,
    "getLearningPiece" | "editPiece" | "deleteLearningPiece" | "restoreLearningPiece"
  >;
  /** As the screens write them: « Terminée » and « Sorti » celebrate. */
  compositions: Pick<
    MusicCompositionUseCases,
    "getComposition" | "editComposition" | "deleteComposition" | "restoreComposition"
  >;
  sessions: Pick<
    CompositionSessionUseCases,
    "readSession" | "editSession" | "deleteSession" | "restoreSession"
  >;
  practiceExercises: Pick<
    PracticeExerciseUseCases,
    "getExercise" | "editExercise" | "deleteExercise" | "restoreExercise"
  >;
  plants: Pick<PlantUseCases, "getPlant" | "editPlant" | "softDeletePlant" | "restorePlant">;
  cultures: Pick<
    CultureUseCases,
    "getCulture" | "editCulture" | "softDeleteCulture" | "restoreCulture"
  >;
  readingGoals: Pick<ReadingSettingsUseCases, "getAnnualGoal" | "editAnnualGoal">;
  sessionTemplates: Pick<
    FitnessSessionTemplateUseCases,
    "getTemplate" | "editTemplate" | "deleteTemplate" | "restoreTemplate"
  >;
  workouts: Pick<
    FitnessWorkoutUseCases,
    "getWorkout" | "editWorkout" | "deleteWorkout" | "restoreWorkout"
  >;
  removeIfUnused(entity: "person" | "place", id: string): Promise<void>;
  /** Runs « Annuler »: it restores, it never celebrates (D8). */
  withoutCelebrations<T>(task: () => Promise<T>): Promise<T>;
};

type Row = { deletedAt: string | null };
type Values = Readonly<Record<string, unknown>>;
type Written = { before: Row; after: Row };
type OwnerEdits = {
  /** Deleted ones included. */
  get(id: string): Promise<Row | undefined>;
  edit(id: string, change: (current: Row) => Values, undoing: boolean): Promise<Written>;
  remove(id: string): Promise<unknown>;
  restore(id: string): Promise<unknown>;
};

/** The exact values a write replaced, side effects of the rules included. */
function replacedValues(before: Row, after: Row): Values {
  const old = before as Values;
  return Object.fromEntries(
    Object.entries(after)
      .filter(
        ([field, value]) =>
          field !== "fieldsUpdatedAt" && JSON.stringify(value) !== JSON.stringify(old[field]),
      )
      // A row stored before a field existed lacks it: it reads as null, or false.
      .map(([field, value]) => [
        field,
        old[field] === undefined ? (typeof value === "boolean" ? false : null) : old[field],
      ]),
  );
}

/** An idea as its page edits it: one text. */
const ideaRow = (item: Item): Row & IdeaText => ({
  deletedAt: item.deletedAt,
  text: ideaFullText(item),
});

function entityEdits<T extends Person | Place>(entities: EntityEdits<T>): OwnerEdits {
  return {
    get: (id) => entities.get(id, { includeDeleted: true }),
    edit: (id, change) => entities.edit(id, change as (current: Person | Place) => Values),
    remove: (id) => entities.remove(id),
    // Merged on another device while its words were typed: it comes back by itself, or it would
    // only lead to the other one.
    async restore(id) {
      const row = await entities.get(id, { includeDeleted: true });
      const merged = (row?.mergedIntoId ?? null) !== null;
      return merged ? entities.unmerge(id) : entities.restore(id);
    },
  };
}

/** A day of a project, named by its id: it may have no row yet. */
function projectDayEdits({
  projects,
  projectDays,
}: Pick<DirectEditsDeps, "projects" | "projectDays">): OwnerEdits {
  const named = (id: string) => {
    const day = projectDayOf(id);
    if (day === null) throw new EditTargetGoneError();
    return day;
  };
  return {
    async get(id) {
      const known = projectDayOf(id);
      return known === null ? undefined : projectDays.getDay(known.projectId, known.day);
    },
    async edit(id, change, undoing) {
      const { projectId, day } = named(id);
      return projectDays.editDay(projectId, day, change, { undoing });
    },
    async remove(id) {
      const { projectId, day } = named(id);
      return projectDays.removeProgress(projectId, day);
    },
    // Its project may have gone with it.
    async restore(id) {
      const { projectId, day } = named(id);
      const project = await projects.getProject(projectId, { includeDeleted: true });
      if (project !== undefined && project.deletedAt !== null)
        await projects.restoreProject(projectId);
      if ((await projectDays.getDay(projectId, day))?.recorded !== true)
        await projectDays.recordProgress(projectId, day);
    },
  };
}

/** An ouvrage has no « Supprimer » (010), nor has a year's goal. */
const neverDeleted = () => Promise.reject(new Error("this is never deleted"));

/** The goal of a year, named by that year: without one, its number is null. */
function readingGoalEdits(goals: DirectEditsDeps["readingGoals"]): OwnerEdits {
  const yearOf = (id: string): number | null => (/^\d{4}$/u.test(id) ? Number(id) : null);
  const row = ({ targetCount }: AnnualGoalEdit) => ({ deletedAt: null, targetCount });
  return {
    async get(id) {
      const year = yearOf(id);
      if (year === null) return undefined;
      return row({ targetCount: (await goals.getAnnualGoal(year))?.targetCount ?? null });
    },
    async edit(id, change, undoing) {
      const year = yearOf(id);
      if (year === null) throw new EditTargetGoneError();
      const wanted = (current: AnnualGoalEdit) => change(row(current));
      const written = await goals.editAnnualGoal(year, wanted, { restoring: undoing });
      return { before: row(written.before), after: row(written.after) };
    },
    remove: neverDeleted,
    restore: neverDeleted,
  };
}

/** One door for every change made in a page (028): it returns what « Annuler » puts back. */
export function createDirectEdits(deps: DirectEditsDeps): DirectEdits {
  const {
    items,
    ideas,
    souvenirs,
    bookQuotes,
    movieQuotes,
    projects,
    cookbooks,
    people,
    places,
    goals,
    achievements,
    djSets,
    learningPieces,
    compositions,
    sessions,
    practiceExercises,
    plants,
    cultures,
    sessionTemplates,
    workouts,
  } = deps;
  const owners: Record<OwnerKind, OwnerEdits> = {
    souvenir: {
      get: (id) => souvenirs.getSouvenir(id, { includeDeleted: true }),
      edit: (id, change) => souvenirs.editSouvenir(id, change),
      remove: (id) => souvenirs.deleteSouvenir(id),
      restore: (id) => souvenirs.restoreSouvenir(id),
    },
    item: {
      get: (id) => items.getItem(id),
      // 026: a page put back is not a page read.
      edit: (id, change, undoing) =>
        undoing
          ? items.editItem(id, change, { reading: { kind: "undo" } })
          : items.editItem(id, change),
      remove: (id) => items.deleteItem(id),
      restore: (id) => items.restoreItem(id),
    },
    idea: {
      async get(id) {
        const item = await items.getItem(id);
        return item && ideaRow(item);
      },
      async edit(id, change) {
        const { before, after } = await ideas.editIdeaText(id, (current) => {
          const row = ideaRow(current);
          return ({ ...row, ...change(row) } as IdeaText).text;
        });
        return { before: ideaRow(before), after: ideaRow(after) };
      },
      remove: (id) => items.deleteItem(id),
      restore: (id) => items.restoreItem(id),
    },
    book_quote: {
      get: (id) => bookQuotes.getQuote(id),
      edit: (id, change) => bookQuotes.editQuote(id, change),
      remove: (id) => bookQuotes.deleteQuote(id),
      restore: (id) => bookQuotes.restoreQuote(id),
    },
    movie_quote: {
      get: (id) => movieQuotes.getQuote(id),
      edit: (id, change) => movieQuotes.editQuote(id, change),
      remove: (id) => movieQuotes.deleteQuote(id),
      restore: (id) => movieQuotes.restoreQuote(id),
    },
    person: entityEdits(people),
    place: entityEdits(places),
    code_project: {
      get: (id) => projects.getProject(id, { includeDeleted: true }),
      edit: (id, change) => projects.editProject(id, change),
      remove: (id) => projects.deleteProject(id),
      restore: (id) => projects.restoreProject(id),
    },
    code_progress: projectDayEdits(deps),
    recipe_source: {
      get: (id) => items.getItem(id),
      async edit(id, change) {
        const before = await items.getItem(id);
        if (before === undefined) throw new EditTargetGoneError();
        const { cookbookId, sourcePage } = before;
        const source = { cookbookId, sourcePage, ...(change(before) as RecipeSourceChange) };
        return { before, after: await items.updateRecipe(id, {}, source) };
      },
      remove: (id) => items.deleteItem(id),
      restore: (id) => items.restoreItem(id),
    },
    cookbook: {
      get: (id) => cookbooks.getCookbook(id),
      async edit(id, change) {
        const before = await cookbooks.getCookbook(id);
        if (before === undefined) throw new EditTargetGoneError();
        const wanted = Object.entries(change(before) as CookbookChange).filter(
          ([field, value]) => value !== before[field as keyof Cookbook],
        );
        if (wanted.length === 0) return { before, after: before };
        const changed = Object.fromEntries(wanted) as CookbookChange;
        return {
          before,
          after: await cookbooks.upsertCookbook({ id, title: before.title, ...changed }),
        };
      },
      remove: neverDeleted,
      restore: neverDeleted,
    },
    goal: {
      get: (id) => goals.getGoal(id),
      edit: (id, change, undoing) => goals.editGoal(id, change, { restoring: undoing }),
      remove: (id) => goals.deleteGoal(id),
      restore: (id) => goals.restoreGoal(id),
    },
    achievement: {
      get: (id) => achievements.getAchievement(id, { includeDeleted: true }),
      edit: (id, change) => achievements.editManualAchievement(id, change),
      remove: (id) => achievements.deleteAchievement(id),
      restore: (id) => achievements.restoreAchievement(id),
    },
    dj_set: {
      get: (id) => djSets.getDjSet(id),
      edit: (id, change) => djSets.editDjSet(id, change),
      remove: (id) => djSets.deleteDjSet(id),
      restore: (id) => djSets.restoreDjSet(id),
    },
    learning_piece: {
      get: (id) => learningPieces.getLearningPiece(id),
      edit: (id, change) => learningPieces.editPiece(id, change),
      remove: (id) => learningPieces.deleteLearningPiece(id),
      restore: (id) => learningPieces.restoreLearningPiece(id),
    },
    composition: {
      get: (id) => compositions.getComposition(id),
      edit: (id, change, undoing) =>
        compositions.editComposition(id, change, { restoring: undoing }),
      remove: (id) => compositions.deleteComposition(id),
      restore: (id) => compositions.restoreComposition(id),
    },
    composition_session: {
      get: (id) => sessions.readSession(id),
      edit: (id, change, undoing) => sessions.editSession(id, change, { restoring: undoing }),
      remove: (id) => sessions.deleteSession(id),
      restore: (id) => sessions.restoreSession(id),
    },
    practice_exercise: {
      get: (id) => practiceExercises.getExercise(id),
      edit: (id, change) => practiceExercises.editExercise(id, change),
      remove: (id) => practiceExercises.deleteExercise(id),
      restore: (id) => practiceExercises.restoreExercise(id),
    },
    plant: {
      get: (id) => plants.getPlant(id),
      edit: (id, change) => plants.editPlant(id, change),
      remove: (id) => plants.softDeletePlant(id),
      restore: (id) => plants.restorePlant(id),
    },
    culture: {
      get: (id) => cultures.getCulture(id),
      edit: (id, change) => cultures.editCulture(id, change),
      remove: (id) => cultures.softDeleteCulture(id),
      restore: (id) => cultures.restoreCulture(id),
    },
    reading_goal: readingGoalEdits(deps.readingGoals),
    session_template: {
      get: (id) => sessionTemplates.getTemplate(id),
      edit: (id, change) => sessionTemplates.editTemplate(id, change),
      remove: (id) => sessionTemplates.deleteTemplate(id),
      restore: (id) => sessionTemplates.restoreTemplate(id),
    },
    workout: {
      async get(id) {
        const workout = await workouts.getWorkout(id);
        return workout && workoutTexts(workout);
      },
      edit: (id, change) =>
        workouts.editWorkout(id, (current) => change(current) as WorkoutTextsPatch),
      remove: (id) => workouts.deleteWorkout(id),
      restore: (id) => workouts.restoreWorkout(id),
    },
  };

  async function isGone(owner: OwnerRef): Promise<boolean> {
    const row = await owners[owner.kind].get(owner.id);
    return row === undefined || row.deletedAt !== null;
  }

  async function write(
    owner: OwnerRef,
    change: (current: Row) => Values,
    undoing: boolean,
  ): Promise<Written> {
    try {
      return await owners[owner.kind].edit(
        owner.id,
        (current) => {
          if (current.deletedAt !== null) throw new EditTargetGoneError();
          return change(current);
        },
        undoing,
      );
    } catch (error) {
      if (error instanceof EditTargetGoneError) throw error;
      // Each use case refuses a deleted thing in its own words.
      if (await isGone(owner).catch(() => false)) throw new EditTargetGoneError();
      throw error;
    }
  }

  async function runStep(step: UndoStep): Promise<void> {
    if (step.kind === "restore") {
      await owners[step.owner.kind].restore(step.owner.id);
    } else if (step.kind === "fields") {
      await write(step.owner, () => step.values, true);
    } else {
      await deps.removeIfUnused(step.entity, step.id);
    }
  }

  return {
    async apply({ owner, change }) {
      // The union pairs each kind of owner with its own `change`; the use case checks the patch.
      const { before, after } = await write(owner, change as (current: Row) => Values, false);
      if (after === before) return null;
      const shown = rowAsRead(owner.kind, before);
      const values = replacedValues(shown, rowAsRead(owner.kind, after));
      if (Object.keys(values).length === 0) return null;
      const derived =
        owner.kind === "item"
          ? {
              ...derivedFinishDayPatch(before as Item, (after as Item).status),
              ...numberWithUnit(shown as Item, values),
            }
          : owner.kind === "goal"
            ? wholeGoalGroups(before as Goal, values)
            : owner.kind === "composition"
              ? compositionUndoValues(before as MusicComposition, values)
              : owner.kind === "composition_session"
                ? wholeSessionGroups(before as EditedSession, values)
                : {};
      return {
        before: values,
        undo: [{ kind: "fields", owner, values: { ...values, ...derived } }],
      };
    },

    async remove(owner) {
      if (await isGone(owner)) throw new EditTargetGoneError();
      await owners[owner.kind].remove(owner.id);
      return [{ kind: "restore", owner }];
    },

    undo: (plan) =>
      deps.withoutCelebrations(async () => {
        for (const step of plan) await runStep(step);
      }),

    async textOf({ owner, field }) {
      const row = await owners[owner.kind].get(owner.id);
      if (row === undefined) return null;
      return {
        state: row.deletedAt === null ? "live" : "deleted",
        text: storedText((rowAsRead(owner.kind, row) as Values)[field]),
      };
    },
  };
}
