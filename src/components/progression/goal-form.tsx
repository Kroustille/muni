"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";

import {
  GoalError,
  type GoalErrorCode,
  type GoalInput,
} from "@/application/memories-growth/goal-use-cases";
import { souvenirCalendarDay } from "@/application/memories-growth/souvenir-use-cases";
import { getGoalUseCases } from "@/composition/client";
import { useHideBottomNav } from "@/components/nav-visibility";
import { Button } from "@/components/ui/Button";
import { filterChipClasses } from "@/components/ui/chip-styles";
import {
  goalMetrics,
  goalPeriodKinds,
  goalTargetKinds,
  periodForPreset,
  type Goal,
  type GoalMetric,
  type GoalPeriodKind,
  type GoalTargetKind,
} from "@/domain/goal";
import { t, type MessageKey } from "@/i18n";
import {
  goalErrorMessage,
  goalMetricLabel,
  goalPeriodKindLabel,
  goalPeriodLabel,
} from "./goal-format";

const FIELD_LABEL = "text-[13px] font-semibold text-encre";
const FIELD_INPUT =
  "min-h-11 w-full rounded-control border bg-carte px-3 text-base text-encre placeholder:text-sourdine focus-visible:border-plume focus-visible:outline-2 focus-visible:outline-plume";
const CHOICE_FOCUS =
  "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-plume";

function border(invalid: boolean): string {
  return invalid ? "border-2 border-erreur" : "border-controle";
}

function FieldError({ id, message }: { id: string; message: string | null }) {
  if (message === null) return null;
  return (
    <p id={id} role="alert" className="text-sm font-medium text-erreur">
      {message}
    </p>
  );
}

function Fieldset({
  legend,
  children,
  testId,
}: {
  legend: string;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <fieldset className="flex flex-col gap-2" data-testid={testId}>
      <legend className={`${FIELD_LABEL} mb-2`}>{legend}</legend>
      {children}
    </fieldset>
  );
}

/** Radio drawn as a filter chip (one choice per group). */
function ChoiceChip({
  name,
  checked,
  onChange,
  label,
  testId,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  label: string;
  testId: string;
}) {
  return (
    <label
      className={`${filterChipClasses(checked)} ${CHOICE_FOCUS} cursor-pointer`}
      data-testid={testId}
    >
      <input type="radio" name={name} checked={checked} onChange={onChange} className="sr-only" />
      {label}
    </label>
  );
}

/** Radio drawn as a selectable card with a one-line hint. */
function ChoiceCard({
  name,
  checked,
  onChange,
  label,
  hint,
  testId,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  label: string;
  hint: string;
  testId: string;
}) {
  return (
    <label
      className={`flex cursor-pointer flex-col gap-0.5 rounded-control border px-3.5 py-3 transition-colors duration-150 ${CHOICE_FOCUS} ${
        checked ? "border-plume bg-plume-pale" : "border-trait bg-carte hover:border-sourdine"
      }`}
      data-testid={testId}
    >
      <input type="radio" name={name} checked={checked} onChange={onChange} className="sr-only" />
      <span className={`font-semibold ${checked ? "text-plume" : "text-encre"}`}>{label}</span>
      <span className="text-[13px] text-sourdine">{hint}</span>
    </label>
  );
}

type FormError = GoalErrorCode | "save_failed";

const TITLE_ERRORS: readonly FormError[] = ["title_required", "title_too_long"];
const PERIOD_ERRORS: readonly FormError[] = ["invalid_period", "period_too_long"];
const TARGET_ERRORS: readonly FormError[] = ["target_required", "target_too_large"];

export type GoalFormProps = {
  /** Goal to edit; omit to create one. */
  goal?: Goal;
  /** Called with the saved goal (after the local write). */
  onSaved: (goal: Goal) => void;
  onCancel: () => void;
};

/**
 * New / edit goal (015 T1545, contract ui-routes § Goal form): title, period (Semaine · Mois ·
 * Trimestre · Année · Personnalisée), then how to follow it — counted automatically from what
 * Muni already knows, by check-ins, or simply done. Full screen with a sticky Annuler /
 * Créer bar; the bottom bar is hidden meanwhile (one primary per screen).
 */
