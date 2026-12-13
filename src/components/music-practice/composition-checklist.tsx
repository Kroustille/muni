"use client";

import { Check, Plus, X } from "lucide-react";

import {
  OWN_ITEMS_PER_STAGE,
  ownItemCount,
  stageItems,
  stageProgress,
  type CompositionChecklist as Checklist,
} from "@/domain/music-practice/composition-checklist";
import type { CompositionStage } from "@/domain/music-practice/composition-stage";
import { IconButton } from "@/components/ui/IconButton";
import { t } from "@/i18n";
import { checklistLabel, fill } from "./composition-format";

/** « 2 sur 4 » of a stage. */
export function progressText(checklist: Checklist, stage: CompositionStage): string {
  const { done, total } = stageProgress(checklist, stage);
  return fill(t("musicPractice.stage.progress"), { done, total });
}

/**
 * The checklist of one stage (FR-013–FR-016): each item a toggle button (`aria-pressed`), own
 * items with « Supprimer ce point », « + Ajouter un point » up to five own items. « Sorti » has
 * no checklist.
 */
export function CompositionChecklist({
  checklist,
  stage,
  onToggle,
  onRemove,
  onAdd,
  testIdPrefix = "composition-check",
}: {
  checklist: Checklist;
  stage: CompositionStage;
  onToggle: (key: string) => void;
  onRemove: (ownId: string) => void;
  onAdd: () => void;
  testIdPrefix?: string;
}) {
  if (stage === "released") return null;
  const items = stageItems(checklist, stage);
  const { done, total } = stageProgress(checklist, stage);
  const canAdd = ownItemCount(checklist, stage) < OWN_ITEMS_PER_STAGE;
  return (
    <div className="flex flex-col">
      <ul className="flex flex-col">
        {items.map((item) => (
          <li key={item.key} className="flex items-center gap-1">
            <button
              type="button"
              aria-pressed={item.done}
              onClick={() => onToggle(item.key)}
              className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-control px-1 text-left transition-colors duration-150 hover:bg-brume"
              data-testid={`${testIdPrefix}-${item.key}`}
            >
              <span
                aria-hidden
                className={`flex size-5 shrink-0 items-center justify-center rounded-[6px] border-2 ${
                  item.done ? "border-musique bg-musique text-carte" : "border-trait bg-carte"
                }`}
              >
                {item.done ? <Check className="size-3.5" strokeWidth={3} /> : null}
              </span>
              <span className={`min-w-0 break-words ${item.done ? "text-sourdine" : "text-encre"}`}>
                {checklistLabel(item)}
              </span>
            </button>
            {item.own ? (
              <IconButton
                label={t("musicPractice.checklist.remove")}
                icon={<X className="size-4" strokeWidth={2} />}
                onClick={() => onRemove(item.key)}
                data-testid={`${testIdPrefix}-remove-${item.key}`}
              />
            ) : null}
          </li>
        ))}
      </ul>
      {total > 0 && done === total ? (
        <p className="px-1 py-1 text-sm text-sourdine" data-testid={`${testIdPrefix}-all-done`}>
          {t("musicPractice.stage.allDone")}
        </p>
      ) : null}
      {canAdd ? (
        <button
          type="button"
          onClick={onAdd}
          className="-ml-1 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-control px-2 font-semibold text-plume transition-colors duration-150 hover:bg-plume-pale"
          data-testid={`${testIdPrefix}-add`}
        >
          <Plus className="size-4" strokeWidth={2} aria-hidden />
          {t("musicPractice.checklist.add")}
        </button>
      ) : null}
    </div>
  );
}
