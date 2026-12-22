import type { SummaryPart } from "@/application/memories-growth/period-summary";
import { codeRecapSummaryText } from "@/components/code-projects/code-recap-summary-line";
import {
  compositionOutcomesText,
  compositionSessionsText,
} from "@/components/recap/recap-composition-section";
import { highlightRows, type HighlightRow } from "@/components/recap/recap-highlights-rows";
import { ideasRecapSentence } from "@/components/recap/recap-ideas-copy";
import {
  activitySegments,
  markedSegments,
  type SentenceSegment,
} from "@/components/today/week-sentence-text";
import type { MemoriesHighlights } from "@/domain/memories-highlights";
import type { CompositionRecapSummary } from "@/domain/recap";
import { t, tPlural } from "@/i18n";

/** What the Fil de vie's summary says (027 FR-016, FR-017), as text the component lays out. */

/** « Moments forts » rows shown; the others are in the thread. */
export const SUMMARY_HIGHLIGHT_LIMIT = 5;

/** « 12 jours de code, 5 idées réalisées » → its counts in bold, as in « Ta semaine ». */
function countedSegments(text: string): SentenceSegment[] {
  return markedSegments(text.replace(/\d+ \p{L}+/gu, "**$&**"));
}

export function summaryPartSegments(part: SummaryPart): SentenceSegment[] {
  switch (part.kind) {
    case "souvenirs":
      return markedSegments(tPlural("memories.summary.souvenirs", part.count));
    case "readingDays":
      return activitySegments({ kind: "readingDay", count: part.count });
    case "activity":
      return activitySegments(part.activity);
    case "code":
      // The period is named just above: no « ce mois-ci » (D12).
      return countedSegments(
        codeRecapSummaryText(
          part.code.kind === "days" ? { ...part.code, current: null } : part.code,
        ),
      );
    case "ideas":
      return countedSegments(ideasRecapSentence({ ...part, lines: [] }));
  }
}

/** The two lines of a part in a full summary, a count first on each when it has two. */
export function summaryPartLines(part: SummaryPart): SentenceSegment[][] {
  const segments = summaryPartSegments(part);
  const second = segments.findIndex((segment, index) => index > 0 && segment.strong);
  const cut = second < 0 ? 1 : second;
  return [segments.slice(0, cut), segments.slice(cut)].filter((line) => line.length > 0);
}

/** `souvenirs`, `movie`, `episode`…: what a part counts, one word per part. */
export function summaryPartKind(part: SummaryPart): string {
  return part.kind === "activity" ? part.activity.kind : part.kind;
}

/** The first rows of « Moments forts » (favourites, souvenirs, réalisations, goals), and the rest. */
export function summaryHighlights(
  highlights: MemoriesHighlights,
  today: string,
): { rows: HighlightRow[]; others: number } {
  const { souvenirs, moments } = highlightRows(highlights, today);
  const all = [...souvenirs, ...moments];
  const rows = all.slice(0, SUMMARY_HIGHLIGHT_LIMIT);
  return { rows, others: all.length - rows.length };
}

/**
 * « Composition : 11 séances · 14 h 20 », and what the line opens on. Without any session, what
 * was finished or released is the line itself.
 */
export function compositionLine(summary: CompositionRecapSummary): {
  text: string;
  outcomes: string | null;
} {
  const outcomes = compositionOutcomesText(summary);
  const line = (text: string) => t("memories.summary.composition", { text });
  if (summary.sessions === 0) return { text: line(outcomes ?? ""), outcomes: null };
  // « 14 h 20 » stays whole when the line wraps.
  const sessions = compositionSessionsText(summary).replace(/(?<=\d) h(?: (?=\d))?/u, (hours) =>
    hours.replaceAll(" ", "\u00a0"),
  );
  return { text: line(sessions), outcomes };
}
