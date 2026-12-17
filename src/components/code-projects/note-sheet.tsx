"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";

import { getCodeProgressUseCases } from "@/composition/client";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { CODE_PROGRESS_NOTE_MAX, CodeProgressError } from "@/domain/code-progress";
import { t } from "@/i18n";
import { projectFieldError } from "./code-projects-format";
import { FIELD_INPUT, Field, fieldBorder } from "./project-sheet";

/** The counter shows from 240 characters (ui-routes § Sheets). */
const COUNTER_FROM = 240;

export type NoteTarget = {
  projectId: string;
  day: string;
  note: string | null;
  /**
   * 024 FR-014: false for a day held only by realized ideas (no progress row yet). Saving a note
   * there records the day first; a blank note writes nothing.
   */
  recorded?: boolean;
};

export type NoteFieldProps = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  fieldRef?: RefObject<HTMLTextAreaElement | null>;
};

/** The 280-character note of a day, in Newsreader, with its live counter near the end. */
export function NoteField({ id, value, onChange, invalid = false, fieldRef }: NoteFieldProps) {
  const counterId = `${id}-counter`;
  const showCounter = value.length >= COUNTER_FROM;
  return (
    <Field id={id} label={t("codeProjects.note.label")}>
      <textarea
        ref={fieldRef}
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={t("codeProjects.note.placeholder")}
        rows={3}
        maxLength={CODE_PROGRESS_NOTE_MAX}
        aria-describedby={showCounter ? counterId : undefined}
        className={`${FIELD_INPUT} ${fieldBorder(invalid)} w-full py-2 font-voice text-[17px] leading-[1.45]`}
        data-testid="project-note-input"
      />
      {showCounter ? (
        <p id={counterId} className="text-right text-sm text-sourdine" aria-live="polite">
          {t("codeProjects.note.counter", { count: value.length })}
        </p>
      ) : null}
    </Field>
  );
}

/** Saves `note` on the day; a blank note clears it. */
export async function saveDayNote(target: NoteTarget, note: string): Promise<void> {
  const useCases = await getCodeProgressUseCases();
  if (target.recorded === false) {
    if (note.trim() === "") return;
    // A day held only by ideas: the note records it, so it holds once its ideas leave (FR-014).
    await useCases.recordProgress(target.projectId, target.day);
  }
  await useCases.setNote(target.projectId, target.day, note);
}

export type NoteSheetProps = {
  target: NoteTarget | null;
  /** « 9 déc. »: the day, for « Note du {date} ». */
  dateLabel: string;
  onClose: () => void;
  /** Extra content under the field (the day sheet's « Retirer cette avancée »). */
  extra?: ReactNode;
  /** Title override (the day sheet uses the day's label). */
  title?: string;
  testId?: string;
};

/**
 * « Une note pour ce jour ? » / « Note du 9 déc. » (020 FR-010): a few words about what was
 * done; empty clears it. Saves on the device, offline included.
 */
export function NoteSheet(props: NoteSheetProps) {
  if (props.target === null) return null;
  return (
    <NoteSheetForm
      key={`${props.target.projectId}:${props.target.day}`}
      {...props}
      target={props.target}
    />
  );
}

function NoteSheetForm({
  target,
  dateLabel,
  onClose,
  extra,
  title,
  testId = "project-note-sheet",
}: NoteSheetProps & { target: NoteTarget }) {
  const id = useId();
  const formId = `${id}-form`;
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const [note, setNote] = useState(target.note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await saveDayNote(target, note);
      onClose();
    } catch (caught) {
      setError(
        projectFieldError(caught instanceof CodeProgressError ? caught.code : "save_failed"),
      );
      setSaving(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={
        title ??
        (target.note === null
          ? t("codeProjects.note.title")
          : t("codeProjects.note.editTitle", { date: dateLabel }))
      }
      testId={testId}
      initialFocusRef={fieldRef}
      footer={
        <div className="flex flex-col gap-2">
          {error ? (
            <p role="alert" className="text-sm font-medium text-erreur">
              {error}
            </p>
          ) : null}
          <div className="flex items-center justify-end gap-2">
            <Button variant="quiet" onClick={onClose}>
              {t("action.cancel")}
            </Button>
            <Button type="submit" form={formId} disabled={saving} data-testid="project-note-save">
              {t("action.save")}
            </Button>
          </div>
        </div>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4 pt-1 pb-2">
        <NoteField id={`${id}-note`} value={note} onChange={setNote} fieldRef={fieldRef} />
        {extra}
      </form>
    </Sheet>
  );
}
