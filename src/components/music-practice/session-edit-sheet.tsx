"use client";

import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type ReactNode,
  type RefObject,
} from "react";

import {
  sessionEdit,
  splitDuration,
  localMinute,
  timingEdit,
  type SessionFieldEdit,
  type SessionTimingDraft,
} from "@/application/direct-edit/session-edits";
import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import { EditTargetGoneError } from "@/application/direct-edit/types";
import { SessionTimingError } from "@/application/music-practice/composition-session";
import { getCompositionSessionUseCases, getDirectEdits } from "@/composition/client";
import { AddLine } from "@/components/direct-edit/add-line";
import { DirectEditScope, useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectText } from "@/components/direct-edit/direct-text";
import { GoneRestore } from "@/components/direct-edit/gone-restore";
import { getOpenField } from "@/components/direct-edit/open-field";
import { leaveOnReturn, useSavedOnLeaving } from "@/components/direct-edit/sheet-typing";
import { createSheetUndo, type SheetUndo } from "@/components/direct-edit/sheet-undo";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { useLastLive } from "@/components/direct-edit/use-last-live";
import { useUndoDelete } from "@/components/UndoToast";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { TextField } from "@/components/ui/TextField";
import { compositionDayKey } from "@/domain/music-practice/composition-day";
import type {
  CompositionSessionView,
  SessionTimingIssue,
} from "@/domain/music-practice/composition-session";
import { t } from "@/i18n";
import { formatCalendarDateFr, formatClockTimeFr, formatDurationFr } from "@/i18n/format";
import {
  ApproachLine,
  DurationField,
  FIELD_LABEL,
  ReachedChips,
  StageChips,
} from "./composition-sheets";

/** What a write left to say; null: written, nothing to write, or the session is gone. */
type Said<Issue = never> = Issue | "failed" | null;

const said = (error: unknown): Said => (error instanceof EditTargetGoneError ? null : "failed");

/**
 * A session, from the history (022 FR-041, 028 FR-042): its sheet has no « Enregistrer », each
 * field is saved when it changes, and one toast undoes the whole opening.
 */
export function SessionEditSheet({
  session,
  today,
  onClose,
}: {
  session: CompositionSessionView | null;
  today: string;
  onClose: () => void;
}): ReactNode {
  return session === null ? null : (
    <OneOpening key={session.id} session={session} today={today} onClose={onClose} />
  );
}

type OpenProps = { session: CompositionSessionView; today: string; onClose: () => void };

function OneOpening(props: OpenProps): ReactNode {
  const { id } = props.session;
  const { showChange } = useUndoDelete();
  const show = useRef(showChange);
  show.current = showChange;
  const [undo] = useState(() =>
    createSheetUndo({
      show: (plan, message) => show.current({ undo: plan, message }),
      stored: async () => (await getCompositionSessionUseCases()).readSession(id),
      message: t("musicPractice.session.edited"),
    }),
  );
  // Closed, or the page left with the sheet open.
  useEffect(() => () => void undo.closed(), [undo]);
  return (
    <DirectEditScope owner={{ kind: "composition_session", id }} onApplying={undo.add}>
      <SessionSheet {...props} undo={undo} />
    </DirectEditScope>
  );
}

