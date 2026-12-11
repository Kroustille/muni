"use client";

import type { ReactNode } from "react";
import { Sheet } from "@/components/ui/Sheet";

export type SheetAction = {
  label: string;
  icon: ReactNode;
  onSelect: () => void;
  testId?: string;
  /** Delete reads quieter than the rest (no red: it can be undone). */
  quiet?: boolean;
};

const ROW =
  "flex min-h-12 w-full items-center gap-3 rounded-control px-2 text-left font-semibold transition-colors duration-150 hover:bg-brume";

/**
 * The « ⋯ » choices of a séance, a workout, a set or an exercise (019 ui-routes). Same rows as
 * the list action sheet; each choice closes the sheet first.
 */
export function ActionsSheet({
  open,
  title,
  actions,
  onClose,
  testId,
}: {
  open: boolean;
  title: string;
  actions: SheetAction[];
  onClose: () => void;
  testId?: string;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title} testId={testId}>
      <ul className="flex flex-col gap-1 pb-2">
        {actions.map((action) => (
          <li key={action.label}>
            <button
              type="button"
              data-testid={action.testId}
              className={`${ROW} ${action.quiet === true ? "text-sourdine" : "text-encre"}`}
              onClick={() => {
                onClose();
                action.onSelect();
              }}
            >
              <span aria-hidden className="inline-flex text-sourdine">
                {action.icon}
              </span>
              {action.label}
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
