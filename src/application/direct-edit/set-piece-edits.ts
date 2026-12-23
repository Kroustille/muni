import { SETLIST_LINE_MAX, type DjSet, type DjSetStatus, type SetlistLine } from "@/domain/dj-set";
import type { LearningPiece } from "@/domain/learning-piece";

import type { DjSetPatch } from "../music-practice/dj-set";
import type { LearningPiecePatch } from "../music-practice/learning-piece";
import type { LineChange } from "./line-change";
import type { FieldEdit } from "./types";

/** What a set's page and a learned piece's page write (028 T2889). */

export type DjSetFieldEdit = Extract<FieldEdit, { owner: { kind: "dj_set" } }>;
export type PieceFieldEdit = Extract<FieldEdit, { owner: { kind: "learning_piece" } }>;

/** `change` may run twice: a pure function. */
export const djSetEdit = (id: string, change: (current: DjSet) => DjSetPatch): DjSetFieldEdit => ({
  owner: { kind: "dj_set", id },
  change,
});
export const pieceEdit = (
  id: string,
  change: (current: LearningPiece) => LearningPiecePatch,
): PieceFieldEdit => ({ owner: { kind: "learning_piece", id }, change });

/** « Joué » dates the set of today, the other two take its day away; the same one changes nothing. */
export const djSetStatusEdit = (id: string, status: DjSetStatus): DjSetFieldEdit =>
  djSetEdit(id, () => ({ status }));

/** « Joué le … ». Nothing once the set isn't played any more. */
export const playedOnEdit = (id: string, day: string): DjSetFieldEdit =>
  djSetEdit(id, () => ({ performedAt: day }));

/** What a typed line gives; its place comes with the list. */
export function setlistLineOf([typed = ""]: readonly string[]): SetlistLine | null {
  const text = typed.trim();
  return text === "" ? null : { sortOrder: 0, text };
}

export const setlistLinesFit = ({ next, more = [] }: LineChange<SetlistLine>): boolean =>
  [next, ...more].every((line) => line === null || line.text.length <= SETLIST_LINE_MAX);

/**
 * A line has no id: it is found by its words, the nearest to where the page showed it. Its place
 * and its track may have changed since, on another device or by the tap before.
 */
export function placeOf(lines: readonly SetlistLine[], text: string, at: number): number {
  return lines.reduce(
    (found, line, index) =>
      line.text === text && (found === -1 || Math.abs(index - at) < Math.abs(found - at))
        ? index
        : found,
    -1,
  );
}

const inOrder = (lines: readonly SetlistLine[]): SetlistLine[] =>
  lines.map((line, sortOrder) => ({ ...line, sortOrder }));

/**
 * One line typed, added or emptied. Only its words change: its track, and what a later version
 * stores with it, stay. One that is gone comes back at its place, beside the others.
 */
export function setlistEdit(id: string, change: LineChange<SetlistLine>): DjSetFieldEdit {
  const { at, was, next, more = [] } = change;
  return djSetEdit(id, ({ setlist }) => {
    const found = was === null ? -1 : placeOf(setlist, was.text, at);
    if (found === -1 && next === null && more.length === 0) return {};
    const kept = setlist[found] ?? was;
    const typed = next === null ? [] : [kept === null ? next : { ...kept, text: next.text }];
    const lines = [...setlist];
    const place = found === -1 ? Math.max(0, Math.min(at, lines.length)) : found;
    lines.splice(place, found === -1 ? 0 : 1, ...typed, ...more);
    return { setlist: inOrder(lines) };
  });
}

type LineAt = { line: SetlistLine; at: number };

const onLine = (
  id: string,
  { line, at }: LineAt,
  change: (lines: SetlistLine[], place: number) => void,
): DjSetFieldEdit =>
  djSetEdit(id, ({ setlist }) => {
    const place = placeOf(setlist, line.text, at);
    if (place === -1) return {};
    const lines = [...setlist];
    change(lines, place);
    return { setlist: inOrder(lines) };
  });

export const removeLineEdit = (id: string, line: LineAt): DjSetFieldEdit =>
  onLine(id, line, (lines, place) => lines.splice(place, 1));

/** One place up or down; nothing at the end of the list. */
export const moveLineEdit = (id: string, line: LineAt, by: -1 | 1): DjSetFieldEdit =>
  onLine(id, line, (lines, place) => {
    const [moved] = lines.splice(place, 1);
    lines.splice(Math.max(0, place + by), 0, moved!);
  });

/** Null takes the track away; the words stay. */
export const lineTrackEdit = (id: string, line: LineAt, trackId: string | null): DjSetFieldEdit =>
  onLine(id, line, (lines, place) => {
    const { trackId: _was, ...rest } = lines[place]!;
    lines[place] = trackId === null ? rest : { ...rest, trackId };
  });

export const pieceTrackEdit = (id: string, linkedTrackId: string | null): PieceFieldEdit =>
  pieceEdit(id, () => ({ linkedTrackId }));