function SessionSheet({
  session: stored,
  today,
  onClose,
  undo,
}: OpenProps & { undo: SheetUndo }): ReactNode {
  const { owner, open, apply } = useDirectEdit();
  const { showChange } = useUndoDelete();
  const { shown: session, setRemovedHere } = useLastLive(stored);
  const [failed, setFailed] = useState(false);
  /** One gesture at a time: closing or deleting. */
  const busy = useRef(false);
  const picking = useRef<Promise<Said>>(Promise.resolve(null));
  const saveTiming = useRef<() => Promise<Said<SessionTimingIssue>>>(async () => null);

  const pick = (edit: SessionFieldEdit) => {
    const run = apply(edit).then(() => null, said);
    picking.current = run;
    void run.then((outcome) => setFailed(outcome === "failed"));
  };

  /** The words being typed, the start and the duration, the last chip: whether all is written. */
  const settled = async (): Promise<boolean> => {
    const text = getOpenField();
    const words = text?.ref.owner.id === owner.id ? await text.leave() : null;
    const outcomes = [await saveTiming.current(), await picking.current];
    // Deleted elsewhere: the words stay on the device, and nothing here can save them.
    const kept = words?.kind === "kept" && words.reason !== "gone";
    return !kept && !outcomes.includes("failed");
  };
  const once = async (task: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await task();
    } finally {
      busy.current = false;
    }
  };
  const close = () =>
    once(async () => {
      if (await settled()) onClose();
    });
  const remove = () =>
    once(async () => {
      await settled();
      await undo.settled();
      setRemovedHere(true);
      try {
        const back = await (await getDirectEdits()).remove(owner);
        // Put back, the session is as it was when it was deleted.
        undo.forget();
        onClose();
        showChange({ undo: back, message: t("musicPractice.session.deleted") });
      } catch (error) {
        setRemovedHere(false);
        setFailed(said(error) === "failed");
      }
    });

  return (
    <Sheet
      open
      onClose={() => void close()}
      title={t("musicPractice.session.editTitle")}
      testId="session-edit-sheet"
      footer={
        session === null ? undefined : (
          <Button
            fullWidth
            variant="quiet"
            onClick={() => void remove()}
            data-testid="session-edit-delete"
          >
            {t("action.delete")}
          </Button>
        )
      }
    >
      {session === null ? (
        <div className="flex flex-col items-start gap-3 pb-2" data-testid="session-gone">
          <p role="status">{t("musicPractice.session.gone")}</p>
          <GoneRestore owner={owner} />
        </div>
      ) : (
        <div className="flex flex-col gap-4 pb-2">
          <SessionTiming session={session} today={today} saveRef={saveTiming} />
          <SessionObjective session={session} />
          {session.objective !== null ? (
            <ReachedChips
              value={session.objectiveReached}
              onChange={(objectiveReached) =>
                pick(sessionEdit(session.id, () => ({ objectiveReached })))
              }
            />
          ) : null}
          <StageChips
            value={session.stage}
            onChange={(stage) => pick(sessionEdit(session.id, () => ({ stage })))}
          />
          {failed ? (
            <p role="alert" className="text-sm font-medium text-erreur">
              {t("edit.failed")}
            </p>
          ) : null}
          <ApproachLine approach={session.approach} />
          <SessionNote session={session} />
          <AddLine
            fields={[
              ...(session.objective === null
                ? [
                    {
                      field: "objective",
                      label: t("edit.label.objective"),
                      name: t("edit.addName.objective"),
                      onOpen: () => open("objective"),
                    },
                  ]
                : []),
              ...(session.note === null
                ? [
                    {
                      field: "note",
                      label: t("musicPractice.session.note"),
                      name: t("edit.addName.sessionNote"),
                      onOpen: () => open("note"),
                    },
                  ]
                : []),
            ]}
          />
        </div>
      )}
    </Sheet>
  );
}

/** Its label shows with the words, or with those left unfinished. */
function LabelledText({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="hidden flex-col gap-1.5 has-[[data-field]]:flex has-[[data-testid=edit-found]]:flex">
      <span aria-hidden className={FIELD_LABEL}>
        {label}
      </span>
      {children}
    </div>
  );
}

function SessionObjective({ session: { id, objective } }: Pick<OpenProps, "session">) {
  return (
    <LabelledText label={t("musicPractice.session.objective")}>
      <DirectText
        field="objective"
        name={t("edit.name.objective")}
        value={objective}
        rules={TEXT_RULES.composition_session.objective!}
        className="text-base"
        placeholder={t("musicPractice.session.objectivePlaceholder")}
        edit={(value) => sessionEdit(id, () => ({ objective: value }))}
        messages={{
          changed: t("musicPractice.session.edited"),
          tooLong: t("musicPractice.session.objectiveTooLong"),
        }}
      />
      <UnfinishedOffer field="objective" />
    </LabelledText>
  );
}

function SessionNote({ session: { id, note, approach } }: Pick<OpenProps, "session">) {
  return (
    <LabelledText label={t("musicPractice.session.note")}>
      <DirectText
        field="note"
        name={t("edit.name.sessionNote")}
        value={note}
        rules={TEXT_RULES.composition_session.note!}
        className="font-voice text-[1.0625rem] leading-[1.45]"
        placeholder={t(
          approach === null
            ? "musicPractice.session.notePlaceholder"
            : "musicPractice.session.notePlaceholderApproach",
        )}
        edit={(value) => sessionEdit(id, () => ({ note: value }))}
        messages={{
          changed: t("musicPractice.session.edited"),
          tooLong: t("musicPractice.session.noteTooLong"),
        }}
      />
      <UnfinishedOffer field="note" />
    </LabelledText>
  );
}

/**
 * « Début » (or « Jour ») and « Durée » (FR-016): saved once left, together. While they can't be,
 * the session keeps the ones it has, and the sheet says so.
 */
