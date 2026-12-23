"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import {
  followEdit,
  periodEdit,
  type GoalFieldEdit,
  type GoalFollow,
} from "@/application/direct-edit/goal-edits";
import {
  GoalError,
  type GoalDetail,
  type GoalErrorCode,
} from "@/application/memories-growth/goal-use-cases";
import { useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { useSheetFocus } from "@/components/direct-edit/use-sheet-focus";
import { FilterChip } from "@/components/ui/Chip";
import { Sheet } from "@/components/ui/Sheet";
import { TextField } from "@/components/ui/TextField";
import { getGoalUseCases } from "@/composition/client";
import {
  goalMetrics,
  goalPeriodKinds,
  goalTargetKinds,
  type Goal,
  type GoalPeriodKind,
} from "@/domain/goal";
import { t, type MessageKey } from "@/i18n";

import { choiceCardClasses } from "./goal-choice-card";
import {
  goalErrorMessage,
  goalFollowLabel,
  goalMetricLabel,
  goalPeriodKindLabel,
  goalPeriodLabel,
  goalResultLine,
} from "./goal-format";
import { createGoalPicks } from "./goal-picks";

type GoalSheetProps = { detail: GoalDetail; open: boolean; onClose(): void };
type OpenSheetProps = {
  detail: GoalDetail;
  /** Saves at once; rejects with a `GoalError` when the group isn't complete. */
  pick(edit: GoalFieldEdit): Promise<void>;
  onClose(): void;
};

/** One opening after the other: its writes, one toast on closing, and the focus given back. */
function useGoalSheet(field: "period" | "follow", id: string, onClose: () => void) {
  const { apply, show } = useDirectEdit();
  const [picks] = useState(() =>
    createGoalPicks({
      apply,
      show,
      stored: async () => (await (await getGoalUseCases()).getGoal(id))?.goal,
      message: t(`edit.saved.${field}`),
    }),
  );
  const focus = useSheetFocus(field, true);
  // The page left with the sheet open is one more way of closing it.
  useEffect(() => () => void picks.closed(), [picks]);
  return {
    pick: picks.pick,
    onClose: () => {
      onClose();
      focus.closed();
      void picks.closed();
    },
  };
}

/** « Période » (028 FR-016): its kind and dates, written together. */
export function GoalPeriodSheet({
  detail,
  today,
  open,
  onClose,
}: GoalSheetProps & { today: string }): ReactNode {
  const sheet = useGoalSheet("period", detail.goal.id, onClose);
  return open ? <OpenPeriodSheet detail={detail} today={today} {...sheet} /> : null;
}

/** « Comment suivre » (028 FR-016): the type, what is counted and how many, written together. */
export function GoalFollowSheet({ detail, open, onClose }: GoalSheetProps): ReactNode {
  const sheet = useGoalSheet("follow", detail.goal.id, onClose);
  return open ? <OpenFollowSheet detail={detail} {...sheet} /> : null;
}

/** What the last write left to say: what is missing, or that it failed. */
type Outcome = GoalErrorCode | "failed" | null;

function useGroup(pick: OpenSheetProps["pick"]) {
  const [outcome, setOutcome] = useState<Outcome>(null);
  const last = useRef(0);
  return {
    outcome,
    /** Never rejects. The last write speaks for the sheet. */
    async write(edit: GoalFieldEdit): Promise<Outcome> {
      last.current += 1;
      const ticket = last.current;
      const said = await pick(edit).then(
        () => null,
        (error: unknown) => (error instanceof GoalError ? error.code : ("failed" as const)),
      );
      if (ticket === last.current) setOutcome(said);
      return said;
    },
  };
}

/** The app in the background, or the page left: what was typed is saved as when it is left. */
function useSavedOnLeaving(save: () => void): void {
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => {
    const leave = () => latest.current();
    const onHidden = () => {
      if (document.hidden) leave();
    };
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, []);
}

/** Where the goal stands with what is saved, or why the old choice still applies. */
function SheetStatus({
  detail,
  outcome,
  incomplete,
}: {
  detail: GoalDetail;
  outcome: Outcome;
  incomplete(code: GoalErrorCode): string;
}) {
  const { goal, progress, phase } = detail;
  return (
    <>
      <p role="status" className="text-sm text-sourdine" data-testid="goal-sheet-status">
        {outcome === null || outcome === "failed"
          ? goalResultLine(goal, progress, phase)
          : incomplete(outcome)}
      </p>
      {outcome === "failed" ? (
        <p role="alert" className="text-sm font-medium text-erreur">
          {t("edit.failed")}
        </p>
      ) : null}
    </>
  );
}

/** Return saves and puts the phone's keyboard away. */
function leaveOnReturn(event: KeyboardEvent<HTMLInputElement>) {
  if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
  event.preventDefault();
  event.currentTarget.blur();
}

type Dates = Pick<Goal, "startDate" | "endDate">;

function OpenPeriodSheet({
  detail,
  today,
  pick,
  onClose,
}: OpenSheetProps & { today: string }): ReactNode {
  const { goal } = detail;
  const { id } = goal;
  const { outcome, write } = useGroup(pick);
  const [custom, setCustom] = useState(goal.periodKind === "custom");
  /** Null while no date was typed: a sync shows. */
  const [draft, setDraft] = useState<Dates | null>(null);
  const typed = useRef<Dates | null>(null);
  const busy = useRef(false);
  const dates = draft ?? { startDate: goal.startDate, endDate: goal.endDate };

  const save = async (): Promise<Outcome> => {
    const wanted = typed.current;
    if (wanted === null) return null;
    typed.current = null;
    const said = await write(periodEdit(id, { periodKind: "custom", ...wanted }));
    if (said === "failed") typed.current ??= wanted;
    return said;
  };
  useSavedOnLeaving(() => void save());

  /** One gesture at a time; the sheet stays when a write failed. */
  const closeAfter = async (task: () => Promise<Outcome>) => {
    if (busy.current) return;
    busy.current = true;
    const said = await task();
    busy.current = false;
    if (said !== "failed") onClose();
  };

  const choose = (periodKind: GoalPeriodKind) => {
    if (periodKind !== "custom") {
      typed.current = null;
      void closeAfter(() => write(periodEdit(id, { periodKind })));
      return;
    }
    setCustom(true);
    // The dates it already has: complete at once, then changed one by one.
    if (goal.periodKind !== "custom") void write(periodEdit(id, { periodKind, ...dates }));
  };

  const type = (change: Partial<Dates>) => {
    // On iOS, a change at every turn of a wheel: saved once the field is left.
    const next = { ...dates, ...change };
    typed.current = next;
    setDraft(next);
  };

  const date = (field: keyof Dates, label: string, testId: string) => (
    <TextField
      type="date"
      label={label}
      value={dates[field]}
      min={field === "endDate" ? dates.startDate : undefined}
      className="w-full min-w-0"
      onChange={(event) => type({ [field]: event.target.value })}
      onBlur={() => void save()}
      onKeyDown={leaveOnReturn}
      data-testid={testId}
    />
  );

  return (
    <Sheet
      open
      onClose={() => void closeAfter(save)}
      title={t("progression.goals.field.period")}
      testId="goal-period-sheet"
    >
      <div className="flex flex-col gap-4 pt-1 pb-2">
        <div
          role="group"
          aria-label={t("progression.goals.field.period")}
          className="flex flex-wrap gap-2"
        >
          {goalPeriodKinds.map((kind) => (
            <FilterChip
              key={kind}
              selected={custom ? kind === "custom" : kind === goal.periodKind}
              onClick={() => choose(kind)}
              data-testid={`goal-period-${kind}`}
            >
              {goalPeriodKindLabel(kind)}
            </FilterChip>
          ))}
        </div>
        {custom ? (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3">
            {date("startDate", t("progression.goals.field.start"), "goal-start")}
            {date("endDate", t("progression.goals.field.end"), "goal-end")}
          </div>
        ) : null}
        <SheetStatus
          detail={detail}
          outcome={outcome}
          incomplete={(code) =>
            [
              dates.startDate === "" || dates.endDate === ""
                ? t("progression.goals.period.twoDates")
                : goalErrorMessage(code),
              t("progression.goals.period.kept", { period: goalPeriodLabel(goal, today) }),
            ].join(" ")
          }
        />
      </div>
    </Sheet>
  );
}

/** What the goal's form started with, when the goal has none. */
const followOf = ({ targetKind, metric, targetCount }: Goal): GoalFollow => ({
  targetKind,
  metric: metric ?? "books",
  target: targetCount === null ? "" : String(targetCount),
});

function OpenFollowSheet({ detail, pick, onClose }: OpenSheetProps): ReactNode {
  const { goal } = detail;
  const { outcome, write } = useGroup(pick);
  /**
   * Null while nothing was touched: a sync shows. Then it remembers the metric and the number a
   * type doesn't use, as the form does.
   */
  const [draft, setDraft] = useState<GoalFollow | null>(null);
  const latest = useRef<GoalFollow | null>(null);
  /** Changed since the last write. */
  const unsaved = useRef(false);
  const closing = useRef(false);
  const follow = draft ?? followOf(goal);

  const change = (next: Partial<GoalFollow>) => {
    latest.current = { ...(latest.current ?? followOf(goal)), ...next };
    unsaved.current = true;
    setDraft(latest.current);
  };
  const save = async (): Promise<Outcome> => {
    if (!unsaved.current || latest.current === null) return null;
    unsaved.current = false;
    const said = await write(followEdit(goal.id, latest.current));
    if (said === "failed") unsaved.current = true;
    return said;
  };
  useSavedOnLeaving(() => void save());

  const choose = (next: Partial<GoalFollow>) => {
    change(next);
    void save();
  };
  const close = async () => {
    if (closing.current) return;
    closing.current = true;
    const said = await save();
    closing.current = false;
    if (said !== "failed") onClose();
  };

  return (
    <Sheet
      open
      onClose={() => void close()}
      title={t("progression.goals.field.type")}
      testId="goal-follow-sheet"
    >
      <div className="flex flex-col gap-4 pt-1 pb-2">
        <div
          role="group"
          aria-label={t("progression.goals.field.type")}
          className="flex flex-col gap-2"
        >
          {goalTargetKinds.map((kind) => {
            const chosen = follow.targetKind === kind;
            return (
              <button
                key={kind}
                type="button"
                aria-pressed={chosen}
                className={choiceCardClasses(chosen)}
                onClick={() => choose({ targetKind: kind })}
                data-testid={`goal-type-${kind}`}
              >
                <span className={`font-semibold ${chosen ? "text-plume" : "text-encre"}`}>
                  {t(`progression.goals.type.${kind}` as MessageKey)}
                </span>
                <span className="text-[0.8125rem] text-sourdine">
                  {t(`progression.goals.type.${kind}.hint` as MessageKey)}
                </span>
              </button>
            );
          })}
        </div>
        {follow.targetKind === "domain_count" ? (
          <div className="flex flex-col gap-2">
            <p aria-hidden className="text-[0.8125rem] font-semibold">
              {t("progression.goals.field.metric")}
            </p>
            <div
              role="group"
              aria-label={t("progression.goals.field.metric")}
              className="flex flex-wrap gap-2"
            >
              {goalMetrics.map((metric) => (
                <FilterChip
                  key={metric}
                  selected={follow.metric === metric}
                  onClick={() => choose({ metric })}
                  data-testid={`goal-metric-${metric}`}
                >
                  {goalMetricLabel(metric)}
                </FilterChip>
              ))}
            </div>
            {follow.metric === "movies" ? (
              <p className="text-sm text-sourdine">{t("progression.goals.metric.movies.hint")}</p>
            ) : null}
          </div>
        ) : null}
        {follow.targetKind === "done" ? null : (
          <TextField
            type="number"
            inputMode="numeric"
            min={1}
            max={9999}
            step={1}
            enterKeyHint="done"
            label={t("progression.goals.field.target")}
            value={follow.target}
            className="max-w-40 tabular-nums"
            // Never at each digit: « 1 » on the way to « 12 » is not the owner's number.
            onChange={(event) => change({ target: event.target.value })}
            onBlur={() => void save()}
            onKeyDown={leaveOnReturn}
            data-testid="goal-target"
          />
        )}
        <SheetStatus
          detail={detail}
          outcome={outcome}
          incomplete={(code) =>
            [
              goalErrorMessage(code),
              t("progression.goals.follow.kept", { follow: goalFollowLabel(goal) }),
            ].join(" ")
          }
        />
      </div>
    </Sheet>
  );
}
