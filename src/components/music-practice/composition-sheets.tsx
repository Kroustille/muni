"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";

import { compositionDayKey } from "@/domain/music-practice/composition-day";
import type { CompositionApproach } from "@/domain/music-practice/composition-approaches";
import {
  SESSION_DURATION_MAX,
  SESSION_DURATION_MIN,
  SESSION_NOTE_MAX,
  SESSION_OBJECTIVE_MAX,
  type CompositionSession,
  type CompositionSessionView,
} from "@/domain/music-practice/composition-session";
import { WORKING_STAGES, type CompositionStage } from "@/domain/music-practice/composition-stage";
import { Button } from "@/components/ui/Button";
import { FilterChip } from "@/components/ui/Chip";
import { Sheet } from "@/components/ui/Sheet";
import { TextField } from "@/components/ui/TextField";
import { t } from "@/i18n";
import { formatClockTimeFr, formatDurationFr } from "@/i18n/format";
import { approachName, fill, stageLabel } from "./composition-format";

/** The four chips of « Combien de temps as-tu travaillé ? » (FR-026). */
const DURATION_CHIPS = [30, 60, 90, 120] as const;

const FIELD_LABEL = "text-sm text-muted";
const AREA =
  "min-h-24 w-full rounded-lg border border-border bg-background px-3 py-2 font-voice text-[17px] leading-[1.45] text-foreground placeholder:font-sans placeholder:text-base placeholder:text-sourdine";

type DurationParts = { hours: string; minutes: string };

function splitDuration(minutes: number | null): DurationParts {
  if (minutes === null) return { hours: "", minutes: "" };
  return { hours: String(Math.floor(minutes / 60)), minutes: String(minutes % 60) };
}

/** Total minutes, or null when both fields are empty; NaN when either is not a whole number. */
export function joinDuration(parts: DurationParts): number | null {
  const hours = parts.hours.trim();
  const minutes = parts.minutes.trim();
  if (hours === "" && minutes === "") return null;
  const h = hours === "" ? 0 : Number(hours);
  const m = minutes === "" ? 0 : Number(minutes);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || m < 0) return Number.NaN;
  return h * 60 + m;
}

/** The duration's error, if any; `required` when it may not stay empty. */
function durationError(total: number | null, required: boolean): string | undefined {
  if (total === null) return required ? t("musicPractice.session.durationRequired") : undefined;
  if (Number.isNaN(total) || total < SESSION_DURATION_MIN || total > SESSION_DURATION_MAX) {
    return t("musicPractice.session.durationRange");
  }
  return undefined;
}

function DurationField({
  value,
  onChange,
  error,
  ask = false,
}: {
  value: DurationParts;
  onChange: (value: DurationParts) => void;
  error?: string;
  /** Left running (FR-026): the question and its four chips. */
  ask?: boolean;
}) {
  const id = useId();
  const total = joinDuration(value);
  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={error ? `${id}-error` : undefined}>
      <legend className={`${FIELD_LABEL} mb-1`}>{t("musicPractice.session.duration")}</legend>
      {ask ? (
        <>
          <p className="text-[15px] text-encre">{t("musicPractice.session.durationAsk")}</p>
          <div className="flex flex-wrap gap-2">
            {DURATION_CHIPS.map((minutes) => (
              <FilterChip
                key={minutes}
                selected={total === minutes}
                onClick={() => onChange(splitDuration(minutes))}
                data-testid={`session-duration-${minutes}`}
              >
                {formatDurationFr(minutes)}
              </FilterChip>
            ))}
          </div>
        </>
      ) : null}
      <div className="flex items-end gap-3">
        <label className="flex w-24 flex-col gap-1">
          <span className={FIELD_LABEL}>{t("musicPractice.session.hours")}</span>
          <input
            inputMode="numeric"
            pattern="[0-9]*"
            value={value.hours}
            onChange={(event) => onChange({ ...value, hours: event.target.value })}
            aria-invalid={error ? true : undefined}
            className="min-h-11 rounded-lg border border-border bg-background px-3 text-base text-foreground"
            data-testid="session-duration-hours"
          />
        </label>
        <label className="flex w-24 flex-col gap-1">
          <span className={FIELD_LABEL}>{t("musicPractice.session.minutes")}</span>
          <input
            inputMode="numeric"
            pattern="[0-9]*"
            value={value.minutes}
            onChange={(event) => onChange({ ...value, minutes: event.target.value })}
            aria-invalid={error ? true : undefined}
            className="min-h-11 rounded-lg border border-border bg-background px-3 text-base text-foreground"
            data-testid="session-duration-minutes"
          />
        </label>
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}

