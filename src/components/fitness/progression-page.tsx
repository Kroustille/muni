"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { SegmentedTabList } from "@/components/ui/SegmentedTabs";
import {
  getFitnessProgressionUseCases,
  getFitnessSessionTemplateUseCases,
  getFitnessWorkoutUseCases,
} from "@/composition/client";
import { localCalendarDate } from "@/application/fitness/today";
import { loadTypeOf, measureOf, type ExerciseCatalogEntry } from "@/domain/fitness/catalog";
import {
  exerciseOccurrences,
  exerciseRecords,
  kindFromHistory,
  lowerIsBetter,
  metricsFor,
  progressionSeries,
  type ExerciseKind,
  type ProgressionMetric,
} from "@/domain/fitness/progression";
import type { ProgressionSuggestion } from "@/domain/fitness/progression-rules";
import type { FitnessSessionTemplate } from "@/domain/fitness/session-template";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import { formatCalendarDateFr } from "@/i18n/format";
import { t } from "@/i18n";
import { fillMessage, formatTargetSummary } from "./fitness-format";
import { ProgressionChart } from "./progression-chart";
import {
  formatMetricValue,
  metricLabel,
  recordLabel,
  recordValue,
  setsLine,
} from "./record-format";
import { rowTargetSummary } from "./session-meta";
import { suggestionSentence } from "./suggestion-card";
import { loadExerciseCatalog } from "./use-exercise-catalog";

type CurrentTarget = {
  templateId: string;
  key: string;
  title: string;
  summary: string;
  suggestion: ProgressionSuggestion | null;
};

type PageData = {
  logs: FitnessWorkoutLog[];
  catalog: Map<string, ExerciseCatalogEntry>;
  targets: CurrentTarget[];
};

const MAX_RECORDS = 3;

/** The séances containing the exercise, each row with its target and any pending suggestion. */
async function currentTargets(
  exerciseId: string,
  catalog: Map<string, ExerciseCatalogEntry>,
): Promise<CurrentTarget[]> {
  const [templates, progression] = await Promise.all([
    getFitnessSessionTemplateUseCases().then((useCases) => useCases.listTemplates()),
    getFitnessProgressionUseCases(),
  ]);
  const withExercise = templates.filter(
    (template: FitnessSessionTemplate) =>
      template.deletedAt === null &&
      template.templateExercises.some((row) => row.exerciseId === exerciseId),
  );
  const perTemplate = await Promise.all(
    withExercise.map(async (template) => {
      const suggestions = await progression.suggestionsForTemplate(template.id);
      return template.templateExercises.flatMap((row, index) => {
        if (row.exerciseId !== exerciseId) return [];
        const pending = suggestions.find((suggestion) => suggestion.rowIndex === index);
        return [
          {
            templateId: template.id,
            key: row.key ?? `${template.id}:${index}`,
            title: template.title,
            summary: rowTargetSummary(row, catalog),
            suggestion: pending?.suggestion ?? null,
          },
        ];
      });
    }),
  );
  return perTemplate.flat();
}

/** « ← Retour » to the screen the owner came from, or Exercices when opened directly. */
function BackButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      data-testid="fitness-progression-back"
      onClick={() => {
        if (window.history.length > 1) router.back();
        else router.push("/fitness/exercises");
      }}
      className="-ml-2 inline-flex min-h-11 w-fit items-center gap-1 rounded-control pr-3 pl-1 text-sm font-semibold text-plume hover:bg-plume-pale"
    >
      <ChevronLeft className="size-5" strokeWidth={2} aria-hidden />
      {t("fitness.progression.back")}
    </button>
  );
}

