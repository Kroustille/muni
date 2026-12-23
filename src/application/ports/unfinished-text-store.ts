import type { FieldRef, OwnerKind } from "@/application/direct-edit/types";

/** The words being typed, kept on the device until they are saved. */
export type UnfinishedText = FieldRef & {
  tab: string;
  text: string;
  /** Fingerprint of the stored text the typing started from. */
  from: string;
  at: number;
  refused: boolean;
};

const OWNER_KINDS: Readonly<Record<OwnerKind, true>> = {
  souvenir: true,
  item: true,
  idea: true,
  book_quote: true,
  movie_quote: true,
  person: true,
  place: true,
  code_project: true,
  code_progress: true,
  recipe_source: true,
  cookbook: true,
  goal: true,
  achievement: true,
  dj_set: true,
  learning_piece: true,
  composition: true,
  composition_session: true,
  practice_exercise: true,
  plant: true,
  culture: true,
  reading_goal: true,
  session_template: true,
  workout: true,
};

/** A stored copy may come from a newer build, which edits more things. */
export const isOwnerKind = (kind: string): kind is OwnerKind => Object.hasOwn(OWNER_KINDS, kind);

/** Synchronous on purpose (028 D4): a page being closed has no time to wait. */
export interface UnfinishedTextStore {
  write(copy: UnfinishedText): void;
  remove(ref: FieldRef, tab: string): void;
  list(): UnfinishedText[];
  /** Refuses any later write: nothing may come back after a sign-out. */
  close(): void;
}

export interface TabPresence {
  readonly id: string;
  hold(): void;
  release(): void;
  /** Tabs with a text open; null when the browser can't tell. */
  open(): Promise<ReadonlySet<string> | null>;
}
