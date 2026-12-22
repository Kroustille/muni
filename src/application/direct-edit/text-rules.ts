import type { OwnerKind } from "./types";

export type TextRules = { required: boolean; max: number; lines: "one" | "many" };

/** Stub (T2803): no rule yet, T2805 fills it. */
export const TEXT_RULES: Readonly<Record<OwnerKind, Readonly<Record<string, TextRules>>>> = {
  souvenir: {},
  item: {},
  book_quote: {},
  movie_quote: {},
};

export type TextVerdict =
  { kind: "ok"; value: string | null } | { kind: "blank" } | { kind: "too_long"; max: number };

/** Stub (T2803), implemented by T2805. */
export function readTyped(_raw: string, _rules: TextRules): TextVerdict {
  throw new Error("not implemented");
}

/** Stub (T2803), implemented by T2805. */
export function textFingerprint(_text: string): string {
  throw new Error("not implemented");
}
