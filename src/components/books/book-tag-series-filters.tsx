"use client";

import type { BookTagSeriesFilter } from "@/application/books/book-library-filters";
import { FilterChip } from "@/components/ui/Chip";
import { t } from "@/i18n";

export type BookTagSeriesFiltersProps = {
  value: BookTagSeriesFilter;
  onChange: (value: BookTagSeriesFilter) => void;
  tags: readonly string[];
  seriesNames: readonly string[];
};

export function BookTagSeriesFilters({
  value,
  onChange,
  tags,
  seriesNames,
}: BookTagSeriesFiltersProps) {
  if (tags.length === 0 && seriesNames.length === 0) return null;

  return (
    <div className="mb-4 flex flex-col gap-3">
      {tags.length > 0 ? (
        <div className="flex flex-col gap-2">
          <span className="text-sm text-muted">{t("books.filter.tag")}</span>
          <div className="flex flex-wrap gap-2">
            <FilterChip selected={!value.tag} onClick={() => onChange({ ...value, tag: null })}>
              {t("status.all")}
            </FilterChip>
            {tags.map((tag) => (
              <FilterChip
                key={tag}
                selected={value.tag === tag}
                onClick={() => onChange({ ...value, tag })}
              >
                {tag}
              </FilterChip>
            ))}
          </div>
        </div>
      ) : null}
      {seriesNames.length > 0 ? (
        <div className="flex flex-col gap-2">
          <span className="text-sm text-muted">{t("books.filter.series")}</span>
          <div className="flex flex-wrap gap-2">
            <FilterChip
              selected={!value.seriesName}
              onClick={() => onChange({ ...value, seriesName: null })}
            >
              {t("status.all")}
            </FilterChip>
            {seriesNames.map((name) => (
              <FilterChip
                key={name}
                selected={value.seriesName === name}
                onClick={() => onChange({ ...value, seriesName: name })}
              >
                {name}
              </FilterChip>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
