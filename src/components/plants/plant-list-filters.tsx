"use client";

import type { PlantLocationTag } from "@/domain/plant";
import { FilterChip } from "@/components/ui/Chip";
import { t, type MessageKey } from "@/i18n";

export type PlantListFilterValue = "all" | PlantLocationTag | "potager";

export type PlantListFiltersProps = {
  value: PlantListFilterValue;
  onChange: (value: PlantListFilterValue) => void;
};

const CHIPS: { value: PlantListFilterValue; labelKey: MessageKey }[] = [
  { value: "all", labelKey: "plants.filter.all" },
  { value: "indoor", labelKey: "plants.filter.indoor" },
  { value: "outdoor", labelKey: "plants.filter.outdoor" },
  { value: "both", labelKey: "plants.filter.both" },
  { value: "potager", labelKey: "plants.filter.potager" },
];

export function PlantListFilters({ value, onChange }: PlantListFiltersProps) {
  return (
    <div
      role="group"
      aria-label={t("plants.filter.label")}
      className="flex flex-wrap gap-2"
      data-testid="plant-list-filters"
    >
      {CHIPS.map((chip) => (
        <FilterChip
          key={chip.value}
          selected={value === chip.value}
          data-testid={`plant-filter-${chip.value}`}
          onClick={() => onChange(chip.value)}
        >
          {t(chip.labelKey)}
        </FilterChip>
      ))}
    </div>
  );
}

export function plantMatchesFilter(
  locationTag: PlantLocationTag,
  filter: PlantListFilterValue,
): boolean {
  if (filter === "all") return true;
  if (filter === "potager") return locationTag === "outdoor" || locationTag === "both";
  return locationTag === filter;
}
