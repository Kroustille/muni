"use client";

import { useEffect, useMemo, useState } from "react";
import {
  filterCatalogByMuscle,
  searchCatalogExercises,
  type ExerciseCatalogEntry,
  type MusclesCatalogDocument,
} from "@/domain/fitness/catalog";
import { loadRecentExerciseIds } from "@/application/fitness/recent-exercises";
import { FilterChip } from "@/components/ui/Chip";
import { Sheet } from "@/components/ui/Sheet";
import { t } from "@/i18n";

type ExercisePickerProps = {
  open: boolean;
  onClose: () => void;
  onSelect: (entry: ExerciseCatalogEntry) => void;
};

export function ExercisePicker({ open, onClose, onSelect }: ExercisePickerProps) {
  const [exercises, setExercises] = useState<ExerciseCatalogEntry[]>([]);
  const [muscles, setMuscles] = useState<MusclesCatalogDocument["muscles"]>([]);
  const [query, setQuery] = useState("");
  const [muscleId, setMuscleId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    void Promise.all([
      fetch("/fitness/exercises.catalog.json").then((r) => r.json()),
      fetch("/fitness/muscles.catalog.json").then((r) => r.json()),
    ]).then(([exDoc, musDoc]) => {
      setExercises(exDoc.exercises ?? []);
      setMuscles(musDoc.muscles ?? []);
    });
  }, [open]);

  // Read again at each opening: the exercise picked last time (the caller remembers it in
  // onSelect) then shows under « Récemment utilisés ».
  const recentIds = useMemo(() => (open ? loadRecentExerciseIds() : []), [open]);
  const recent = exercises.filter((e) => recentIds.includes(e.id));

  const filtered = useMemo(() => {
    let list = filterCatalogByMuscle(exercises, muscleId);
    list = searchCatalogExercises(list, query);
    return list;
  }, [exercises, muscleId, query]);

  const pick = (entry: ExerciseCatalogEntry) => {
    onSelect(entry);
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("fitness.picker.title")}
      testId="fitness-exercise-picker"
    >
      <div className="sticky top-0 z-10 -mx-4 flex flex-col gap-2 bg-carte px-4 pb-3">
        <input
          type="search"
          className="min-h-11 w-full rounded-control border border-trait bg-brume px-3 text-base"
          placeholder={t("fitness.picker.search")}
          aria-label={t("fitness.picker.search")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          data-testid="fitness-exercise-search"
        />
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          <FilterChip
            selected={muscleId === null}
            className="shrink-0"
            onClick={() => setMuscleId(null)}
          >
            {t("fitness.picker.allMuscles")}
          </FilterChip>
          {[...muscles]
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((m) => (
              <FilterChip
                key={m.id}
                selected={muscleId === m.id}
                className="shrink-0"
                onClick={() => setMuscleId(m.id)}
              >
                {m.nameFr}
              </FilterChip>
            ))}
        </div>
      </div>
      {recent.length > 0 && query.trim() === "" && muscleId === null && (
        <section className="mb-3">
          <h3 className="surtitre px-2 py-2">{t("fitness.picker.recent")}</h3>
          <ul>
            {recent.map((entry) => (
              <li key={`recent-${entry.id}`}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center rounded-control px-2 text-left hover:bg-brume"
                  onClick={() => pick(entry)}
                >
                  {entry.nameFr}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ul>
        {filtered.map((entry) => (
          <li key={entry.id}>
            <button
              type="button"
              className="flex min-h-11 w-full items-center rounded-control px-2 text-left hover:bg-brume"
              onClick={() => pick(entry)}
            >
              {entry.nameFr}
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
