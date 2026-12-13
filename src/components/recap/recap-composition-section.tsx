import { stageLabel } from "@/components/music-practice/composition-format";
import type { CompositionRecapSummary } from "@/domain/recap";
import { t, tPlural } from "@/i18n";
import { formatDurationFr } from "@/i18n/format";

/** « 11 séances · 14 h 20 », or the count alone when no duration is known. */
export function compositionSessionsText(summary: CompositionRecapSummary): string {
  if (summary.totalMinutes === 0) {
    return tPlural("musicPractice.session.historyCount", summary.sessions);
  }
  return tPlural("recap.composition.sessions", summary.sessions, {
    duration: formatDurationFr(summary.totalMinutes),
  });
}

/** « 2 compositions terminées · 1 morceau sorti : Nuit claire »; zero parts are left out. */
export function compositionOutcomesText(summary: CompositionRecapSummary): string | null {
  const parts: string[] = [];
  if (summary.finished.length > 0) {
    parts.push(tPlural("recap.composition.finished", summary.finished.length));
  }
  if (summary.released.length > 0) {
    parts.push(
      tPlural("recap.composition.released", summary.released.length, {
        titles: summary.released.map((row) => row.title).join(", "),
      }),
    );
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

/**
 * The récap's « Composition » summary (022 US6, ui-routes § Récap), in the Musique part: sessions
 * and time, time per stage (text in a `<dl>`, bars `aria-hidden` in the music colour), finished
 * and released pieces. Zero parts are left out.
 */
export function RecapCompositionSection({ summary }: { summary: CompositionRecapSummary }) {
  const longest = Math.max(1, ...summary.minutesByStage.map((part) => part.minutes));
  const outcomes = compositionOutcomesText(summary);
  return (
    <section
      data-testid="recap-composition"
      aria-labelledby="recap-composition-title"
      className="mb-3 flex flex-col gap-2 rounded-xl border border-border bg-surface px-3 py-3"
    >
      <h3 id="recap-composition-title" className="surtitre">
        {t("recap.composition.title")}
      </h3>
      {summary.sessions > 0 ? (
        <p className="font-medium" data-testid="recap-composition-sessions">
          {compositionSessionsText(summary)}
        </p>
      ) : null}
      {summary.minutesByStage.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <p className="text-sm text-sourdine">{t("recap.composition.byStage")}</p>
          <dl className="flex flex-col gap-1.5" data-testid="recap-composition-stages">
            {summary.minutesByStage.map((part) => (
              <div
                key={part.stage ?? "none"}
                className="grid grid-cols-[7.5rem_1fr_auto] items-center gap-3 text-sm"
              >
                <dt className="truncate text-encre">
                  {part.stage === null ? t("recap.composition.noStage") : stageLabel(part.stage)}
                </dt>
                <span aria-hidden className="h-2 overflow-hidden rounded-full bg-brume">
                  <span
                    className="block h-full rounded-full bg-musique"
                    style={{ width: `${Math.max(4, (part.minutes / longest) * 100)}%` }}
                  />
                </span>
                <dd className="text-right text-encre tabular-nums">
                  {formatDurationFr(part.minutes)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
      {outcomes !== null ? (
        <p className="text-sm text-encre" data-testid="recap-composition-outcomes">
          {outcomes}
        </p>
      ) : null}
    </section>
  );
}
