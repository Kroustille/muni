import { ITEM_TEXT_MAX_LENGTH } from "../item-limits";

/**
 * 021 text rules (FR-011 to FR-015, research R2): an idea's full text lives in `notes`, kept
 * verbatim except for line endings and the whitespace around it; its title is derived from the
 * first line. Counting is in code points, so an emoji is never split.
 */

/** The longest derived title, in code points, « … » included. */
export const IDEA_TITLE_MAX_LENGTH = 120;

const ELLIPSIS = "…";

/** CRLF and CR become LF; leading and trailing whitespace (blank lines included) is removed. */
export function normalizeIdeaText(raw: string): string {
  return raw.replace(/\r\n?/gu, "\n").trim();
}

/** The idea's whole text; an idea stored without one is its title. */
export function ideaFullText(item: { title: string; notes: string | null }): string {
  return item.notes ?? item.title;
}

/** Why a text cannot be saved as an idea: blank once normalised, or over 50 000 characters. */
export function ideaTextIssue(raw: string): "empty" | "too_long" | null {
  const text = normalizeIdeaText(raw);
  if (text === "") return "empty";
  if (text.length > ITEM_TEXT_MAX_LENGTH) return "too_long";
  return null;
}

/**
 * The first line of the normalised text, whitespace runs collapsed to one space. A line longer
 * than 120 code points is cut at the last space within its first 119 code points (at 119 when
 * there is none) and followed by « … ».
 */
export function ideaTitleFromText(text: string): string {
  const firstLine = normalizeIdeaText(text).split("\n", 1)[0] ?? "";
  const line = firstLine.replace(/\s+/gu, " ").trim();
  const points = Array.from(line);
  if (points.length <= IDEA_TITLE_MAX_LENGTH) return line;
  const head = points.slice(0, IDEA_TITLE_MAX_LENGTH - 1).join("");
  const space = head.lastIndexOf(" ");
  const cut = space > 0 ? head.slice(0, space) : head;
  return `${cut.trimEnd()}${ELLIPSIS}`;
}

/**
 * The title to display for an item: for an idea with a text, the title derived from that text
 * (a defence against a row whose title and text came from different writes); otherwise the
 * stored title.
 */
export function ideaDisplayTitle(item: {
  type: string;
  title: string;
  notes: string | null;
}): string {
  if (item.type !== "idea" || item.notes === null) return item.title;
  const derived = ideaTitleFromText(item.notes);
  return derived === "" ? item.title : derived;
}
