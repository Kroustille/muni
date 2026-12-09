"use client";

import { statusesFor, type ItemStatus } from "@/domain/item";
import { FilterChip } from "@/components/ui/Chip";
import { t, type MessageKey } from "@/i18n";

export type StatusFilterValue = "all" | ItemStatus;

export type StatusFilterProps = {
  itemType: "book" | "movie" | "music_track";
  value: StatusFilterValue;
  onChange: (value: StatusFilterValue) => void;
};

export function StatusFilter({ itemType, value, onChange }: StatusFilterProps) {
  const options: { value: StatusFilterValue; label: string }[] = [
    { value: "all", label: t("status.all") },
    ...statusesFor(itemType).map((status) => ({
      value: status as ItemStatus,
      label: t(`status.${status}` as MessageKey),
    })),
  ];

  return (
    <div className="mb-4 flex flex-wrap gap-2">
      {options.map((option) => (
        <FilterChip
          key={option.value}
          selected={value === option.value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </FilterChip>
      ))}
    </div>
  );
}