function SessionTiming({
  session,
  today,
  saveRef,
}: Omit<OpenProps, "onClose"> & {
  saveRef: RefObject<() => Promise<Said<SessionTimingIssue>>>;
}): ReactNode {
  const { apply } = useDirectEdit();
  const { id, date, startedAt, endedAt, durationMinutes } = session;
  /** What the fields show over the stored values, until the page has read them back. */
  const [draft, setDraft] = useState<SessionTimingDraft>({});
  const [outcome, setOutcome] = useState<Said<SessionTimingIssue>>(null);
  /** Typed and not written: a refused half stays, for the other one to complete it. */
  const typed = useRef<SessionTimingDraft>({});
  const dirty = useRef(false);
  const saving = useRef<Promise<Said<SessionTimingIssue>>>(Promise.resolve(null));

  useEffect(() => {
    if (Object.keys(typed.current).length === 0) setDraft({});
  }, [date, startedAt, durationMinutes]);

  const write = async (sent: SessionTimingDraft): Promise<Said<SessionTimingIssue>> => {
    const now = await apply(timingEdit(id, sent)).then(
      () => null,
      (error: unknown) => (error instanceof SessionTimingError ? error.issue : said(error)),
    );
    if (now === null && typed.current === sent) typed.current = {};
    if (now === "failed") dirty.current = true;
    return now;
  };
  /** Never rejects. The last write speaks for the pair. */
  const save = (): Promise<Said<SessionTimingIssue>> => {
    if (!dirty.current) return saving.current;
    dirty.current = false;
    const run = write(typed.current);
    saving.current = run;
    void run.then((now) => {
      if (saving.current === run) setOutcome(now);
    });
    return run;
  };
  saveRef.current = save;
  useSavedOnLeaving(() => void save());

  const type = (change: SessionTimingDraft) => {
    // On iOS, a change at every turn of a wheel: saved once the field is left.
    typed.current = { ...typed.current, ...change };
    dirty.current = true;
    setDraft((shown) => ({ ...shown, ...change }));
  };
  const saveUnlessInside = (event: FocusEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) void save();
  };

  const running = startedAt !== null && endedAt === null;
  return (
    <div>
      <div className="flex flex-col gap-4">
        {startedAt !== null ? (
          <TextField
            type="datetime-local"
            label={t("musicPractice.session.startedAt")}
            value={draft.start ?? localMinute(startedAt)}
            className="w-full min-w-0"
            onChange={(event) => type({ start: event.target.value })}
            onBlur={() => void save()}
            onKeyDown={leaveOnReturn}
            data-testid="session-started-at"
          />
        ) : (
          <TextField
            type="date"
            label={t("musicPractice.session.day")}
            value={draft.day ?? date}
            max={today}
            className="w-full min-w-0"
            onChange={(event) => type({ day: event.target.value })}
            onBlur={() => void save()}
            onKeyDown={leaveOnReturn}
            data-testid="session-day"
          />
        )}
        {running ? null : (
          // From the hours to the minutes is not leaving.
          <div onBlur={saveUnlessInside}>
            <DurationField
              value={draft.duration ?? splitDuration(durationMinutes)}
              onChange={(duration) => type({ duration })}
              onKeyDown={leaveOnReturn}
            />
          </div>
        )}
      </div>
      <div role="status" className="text-sm text-sourdine" data-testid="session-timing-status">
        {outcome === null || outcome === "failed" ? null : (
          <p className="pt-2">{`${issueLine(outcome, session, today)} ${keptLine(session, today)}`}</p>
        )}
      </div>
      {outcome === "failed" ? (
        <p role="alert" className="pt-2 text-sm font-medium text-erreur">
          {t("edit.failed")}
        </p>
      ) : null}
    </div>
  );
}

const instantLine = (iso: string, today: string) =>
  t("musicPractice.session.timing.instant", {
    date: formatCalendarDateFr(compositionDayKey(Date.parse(iso)), today),
    time: formatClockTimeFr(iso),
  });

function issueLine(
  issue: SessionTimingIssue,
  { endedAt }: CompositionSessionView,
  today: string,
): string {
  switch (issue) {
    case "day_missing":
      return t("musicPractice.session.timing.dayMissing");
    case "day_future":
      return t("musicPractice.session.timing.dayFuture");
    case "start_missing":
      return t("musicPractice.session.timing.startMissing");
    case "start_future":
      return t("musicPractice.session.timing.startFuture");
    case "start_after_end":
      return t("musicPractice.session.timing.startAfterEnd", {
        end: endedAt === null ? "" : instantLine(endedAt, today),
      });
    case "duration_missing":
      return t("musicPractice.session.timing.durationMissing");
    case "duration_range":
      return t("musicPractice.session.durationRange");
  }
}

function keptLine({ date, startedAt, durationMinutes }: CompositionSessionView, today: string) {
  const timing = [
    startedAt === null ? formatCalendarDateFr(date, today) : instantLine(startedAt, today),
    ...(durationMinutes === null ? [] : [formatDurationFr(durationMinutes)]),
  ];
  return t("musicPractice.session.timing.kept", { timing: timing.join(" · ") });
}
