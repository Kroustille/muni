"use client";

import { useId, useState, type FormEvent } from "react";

import { GoalError, type GoalErrorCode } from "@/application/memories-growth/goal-use-cases";
import { getGoalUseCases } from "@/composition/client";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import type { Goal } from "@/domain/goal";
import { t } from "@/i18n";
import { goalErrorMessage } from "./goal-format";

const FIELD_LABEL = "text-[13px] font-semibold text-encre";
const FIELD_INPUT =
  "min-h-11 rounded-control border bg-carte px-3 text-base text-encre placeholder:text-sourdine focus-visible:border-plume focus-visible:outline-2 focus-visible:outline-plume";

function border(invalid: boolean): string {
  return invalid ? "border-2 border-erreur" : "border-controle";
}

type SheetError = GoalErrorCode | "save_failed";

function errorOf(caught: unknown): SheetError {
  return caught instanceof GoalError ? caught.code : "save_failed";
}

/** « + Check-in » (FR-015): a dated step with an optional note; closes after the local write. */
export function GoalCheckinSheet({
  open,
  goal,
  today,
  onClose,
}: {
  open: boolean;
  goal: Goal;
  today: string;
  onClose: () => void;
}) {
  if (!open) return null;
  return <CheckinForm goal={goal} today={today} onClose={onClose} />;
}

function CheckinForm({ goal, today, onClose }: { goal: Goal; today: string; onClose: () => void }) {
  const id = useId();
  const formId = `${id}-form`;
  const lastDay = goal.endDate < today ? goal.endDate : today;
  const [occurredOn, setOccurredOn] = useState(lastDay);
  const [note, setNote] = useState("");
  const [error, setError] = useState<SheetError | null>(null);
  const [saving, setSaving] = useState(false);
  const dateError =
    error === "invalid_date" || error === "future_date" || error === "outside_period";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await (await getGoalUseCases()).addCheckin(goal.id, { occurredOn, note });
      onClose();
    } catch (caught) {
      setError(errorOf(caught));
      setSaving(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t("progression.goals.checkin.title")}
      testId="goal-checkin-sheet"
      footer={
        <div className="flex flex-col gap-2">
          {error !== null && !dateError ? (
            <p role="alert" className="text-sm font-medium text-erreur">
              {goalErrorMessage(error)}
            </p>
          ) : null}
          <Button
            type="submit"
            form={formId}
            fullWidth
            disabled={saving}
            data-testid="goal-checkin-submit"
          >
            {t("progression.goals.checkin.submit")}
          </Button>
        </div>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-4 pt-1 pb-2"
      >
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-date`} className={FIELD_LABEL}>
            {t("progression.goals.checkin.date")}
          </label>
          <input
            id={`${id}-date`}
            type="date"
            value={occurredOn}
            min={goal.startDate}
            max={lastDay}
            onChange={(event) => setOccurredOn(event.target.value)}
            aria-invalid={dateError || undefined}
            aria-describedby={dateError ? `${id}-date-error` : undefined}
            className={`${FIELD_INPUT} ${border(dateError)} min-w-44 self-start`}
            data-testid="goal-checkin-date"
          />
          {dateError ? (
            <p id={`${id}-date-error`} role="alert" className="text-sm font-medium text-erreur">
              {goalErrorMessage(error)}
            </p>
          ) : null}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-note`} className={FIELD_LABEL}>
            {t("progression.goals.checkin.note")}
          </label>
          <textarea
            id={`${id}-note`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder={t("progression.goals.checkin.notePlaceholder")}
            rows={3}
            maxLength={1_000}
            className={`${FIELD_INPUT} ${border(error === "note_too_long")} w-full py-2 font-voice text-[17px] leading-[1.45]`}
            data-testid="goal-checkin-note"
          />
        </div>
      </form>
    </Sheet>
  );
}

/** « Ta réflexion » (FR-016): the user's own words, at any time; blank clears it. */
export function GoalReflectionSheet({
  open,
  goal,
  onClose,
  onSaved,
}: {
  open: boolean;
  goal: Goal;
  onClose: () => void;
  onSaved: () => void;
}) {
  if (!open) return null;
  return <ReflectionForm goal={goal} onClose={onClose} onSaved={onSaved} />;
}

function ReflectionForm({
  goal,
  onClose,
  onSaved,
}: {
  goal: Goal;
  onClose: () => void;
  onSaved: () => void;
}) {
  const id = useId();
  const formId = `${id}-form`;
  const [text, setText] = useState(goal.reflection ?? "");
  const [error, setError] = useState<SheetError | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await (await getGoalUseCases()).saveReflection(goal.id, text);
      onSaved();
      onClose();
    } catch (caught) {
      setError(errorOf(caught));
      setSaving(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t("progression.goals.reflection.title")}
      testId="goal-reflection-sheet"
      footer={
        <div className="flex flex-col gap-2">
          {error !== null ? (
            <p role="alert" className="text-sm font-medium text-erreur">
              {goalErrorMessage(error)}
            </p>
          ) : null}
          <Button
            type="submit"
            form={formId}
            fullWidth
            disabled={saving}
            data-testid="goal-reflection-submit"
          >
            {t("action.save")}
          </Button>
        </div>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-2 pt-1 pb-2"
      >
        <label htmlFor={`${id}-text`} className="text-sm text-sourdine">
          {t("progression.goals.reflection.promptHint")}
        </label>
        <textarea
          id={`${id}-text`}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={t("progression.goals.reflection.placeholder")}
          rows={6}
          maxLength={5_000}
          className={`${FIELD_INPUT} ${border(error === "reflection_too_long")} w-full py-2 font-voice text-[17px] leading-[1.45]`}
          data-testid="goal-reflection-text"
        />
      </form>
    </Sheet>
  );
}
