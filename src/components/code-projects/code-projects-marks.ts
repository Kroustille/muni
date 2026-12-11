/**
 * Performance marks for Projets de code (020 SC-006). The e2e suite reads three measures:
 * - `muni:projects-render`: from the first local read's start to the list on screen;
 * - `muni:project-render`: the same for a project page;
 * - `muni:code-write`: from a tap that records a day to its local write.
 */
export const CODE_PROJECTS_LOAD_MARK = "muni:code-projects-load";
export const PROJECTS_RENDER_MEASURE = "muni:projects-render";
export const PROJECT_RENDER_MEASURE = "muni:project-render";
export const CODE_WRITE_START_MARK = "muni:code-write-start";
export const CODE_WRITTEN_MARK = "muni:code-written";
export const CODE_WRITE_MEASURE = "muni:code-write";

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

/** The projects hook starts its first read from IndexedDB. */
export function markCodeProjectsLoad(): void {
  const perf = timeline();
  if (perf === null) return;
  perf.clearMarks(CODE_PROJECTS_LOAD_MARK);
  perf.mark(CODE_PROJECTS_LOAD_MARK);
}

/** The list (`projects`) or a project page (`project`) is on screen with its data. */
export function markCodeProjectsRendered(screen: "projects" | "project"): void {
  const perf = timeline();
  if (perf === null) return;
  const end = `muni:${screen}-ready`;
  perf.mark(end);
  measure(
    screen === "projects" ? PROJECTS_RENDER_MEASURE : PROJECT_RENDER_MEASURE,
    CODE_PROJECTS_LOAD_MARK,
    end,
  );
}

/** A tap records a day: call before the write, then `markCodeWritten` once it is stored. */
export function markCodeWriteStart(): void {
  const perf = timeline();
  if (perf === null) return;
  perf.clearMarks(CODE_WRITE_START_MARK);
  perf.mark(CODE_WRITE_START_MARK);
}

export function markCodeWritten(): void {
  const perf = timeline();
  if (perf === null) return;
  perf.mark(CODE_WRITTEN_MARK);
  measure(CODE_WRITE_MEASURE, CODE_WRITE_START_MARK, CODE_WRITTEN_MARK);
}
