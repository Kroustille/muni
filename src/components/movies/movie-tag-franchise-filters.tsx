"use client";

import type { MovieTagFranchiseFilter } from "@/application/movies/movie-library-filters";
import { FilterChip } from "@/components/ui/Chip";
import { t } from "@/i18n";

export type MovieTagFranchiseFiltersProps = {
  value: MovieTagFranchiseFilter;
  onChange: (value: MovieTagFranchiseFilter) => void;
  tags: readonly string[];
  franchiseNames: readonly string[];
};

export function MovieTagFranchiseFilters({
  value,
  onChange,
  tags,
  franchiseNames,
}: MovieTagFranchiseFiltersProps) {
  if (tags.length === 0 && franchiseNames.length === 0) return null;

  return (
    <div className="mb-4 flex flex-col gap-3">
      {tags.length > 0 ? (
        <div className="flex flex-col gap-2">
          <span className="text-sm text-muted">{t("movies.filter.tag")}</span>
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
      {franchiseNames.length > 0 ? (
        <div className="flex flex-col gap-2">
          <span className="text-sm text-muted">{t("movies.filter.franchise")}</span>
          <div className="flex flex-wrap gap-2">
            <FilterChip
              selected={!value.franchiseName}
              onClick={() => onChange({ ...value, franchiseName: null })}
            >
              {t("status.all")}
            </FilterChip>
            {franchiseNames.map((name) => (
              <FilterChip
                key={name}
                selected={value.franchiseName === name}
                onClick={() => onChange({ ...value, franchiseName: name })}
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
