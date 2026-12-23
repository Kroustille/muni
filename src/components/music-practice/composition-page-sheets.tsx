"use client";

import {
  Archive,
  ArchiveRestore,
  CircleCheck,
  CirclePause,
  CirclePlay,
  Pin,
  PinOff,
  RotateCcw,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { useState, type FormEvent } from "react";

import { OWN_LABEL_MAX } from "@/domain/music-practice/composition-checklist";
import type { CompositionStage, LifeStatus } from "@/domain/music-practice/composition-stage";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { TextField } from "@/components/ui/TextField";
import { t, type MessageKey } from "@/i18n";
import { stageLabel } from "./composition-format";

export type CompositionMenuAction =
  "pin" | "unpin" | "pause" | "resume" | "finish" | "reopen" | "archive" | "unarchive" | "delete";

const LABEL: Record<CompositionMenuAction, MessageKey> = {
  pin: "musicPractice.composition.menu.pin",
  unpin: "musicPractice.composition.menu.unpin",
  pause: "musicPractice.composition.menu.pause",
  resume: "musicPractice.composition.menu.resume",
  finish: "musicPractice.composition.menu.finish",
  reopen: "musicPractice.composition.menu.reopen",
  archive: "musicPractice.composition.menu.archive",
  unarchive: "musicPractice.composition.menu.unarchive",
  delete: "musicPractice.composition.menu.delete",
};

const ICON: Record<CompositionMenuAction, LucideIcon> = {
  pin: Pin,
  unpin: PinOff,
  pause: CirclePause,
  resume: CirclePlay,
  finish: CircleCheck,
  reopen: RotateCcw,
  archive: Archive,
  unarchive: ArchiveRestore,
  delete: Trash2,
};

/** Only the actions valid for the status (ui-routes § « ⋯ » menu). */
export function menuActions(status: LifeStatus, pinned: boolean): CompositionMenuAction[] {
  const actions: CompositionMenuAction[] = [];
  if (status === "in_progress") actions.push(pinned ? "unpin" : "pin", "pause", "finish");
  if (status === "paused") actions.push("resume", "finish");
  if (status === "finished") actions.push("reopen");
  actions.push(status === "archived" ? "unarchive" : "archive", "delete");
  return actions;
}

const ROW =
  "flex min-h-12 w-full items-center gap-3 rounded-control px-2 text-left font-semibold transition-colors duration-150 hover:bg-brume";

export function CompositionMenuSheet({
  open,
  title,
  actions,
  onAction,
  onClose,
}: {
  open: boolean;
  title: string;
  actions: readonly CompositionMenuAction[];
  onAction: (action: CompositionMenuAction) => void;
  onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title} testId="composition-menu-sheet">
      <ul className="flex flex-col gap-1 pb-2">
        {actions.map((action) => {
          const Icon = ICON[action];
          return (
            <li key={action}>
              <button
                type="button"
                className={`${ROW} ${action === "delete" ? "text-sourdine" : "text-encre"}`}
                onClick={() => {
                  onClose();
                  onAction(action);
                }}
                data-testid={`composition-menu-${action}`}
              >
                <span aria-hidden className="inline-flex text-sourdine">
                  <Icon className="size-5" strokeWidth={1.75} />
                </span>
                {t(LABEL[action])}
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

/** « Nouveau point pour {étape} » (FR-014). */
export function AddItemSheet({
  stage,
  onSave,
  onClose,
}: {
  stage: CompositionStage | null;
  onSave: (stage: CompositionStage, label: string) => void;
  onClose: () => void;
}) {
  const [label, setLabel] = useState("");
  const [error, setError] = useState<string | undefined>();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (stage === null) return;
    const trimmed = label.trim();
    if (trimmed === "") return;
    if (trimmed.length > OWN_LABEL_MAX) {
      setError(t("musicPractice.checklist.tooLong"));
      return;
    }
    onSave(stage, trimmed);
    setLabel("");
  };
  return (
    <Sheet
      open={stage !== null}
      onClose={onClose}
      title={t("musicPractice.checklist.add")}
      testId="check-add-sheet"
      footer={
        <Button fullWidth type="submit" form="check-add-form" data-testid="check-add-submit">
          {t("action.add")}
        </Button>
      }
    >
      <form id="check-add-form" onSubmit={submit} className="flex flex-col gap-3 pb-2">
        <TextField
          label={t("musicPractice.checklist.addTitle", {
            stage: stage === null ? "" : stageLabel(stage),
          })}
          value={label}
          onChange={(event) => {
            setLabel(event.target.value);
            setError(undefined);
          }}
          error={error}
          className="text-base"
          data-testid="check-add-label"
        />
      </form>
    </Sheet>
  );
}