/** Progression of one exercise (019 ui-routes § Progression, FR-050 to FR-053). */
export function ProgressionPage({ exerciseId }: { exerciseId: string }) {
  const [data, setData] = useState<PageData | null>(null);
  const [chosen, setChosen] = useState<ProgressionMetric | null>(null);
  const [todayKey] = useState(() => localCalendarDate());

  useEffect(() => {
    let live = true;
    void (async () => {
      const [logs, entries] = await Promise.all([
        getFitnessWorkoutUseCases().then((useCases) => useCases.listWorkouts()),
        loadExerciseCatalog(),
      ]);
      const catalog = new Map(entries.map((entry) => [entry.id, entry]));
      const targets = await currentTargets(exerciseId, catalog);
      if (live) setData({ logs, catalog, targets });
    })();
    return () => {
      live = false;
    };
  }, [exerciseId]);

  const view = useMemo(() => {
    if (data === null) return null;
    const entry = data.catalog.get(exerciseId);
    // An empty catalog means it has not been seeded yet, not that the exercise was archived.
    const archived = entry === undefined && data.catalog.size > 0;
    const kind: ExerciseKind =
      entry === undefined
        ? kindFromHistory(data.logs, exerciseId)
        : { loadType: loadTypeOf(entry), measure: measureOf(entry) };
    const history = exerciseOccurrences(data.logs, exerciseId);
    const snapshot = data.logs
      .flatMap((log) => log.loggedExercises)
      .find((exercise) => exercise.exerciseId === exerciseId)?.nameFrSnapshot;
    return {
      name: entry?.nameFr ?? snapshot ?? exerciseId,
      archived,
      kind,
      metrics: metricsFor(kind),
      history,
      records: exerciseRecords(data.logs, exerciseId, kind).slice(0, MAX_RECORDS),
    };
  }, [data, exerciseId]);

  const metric = view === null ? null : (chosen ?? view.metrics[0]!);
  const series = useMemo(
    () =>
      data === null || metric === null ? null : progressionSeries(data.logs, exerciseId, metric),
    [data, exerciseId, metric],
  );

  return (
    <div className="mx-auto max-w-lg space-y-6 p-4" data-testid="fitness-progression">
      <div>
        <BackButton />
        <h1 className="mt-1">{view?.name ?? ""}</h1>
        {view?.archived ? (
          <p className="mt-1 text-sm text-sourdine" data-testid="fitness-progression-archived">
            {t("fitness.progression.archived")}
          </p>
        ) : null}
      </div>

      {view !== null && metric !== null && series !== null ? (
        <section className="space-y-3">
          {view.metrics.length > 1 && view.history.length > 1 ? (
            <SegmentedTabList
              label={t("fitness.progression.metrics")}
              value={metric}
              onChange={setChosen}
              options={view.metrics.map((option) => ({
                value: option,
                label: metricLabel(option),
                testId: `fitness-progression-metric-${option}`,
              }))}
            />
          ) : null}
          <ProgressionChart
            points={series.points}
            targetSteps={series.targetSteps}
            metricLabel={metricLabel(metric)}
            format={(value) => formatMetricValue(metric, value)}
            formatTarget={(target) => formatTargetSummary(target, view.kind)}
            lowerIsBetter={lowerIsBetter(metric)}
            todayKey={todayKey}
          />
        </section>
      ) : null}

      {view !== null && view.records.length > 0 ? (
        <section>
          <h2 className="surtitre mb-1">{t("fitness.records.title")}</h2>
          <ul>
            {view.records.map((record) => (
              <li
                key={record.kind}
                className="flex items-baseline justify-between gap-3 border-b border-trait py-2"
                data-testid={`fitness-progression-record-${record.kind}`}
              >
                <span className="text-sourdine">{recordLabel(record)}</span>
                <span className="text-right">
                  <span className="font-semibold text-encre">{recordValue(record)}</span>{" "}
                  <span className="text-sm text-sourdine">
                    {fillMessage(t("fitness.records.on"), {
                      date: formatCalendarDateFr(record.calendarDate, todayKey),
                    })}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {data !== null && data.targets.length > 0 ? (
        <section>
          <h2 className="surtitre mb-1">{t("fitness.progression.currentTargets")}</h2>
          <ul>
            {data.targets.map((target) => (
              <li
                key={target.key}
                className="border-b border-trait"
                data-testid="fitness-progression-target-row"
              >
                <Link
                  href={`/fitness/sessions/${target.templateId}`}
                  className="block min-h-11 py-2"
                >
                  <span className="block font-semibold text-encre">{target.title}</span>
                  {target.summary !== "" ? (
                    <span className="block text-[0.8125rem] text-sourdine">{target.summary}</span>
                  ) : null}
                  {target.suggestion !== null ? (
                    <span className="mt-0.5 block text-[0.8125rem] text-plume">
                      {suggestionSentence(target.suggestion, data.catalog)}
                    </span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {view !== null && view.history.length > 0 ? (
        <section>
          <h2 className="surtitre mb-1">{t("fitness.progression.sessions")}</h2>
          <ul>
            {view.history.map((occurrence) => (
              <li
                key={occurrence.workoutId}
                className="border-b border-trait"
                data-testid="fitness-progression-session"
              >
                <Link
                  href={`/fitness/workout/${occurrence.workoutId}`}
                  className="block min-h-11 py-2.5"
                >
                  {fillMessage(t("fitness.progression.sessionSets"), {
                    date: formatCalendarDateFr(occurrence.calendarDate, todayKey),
                    sets: setsLine(occurrence.sets, view.kind),
                  })}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
