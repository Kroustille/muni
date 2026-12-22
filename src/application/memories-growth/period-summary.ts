import { countReadingDays } from "@/application/reading-days/reading-days-query";
import { codeRecapSummary, type CodeRecapSummary } from "@/application/recap/code-recap-summary";
import { compositionRecapSummary } from "@/application/recap/composition-recap-summary";
import { recapDateInRange } from "@/application/recap/period";
import {
  WEEK_ACTIVITY_KINDS,
  weekActivityKind,
  type WeekActivity,
  type WeekActivityKind,
} from "@/application/today/week-sentence";
import { summarizeIdeas } from "@/domain/ideas/ideas-recap";
import type { MemoriesHighlights } from "@/domain/memories-highlights";
import type { CompositionRecapSummary, RecapPeriodResolved } from "@/domain/recap";
import { selectHighlights } from "./highlights";
import type { LifeLedger } from "./life-ledger";
import type { TimelineChip } from "./timeline-filter";

/**
 * The summary of a period (027 FR-016 to FR-019): the ledger's lines counted by kind, « Moments
 * forts » and the composition summary. It counts, and never compares.
 */

/** One part of the summary; `chip` shows its lines alone, null when it has none to show. */
export type SummaryPart = { chip: TimelineChip | null } & (
  | { kind: "souvenirs" | "readingDays"; count: number }
  /** The kinds of « Ta semaine », reading days and code excepted. */
  | { kind: "activity"; activity: WeekActivity }
  | { kind: "code"; code: CodeRecapSummary }
  | { kind: "ideas"; noted: number; realized: number }
);

export type PeriodSummary = {
  /** Non-zero parts, in reading order. */
  parts: readonly SummaryPart[];
  /** A month and a year only. */
  highlights: MemoriesHighlights | null;
  composition: CompositionRecapSummary | null;
  /** Nothing to tell and no line of any kind in the period: the calm line shows (D13). */
  empty: boolean;
};

const ACTIVITY_CHIP: Record<WeekActivityKind, TimelineChip> = {
  movie: "movie",
  episode: "movie",
  book: "book",
  readingDay: "book",
  workout: "fitness",
  recipe: "recipe",
  track: "music_track",
  practice: "music_track",
  composition: "music_track",
  compositionSession: "music_track",
  djSet: "music_track",
  plantCare: "plants",
  codeProject: "code",
};

export function buildPeriodSummary(ledger: LifeLedger, period: RecapPeriodResolved): PeriodSummary {
  const { startDate, endDate, granularity } = period;
  const inPeriod = (day: string) => recapDateInRange(day, startDate, endDate);
  const entries = ledger.days.filter(({ date }) => inPeriod(date)).flatMap((day) => day.entries);

  let souvenirs = 0;
  const activities = new Map<WeekActivityKind, number>();
  for (const entry of entries) {
    if (entry.kind === "souvenir") souvenirs += 1;
    if (entry.kind !== "domain") continue;
    const kind = weekActivityKind(entry.achievement);
    activities.set(kind, (activities.get(kind) ?? 0) + 1);
  }
  const readingDays = countReadingDays(ledger.readingDays.filter(({ day }) => inPeriod(day)));
  // The raw lines: a day of code held only by its ideas is still a day of code (D4).
  const code = codeRecapSummary(
    ledger.domainEvents.filter((event) => inPeriod(event.occurredOn)),
    period,
    ledger.today,
  );
  const ideas = summarizeIdeas(ledger.freeIdeas, period);

  function weekPart(kind: WeekActivityKind): SummaryPart[] {
    const chip = ACTIVITY_CHIP[kind];
    if (kind === "readingDay") {
      return readingDays > 0 ? [{ kind: "readingDays", chip, count: readingDays }] : [];
    }
    if (kind === "codeProject") return code === null ? [] : [{ kind: "code", chip, code }];
    const count = activities.get(kind) ?? 0;
    return count > 0 ? [{ kind: "activity", chip, activity: { kind, count } }] : [];
  }

  const parts: SummaryPart[] = [];
  if (souvenirs > 0) parts.push({ kind: "souvenirs", chip: "souvenirs", count: souvenirs });
  parts.push(...WEEK_ACTIVITY_KINDS.flatMap(weekPart));
  if (ideas !== null) {
    const { noted, realized } = ideas;
    // Noted ideas have no line in the thread: their chip would show nothing (D14).
    parts.push({ kind: "ideas", chip: realized > 0 ? "ideas" : null, noted, realized });
  }

  const highlights =
    granularity === "month" || granularity === "year"
      ? selectHighlights({
          startDate,
          endDate,
          souvenirs: ledger.souvenirs,
          achievements: ledger.achievements,
          goalsCompleted: ledger.goals,
        })
      : undefined;
  const composition = compositionRecapSummary({
    sessions: ledger.compositionSessions,
    compositions: ledger.compositions,
    range: period,
    today: ledger.today,
  });
  return {
    parts,
    highlights: highlights ?? null,
    composition,
    // A track released has no line either, but it is something to tell.
    empty: parts.length === 0 && entries.length === 0 && composition === null,
  };
}
