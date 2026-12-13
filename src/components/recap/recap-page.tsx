"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { defaultRecapPeriod, localTodayDateKey } from "@/application/recap/period";
import type { RecapPeriod, RecapSnapshot } from "@/domain/recap";
import { getRecapUseCases } from "@/composition/client-recap";
import { RecapActivityHeatmap } from "@/components/recap/recap-activity-heatmap";
import { RecapDomainSections, RecapEmptyState } from "@/components/recap/recap-domain-sections";
import { RecapHighlightsSection } from "@/components/recap/recap-highlights-section";
import { RecapIdeasSection } from "@/components/recap/recap-ideas-section";
import { RecapCompositionSection } from "@/components/recap/recap-composition-section";
import { RecapPeriodControls } from "@/components/recap/recap-period-controls";
import { useRecapHeatmapViewportWindow } from "@/components/recap/use-recap-heatmap-viewport-window";
import { t } from "@/i18n";

function periodFromSearchParams(params: URLSearchParams, timeZone: string): RecapPeriod {
  const base = defaultRecapPeriod(timeZone);
  const periodParam = params.get("period");
  const dateParam = params.get("date");
  const granularity =
    periodParam === "month" ||
    periodParam === "day" ||
    periodParam === "year" ||
    periodParam === "week"
      ? periodParam
      : base.granularity;
  const anchorDate =
    dateParam != null && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)
      ? dateParam
      : localTodayDateKey(timeZone);
  return { granularity, anchorDate, timeZone };
}

export function RecapPage() {
  const searchParams = useSearchParams();
  const activityViewportWindow = useRecapHeatmapViewportWindow();
  const [period, setPeriod] = useState<RecapPeriod>(() =>
    periodFromSearchParams(searchParams, defaultRecapPeriod().timeZone),
  );
  const [snapshot, setSnapshot] = useState<RecapSnapshot | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(
    async (activePeriod: RecapPeriod) => {
      const recap = await getRecapUseCases();
      const next = await recap.buildSnapshot(activePeriod, { activityViewportWindow });
      setSnapshot(next);
      setLoading(false);
    },
    [activityViewportWindow],
  );

  useEffect(() => {
    void refresh(period);
  }, [period, refresh]);

  const showYearMonths = period.granularity === "year";

  const intro = useMemo(() => {
    if (snapshot == null || snapshot.empty) return t("recap.intro");
    return t("recap.intro");
  }, [snapshot]);

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-6 p-4">
      <h1>{t("recap.title")}</h1>
      {snapshot ? (
        <RecapActivityHeatmap
          days={snapshot.activityDays}
          viewportWindow={activityViewportWindow}
        />
      ) : null}
      <RecapPeriodControls period={period} onChange={setPeriod} />
      <p className="text-sm text-sourdine">{intro}</p>
      {loading || snapshot == null ? (
        <p className="text-sm text-sourdine" aria-busy="true">
          …
        </p>
      ) : snapshot.empty ? (
        <RecapEmptyState />
      ) : (
        <>
          {/* 015 US6: Moments forts first, month and year only (hidden when empty). */}
          {snapshot.highlights ? (
            <RecapHighlightsSection highlights={snapshot.highlights} period={snapshot.period} />
          ) : null}
          {/* 021 US5: a period with only ideas has no empty sections block (no double gap). */}
          {snapshot.sections.length > 0 ? (
            <RecapDomainSections
              sections={snapshot.sections}
              yearGranularity={showYearMonths}
              period={snapshot.period}
              composition={snapshot.composition}
            />
          ) : null}
          {/* 022 US6: a release alone, with no Musique line in the period. */}
          {snapshot.composition &&
          !snapshot.sections.some((section) => section.domainId === "music_track") ? (
            <RecapCompositionSection summary={snapshot.composition} />
          ) : null}
          {/* 021 US5: « Idées » after the domain sections. */}
          {snapshot.ideas ? <RecapIdeasSection ideas={snapshot.ideas} /> : null}
        </>
      )}
    </main>
  );
}
