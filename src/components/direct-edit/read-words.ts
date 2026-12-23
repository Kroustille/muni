import { caretOffset } from "./direct-text-logic";

/** Where a touch falls in a text that is read, and where the cursor's line is (028). */

/** Drawn around the words, never typed: the guillemets of a citation. */
const AROUND = "[data-around]";

export function wordsSelected(): boolean {
  const selection = window.getSelection();
  return selection !== null && !selection.isCollapsed;
}

/** The place in the words of the point touched; their end when the browser can't tell. */
export function offsetAtPoint(read: HTMLElement, { x, y }: { x: number; y: number }): number {
  const nodes = textNodes(read);
  const pieces = nodes.map((node) => ({ length: node.length, words: isWords(node) }));
  const hit = pointedAt(x, y);
  const piece = hit === null ? -1 : nodes.findIndex((node) => node === hit.node);
  if (hit === null || piece !== -1)
    return caretOffset(pieces, hit === null ? null : { piece, offset: hit.offset });
  const before =
    (read.compareDocumentPosition(hit.node) & Node.DOCUMENT_POSITION_PRECEDING) !== 0 ||
    (hit.node === read && hit.offset === 0);
  return before ? 0 : caretOffset(pieces, null);
}

function pointedAt(x: number, y: number): { node: Node; offset: number } | null {
  if ("caretPositionFromPoint" in document) {
    const position = document.caretPositionFromPoint(x, y);
    if (position !== null) return { node: position.offsetNode, offset: position.offset };
  }
  // Older Safari.
  const range = (document as Document).caretRangeFromPoint?.(x, y);
  return range ? { node: range.startContainer, offset: range.startOffset } : null;
}

function textNodes(read: HTMLElement): Text[] {
  const walker = document.createTreeWalker(read, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode() !== null) nodes.push(walker.currentNode as Text);
  return nodes;
}

const isWords = (node: Text): boolean => node.parentElement?.closest(AROUND) == null;

/** Where the cursor's line is on the screen, read on the hidden text. */
export function lineAt(read: HTMLElement, offset: number): DOMRect | null {
  const node = textNodes(read).find(isWords);
  if (node === undefined || node.length === 0) return null;
  const start = Math.min(offset, node.length - 1);
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, start + 1);
  return range.getBoundingClientRect();
}
