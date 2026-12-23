"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/Button";
import { FilterChip } from "@/components/ui/Chip";
import { SegmentedTabList } from "@/components/ui/SegmentedTabs";
import { Sheet } from "@/components/ui/Sheet";
import {
  defaultStepKg,
  loadTypeOf,
  measureOf,
  type ExerciseCatalogEntry,
} from "@/domain/fitness/catalog";
import {
  roundLoad,
  TARGET_LIMITS,
  targetIssues,
  type ExerciseTarget,
  type TargetIssue,
} from "@/domain/fitness/exercise-target";
import { parseDecimal, parseWhole } from "@/domain/fitness/field-input";
import { t, type MessageKey } from "@/i18n";
import { formatDuration, formatKg, formatNumberFr } from "./fitness-format";
import { StepperInput } from "./stepper-input";
import { SwitchRow } from "./switch-row";

const REST_CHOICES = [60, 90, 120, 180] as const;

type Draft = {
  sets: string;
  mode: "fixed" | "range";
  reps: string;
  repsMin: string;
  repsMax: string;
  duration: string;
  load: string;
  addedOpen: boolean;
  rest: number | "other" | null;
  restOther: string;
  step: string;
  advancedOpen: boolean;
  progression: boolean;
  note: string;
};

const text = (value: number | undefined) => (value === undefined ? "" : formatNumberFr(value));

function draftOf(target: ExerciseTarget, note: string): Draft {
  const rest = target.restSeconds;
  const choice =
    rest === undefined ? null : (REST_CHOICES as readonly number[]).includes(rest) ? rest : "other";
  return {
    sets: text(target.sets),
    mode: target.repsMax !== undefined ? "range" : "fixed",
    reps: text(target.reps),
    repsMin: text(target.reps),
    repsMax: text(target.repsMax),
    duration: text(target.durationSeconds),
    load: text(target.loadKg),
    addedOpen: target.loadKg !== undefined && target.loadKg > 0,
    rest: choice,
    restOther: choice === "other" ? text(rest) : "",
    step: text(target.loadStepKg),
    advancedOpen: target.loadStepKg !== undefined,
    progression: target.progression !== "off",
    note,
  };
}

type Parsed = { target: ExerciseTarget; issues: Set<TargetIssue | "note"> };

/** The draft as a target, with every field that does not read (« 8,5 » reps) flagged. */
function parse(
  draft: Draft,
  kind: { measure: "reps" | "time"; hasSets: boolean; hasLoad: boolean },
): Parsed {
  const issues = new Set<TargetIssue | "note">();
  const target: ExerciseTarget = {};
  const whole = (raw: string, issue: TargetIssue): number | undefined => {
    if (raw.trim() === "") return undefined;
    const value = parseWhole(raw.trim());
    if (value === null) issues.add(issue);
    return value ?? undefined;
  };
  const decimal = (raw: string, issue: TargetIssue): number | undefined => {
    if (raw.trim() === "") return undefined;
    const value = parseDecimal(raw.trim());
    if (value === null) issues.add(issue);
    return value ?? undefined;
  };

  if (kind.hasSets) target.sets = whole(draft.sets, "sets");
  if (kind.measure === "reps") {
    if (draft.mode === "fixed") target.reps = whole(draft.reps, "reps");
    else {
      target.reps = whole(draft.repsMin, "range");
      target.repsMax = whole(draft.repsMax, "range");
      if ((target.reps === undefined) !== (target.repsMax === undefined)) issues.add("range");
    }
  } else target.durationSeconds = whole(draft.duration, "duration");
  if (kind.hasLoad) {
    target.loadKg = decimal(draft.load, "load");
    target.loadStepKg = decimal(draft.step, "step");
  }
  const rest = draft.rest === "other" ? whole(draft.restOther, "rest") : (draft.rest ?? undefined);
  if (rest !== undefined) target.restSeconds = rest;
  if (!draft.progression) target.progression = "off";
  for (const issue of targetIssues(target)) issues.add(issue);
  if (draft.note.trim().length > TARGET_LIMITS.noteMax) issues.add("note");
  for (const key of Object.keys(target) as (keyof ExerciseTarget)[]) {
    if (target[key] === undefined) delete target[key];
  }
  return { target, issues };
}

