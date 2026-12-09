"use client";

import type { ItemStatus } from "@/domain/item";
import { SegmentedTabList } from "@/components/ui/SegmentedTabs";
import { t, type MessageKey } from "@/i18n";

export function statusLabel(status: ItemStatus): string {
  return t(`status.${status}` as MessageKey);
}

/** The optional second tap after an add: À lire · En cours · Lu (per type, ui-routes). */
export function StatusChoice({
  choices,
  value,
  onChange,
}: {
  choices: readonly ItemStatus[];
  value: ItemStatus | null;
  onChange: (status: ItemStatus) => void;
}) {
  if (choices.length === 0) return null;
  const current = value !== null && choices.includes(value) ? value : choices[0]!;
  return (
    <div data-testid="quick-add-status">
      <SegmentedTabList
        label={t("quickAdd.status")}
        value={current}
        onChange={(next) => {
          if (next !== current) onChange(next);
        }}
        options={choices.map((status) => ({
          value: status,
          label: statusLabel(status),
          testId: `quick-add-status-${status}`,
        }))}
      />
    </div>
  );
}
