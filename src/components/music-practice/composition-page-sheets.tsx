"use client";

import {
  Archive,
  ArchiveRestore,
  CircleCheck,
  CirclePause,
  CirclePlay,
  Pencil,
  Pin,
  PinOff,
  RotateCcw,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { useState, type FormEvent } from "react";

import { addDays } from "@/domain/music-practice/composition-day";
import { OWN_LABEL_MAX } from "@/domain/music-practice/composition-checklist";
import {
  RELEASE_MAX_DAYS_AHEAD,
  validateReleaseDate,
  type CompositionStage,
  type LifeStatus,
} from "@/domain/music-practice/composition-stage";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { TextField } from "@/components/ui/TextField";
import { t, type MessageKey } from "@/i18n";
import { fill, stageLabel } from "./composition-format";

export type CompositionMenuAction =
  | "pin"
  | "unpin"
  | "pause"
  | "resume"
  | "finish"
  | "reopen"
  | "archive"
  | "unarchive"
  | "rename"
  | "delete";

const LABEL: Record<CompositionMenuAction, MessageKey> = {
  pin: "musicPractice.composition.menu.pin",
  unpin: "musicPractice.composition.menu.unpin",
  pause: "musicPractice.composition.menu.pause",
  resume: "musicPractice.composition.menu.resume",
  finish: "musicPractice.composition.menu.finish",
  reopen: "musicPractice.composition.menu.reopen",
  archive: "musicPractice.composition.menu.archive",
  unarchive: "musicPractice.composition.menu.unarchive",
  rename: "musicPractice.composition.menu.rename",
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
  rename: Pencil,
  delete: Trash2,
};

/** Only the actions valid for the status (ui-routes § « ⋯ » menu). */
export function menuActions(status: LifeStatus, pinned: boolean): CompositionMenuAction[] {
  const actions: CompositionMenuAction[] = [];
  if (status === "in_progress") actions.push(pinned ? "unpin" : "pin", "pause", "finish");
  if (status === "paused") actions.push("resume", "finish");
  if (status === "finished") actions.push("reopen");
  actions.push(status === "archived" ? "unarchive" : "archive", "rename", "delete");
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

/** « Date de sortie »: past days, or a scheduled release within the coming year (FR-007a). */
export function ReleaseSheet({
  open,
  today,
  onSave,
  onClose,
}: {
  open: boolean;
  today: string;
  onSave: (releasedOn: string) => void;
  onClose: () => void;
}) {
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string | undefined>();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (date === "") return;
    if (validateReleaseDate(date, today) !== null) {
      setError(t("musicPractice.release.tooFar"));
      return;
    }
    onSave(date);
  };
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("musicPractice.release.title")}
      testId="release-sheet"
      footer={
        <Button fullWidth type="submit" form="release-form" data-testid="release-submit">
          {t("action.save")}
        </Button>
      }
    >
      <form id="release-form" noValidate onSubmit={submit} className="flex flex-col gap-3 pb-2">
        <TextField
          type="date"
          label={t("musicPractice.release.title")}
          value={date}
          max={addDays(today, RELEASE_MAX_DAYS_AHEAD)}
          onChange={(event) => {
            setDate(event.target.value);
            setError(undefined);
          }}
          error={error}
          required
          data-testid="release-date"
        />
      </form>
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
          label={fill(t("musicPractice.checklist.addTitle"), {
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

/** One text field and « Enregistrer »: the title (« Renommer »). */
export function TextSheet({
  open,
  title,
  label,
  initial,
  maxLength,
  testId,
  onSave,
  onClose,
}: {
  open: boolean;
  title: string;
  label: string;
  initial: string;
  maxLength: number;
  testId: string;
  onSave: (value: string) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState(initial);
  const formId = `${testId}-form`;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      testId={testId}
      footer={
        <Button fullWidth type="submit" form={formId} data-testid={`${testId}-submit`}>
          {t("action.save")}
        </Button>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault();
          onSave(value);
        }}
        className="flex flex-col gap-3 pb-2"
      >
        <TextField
          label={label}
          value={value}
          maxLength={maxLength}
          onChange={(event) => setValue(event.target.value)}
          className="text-base"
          data-testid={`${testId}-input`}
        />
      </form>
    </Sheet>
  );
}

/** « Terminée le … · Modifier »: a past day, never after today. */
export function DaySheet({
  open,
  title,
  initial,
  today,
  testId,
  onSave,
  onClose,
}: {
  open: boolean;
  title: string;
  initial: string;
  today: string;
  testId: string;
  onSave: (day: string) => void;
  onClose: () => void;
}) {
  const [day, setDay] = useState(initial);
  const [error, setError] = useState<string | undefined>();
  const formId = `${testId}-form`;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      testId={testId}
      footer={
        <Button fullWidth type="submit" form={formId} data-testid={`${testId}-submit`}>
          {t("action.save")}
        </Button>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (day === "") return;
          if (day > today) {
            setError(t("musicPractice.validation.dateFuture"));
            return;
          }
          onSave(day);
        }}
        className="flex flex-col gap-3 pb-2"
      >
        <TextField
          type="date"
          label={title}
          value={day}
          max={today}
          onChange={(event) => {
            setDay(event.target.value);
            setError(undefined);
          }}
          error={error}
          data-testid={`${testId}-input`}
        />
      </form>
    </Sheet>
  );
}
