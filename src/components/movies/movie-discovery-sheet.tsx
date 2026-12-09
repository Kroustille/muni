"use client";

import type { MovieDiscoveryFilter } from "@/application/movies/discovery-filters";
import { collectLibraryTags } from "@/application/movies/movie-library-filters";
import {
  BOOK_MOODS,
  BOOK_PACES,
  statusesFor,
  type BookMood,
  type BookPace,
  type Item,
  type ItemStatus,
} from "@/domain/item";
import { FilterChip } from "@/components/ui/Chip";
import { Select } from "@/components/ui/Select";
import { Sheet } from "@/components/ui/Sheet";
import { t, type MessageKey } from "@/i18n";

export type MovieDiscoverySheetProps = {
  open: boolean;
  onClose: () => void;
  value: MovieDiscoveryFilter;
  onChange: (value: MovieDiscoveryFilter) => void;
  libraryMovies: readonly Item[];
};

const statusOptions = [
  { value: "", label: t("status.all") },
  ...statusesFor("movie").map((status) => ({
    value: status,
    label: t(`status.${status}` as MessageKey),
  })),
];

const moodOptions = [
  { value: "", label: t("status.all") },
  ...BOOK_MOODS.map((value) => ({
    value,
    label: t(`books.mood.${value}` as MessageKey),
  })),
];

const paceOptions = [
  { value: "", label: t("status.all") },
  ...BOOK_PACES.map((value) => ({
    value,
    label: t(`movies.pace.${value}` as MessageKey),
  })),
];

export function MovieDiscoverySheet({
  open,
  onClose,
  value,
  onChange,
  libraryMovies,
}: MovieDiscoverySheetProps) {
  const tags = collectLibraryTags(libraryMovies);
  const selectedTags = value.tags ?? [];

  const toggleTag = (tag: string) => {
    const next = selectedTags.includes(tag)
      ? selectedTags.filter((entry) => entry !== tag)
      : [...selectedTags, tag];
    onChange({ ...value, tags: next });
  };

  return (
    <Sheet open={open} onClose={onClose} title={t("movies.discovery.filters")}>
      <div className="flex flex-col gap-4">
        <Select
          label={t("field.status")}
          options={statusOptions}
          value={value.status ?? ""}
          onChange={(event) =>
            onChange({
              ...value,
              status: (event.target.value || null) as ItemStatus | null,
            })
          }
        />
        <Select
          label={t("movies.discovery.mood")}
          options={moodOptions}
          value={value.mood ?? ""}
          onChange={(event) =>
            onChange({
              ...value,
              mood: (event.target.value || null) as BookMood | null,
            })
          }
        />
        <Select
          label={t("movies.discovery.pace")}
          options={paceOptions}
          value={value.pace ?? ""}
          onChange={(event) =>
            onChange({
              ...value,
              pace: (event.target.value || null) as BookPace | null,
            })
          }
        />
        {tags.length > 0 ? (
          <div className="flex flex-col gap-2">
            <span className="text-sm text-muted">{t("movies.tags")}</span>
            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => (
                <FilterChip
                  key={tag}
                  selected={selectedTags.includes(tag)}
                  onClick={() => toggleTag(tag)}
                >
                  {tag}
                </FilterChip>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
}