const ERROR_KEY: Record<TargetIssue | "note", MessageKey> = {
  sets: "fitness.target.error.sets",
  reps: "fitness.target.error.reps",
  range: "fitness.target.error.range",
  load: "fitness.target.error.load",
  duration: "fitness.target.error.duration",
  rest: "fitness.target.error.rest",
  step: "fitness.target.error.step",
  note: "fitness.target.error.note",
};

function FieldError({ id, issue }: { id: string; issue: TargetIssue | "note" }) {
  return (
    <p id={id} className="mt-1 text-sm font-medium text-erreur" data-testid="fitness-target-error">
      {t(ERROR_KEY[issue])}
    </p>
  );
}

/**
 * « Objectif » (019 ui-routes, FR-011): laid out by load type × measure. Saves on OK and on
 * close when every field reads; a field that does not shows its hint and nothing is written.
 */
export function TargetSheet({
  open,
  title,
  entry,
  target,
  note,
  onSave,
  onClose,
}: {
  open: boolean;
  title: string;
  entry: ExerciseCatalogEntry | undefined;
  target: ExerciseTarget;
  note: string;
  onSave: (target: ExerciseTarget, note: string) => void;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <TargetSheetBody
      title={title}
      entry={entry}
      target={target}
      note={note}
      onSave={onSave}
      onClose={onClose}
    />
  );
}

