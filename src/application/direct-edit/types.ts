import type { BookQuotePatch } from "@/application/books/book-quotes";
import type { SouvenirPatch } from "@/application/memories-growth/souvenir-use-cases";
import type { MovieQuotePatch } from "@/application/movies/movie-quotes";
import type { BookQuote } from "@/domain/book-quote";
import type { CodeProject, CodeProjectLink } from "@/domain/code-project";
import type { Item, ItemPatch } from "@/domain/item";
import type { MovieQuote } from "@/domain/movie-quote";
import type { Souvenir } from "@/domain/souvenir";

/** What can be edited in its own page (028). Later stages add theirs. */
export type OwnerKind =
  "souvenir" | "item" | "idea" | "book_quote" | "movie_quote" | "code_project";
export type OwnerRef = { kind: OwnerKind; id: string };
export type FieldRef = { owner: OwnerRef; field: string };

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
  /** Its links only, until the project's page is edited in place too (stage 5). */
  | {
      owner: { kind: "code_project"; id: string };
      change: (current: CodeProject) => { links: readonly CodeProjectLink[] };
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
