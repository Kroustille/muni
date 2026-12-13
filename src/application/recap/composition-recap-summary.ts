import type { RecapDateRange, RecapDeps } from "@/application/recap/contributor-types";
import { recapDateInRange } from "@/application/recap/period";
import type {
  CompositionSessionRecapRow,
  MusicCompositionRecapRow,
} from "@/domain/music-practice/recap-types";
import { COMPOSITION_STAGES } from "@/domain/music-practice/composition-stage";
import type { CompositionRecapSummary } from "@/domain/recap";

/**
 * The récap's « Composition » summary (022 FR-076): sessions and their known time, the time per
 * stage in stage order (« Sans étape » last), the compositions finished and the tracks released
 * in the period. A release counts from its day only (FR-007a). Null when all of it is empty.
 */
export function compositionRecapSummary(input: {
  sessions: readonly CompositionSessionRecapRow[];
  compositions: readonly MusicCompositionRecapRow[];
  range: Pick<RecapDateRange, "startDate" | "endDate">;
  today: string;
}): CompositionRecapSummary | null {
  const { startDate, endDate } = input.range;
  const inPeriod = input.sessions.filter((row) => recapDateInRange(row.date, startDate, endDate));
  const byStage = new Map<string, number>();
  let totalMinutes = 0;
  for (const row of inPeriod) {
    if (row.durationMinutes === null) continue;
    totalMinutes += row.durationMinutes;
    const key = row.stage ?? "";
    byStage.set(key, (byStage.get(key) ?? 0) + row.durationMinutes);
  }
  const minutesByStage = [...COMPOSITION_STAGES, null]
    .map((stage) => ({ stage, minutes: byStage.get(stage ?? "") ?? 0 }))
    .filter((part) => part.minutes > 0);

  const live = input.compositions.filter((row) => row.deletedAt === null);
  const byDayThenTitle =
    <T extends { title: string }>(day: (row: T) => string) =>
    (a: T, b: T) =>
      day(a) !== day(b) ? (day(a) < day(b) ? -1 : 1) : a.title.localeCompare(b.title, "fr");
  const finished = live
    .filter(
      (row) =>
        row.status === "finished" &&
        row.finishedAt !== null &&
        row.finishedAt <= input.today &&
        recapDateInRange(row.finishedAt, startDate, endDate),
    )
    .map((row) => ({ id: row.id, title: row.title, finishedOn: row.finishedAt! }))
    .sort(byDayThenTitle((row) => row.finishedOn));
  const released = live
    .filter(
      (row) =>
        row.releasedOn != null &&
        row.releasedOn <= input.today &&
        recapDateInRange(row.releasedOn, startDate, endDate),
    )
    .map((row) => ({ id: row.id, title: row.title, releasedOn: row.releasedOn! }))
    .sort(byDayThenTitle((row) => row.releasedOn));

  if (inPeriod.length === 0 && finished.length === 0 && released.length === 0) return null;
  return { sessions: inPeriod.length, totalMinutes, minutesByStage, finished, released };
}

/** Reads the music practice source once for the summary; the récap never fails on it. */
export async function collectCompositionRecap(
  deps: RecapDeps,
  range: RecapDateRange,
  today: string,
): Promise<CompositionRecapSummary | null> {
  try {
    const [sessions, compositions] = await Promise.all([
      deps.musicPractice.listCompositionSessions?.() ?? Promise.resolve([]),
      deps.musicPractice.listCompositions(),
    ]);
    return compositionRecapSummary({ sessions, compositions, range, today });
  } catch (error) {
    console.error("Récap: composition summary failed", error);
    return null;
  }
}
