/**
 * Performance marks for idea capture (021 FR-010, SC-002): from the tap that opens capture on
 * « Idée » to the focused field, and from « Noter l'idée » to the local write. The e2e suite reads
 * the measures `muni:idea-capture` and `muni:idea-save`.
 */
export const IDEA_CAPTURE_OPEN_MARK = "muni:idea-capture-open";
export const IDEA_CAPTURE_READY_MARK = "muni:idea-capture-ready";
export const IDEA_SAVE_START_MARK = "muni:idea-save-start";
export const IDEA_SAVED_MARK = "muni:idea-saved";
export const IDEA_CAPTURE_MEASURE = "muni:idea-capture";
export const IDEA_SAVE_MEASURE = "muni:idea-save";

let captureOpen = false;

function timeline(): Performance | null {
  return typeof performance !== "undefined" && typeof performance.mark === "function"
    ? performance
    : null;
}

function measure(name: string, start: string, end: string): void {
  try {
    timeline()?.measure(name, start, end);
  } catch {
    // A missing start mark (cleared buffer) only loses one measure.
  }
}

/** A tap on the Aujourd'hui shortcut, the « Idée » chip, or a + preset on « Idée ». */
export function markIdeaCaptureOpen(): void {
  const perf = timeline();
  if (perf === null) return;
  perf.clearMarks(IDEA_CAPTURE_OPEN_MARK);
  perf.clearMarks(IDEA_CAPTURE_READY_MARK);
  perf.mark(IDEA_CAPTURE_OPEN_MARK);
  captureOpen = true;
}

/** The field has focus in idea mode: closes the pending capture measure, once. */
export function markIdeaCaptureReady(): void {
  const perf = timeline();
  if (perf === null || !captureOpen) return;
  captureOpen = false;
  perf.mark(IDEA_CAPTURE_READY_MARK);
  measure(IDEA_CAPTURE_MEASURE, IDEA_CAPTURE_OPEN_MARK, IDEA_CAPTURE_READY_MARK);
}

/** The tap on « Noter l'idée » (or ⌘/Ctrl + Return). */
export function markIdeaSaveStart(): void {
  const perf = timeline();
  if (perf === null) return;
  perf.clearMarks(IDEA_SAVE_START_MARK);
  perf.clearMarks(IDEA_SAVED_MARK);
  perf.mark(IDEA_SAVE_START_MARK);
}

/** The local write resolved. */
export function markIdeaSaved(): void {
  const perf = timeline();
  if (perf === null) return;
  perf.mark(IDEA_SAVED_MARK);
  measure(IDEA_SAVE_MEASURE, IDEA_SAVE_START_MARK, IDEA_SAVED_MARK);
}
