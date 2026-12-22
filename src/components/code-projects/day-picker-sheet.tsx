"use client";

import { useId, useRef, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { t } from "@/i18n";
import { shiftDay } from "./code-projects-format";
import { FIELD_INPUT, Field, fieldBorder } from "./project-sheet";

export type DayPickerSheetProps = {
  open: boolean;
  today: string;
  /** Days already recorded on this project: picking one offers « Voir la note » instead. */
  recordedDays?: ReadonlySet<string>;
  onClose: () => void;
  /** « Noter cette avancée » on a day not recorded yet. */
  onRecord: (day: string) => Promise<void>;
  /** « Voir la note » on a recorded day. */
  onOpenDay?: (day: string) => void;
  /** The day shown first (yesterday by default). */
  initialDay?: string;
  /** 024 « Réalisée un autre jour » / « Changer la date »: the sheet's own title and confirm. */
  title?: string;
  confirmLabel?: string;
  testId?: string;
};

const NO_DAYS: ReadonlySet<string> = new Set();

/**
 * « Autre jour… » (020 FR-008): a native date field, yesterday by default, never after today.
 */
export function DayPickerSheet(props: DayPickerSheetProps) {
  if (!props.open) return null;
  return <DayPickerForm {...props} />;
}

function DayPickerForm({
  today,
  recordedDays = NO_DAYS,
  onClose,
  onRecord,
  onOpenDay,
  initialDay,
  title,
  confirmLabel,
  testId = "project-day-picker",
}: DayPickerSheetProps) {
  const id = useId();
  const formId = `${id}-form`;
  const fieldRef = useRef<HTMLInputElement>(null);
  const [day, setDay] = useState(() => initialDay ?? shiftDay(today, -1));
  const [invalid, setInvalid] = useState(false);
  const [saving, setSaving] = useState(false);
  const recorded = onOpenDay !== undefined && recordedDays.has(day);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today) {
      setInvalid(true);
      fieldRef.current?.focus();
      return;
    }
    if (recorded) {
      onOpenDay?.(day);
      return;
    }
    setSaving(true);
    try {
      await onRecord(day);
      onClose();
    } catch {
      setInvalid(true);
      setSaving(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={title ?? t("codeProjects.dayPicker.title")}
      testId={testId}
      initialFocusRef={fieldRef}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="quiet" onClick={onClose}>
            {t("action.cancel")}
          </Button>
          <Button
            type="submit"
            form={formId}
            disabled={saving}
            variant={recorded ? "secondary" : "primary"}
            data-testid="project-day-picker-confirm"
          >
            {recorded
              ? t("codeProjects.dayPicker.seeNote")
              : (confirmLabel ?? t("codeProjects.dayPicker.confirm"))}
          </Button>
        </div>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="flex flex-col gap-4 pt-1 pb-2">
        <Field
          id={`${id}-day`}
          label={t("codeProjects.dayPicker.label")}
          error={invalid ? t("codeProjects.dayPicker.future") : undefined}
        >
          <input
            ref={fieldRef}
            id={`${id}-day`}
            type="date"
            value={day}
            max={today}
            required
            onChange={(event) => {
              setDay(event.target.value);
              setInvalid(false);
            }}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? `${id}-day-error` : undefined}
            className={`${FIELD_INPUT} ${fieldBorder(invalid)} min-w-[min(11rem,100%)] max-w-full self-start`}
            data-testid="project-day-input"
          />
        </Field>
      </form>
    </Sheet>
  );
}