export function GoalForm({ goal, onSaved, onCancel }: GoalFormProps) {
  useHideBottomNav(true);
  const id = useId();
  const formId = `${id}-form`;
  const [today] = useState(() => souvenirCalendarDay());
  const defaultPeriod = periodForPreset("month", today);
  const [title, setTitle] = useState(goal?.title ?? "");
  const [periodKind, setPeriodKind] = useState<GoalPeriodKind>(goal?.periodKind ?? "month");
  const [startDate, setStartDate] = useState(goal?.startDate ?? today);
  const [endDate, setEndDate] = useState(goal?.endDate ?? defaultPeriod.endDate);
  const [targetKind, setTargetKind] = useState<GoalTargetKind>(goal?.targetKind ?? "domain_count");
  const [metric, setMetric] = useState<GoalMetric>(goal?.metric ?? "books");
  const [targetCount, setTargetCount] = useState(goal?.targetCount ? String(goal.targetCount) : "");
  const [error, setError] = useState<FormError | null>(null);
  const [saving, setSaving] = useState(false);
  const editing = goal !== undefined;

  const previewPeriod =
    periodKind === "custom"
      ? null
      : goal !== undefined && goal.periodKind === periodKind
        ? goal
        : { periodKind, ...periodForPreset(periodKind, today) };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    const count = targetCount.trim() === "" ? null : Number(targetCount);
    const input: GoalInput = {
      title,
      periodKind,
      ...(periodKind === "custom" ? { startDate, endDate } : {}),
      targetKind,
      metric: targetKind === "domain_count" ? metric : null,
      targetCount: targetKind === "done" ? null : count,
    };
    try {
      const useCases = await getGoalUseCases();
      const saved = editing
        ? await useCases.updateGoal(goal.id, input)
        : await useCases.createGoal(input);
      onSaved(saved);
    } catch (caught) {
      setError(caught instanceof GoalError ? caught.code : "save_failed");
      setSaving(false);
    }
  }

  const errorIn = (codes: readonly FormError[]) =>
    error !== null && codes.includes(error) ? goalErrorMessage(error as GoalErrorCode) : null;
  const titleError = errorIn(TITLE_ERRORS);
  const periodError = errorIn(PERIOD_ERRORS);
  const metricError = errorIn(["metric_required"]);
  const targetError = errorIn(TARGET_ERRORS);
  const generalError =
    error === null || titleError || periodError || metricError || targetError
      ? null
      : goalErrorMessage(error);

  return (
    <>
      <main className="mx-auto w-full max-w-2xl px-4 pt-4 pb-6 md:pt-8">
        <h1 className="mb-5 text-2xl leading-[1.1]">
          {t(editing ? "progression.goals.form.editTitle" : "progression.goals.form.title")}
        </h1>
        <form
          id={formId}
          onSubmit={(event) => void submit(event)}
          noValidate
          className="flex flex-col gap-6"
          data-testid="goal-form"
        >
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-title`} className={FIELD_LABEL}>
              {t("field.title")}
            </label>
            <input
              id={`${id}-title`}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={t("progression.goals.field.titlePlaceholder")}
              maxLength={200}
              autoComplete="off"
              aria-invalid={titleError ? true : undefined}
              aria-describedby={titleError ? `${id}-title-error` : undefined}
              className={`${FIELD_INPUT} ${border(titleError !== null)}`}
              data-testid="goal-title"
            />
            <FieldError id={`${id}-title-error`} message={titleError} />
          </div>

          <Fieldset legend={t("progression.goals.field.period")} testId="goal-period">
            <div className="flex flex-wrap gap-2">
              {goalPeriodKinds.map((kind) => (
                <ChoiceChip
                  key={kind}
                  name={`${id}-period`}
                  checked={periodKind === kind}
                  onChange={() => setPeriodKind(kind)}
                  label={goalPeriodKindLabel(kind)}
                  testId={`goal-period-${kind}`}
                />
              ))}
            </div>
            {previewPeriod !== null ? (
              <p className="text-sm text-sourdine" data-testid="goal-period-preview">
                {goalPeriodLabel(previewPeriod, today)}
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`${id}-start`} className={FIELD_LABEL}>
                    {t("progression.goals.field.start")}
                  </label>
                  <input
                    id={`${id}-start`}
                    type="date"
                    value={startDate}
                    onChange={(event) => setStartDate(event.target.value)}
                    className={`${FIELD_INPUT} ${border(periodError !== null)}`}
                    data-testid="goal-start"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor={`${id}-end`} className={FIELD_LABEL}>
                    {t("progression.goals.field.end")}
                  </label>
                  <input
                    id={`${id}-end`}
                    type="date"
                    value={endDate}
                    min={startDate}
                    onChange={(event) => setEndDate(event.target.value)}
                    className={`${FIELD_INPUT} ${border(periodError !== null)}`}
                    data-testid="goal-end"
                  />
                </div>
              </div>
            )}
            <FieldError id={`${id}-period-error`} message={periodError} />
          </Fieldset>

          <Fieldset legend={t("progression.goals.field.type")} testId="goal-type">
            <div className="flex flex-col gap-2">
              {goalTargetKinds.map((kind) => (
                <ChoiceCard
                  key={kind}
                  name={`${id}-type`}
                  checked={targetKind === kind}
                  onChange={() => setTargetKind(kind)}
                  label={t(`progression.goals.type.${kind}` as MessageKey)}
                  hint={t(`progression.goals.type.${kind}.hint` as MessageKey)}
                  testId={`goal-type-${kind}`}
                />
              ))}
            </div>
          </Fieldset>

          {targetKind === "domain_count" ? (
            <Fieldset legend={t("progression.goals.field.metric")} testId="goal-metric">
              <div className="flex flex-wrap gap-2">
                {goalMetrics.map((value) => (
                  <ChoiceChip
                    key={value}
                    name={`${id}-metric`}
                    checked={metric === value}
                    onChange={() => setMetric(value)}
                    label={goalMetricLabel(value)}
                    testId={`goal-metric-${value}`}
                  />
                ))}
              </div>
              {metric === "movies" ? (
                <p className="text-sm text-sourdine">{t("progression.goals.metric.movies.hint")}</p>
              ) : null}
              <FieldError id={`${id}-metric-error`} message={metricError} />
            </Fieldset>
          ) : null}

          {targetKind !== "done" ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-target`} className={FIELD_LABEL}>
                {t("progression.goals.field.target")}
              </label>
              <input
                id={`${id}-target`}
                type="number"
                inputMode="numeric"
                min={1}
                max={9999}
                step={1}
                value={targetCount}
                onChange={(event) => setTargetCount(event.target.value)}
                placeholder="3"
                aria-invalid={targetError ? true : undefined}
                aria-describedby={targetError ? `${id}-target-error` : undefined}
                className={`${FIELD_INPUT} ${border(targetError !== null)} max-w-40 tabular-nums`}
                data-testid="goal-target"
              />
              <FieldError id={`${id}-target-error`} message={targetError} />
            </div>
          ) : null}
        </form>
      </main>
      <div
        className="sticky bottom-0 z-20 border-t border-trait bg-carte px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        data-testid="goal-form-bar"
        data-action-bar=""
      >
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-2">
          {generalError ? (
            <p role="alert" className="text-sm font-medium text-erreur">
              {generalError}
            </p>
          ) : null}
          <div className="flex gap-3">
            <Button
              variant="secondary"
              className="flex-1"
              onClick={onCancel}
              data-testid="goal-cancel"
            >
              {t("action.cancel")}
            </Button>
            <Button
              type="submit"
              form={formId}
              className="flex-1"
              disabled={saving}
              data-testid="goal-submit"
            >
              {t(editing ? "action.save" : "progression.goals.form.submit")}
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