function ChipGroup({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className={`${FIELD_LABEL} mb-1`}>{legend}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

/** « Étape travaillée »: the six working stages; a second tap clears the choice. */
function StageChips({
  value,
  onChange,
}: {
  value: CompositionStage | null;
  onChange: (stage: CompositionStage | null) => void;
}) {
  return (
    <ChipGroup legend={t("musicPractice.session.stage")}>
      {WORKING_STAGES.map((stage) => (
        <FilterChip
          key={stage}
          selected={value === stage}
          onClick={() => onChange(value === stage ? null : stage)}
          data-testid={`session-stage-${stage}`}
        >
          {stageLabel(stage)}
        </FilterChip>
      ))}
    </ChipGroup>
  );
}

/** « Objectif atteint ? » Oui / Pas encore; optional, a second tap clears it. */
function ReachedChips({
  value,
  onChange,
}: {
  value: boolean | null;
  onChange: (value: boolean | null) => void;
}) {
  return (
    <ChipGroup legend={t("musicPractice.session.reached")}>
      <FilterChip
        selected={value === true}
        onClick={() => onChange(value === true ? null : true)}
        data-testid="session-reached-yes"
      >
        {t("musicPractice.session.reached.yes")}
      </FilterChip>
      <FilterChip
        selected={value === false}
        onClick={() => onChange(value === false ? null : false)}
        data-testid="session-reached-no"
      >
        {t("musicPractice.session.reached.no")}
      </FilterChip>
    </ChipGroup>
  );
}

function NoteArea({
  value,
  onChange,
  placeholder,
  label = t("musicPractice.session.note"),
  testId = "session-note",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label?: string;
  testId?: string;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className={FIELD_LABEL}>
        {label}
      </label>
      <textarea
        id={id}
        value={value}
        rows={3}
        maxLength={SESSION_NOTE_MAX}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className={AREA}
        data-testid={testId}
      />
    </div>
  );
}

function ObjectiveField({
  value,
  onChange,
  label = t("musicPractice.session.objective"),
  testId = "session-objective",
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  testId?: string;
}) {
  return (
    <TextField
      label={label}
      value={value}
      maxLength={SESSION_OBJECTIVE_MAX}
      placeholder={t("musicPractice.session.objectivePlaceholder")}
      onChange={(event) => onChange(event.target.value)}
      className="text-base"
      data-testid={testId}
    />
  );
}

function ApproachLine({ approach }: { approach: CompositionApproach | null }) {
  if (approach === null) return null;
  return (
    <p className="text-sm text-sourdine" data-testid="session-approach">
      {fill(t("musicPractice.session.approachLine"), { approach: approachName(approach) })}
    </p>
  );
}

const FORM = "flex flex-col gap-4 pb-2";

// ——— Nouvelle séance ———

export type StartSessionInput = {
  objective: string;
  stage: CompositionStage | null;
  approach: CompositionApproach | null;
};

/** « Nouvelle séance » (FR-022): two taps from the page, « Commencer » then « Lancer ». */
export function StartSessionSheet({
  open,
  initialObjective,
  initialStage,
  approach = null,
  onStart,
  onClose,
}: {
  open: boolean;
  initialObjective: string;
  initialStage: CompositionStage | null;
  approach?: CompositionApproach | null;
  onStart: (input: StartSessionInput) => void;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <StartSessionForm
      initialObjective={initialObjective}
      initialStage={initialStage}
      approach={approach}
      onStart={onStart}
      onClose={onClose}
    />
  );
}

function StartSessionForm({
  initialObjective,
  initialStage,
  approach,
  onStart,
  onClose,
}: {
  initialObjective: string;
  initialStage: CompositionStage | null;
  approach: CompositionApproach | null;
  onStart: (input: StartSessionInput) => void;
  onClose: () => void;
}) {
  const [objective, setObjective] = useState(initialObjective);
  const [stage, setStage] = useState<CompositionStage | null>(
    initialStage === "released" ? null : initialStage,
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onStart({ objective, stage, approach });
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={t("musicPractice.session.startTitle")}
      testId="session-start-sheet"
      footer={
        <Button
          fullWidth
          type="submit"
          form="session-start-form"
          data-testid="session-start-submit"
        >
          {t("musicPractice.session.launch")}
        </Button>
      }
    >
      <form id="session-start-form" onSubmit={submit} className={FORM}>
        <ApproachLine approach={approach} />
        <ObjectiveField value={objective} onChange={setObjective} />
        <StageChips value={stage} onChange={setStage} />
      </form>
    </Sheet>
  );
}

// ——— Fin de séance ———

export type EndSessionValues = {
  durationMinutes: number;
  objectiveReached: boolean | null;
  stage: CompositionStage | null;
  note: string;
  nextObjective: string;
};

/** « Fin de séance » (FR-025, FR-026): closing it without saving leaves the timer running. */
export function EndSessionSheet({
  session,
  proposedMinutes,
  nextObjective,
  onSave,
  onDelete,
  onClose,
}: {
  session: CompositionSession | null;
  /** The elapsed time at « Terminer »; null when left running (asked, never invented). */
  proposedMinutes: number | null;
  /** The composition's « Prochaine séance », prefilled. */
  nextObjective: string;
  onSave: (values: EndSessionValues) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  if (session === null) return null;
  return (
    <EndSessionForm
      key={session.id}
      session={session}
      proposedMinutes={proposedMinutes}
      nextObjective={nextObjective}
      onSave={onSave}
      onDelete={onDelete}
      onClose={onClose}
    />
  );
}

function EndSessionForm({
  session,
  proposedMinutes,
  nextObjective: initialNext,
  onSave,
  onDelete,
  onClose,
}: {
  session: CompositionSession;
  proposedMinutes: number | null;
  nextObjective: string;
  onSave: (values: EndSessionValues) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [duration, setDuration] = useState(splitDuration(proposedMinutes));
  const [reached, setReached] = useState<boolean | null>(session.objectiveReached);
  const [stage, setStage] = useState<CompositionStage | null>(session.stage);
  const [note, setNote] = useState(session.note ?? "");
  const [next, setNext] = useState(initialNext);
  const [error, setError] = useState<string | undefined>();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const total = joinDuration(duration);
    const problem = durationError(total, true);
    if (problem !== undefined || total === null) {
      setError(problem);
      return;
    }
    onSave({ durationMinutes: total, objectiveReached: reached, stage, note, nextObjective: next });
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={t("musicPractice.session.endTitle")}
      testId="session-end-sheet"
      footer={
        <div className="flex flex-col gap-2">
          <Button fullWidth type="submit" form="session-end-form" data-testid="session-end-submit">
            {t("musicPractice.session.save")}
          </Button>
          <Button fullWidth variant="quiet" onClick={onDelete} data-testid="session-end-delete">
            {t("musicPractice.session.delete")}
          </Button>
        </div>
      }
    >
      <form id="session-end-form" noValidate onSubmit={submit} className={FORM}>
        <DurationField
          value={duration}
          onChange={(value) => {
            setDuration(value);
            setError(undefined);
          }}
          error={error}
          ask={proposedMinutes === null}
        />
        {session.objective !== null ? (
          <>
            <p className="text-[15px] text-encre">
              {fill(t("musicPractice.session.objectiveLine"), { objective: session.objective })}
            </p>
            <ReachedChips
              value={reached}
              onChange={(value) => {
                setReached(value);
                if (value === false && next.trim() === "") setNext(session.objective ?? "");
              }}
            />
          </>
        ) : null}
        <StageChips value={stage} onChange={setStage} />
        <ApproachLine approach={session.approach} />
        <NoteArea
          value={note}
          onChange={setNote}
          placeholder={t(
            session.approach === null
              ? "musicPractice.session.notePlaceholder"
              : "musicPractice.session.notePlaceholderApproach",
          )}
        />
        <ObjectiveField
          label={t("musicPractice.nextObjective.title")}
          value={next}
          onChange={setNext}
          testId="session-next-objective"
        />
      </form>
    </Sheet>
  );
}

// ——— Séance passée / Modifier la séance ———

export type SessionFormValues = {
  date: string;
  /** Timer sessions only (« Début »), as an ISO instant. */
  startedAt: string | null;
  durationMinutes: number | null;
  objective: string;
  objectiveReached: boolean | null;
  stage: CompositionStage | null;
  note: string;
};

/** `datetime-local` value of an instant on this device's clock. */
function toLocalInput(iso: string): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * « Séance passée » (FR-028) when `session` is null, « Modifier la séance » (FR-041) otherwise:
 * a timer session shows « Début », a running one no duration.
 */
export function SessionFormSheet({
  open,
  session,
  today,
  initialStage,
  onSave,
  onDelete,
  onClose,
}: {
  open: boolean;
  session: CompositionSessionView | null;
  today: string;
  initialStage: CompositionStage | null;
  onSave: (values: SessionFormValues) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <SessionForm
      key={session?.id ?? "new"}
      session={session}
      today={today}
      initialStage={initialStage}
      onSave={onSave}
      onDelete={onDelete}
      onClose={onClose}
    />
  );
}

function SessionForm({
  session,
  today,
  initialStage,
  onSave,
  onDelete,
  onClose,
}: {
  session: CompositionSessionView | null;
  today: string;
  initialStage: CompositionStage | null;
  onSave: (values: SessionFormValues) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const editing = session !== null;
  const timer = session?.startedAt != null;
  const running = timer && session?.endedAt === null;
  const [date, setDate] = useState(session?.date ?? today);
  const [start, setStart] = useState(timer ? toLocalInput(session!.startedAt!) : "");
  const [duration, setDuration] = useState(splitDuration(session?.durationMinutes ?? null));
  const [objective, setObjective] = useState(session?.objective ?? "");
  const [reached, setReached] = useState<boolean | null>(session?.objectiveReached ?? null);
  const [stage, setStage] = useState<CompositionStage | null>(
    session === null ? (initialStage === "released" ? null : initialStage) : session.stage,
  );
  const [note, setNote] = useState(session?.note ?? "");
  const [dateError, setDateError] = useState<string | undefined>();
  const [durationProblem, setDurationProblem] = useState<string | undefined>();
  const testId = editing ? "session-edit" : "session-log";
  const formId = `${testId}-form`;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    let startedAt: string | null = null;
    let day = date;
    if (timer) {
      const instant = new Date(start);
      if (start === "" || Number.isNaN(instant.getTime()) || instant.getTime() > Date.now()) {
        setDateError(t("musicPractice.validation.dateFuture"));
        return;
      }
      startedAt = instant.toISOString();
      day = compositionDayKey(instant.getTime());
    } else if (day === "" || day > today) {
      setDateError(t("musicPractice.validation.dateFuture"));
      return;
    }
    const total = running ? null : joinDuration(duration);
    const problem = running ? undefined : durationError(total, timer);
    if (problem !== undefined) {
      setDurationProblem(problem);
      return;
    }
    onSave({
      date: day,
      startedAt,
      durationMinutes: total,
      objective,
      objectiveReached: objective.trim() === "" ? null : reached,
      stage,
      note,
    });
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={t(editing ? "musicPractice.session.editTitle" : "musicPractice.session.logTitle")}
      testId={`${testId}-sheet`}
      footer={
        <div className="flex flex-col gap-2">
          <Button fullWidth type="submit" form={formId} data-testid={`${testId}-submit`}>
            {t("action.save")}
          </Button>
          {onDelete ? (
            <Button fullWidth variant="quiet" onClick={onDelete} data-testid={`${testId}-delete`}>
              {t("action.delete")}
            </Button>
          ) : null}
        </div>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className={FORM}>
        {timer ? (
          <TextField
            type="datetime-local"
            label={t("musicPractice.session.startedAt")}
            value={start}
            onChange={(event) => {
              setStart(event.target.value);
              setDateError(undefined);
            }}
            error={dateError}
            data-testid="session-started-at"
          />
        ) : (
          <TextField
            type="date"
            label={t("musicPractice.session.day")}
            value={date}
            max={today}
            onChange={(event) => {
              setDate(event.target.value);
              setDateError(undefined);
            }}
            error={dateError}
            data-testid="session-day"
          />
        )}
        {running ? null : (
          <DurationField
            value={duration}
            onChange={(value) => {
              setDuration(value);
              setDurationProblem(undefined);
            }}
            error={durationProblem}
          />
        )}
        <ObjectiveField value={objective} onChange={setObjective} />
        {objective.trim() !== "" ? <ReachedChips value={reached} onChange={setReached} /> : null}
        <StageChips value={stage} onChange={setStage} />
        <ApproachLine approach={session?.approach ?? null} />
        <NoteArea
          value={note}
          onChange={setNote}
          placeholder={t("musicPractice.session.notePlaceholder")}
        />
      </form>
    </Sheet>
  );
}

// ——— Une séance est déjà en cours ———

/** FR-033: never red; « Reprendre » opens it, « Terminer et commencer » ends it first. */
export function BusySheet({
  running,
  title,
  onResume,
  onEndAndStart,
  onClose,
}: {
  running: CompositionSession | null;
  title: string;
  onResume: () => void;
  onEndAndStart: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet
      open={running !== null}
      onClose={onClose}
      title={t("musicPractice.session.busyTitle")}
      testId="session-busy-sheet"
      footer={
        <div className="flex flex-col gap-2">
          <Button fullWidth onClick={onResume} data-testid="session-busy-resume">
            {t("musicPractice.session.busyResume")}
          </Button>
          <Button fullWidth variant="quiet" onClick={onEndAndStart} data-testid="session-busy-end">
            {t("musicPractice.session.busyEndAndStart")}
          </Button>
        </div>
      }
    >
      <p className="pb-2 text-encre">
        {running?.startedAt
          ? fill(t("musicPractice.session.busyText"), {
              title,
              time: formatClockTimeFr(running.startedAt),
            })
          : null}
      </p>
    </Sheet>
  );
}