function TargetSheetBody({
  title,
  entry,
  target,
  note,
  onSave,
  onClose,
}: {
  title: string;
  entry: ExerciseCatalogEntry | undefined;
  target: ExerciseTarget;
  note: string;
  onSave: (target: ExerciseTarget, note: string) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<Draft>(() => draftOf(target, note));
  const loadType = loadTypeOf(entry);
  const measure = measureOf(entry);
  const hasSets = entry === undefined || entry.modality === "strength";
  const hasLoad = loadType !== "none";
  const { target: next, issues } = parse(draft, { measure, hasSets, hasLoad });
  const defaultStep = defaultStepKg(entry);
  const step = next.loadStepKg ?? defaultStep;
  const set = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));
  const errorId = (issue: TargetIssue | "note") => `${id}-${issue}`;
  const described = (issue: TargetIssue | "note") =>
    issues.has(issue) ? errorId(issue) : undefined;

  const close = () => {
    // A number that does not read keeps the target as it was, and doesn't take the note away.
    if (!issues.has("note")) onSave(issues.size === 0 ? next : target, draft.note.trim());
    onClose();
  };

  const stepSets = (direction: -1 | 1) => {
    const current = next.sets ?? 0;
    const value = Math.min(TARGET_LIMITS.setsMax, Math.max(1, current + direction));
    set({ sets: String(value) });
  };
  const stepLoad = (direction: -1 | 1) => {
    const current = next.loadKg ?? 0;
    const value = Math.min(
      TARGET_LIMITS.loadMaxKg,
      Math.max(0, roundLoad(current + direction * step)),
    );
    set({ load: formatNumberFr(value) });
  };

  const loadLabel =
    loadType === "assisted"
      ? t("fitness.target.assistance")
      : loadType === "bodyweight"
        ? t("fitness.target.added")
        : t("fitness.target.load");
  const stepText = formatKg(step);

  return (
    <Sheet
      open
      onClose={close}
      title={title}
      testId="fitness-target-sheet"
      footer={
        <Button
          fullWidth
          disabled={issues.size > 0}
          data-testid="fitness-target-done"
          onClick={close}
        >
          {t("fitness.target.done")}
        </Button>
      }
    >
      <div className="flex flex-col gap-5 pb-2">
        {hasSets ? (
          <section>
            <h3 className="surtitre mb-2">{t("fitness.target.sets")}</h3>
            <div className="max-w-56">
              <StepperInput
                value={draft.sets}
                onChange={(raw) => set({ sets: raw })}
                label={t("fitness.target.sets")}
                inputMode="numeric"
                testId="fitness-target-sets"
                onStep={stepSets}
                downLabel={t("fitness.target.fewerSets")}
                upLabel={t("fitness.target.moreSets")}
                invalid={issues.has("sets")}
                describedBy={described("sets")}
              />
            </div>
            {issues.has("sets") ? <FieldError id={errorId("sets")} issue="sets" /> : null}
          </section>
        ) : null}

        {measure === "reps" ? (
          <section>
            <h3 className="surtitre mb-2">{t("fitness.target.reps")}</h3>
            <SegmentedTabList
              label={t("fitness.target.reps")}
              value={draft.mode}
              onChange={(mode) =>
                set(
                  mode === "range"
                    ? { mode, repsMin: draft.repsMin || draft.reps }
                    : { mode, reps: draft.reps || draft.repsMin },
                )
              }
              options={[
                {
                  value: "fixed",
                  label: t("fitness.target.repsFixed"),
                  testId: "fitness-target-fixed",
                },
                {
                  value: "range",
                  label: t("fitness.target.repsRange"),
                  testId: "fitness-target-range",
                },
              ]}
            />
            <div className="mt-3">
              {draft.mode === "fixed" ? (
                <div className="max-w-32">
                  <StepperInput
                    value={draft.reps}
                    onChange={(raw) => set({ reps: raw })}
                    label={t("fitness.target.reps")}
                    inputMode="numeric"
                    testId="fitness-target-reps"
                    invalid={issues.has("reps")}
                    describedBy={described("reps")}
                  />
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  <div className="w-24">
                    <StepperInput
                      value={draft.repsMin}
                      onChange={(raw) => set({ repsMin: raw })}
                      label={t("fitness.target.repsMin")}
                      inputMode="numeric"
                      testId="fitness-target-reps-min"
                      invalid={issues.has("range")}
                      describedBy={described("range")}
                    />
                  </div>
                  <span className="text-sourdine">{t("fitness.target.repsTo")}</span>
                  <div className="w-24">
                    <StepperInput
                      value={draft.repsMax}
                      onChange={(raw) => set({ repsMax: raw })}
                      label={t("fitness.target.repsMax")}
                      inputMode="numeric"
                      testId="fitness-target-reps-max"
                      invalid={issues.has("range")}
                      describedBy={described("range")}
                    />
                  </div>
                </div>
              )}
            </div>
            {issues.has("reps") ? <FieldError id={errorId("reps")} issue="reps" /> : null}
            {issues.has("range") ? <FieldError id={errorId("range")} issue="range" /> : null}
          </section>
        ) : (
          <section>
            <h3 className="surtitre mb-2">{t("fitness.target.duration")}</h3>
            <div className="flex items-center gap-3">
              <div className="w-28">
                <StepperInput
                  value={draft.duration}
                  onChange={(raw) => set({ duration: raw })}
                  label={t("fitness.target.durationSeconds")}
                  inputMode="numeric"
                  testId="fitness-target-duration"
                  invalid={issues.has("duration")}
                  describedBy={described("duration")}
                />
              </div>
              {next.durationSeconds !== undefined && !issues.has("duration") ? (
                <span className="text-sourdine">{formatDuration(next.durationSeconds)}</span>
              ) : null}
            </div>
            {issues.has("duration") ? (
              <FieldError id={errorId("duration")} issue="duration" />
            ) : null}
          </section>
        )}

        {hasLoad ? (
          <section>
            <h3 className="surtitre mb-2">{loadLabel}</h3>
            {loadType === "bodyweight" && !draft.addedOpen ? (
              <div className="flex items-center justify-between gap-2">
                <span className="text-encre">{t("fitness.target.bodyweight")}</span>
                <Button
                  variant="quiet"
                  size="sm"
                  data-testid="fitness-target-add-weight"
                  onClick={() => set({ addedOpen: true })}
                >
                  {t("fitness.target.addAdded")}
                </Button>
              </div>
            ) : (
              <div className="max-w-64">
                <StepperInput
                  value={draft.load}
                  onChange={(raw) => set({ load: raw })}
                  label={loadLabel}
                  inputMode="decimal"
                  testId="fitness-target-load"
                  onStep={stepLoad}
                  downLabel={t("fitness.target.decrease", { step: stepText })}
                  upLabel={t("fitness.target.increase", { step: stepText })}
                  stepTestIds={{ down: "fitness-target-load-down", up: "fitness-target-load-up" }}
                  invalid={issues.has("load")}
                  describedBy={described("load")}
                />
              </div>
            )}
            {issues.has("load") ? <FieldError id={errorId("load")} issue="load" /> : null}
          </section>
        ) : null}

        <section>
          <h3 className="surtitre mb-2">{t("fitness.target.rest")}</h3>
          <div className="flex flex-wrap gap-2" data-testid="fitness-target-rest">
            {REST_CHOICES.map((seconds) => (
              <FilterChip
                key={seconds}
                selected={draft.rest === seconds}
                onClick={() => set({ rest: draft.rest === seconds ? null : seconds })}
              >
                {formatDuration(seconds)}
              </FilterChip>
            ))}
            <FilterChip
              selected={draft.rest === "other"}
              onClick={() => set({ rest: draft.rest === "other" ? null : "other" })}
            >
              {t("fitness.target.restOther")}
            </FilterChip>
          </div>
          {draft.rest === "other" ? (
            <div className="mt-2 w-28">
              <StepperInput
                value={draft.restOther}
                onChange={(raw) => set({ restOther: raw })}
                label={t("fitness.target.restSeconds")}
                inputMode="numeric"
                testId="fitness-target-rest-other"
                invalid={issues.has("rest")}
                describedBy={described("rest")}
              />
            </div>
          ) : null}
          {issues.has("rest") ? <FieldError id={errorId("rest")} issue="rest" /> : null}
        </section>

        <section>
          <label htmlFor={`${id}-note`} className="surtitre mb-2 block">
            {t("fitness.target.note")}
          </label>
          <textarea
            id={`${id}-note`}
            value={draft.note}
            rows={2}
            maxLength={TARGET_LIMITS.noteMax + 20}
            placeholder={t("fitness.target.notePlaceholder")}
            aria-invalid={issues.has("note") || undefined}
            aria-describedby={described("note")}
            data-testid="fitness-target-note"
            onChange={(event) => set({ note: event.target.value })}
            className="w-full rounded-control border border-trait bg-carte px-3 py-2 text-base text-encre placeholder:text-sourdine"
          />
          {issues.has("note") ? <FieldError id={errorId("note")} issue="note" /> : null}
        </section>

        {hasLoad ? (
          <SwitchRow
            label={t("fitness.target.progression")}
            checked={draft.progression}
            onChange={(progression) => set({ progression })}
            testId="fitness-target-progression"
          />
        ) : null}

        {hasLoad ? (
          <section>
            <button
              type="button"
              className="min-h-11 text-sm font-semibold text-plume"
              aria-expanded={draft.advancedOpen}
              onClick={() => set({ advancedOpen: !draft.advancedOpen })}
            >
              {t("fitness.target.advanced")}
            </button>
            {draft.advancedOpen ? (
              <div className="mt-2">
                <span className="mb-1 block text-sm text-sourdine">
                  {t("fitness.target.step")} ·{" "}
                  {t("fitness.target.stepDefault", { step: formatKg(defaultStep) })}
                </span>
                <div className="w-28">
                  <StepperInput
                    value={draft.step}
                    onChange={(raw) => set({ step: raw })}
                    label={t("fitness.target.step")}
                    inputMode="decimal"
                    testId="fitness-target-step"
                    placeholder={formatNumberFr(defaultStep)}
                    invalid={issues.has("step")}
                    describedBy={described("step")}
                  />
                </div>
                {issues.has("step") ? <FieldError id={errorId("step")} issue="step" /> : null}
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </Sheet>
  );
}
