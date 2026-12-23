/** The rules of the fields typed in place that aren't a plain text (028 T2828, T2829), without a DOM. */

/** Several inputs, one session: never typed, never trimmed. */
const BETWEEN = "\u001f";

export const joinParts = (parts: readonly string[]): string => parts.join(BETWEEN);

export function splitParts(text: string, count: number): string[] {
  const parts = text.split(BETWEEN);
  return Array.from({ length: count }, (_, index) => parts[index] ?? "");
}

/** Several lines pasted in one: never typed either. */
const BETWEEN_LINES = "\u001e";

export const joinLines = (lines: readonly string[]): string => lines.join(BETWEEN_LINES);
export const splitLines = (text: string): string[] => text.split(BETWEEN_LINES);

/**
 * The lines a paste makes in a list, each as its texts; null for one line, pasted as anywhere.
 * `typed`: the open line, with its selection. In a line that has words, the first pasted line goes
 * on from the cursor and the last one takes the words after it, as in a text.
 */
export function pastedLines(
  pasted: string,
  typed: { texts: readonly string[]; column: number; from: number; to: number },
  read: (line: string) => readonly string[],
): string[][] | null {
  const lines = pasted
    .split(/[\r\n]+/u)
    .map((line) => line.trim())
    .filter((line) => line !== "");
  if (lines.length < 2) return null;
  const { texts, column, from, to } = typed;
  if (allBlank(texts)) return lines.map((line) => [...read(line)]);
  const [first = "", ...others] = lines;
  const words = texts[column] ?? "";
  const start = texts.map((text, index) =>
    index === column ? words.slice(0, from) + first : text,
  );
  const rest = others.map((line) => [...read(line)]);
  const last = rest[rest.length - 1]!;
  last[column] = (last[column] ?? "") + words.slice(to);
  return [start, ...rest];
}

export const allBlank = (parts: readonly string[]): boolean =>
  parts.every((part) => part.trim() === "");

/** « 7,5 »: a stored number as its field shows it. */
export const numberText = (value: number | null): string =>
  value === null ? "" : String(value).replace(".", ",");

export type NumberStep = { less: number | null; more: number | null };
export type NumberParser = (text: string) => number | null | { error: string };

/**
 * Where − or + goes from the number on screen. Just typed, or just stepped, it is ahead of the
 * stored one that `step` was made for: the same step applies to it, within the field's limits.
 */
export function stepFrom(
  shown: number | null,
  stored: number | null,
  step: NumberStep,
  way: "less" | "more",
  parse: NumberParser,
): number | null {
  if (shown === stored) return step[way];
  const from = stored ?? 0;
  const size = step.more !== null ? step.more - from : step.less !== null ? from - step.less : null;
  if (size === null) return null;
  const next = (shown ?? 0) + (way === "more" ? size : -size);
  const read = parse(numberText(next));
  return read === next ? next : null;
}

export type SavedMessages = {
  changed: string;
  added?: string;
  removed?: string;
  /** Deleted elsewhere, when it isn't the whole page (« Cette fiche a été supprimée. »). */
  gone?: string;
};

/** « Série ajoutée », « Série modifiée », « Série retirée ». */
export function saidOf(
  messages: SavedMessages,
  was: readonly string[],
  is: readonly string[],
): string {
  if (allBlank(is)) return messages.removed ?? messages.changed;
  return allBlank(was) ? (messages.added ?? messages.changed) : messages.changed;
}

const tagKey = (tag: string): string => tag.trim().toLocaleLowerCase("fr");

/** The same list when it holds this tag already, whatever its capitals, so nothing is written. */
export function withTag(current: readonly string[], raw: string): string[] {
  const tag = raw.trim();
  const known = tag === "" || current.some((other) => tagKey(other) === tagKey(tag));
  return known ? [...current] : [...current, tag];
}

export const withoutTag = (current: readonly string[], tag: string): string[] =>
  current.filter((other) => other !== tag);

const SUGGESTED = 8;

/** Tags used elsewhere: the first ones at once, then those holding what is typed. */
export function suggestedTags(
  suggestions: readonly string[],
  tags: readonly string[],
  typed: string,
): string[] {
  const held = new Set(tags.map(tagKey));
  const needle = tagKey(typed);
  return suggestions
    .filter((tag) => !held.has(tagKey(tag)) && tagKey(tag).includes(needle))
    .slice(0, SUGGESTED);
}

/** One line of a list, as the page's open field: « ingredients:3 », « ingredients:new:4 ». */
export const lineField = (list: string, at: number, added: boolean): string =>
  `${list}:${added ? "new:" : ""}${at}`;

/** The line of this list that is open, if any. */
export function openLine(
  list: string,
  openField: string | null,
): { at: number; added: boolean } | null {
  if (openField === null || !openField.startsWith(`${list}:`)) return null;
  const [, added, at] = /^(new:)?(\d+)$/u.exec(openField.slice(list.length + 1)) ?? [];
  return at === undefined ? null : { at: Number(at), added: added !== undefined };
}
