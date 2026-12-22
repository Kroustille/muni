/**
 * The rules of a text edited where it is read (028, plan § Text editing in place), without a DOM:
 * which gesture opens it, where the cursor goes, which move leaves it, and when it folds.
 */

type Point = { x: number; y: number };

/** A finger that trembles still taps; past this, it scrolls or selects. */
const TREMBLE_PX = 10;

export function movedAway(from: Point, to: Point): boolean {
  return Math.hypot(to.x - from.x, to.y - from.y) > TREMBLE_PX;
}

/** Only a click opens: reading, scrolling, selecting and following a link stay what they are. */
export function opensOnClick(click: {
  selected: boolean;
  selectedAtStart: boolean;
  moved: boolean;
  onLink: boolean;
}): boolean {
  return !click.selected && !click.selectedAtStart && !click.moved && !click.onLink;
}

/** One text node of the read text; `words` is false for what is only drawn around the words. */
export type ReadPiece = { length: number; words: boolean };

/** The cursor's place in the words, for the point the browser found (null: the end). */
export function caretOffset(
  pieces: readonly ReadPiece[],
  hit: { piece: number; offset: number } | null,
): number {
  let before = 0;
  for (const [index, piece] of pieces.entries()) {
    if (hit !== null && hit.piece === index)
      return before + (piece.words ? Math.min(hit.offset, piece.length) : 0);
    if (piece.words) before += piece.length;
  }
  return before;
}

/**
 * What a `focusout` means. `pointer…` is the target of the pointer going down: a tap on something
 * that takes no focus gives no `relatedTarget`.
 */
export function leavesOnFocusOut(move: {
  toInside: boolean;
  toKeepsTyping: boolean;
  pointerInside: boolean;
  pointerKeepsTyping: boolean;
  /** Another window or app took the focus: the field still is the active element. */
  windowLeft: boolean;
}): "leave" | "checkpoint" | "stay" {
  if (move.toInside || move.toKeepsTyping) return "stay";
  if (move.pointerInside || move.pointerKeepsTyping) return "stay";
  return move.windowLeft ? "checkpoint" : "leave";
}

/** iOS may keep the focus in the field when empty ground is tapped. */
export function leavesOnPointerUp(up: {
  inside: boolean;
  keepsTyping: boolean;
  moved: boolean;
}): boolean {
  return !up.inside && !up.keepsTyping && !up.moved;
}

export const LANDING_MS = 400;

export type Landing = { released(): void; clicked(): void; cancelled(): void };

/**
 * Leaving a text folds it, which can move the page. So the fold waits for the tap in progress to
 * land: its click, its cancellation, or 400 ms after the finger is up.
 */
export function createLanding(options: {
  /** The finger is still down. */
  pressed: boolean;
  after(ms: number, run: () => void): () => void;
  landed(): void;
}): Landing {
  let done = false;
  let stop: (() => void) | null = null;
  const land = () => {
    if (done) return;
    done = true;
    stop?.();
    options.landed();
  };
  const released = () => {
    if (!done && stop === null) stop = options.after(LANDING_MS, land);
  };
  if (!options.pressed) released();
  return { released, clicked: land, cancelled: land };
}

/** Return on one line, Échap everywhere; never while an accent or a word is being composed. */
export function endsTyping(
  press: { key: string; isComposing: boolean; keyCode: number },
  lines: "one" | "many",
): boolean {
  if (press.isComposing || press.keyCode === 229) return false;
  return press.key === "Escape" || (press.key === "Enter" && lines === "one");
}

/** Android's keyboards send Return as a line break, without a usable key. */
export function insertsLineBreak(input: { inputType: string; isComposing: boolean }): boolean {
  return (
    !input.isComposing &&
    (input.inputType === "insertLineBreak" || input.inputType === "insertParagraph")
  );
}

export function onOneLine(text: string): string {
  return text.replace(/\s*[\r\n]+\s*/gu, " ");
}

/** The hidden text that gives the field its size: its last empty line needs a character. */
export function mirrored(text: string): string {
  return text === "" || text.endsWith("\n") ? `${text}\u200b` : text;
}

/** « le titre » names the button, « Titre » the field. */
export function fieldLabel(name: string): string {
  const bare = name.replace(/^(?:les?\s|la\s|l['’])/iu, "");
  return bare.charAt(0).toLocaleUpperCase("fr") + bare.slice(1);
}

/** How far to scroll so that `line` shows in the visible `band`; 0 when it already does. */
export function coveredBy(
  line: { top: number; bottom: number },
  band: { top: number; height: number },
  margin: number,
): number {
  const low = line.bottom + margin - (band.top + band.height);
  if (low > 0) return low;
  const high = line.top - margin - band.top;
  return high < 0 ? high : 0;
}
