import type { BookQuotePatch } from "@/application/books/book-quotes";
import type { ManualAchievementPatch } from "@/application/memories-growth/achievement-use-cases";
import type { CodeProjectPatch } from "@/application/code-projects/project-use-cases";
import type { GoalPatch } from "@/application/memories-growth/goal-use-cases";
import type { SouvenirPatch } from "@/application/memories-growth/souvenir-use-cases";
import type { DjSetPatch } from "@/application/music-practice/dj-set";
import type { LearningPiecePatch } from "@/application/music-practice/learning-piece";
import type { MovieQuotePatch } from "@/application/movies/movie-quotes";
import type { CompositionPatch } from "@/application/music-practice/composition";
import type { EditedSession, SessionPatch } from "@/application/music-practice/composition-session";
import type { SessionTemplatePatch } from "@/application/fitness/session-template";
import type { PracticeExercisePatch } from "@/application/music-practice/exercise";
import type { WorkoutTexts, WorkoutTextsPatch } from "@/application/fitness/workout-texts";
import type { NamedEntityPatch } from "@/application/people-places/people-places-use-cases";
import type { CulturePatch } from "@/application/plants-garden/culture-use-cases";
import type { PlantPatch } from "@/application/plants-garden/plant-use-cases";
import type { AnnualGoalEdit } from "@/application/shared/annual-goal";
import type { Achievement } from "@/domain/achievement";
import type { BookQuote } from "@/domain/book-quote";
import type { CodeProject } from "@/domain/code-project";
import type { Cookbook } from "@/domain/cookbook";
import type { DjSet } from "@/domain/dj-set";
import type { FitnessSessionTemplate } from "@/domain/fitness/session-template";
import type { Goal } from "@/domain/goal";
import type { Item, ItemPatch } from "@/domain/item";
import type { LearningPiece } from "@/domain/learning-piece";
import type { MovieQuote } from "@/domain/movie-quote";
import type { MusicComposition } from "@/domain/music-composition";
import type { NamedEntity, NamedEntityKind } from "@/domain/named-entity";
import type { Plant } from "@/domain/plant";
import type { ProjectDayPatch, ProjectDayRow } from "@/domain/project-day";
import type { PracticeExercise } from "@/domain/practice-exercise";
import type { Souvenir } from "@/domain/souvenir";
import type { VegetableCulture } from "@/domain/vegetable-culture";

/**
 * What can be edited in its own page (028). Later stages add theirs. `recipe_source`: a recipe, by
 * its id, for its ouvrage and page. `cookbook`: the ouvrage itself, shared by all its recipes.
 * `code_progress`: a project's day, by its `projectDayId`. `reading_goal`: the books of a year, by
 * that year.
 */
export type OwnerKind =
  | "souvenir"
  | "item"
  | "idea"
  | "book_quote"
  | "movie_quote"
  | "person"
  | "place"
  | "code_project"
  | "code_progress"
  | "recipe_source"
  | "cookbook"
  | "goal"
  | "achievement"
  | "dj_set"
  | "learning_piece"
  | "composition"
  | "composition_session"
  | "practice_exercise"
  | "plant"
  | "culture"
  | "reading_goal"
  | "session_template"
  | "workout";
export type OwnerRef = { kind: OwnerKind; id: string };
export type FieldRef = { owner: OwnerRef; field: string };

/**
 * What it doesn't name stays. `pendingCookbookTitle` creates that ouvrage and takes it. « Annuler »
 * leaves the new ouvrage among the others: the server refuses a recipe naming a deleted one, so
 * another device that already used it would lose its changes.
 */
export type RecipeSourceChange = {
  cookbookId?: string | null;
  sourcePage?: string | null;
  pendingCookbookTitle?: string;
};
export type CookbookChange = Partial<Pick<Cookbook, "author" | "isbn">>;

export type IdeaText = { text: string };

/** `change` receives the thing as it is now, not as the screen showed it. */
export type FieldEdit =
  | { owner: { kind: "souvenir"; id: string }; change: (current: Souvenir) => SouvenirPatch }
  | { owner: { kind: "item"; id: string }; change: (current: Item) => ItemPatch }
  /** An idea's text, written with the title it gives (021 FR-014). */
  | { owner: { kind: "idea"; id: string }; change: (current: IdeaText) => IdeaText }
  | { owner: { kind: "book_quote"; id: string }; change: (current: BookQuote) => BookQuotePatch }
  | {
      owner: { kind: "movie_quote"; id: string };
      change: (current: MovieQuote) => MovieQuotePatch;
    }
  | {
      owner: { kind: NamedEntityKind; id: string };
      change: (current: NamedEntity) => NamedEntityPatch;
    }
  | {
      owner: { kind: "code_project"; id: string };
      change: (current: CodeProject) => CodeProjectPatch;
    }
  | {
      owner: { kind: "code_progress"; id: string };
      change: (current: ProjectDayRow) => ProjectDayPatch;
    }
  | {
      owner: { kind: "recipe_source"; id: string };
      change: (current: Item) => RecipeSourceChange;
    }
  | { owner: { kind: "cookbook"; id: string }; change: (current: Cookbook) => CookbookChange }
  | { owner: { kind: "goal"; id: string }; change: (current: Goal) => GoalPatch }
  /** One the owner wrote: Muni's own stay as they are. */
  | {
      owner: { kind: "achievement"; id: string };
      change: (current: Achievement) => ManualAchievementPatch;
    }
  | { owner: { kind: "dj_set"; id: string }; change: (current: DjSet) => DjSetPatch }
  | {
      owner: { kind: "learning_piece"; id: string };
      change: (current: LearningPiece) => LearningPiecePatch;
    }
  | {
      owner: { kind: "composition"; id: string };
      change: (current: MusicComposition) => CompositionPatch;
    }
  /** A session of a composition, or an old note read as one (022 FR-041). */
  | {
      owner: { kind: "composition_session"; id: string };
      change: (current: EditedSession) => SessionPatch;
    }
  /** An exercise of music, not one of a workout. */
  | {
      owner: { kind: "practice_exercise"; id: string };
      change: (current: PracticeExercise) => PracticeExercisePatch;
    }
  | { owner: { kind: "plant"; id: string }; change: (current: Plant) => PlantPatch }
  /** A culture of the potager. */
  | {
      owner: { kind: "culture"; id: string };
      change: (current: VegetableCulture) => CulturePatch;
    }
  | {
      owner: { kind: "reading_goal"; id: string };
      change: (current: AnnualGoalEdit) => Partial<AnnualGoalEdit>;
    }
  /** A séance of sport, as planned and started again. */
  | {
      owner: { kind: "session_template"; id: string };
      change: (current: FitnessSessionTemplate) => SessionTemplatePatch;
    }
  /** A séance done, or being done: its title and « Note du jour » of each exercise. */
  | {
      owner: { kind: "workout"; id: string };
      change: (current: WorkoutTexts) => WorkoutTextsPatch;
    };

export type UndoStep =
  | { kind: "fields"; owner: OwnerRef; values: Readonly<Record<string, unknown>> }
  | { kind: "restore"; owner: OwnerRef }
  | { kind: "remove_if_unused"; entity: "person" | "place"; id: string };
/** Steps run in order. */
export type UndoPlan = readonly UndoStep[];

export type AppliedEdit = { undo: UndoPlan; before: Readonly<Record<string, unknown>> };

/** `apply` on something deleted meanwhile. Other refusals keep their use case's own error. */
export class EditTargetGoneError extends Error {}
