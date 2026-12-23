import { CODE_PROGRESS_NOTE_MAX } from "@/domain/code-progress";
import { CODE_PROJECT_NAME_MAX } from "@/domain/code-project";
import { DJ_SET_TITLE_MAX } from "@/domain/dj-set";
import { TARGET_LIMITS } from "@/domain/fitness/exercise-target";
import { SESSION_TEMPLATE_TITLE_MAX } from "@/domain/fitness/session-template";
import { ITEM_TEXT_MAX_LENGTH, ITEM_TITLE_MAX_LENGTH } from "@/domain/item-limits";
import { LEARNING_PIECE_TITLE_MAX } from "@/domain/learning-piece";
import { COMPOSITION_LIMITS } from "@/domain/music-composition";
import { NAMED_ENTITY_NOTE_MAX } from "@/domain/named-entity";
import { PERSON_NAME_MAX } from "@/domain/person";
import { PLACE_NAME_MAX } from "@/domain/place";
import { EXERCISE_NOTES_MAX, EXERCISE_TITLE_MAX } from "@/domain/practice-exercise";
import { GARDEN_NOTES_MAX, PLANT_TITLE_MAX } from "@/domain/plant";
import { PRECISION_MAX_LENGTH } from "@/domain/shopping/quantity";
import {
  CULTURE_LOCATION_MAX,
  CULTURE_TITLE_MAX,
  CULTURE_VARIETY_MAX,
} from "@/domain/vegetable-culture";

import {
  SESSION_NOTE_MAX,
  SESSION_OBJECTIVE_MAX,
} from "@/domain/music-practice/composition-session";

import { WORKOUT_TITLE_MAX } from "../fitness/workout-texts";
import type { OwnerKind } from "./types";

export type TextRules = { required: boolean; max: number; lines: "one" | "many" };

/**
 * The limits of each field's use case (028 D13), read by the field and by the recovery after a
 * crash. A field missing here is never saved by the recovery: its words are offered instead.
 */
