"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { getFitnessWorkoutUseCases } from "@/composition/client";
import { localCalendarDate } from "@/application/fitness/today";
import { loadTypeOf, measureOf, type ExerciseCatalogEntry } from "@/domain/fitness/catalog";
import {
  exercisesByLastUse,
  kindFromHistory,
  type ExerciseUse,
} from "@/domain/fitness/progression";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import { normalizeText } from "@/domain/text";
import { DetailBackLink } from "@/components/DetailBackLink";
import { fillMessage } from "@/components/fitness/fitness-format";
import { bestSetLine } from "@/components/fitness/record-format";
import { loadExerciseCatalog } from "@/components/fitness/use-exercise-catalog";
import { formatCalendarDateFr } from "@/i18n/format";
import { t } from "@/i18n";

type Row = ExerciseUse & { name: string; meta: string };

/** Exercices: every exercise the owner logged, by last use (019 FR-052, ui-routes § Exercices). */
export default function FitnessExercisesPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    let live = true;
    void (async () => {
      const [logs, entries]: [FitnessWorkoutLog[], ExerciseCatalogEntry[]] = await Promise.all([
        getFitnessWorkoutUseCases().then((useCases) => useCases.listWorkouts()),
        loadExerciseCatalog(),
      ]);
      const catalog = new Map(entries.map((entry) => [entry.id, entry]));
      const todayKey = localCalendarDate();
      const next = exercisesByLastUse(logs).map((use) => {
        const entry = catalog.get(use.exerciseId);
        const kind =
          entry === undefined
            ? kindFromHistory(logs, use.exerciseId)
            : { loadType: loadTypeOf(entry), measure: measureOf(entry) };
        const best = bestSetLine(use.lastSets, kind);
        const date = formatCalendarDateFr(use.lastDate, todayKey);
        return {
          ...use,
          name: entry?.nameFr ?? use.nameFrSnapshot,
          meta: best === "" ? date : fillMessage(t("fitness.exercises.lastBest"), { best, date }),
        };
      });
      if (live) setRows(next);
    })();
    return () => {
      live = false;
    };
  }, []);

  const filtered = useMemo(() => {
    if (rows === null) return [];
    const q = normalizeText(query.trim());
    return q === "" ? rows : rows.filter((row) => normalizeText(row.name).includes(q));
  }, [rows, query]);

  return (
    <div className="mx-auto max-w-lg p-4" data-testid="fitness-exercises">
      <DetailBackLink href="/fitness" label={t("fitness.workout.back")} />
      <h1 className="mt-1 mb-3">{t("fitness.exercises.title")}</h1>
      {rows !== null && rows.length === 0 ? (
        <p className="mt-4 text-sourdine" data-testid="fitness-exercises-empty">
          {t("fitness.exercises.empty")}
        </p>
      ) : (
        <input
          type="search"
          className="min-h-11 w-full rounded-control border border-trait bg-carte px-3 text-base"
          placeholder={t("fitness.exercises.search")}
          aria-label={t("fitness.exercises.search")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          data-testid="fitness-exercises-search"
        />
      )}
      <ul className="mt-2">
        {filtered.map((row) => (
          <li
            key={row.exerciseId}
            className="border-b border-trait"
            data-testid="fitness-exercises-row"
          >
            <Link
              href={`/fitness/exercises/${encodeURIComponent(row.exerciseId)}/progression`}
              className="block min-h-11 py-2"
            >
              <span className="block truncate font-semibold text-encre">{row.name}</span>
              <span className="block truncate text-[0.8125rem] text-sourdine">{row.meta}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