export const TEXT_RULES: Readonly<Record<OwnerKind, Readonly<Record<string, TextRules>>>> = {
  souvenir: {
    title: { required: true, max: 200, lines: "one" },
    body: { required: false, max: 10_000, lines: "many" },
  },
  item: {
    title: { required: true, max: ITEM_TITLE_MAX_LENGTH, lines: "one" },
    author: { required: false, max: ITEM_TEXT_MAX_LENGTH, lines: "one" },
    artist: { required: true, max: ITEM_TEXT_MAX_LENGTH, lines: "one" },
    album: { required: false, max: ITEM_TEXT_MAX_LENGTH, lines: "one" },
    notes: { required: false, max: ITEM_TEXT_MAX_LENGTH, lines: "many" },
    // Typed: 80 at most. A longer one from before 025 stays as it is until it is changed.
    quantityNote: { required: false, max: PRECISION_MAX_LENGTH, lines: "one" },
  },
  // Its title is its first line: one text, never empty (021 FR-012).
  idea: {
    text: { required: true, max: ITEM_TEXT_MAX_LENGTH, lines: "many" },
  },
  book_quote: {
    text: { required: true, max: 4_000, lines: "many" },
  },
  movie_quote: {
    text: { required: true, max: 4_000, lines: "many" },
    context: { required: false, max: 500, lines: "one" },
  },
  person: {
    name: { required: true, max: PERSON_NAME_MAX, lines: "one" },
    note: { required: false, max: NAMED_ENTITY_NOTE_MAX, lines: "many" },
  },
  place: {
    name: { required: true, max: PLACE_NAME_MAX, lines: "one" },
    note: { required: false, max: NAMED_ENTITY_NOTE_MAX, lines: "many" },
  },
  code_project: {
    name: { required: true, max: CODE_PROJECT_NAME_MAX, lines: "one" },
  },
  code_progress: {
    note: { required: false, max: CODE_PROGRESS_NOTE_MAX, lines: "many" },
  },
  recipe_source: {},
  cookbook: {},
  goal: {
    title: { required: true, max: 200, lines: "one" },
    reflection: { required: false, max: 5_000, lines: "many" },
  },
  achievement: {
    title: { required: true, max: 200, lines: "one" },
    body: { required: false, max: 5_000, lines: "many" },
  },
  dj_set: {
    title: { required: true, max: DJ_SET_TITLE_MAX, lines: "one" },
  },
  learning_piece: {
    title: { required: true, max: LEARNING_PIECE_TITLE_MAX, lines: "one" },
  },
  composition: {
    title: { required: true, max: COMPOSITION_LIMITS.title, lines: "one" },
    nextObjective: { required: false, max: COMPOSITION_LIMITS.nextObjective, lines: "one" },
    notes: { required: false, max: COMPOSITION_LIMITS.notes, lines: "many" },
    genreStyle: { required: false, max: COMPOSITION_LIMITS.genreStyle, lines: "one" },
    mood: { required: false, max: COMPOSITION_LIMITS.mood, lines: "one" },
  },
  composition_session: {
    objective: { required: false, max: SESSION_OBJECTIVE_MAX, lines: "one" },
    note: { required: false, max: SESSION_NOTE_MAX, lines: "many" },
  },
  practice_exercise: {
    title: { required: true, max: EXERCISE_TITLE_MAX, lines: "one" },
    notes: { required: false, max: EXERCISE_NOTES_MAX, lines: "many" },
  },
  plant: {
    title: { required: true, max: PLANT_TITLE_MAX, lines: "one" },
    notes: { required: false, max: GARDEN_NOTES_MAX, lines: "many" },
  },
  culture: {
    title: { required: true, max: CULTURE_TITLE_MAX, lines: "one" },
    variety: { required: false, max: CULTURE_VARIETY_MAX, lines: "one" },
    locationNote: { required: false, max: CULTURE_LOCATION_MAX, lines: "one" },
    notes: { required: false, max: GARDEN_NOTES_MAX, lines: "many" },
  },
  // One number: nothing to keep after a crash.
  reading_goal: {},
  session_template: {
    title: { required: true, max: SESSION_TEMPLATE_TITLE_MAX, lines: "one" },
  },
  workout: {
    title: { required: true, max: WORKOUT_TITLE_MAX, lines: "one" },
    // « dayNote:… », one per exercise.
    dayNote: { required: false, max: TARGET_LIMITS.noteMax, lines: "many" },
  },
};

export function textRulesOf(kind: OwnerKind, field: string): TextRules | undefined {
  const rules = TEXT_RULES[kind];
  // A workout has one note per exercise, all with the same rule.
  const name = kind === "workout" ? field.split(":", 1)[0]! : field;
  return Object.hasOwn(rules, name) ? rules[name] : undefined;
}

export type TextVerdict =
  { kind: "ok"; value: string | null } | { kind: "blank" } | { kind: "too_long"; max: number };

/** A pasted line break is a space on one line; `\r\n` reads as the `\n` a textarea gives back. */
function plainText(raw: string, lines: TextRules["lines"]): string {
  return (lines === "one" ? raw.replace(/[\r\n]+/g, " ") : raw.replace(/\r\n?/g, "\n")).trim();
}

/** What a typed text would save. Nothing is ever cut (FR-025). */
export function readTyped(raw: string, rules: TextRules): TextVerdict {
  const text = plainText(raw, rules.lines);
  if (text.length === 0) return rules.required ? { kind: "blank" } : { kind: "ok", value: null };
  if (text.length > rules.max) return { kind: "too_long", max: rules.max };
  return { kind: "ok", value: text };
}

/** Whether two texts would save the same thing: spaces around them don't count. */
export function sameText(a: string, b: string, rules: TextRules): boolean {
  return plainText(a, rules.lines) === plainText(b, rules.lines);
}

/** A stored value as its field shows it. */
export function storedText(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

/** Tells whether a stored text changed since (53-bit cyrb53 and the length); not for security. */
export function textFingerprint(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const hash = 4294967296 * (2097151 & h2) + (h1 >>> 0);
  return `${text.length.toString(36)}.${hash.toString(36)}`;
}
