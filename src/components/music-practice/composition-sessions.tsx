"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";

import type { SessionPatch } from "@/application/music-practice/composition-session";
import {
  getCompositionSessionUseCases,
  getMusicCompositionUseCases,
} from "@/composition/client";
import { useUndoDelete } from "@/components/UndoToast";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Toast } from "@/components/ui/Toast";
import type { MusicComposition } from "@/domain/music-composition";
import type { CompositionApproach } from "@/domain/music-practice/composition-approaches";
import { addDays, compositionDayKey } from "@/domain/music-practice/composition-day";
import {
  SESSION_OBJECTIVE_MAX,
  SESSION_TARGET_MINUTES,
  elapsedMinutes,
  isLeftRunning,
  isRunningSession,
  proposedDurationMinutes,
  showsGoodLength,
  type CompositionSession,
  type CompositionSessionView,
} from "@/domain/music-practice/composition-session";
import type { CompositionStage } from "@/domain/music-practice/composition-stage";
import { t, tPlural } from "@/i18n";
import {
  formatCalendarDateFr,
  formatClockTimeFr,
  formatDaysAgoFr,
  formatDurationFr,
  formatWeekdayDateFr,
} from "@/i18n/format";
import { approachName, compositionHref, fill, stageLabel } from "./composition-format";
import { TextSheet } from "./composition-page-sheets";
import {
  BusySheet,
  EndSessionSheet,
  SessionFormSheet,
  StartSessionSheet,
  type EndSessionValues,
  type SessionFormValues,
  type StartSessionInput,
} from "./composition-sheets";

/** History rows shown before « Voir les {n} séances » (ui-routes § History). */
const HISTORY_PAGE = 10;
const NOTICE_MS = 4000;

/**
 * Now, refreshed when the elapsed minute of `startedAt` changes (and when the page shows again):
 * the running card reads the stored start, never a counter (FR-024).
 */
export function useElapsedNow(startedAt: string | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (startedAt === null) return;
    const start = Date.parse(startedAt);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      const into = (((current - start) % 60_000) + 60_000) % 60_000;
      timer = setTimeout(tick, 60_000 - into + 50);
    };
    tick();
    const onVisible = () => {
      if (document.visibilityState === "visible") setNow(Date.now());
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [startedAt]);
  return now;
}

/** « Séance en cours · 47 min », or « Le minuteur tourne depuis hier, 21 h 10 » past 4 h. */
export function runningHeading(session: CompositionSession, nowMs: number, today: string): string {
  const startedAt = session.startedAt!;
  if (isLeftRunning(session, nowMs)) {
    const time = formatClockTimeFr(startedAt);
    const day = compositionDayKey(Date.parse(startedAt));
    if (day === today) return fill(t("musicPractice.session.runningSinceToday"), { time });
    const when =
      day === addDays(today, -1) ? formatDaysAgoFr(day, today) : formatWeekdayDateFr(day);
    return fill(t("musicPractice.session.runningSince"), { when, time });
  }
  const elapsed = elapsedMinutes(startedAt, nowMs);
  if (elapsed < 1) return t("musicPractice.session.runningNow");
  return fill(t("musicPractice.session.running"), { duration: formatDurationFr(elapsed) });
}

function RunningCard({
  session,
  today,
  onEnd,
  extra,
}: {
  session: CompositionSession;
  today: string;
  onEnd: () => void;
  /** « Je bloque » (US4). */
  extra?: ReactNode;
}) {
  const headingId = useId();
  const now = useElapsedNow(session.startedAt);
  const elapsed = elapsedMinutes(session.startedAt!, now);
  const leftRunning = isLeftRunning(session, now);
  return (
    <Card
      as="section"
      aria-labelledby={headingId}
      className="relative flex flex-col gap-2 overflow-hidden pl-5"
      data-testid="composition-running"
    >
      <span aria-hidden className="absolute inset-y-0 left-0 w-[3px] bg-musique" />
      <h2 id={headingId} className="text-[17px] font-semibold" data-testid="composition-running-heading">
        {runningHeading(session, now, today)}
      </h2>
      {session.objective !== null ? (
        <p className="text-[15px]">
          {fill(t("musicPractice.session.objectiveLine"), { objective: session.objective })}
        </p>
      ) : null}
      {session.approach !== null ? (
        <p className="text-sm text-sourdine">
          {fill(t("musicPractice.session.approachLine"), {
            approach: approachName(session.approach),
          })}
        </p>
      ) : null}
      {!leftRunning && showsGoodLength(elapsed) ? (
        <p className="text-sm text-sourdine" data-testid="composition-running-good-length">
          {fill(t("musicPractice.session.goodLength"), {
            duration: formatDurationFr(SESSION_TARGET_MINUTES),
          })}
        </p>
      ) : null}
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <Button onClick={onEnd} data-testid="composition-session-end">
          {t("musicPractice.session.end")}
        </Button>
        {extra}
      </div>
    </Card>
  );
}

function NextObjectiveBlock({ value, onEdit }: { value: string | null; onEdit: () => void }) {
  if (value === null) {
    return (
      <button
        type="button"
        onClick={onEdit}
        className="-ml-1 inline-flex min-h-11 w-fit items-center gap-1.5 rounded-control px-2 text-left font-semibold text-plume transition-colors duration-150 hover:bg-plume-pale"
        data-testid="composition-next-objective-set"
      >
        <Plus className="size-4 shrink-0" strokeWidth={2} aria-hidden />
        {t("musicPractice.nextObjective.set")}
      </button>
    );
  }
  return (
    <section className="flex flex-col gap-1" data-testid="composition-next-objective">
      <div className="flex items-center justify-between gap-2">
        <h2 className="surtitre">{t("musicPractice.nextObjective.title")}</h2>
        <Button
          variant="quiet"
          size="sm"
          onClick={onEdit}
          data-testid="composition-next-objective-edit"
        >
          {t("musicPractice.nextObjective.edit")}
        </Button>
      </div>
      <p className="font-voice text-[17px] italic leading-[1.45]">{`« ${value} »`}</p>
    </section>
  );
}

function SessionRow({
  session,
  today,
  onOpen,
}: {
  session: CompositionSessionView;
  today: string;
  onOpen: () => void;
}) {
  const head = [formatCalendarDateFr(session.date, today)];
  if (!session.legacy) {
    if (isRunningSession(session)) head.push(t("musicPractice.session.inProgress"));
    else if (session.durationMinutes !== null) head.push(formatDurationFr(session.durationMinutes));
    if (session.stage !== null) head.push(stageLabel(session.stage));
  }
  const reached =
    session.objectiveReached === null
      ? ""
      : ` — ${t(
          session.objectiveReached
            ? "musicPractice.session.reached.line.yes"
            : "musicPractice.session.reached.line.no",
        )}`;
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full flex-col gap-0.5 rounded-control px-2 py-2.5 text-left transition-colors duration-150 hover:bg-brume"
        data-testid={`composition-session-${session.id}`}
      >
        <span className="text-sm font-semibold text-encre">{head.join(" · ")}</span>
        {session.objective !== null ? (
          <span className="text-[15px] text-encre">{`${session.objective}${reached}`}</span>
        ) : null}
        {session.note !== null ? (
          <span className="line-clamp-2 font-voice text-[16px] italic leading-[1.45] text-encre">
            {`« ${session.note} »`}
          </span>
        ) : null}
        {session.approach !== null ? (
          <span className="text-sm text-sourdine">
            {fill(t("musicPractice.session.approachLine"), {
              approach: approachName(session.approach),
            })}
          </span>
        ) : null}
      </button>
    </li>
  );
}

function SessionHistory({
  sessions,
  today,
  onOpen,
}: {
  sessions: CompositionSessionView[];
  today: string;
  onOpen: (session: CompositionSessionView) => void;
}) {
  const [all, setAll] = useState(false);
  if (sessions.length === 0) return null;
  const total = sessions.reduce((sum, session) => sum + (session.durationMinutes ?? 0), 0);
  const summary =
    total > 0
      ? tPlural("musicPractice.session.historySummary", sessions.length, {
          duration: formatDurationFr(total),
        })
      : tPlural("musicPractice.session.historyCount", sessions.length);
  const shown = all ? sessions : sessions.slice(0, HISTORY_PAGE);
  return (
    <section className="flex flex-col gap-1" data-testid="composition-sessions">
      <h2 className="flex flex-wrap items-baseline gap-x-2">
        <span className="surtitre">{t("musicPractice.session.history")}</span>
        <span className="text-sm text-sourdine" data-testid="composition-sessions-summary">
          {summary}
        </span>
      </h2>
      <ul className="-mx-2 flex flex-col divide-y divide-trait">
        {shown.map((session) => (
          <SessionRow
            key={session.id}
            session={session}
            today={today}
            onOpen={() => onOpen(session)}
          />
        ))}
      </ul>
      {!all && sessions.length > HISTORY_PAGE ? (
        <Button
          variant="quiet"
          className="w-fit"
          onClick={() => setAll(true)}
          data-testid="composition-sessions-all"
        >
          {fill(t("musicPractice.session.showAll"), { count: sessions.length })}
        </Button>
      ) : null}
    </section>
  );
}

type SessionSheet =
  | { kind: "start"; objective?: string; approach?: CompositionApproach | null }
  | { kind: "end"; sessionId: string; stoppedAt: string; thenStart: boolean }
  | { kind: "log" }
  | { kind: "edit"; sessionId: string }
  | { kind: "busy"; runningId: string }
  | { kind: "nextObjective" }
  | null;

export type CompositionSessionsInput = {
  composition: MusicComposition;
  /** This composition's live sessions and old notes, newest first. */
  sessions: CompositionSessionView[];
  /** Every stored session (a session may run on another composition). */
  storedSessions: CompositionSession[];
  compositions: MusicComposition[];
  today: string;
  stage: CompositionStage | null;
  /** « Je bloque » (US4), shown next to the start and end actions. */
  stuck?: ReactNode;
};

export type CompositionSessionsUi = {
  /** The running card, above the stepper; null when no session runs here. */
  running: ReactNode;
  /** « Prochaine séance », the start row and the history. */
  area: ReactNode;
  sheets: ReactNode;
  /** Opens the start sheet (or the busy sheet), prefilled (« J'essaie », US4). */
  requestStart: (prefill?: { objective?: string; approach?: CompositionApproach | null }) => void;
  runningSession: CompositionSession | null;
};

/** Trimmed text, `undefined` when unchanged from `before` (nothing written), null when empty. */
function changedText(value: string, before: string | null): string | null | undefined {
  const trimmed = value.trim();
  if (trimmed === (before ?? "")) return undefined;
  return trimmed === "" ? null : trimmed;
}

/**
 * Sessions on a composition page (022 US2, ui-routes § Composition page): the running card, the
 * start row, « Prochaine séance », the history and their sheets, with `?session=start|end`.
 */
export function useCompositionSessions(input: CompositionSessionsInput): CompositionSessionsUi {
  const { composition, sessions, storedSessions, compositions, today, stage } = input;
  const id = composition.id;
  const router = useRouter();
  const { showUndo } = useUndoDelete();
  const [sheet, setSheet] = useState<SessionSheet>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const live = new Set(compositions.filter((row) => row.deletedAt === null).map((row) => row.id));
  const runningAnywhere = storedSessions
    .filter((session) => isRunningSession(session) && live.has(session.compositionId))
    .sort((a, b) => (a.startedAt! < b.startedAt! ? 1 : -1));
  const runningHere = runningAnywhere.find((session) => session.compositionId === id) ?? null;
  const byId = (sessionId: string) =>
    storedSessions.find((session) => session.id === sessionId) ??
    sessions.find((session) => session.id === sessionId) ??
    null;
  const compositionOf = (session: CompositionSession) =>
    compositions.find((row) => row.id === session.compositionId);

  useEffect(() => () => clearTimeout(noticeTimer.current), []);
  const showNotice = useCallback((message: string) => {
    setNotice(message);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), NOTICE_MS);
  }, []);

  const requestStart = useCallback(
    (prefill: { objective?: string; approach?: CompositionApproach | null } = {}) => {
      const busy = runningAnywhere[0];
      if (busy !== undefined) setSheet({ kind: "busy", runningId: busy.id });
      else setSheet({ kind: "start", ...prefill });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reads this render's sessions
    [storedSessions, compositions],
  );

  const openEnd = useCallback((session: CompositionSession, thenStart = false) => {
    setSheet({
      kind: "end",
      sessionId: session.id,
      stoppedAt: new Date().toISOString(),
      thenStart,
    });
  }, []);

  // `?session=start|end` (from Aujourd'hui) opens its sheet once, then leaves the URL.
  const deepLinked = useRef(false);
  useEffect(() => {
    if (deepLinked.current) return;
    deepLinked.current = true;
    const wanted = new URLSearchParams(window.location.search).get("session");
    if (wanted !== "start" && wanted !== "end") return;
    if (wanted === "start") requestStart();
    else if (runningHere !== null) openEnd(runningHere);
    router.replace(compositionHref(id), { scroll: false });
  }, [id, openEnd, requestStart, router, runningHere]);

  async function start(values: StartSessionInput) {
    setSheet(null);
    const uc = await getCompositionSessionUseCases();
    try {
      const { session, previousNextObjective } = await uc.startSession(id, {
        objective: values.objective,
        stage: values.stage,
        approach: values.approach,
      });
      showUndo({
        message: t("musicPractice.session.launched"),
        actionLabel: t("action.cancel"),
        onUndo: () => uc.undoStart(session.id, previousNextObjective),
      });
    } catch (error) {
      const running = (await uc.runningSessions())[0];
      if (running !== undefined) setSheet({ kind: "busy", runningId: running.id });
      else throw error;
    }
  }

  async function end(
    session: CompositionSession,
    stoppedAt: string,
    values: EndSessionValues,
    thenStart: boolean,
  ) {
    setSheet(null);
    const uc = await getCompositionSessionUseCases();
    // Only what the owner changed is written: another device may have set the rest (FR-044).
    await uc.endSession(session.id, {
      stoppedAt,
      durationMinutes: values.durationMinutes,
      objectiveReached:
        values.objectiveReached === session.objectiveReached ? undefined : values.objectiveReached,
      stage: values.stage === session.stage ? undefined : values.stage,
      note: changedText(values.note, session.note),
      nextObjective: changedText(
        values.nextObjective,
        compositionOf(session)?.nextObjective ?? null,
      ),
    });
    showNotice(
      fill(t("musicPractice.session.saved"), {
        duration: formatDurationFr(values.durationMinutes),
      }),
    );
    if (thenStart) setSheet({ kind: "start" });
  }

  async function remove(session: CompositionSessionView) {
    setSheet(null);
    const uc = await getCompositionSessionUseCases();
    const target = session.legacy
      ? await uc.convertOldNote(session.compositionId, session.id)
      : session;
    await uc.deleteSession(target.id);
    showUndo({
      message: t("musicPractice.session.deleted"),
      actionLabel: t("action.cancel"),
      onUndo: async () => {
        await uc.restoreSession(target.id);
      },
    });
  }

  async function log(values: SessionFormValues) {
    setSheet(null);
    const uc = await getCompositionSessionUseCases();
    await uc.logSession(id, {
      date: values.date,
      durationMinutes: values.durationMinutes,
      objective: values.objective,
      objectiveReached: values.objectiveReached,
      stage: values.stage,
      note: values.note,
    });
    showNotice(
      values.durationMinutes === null
        ? t("musicPractice.session.savedShort")
        : fill(t("musicPractice.session.saved"), {
            duration: formatDurationFr(values.durationMinutes),
          }),
    );
  }

  async function edit(session: CompositionSessionView, values: SessionFormValues) {
    setSheet(null);
    const uc = await getCompositionSessionUseCases();
    const target = session.legacy
      ? await uc.convertOldNote(session.compositionId, session.id)
      : session;
    const running = isRunningSession(target);
    // Compared with the session as the sheet showed it: a field changed meanwhile on another
    // device is kept unless the owner changed it here.
    const patch: SessionPatch = {};
    if (values.date !== session.date) patch.date = values.date;
    if (values.startedAt !== null && values.startedAt !== session.startedAt) {
      patch.startedAt = values.startedAt;
    }
    if (!running && values.durationMinutes !== session.durationMinutes) {
      patch.durationMinutes = values.durationMinutes;
    }
    const objective = changedText(values.objective, session.objective);
    if (objective !== undefined) patch.objective = objective;
    if (values.objectiveReached !== session.objectiveReached) {
      patch.objectiveReached = values.objectiveReached;
    }
    if (values.stage !== session.stage) patch.stage = values.stage;
    const note = changedText(values.note, session.note);
    if (note !== undefined) patch.note = note;
    await uc.updateSession(target.id, patch);
  }

  const endSession = sheet?.kind === "end" ? byId(sheet.sessionId) : null;
  const editSession = sheet?.kind === "edit" ? byId(sheet.sessionId) : null;
  const busySession = sheet?.kind === "busy" ? byId(sheet.runningId) : null;
  const busyTitle = busySession === null ? "" : (compositionOf(busySession)?.title ?? "");

  const running =
    runningHere === null ? null : (
      <RunningCard
        session={runningHere}
        today={today}
        onEnd={() => openEnd(runningHere)}
        extra={input.stuck}
      />
    );

  const area = (
    <div className="flex flex-col gap-5">
      {runningHere === null || composition.nextObjective !== null ? (
        <NextObjectiveBlock
          value={composition.nextObjective}
          onEdit={() => setSheet({ kind: "nextObjective" })}
        />
      ) : null}
      {runningHere === null ? (
        <div className="flex flex-col gap-1">
          <Button fullWidth onClick={() => requestStart()} data-testid="composition-session-start">
            {t("musicPractice.session.start")}
          </Button>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button
              variant="quiet"
              onClick={() => setSheet({ kind: "log" })}
              data-testid="composition-session-log"
            >
              {t("musicPractice.session.log")}
            </Button>
            {input.stuck}
          </div>
        </div>
      ) : null}
      <SessionHistory
        sessions={sessions}
        today={today}
        onOpen={(session) => setSheet({ kind: "edit", sessionId: session.id })}
      />
    </div>
  );

  const sheets = (
    <>
      <StartSessionSheet
        open={sheet?.kind === "start"}
        initialObjective={
          sheet?.kind === "start"
            ? (sheet.objective ?? composition.nextObjective ?? "")
            : ""
        }
        initialStage={stage}
        approach={sheet?.kind === "start" ? (sheet.approach ?? null) : null}
        onStart={(values) => void start(values)}
        onClose={() => setSheet(null)}
      />
      <EndSessionSheet
        session={endSession}
        proposedMinutes={
          sheet?.kind === "end" && endSession?.startedAt
            ? proposedDurationMinutes(endSession.startedAt, Date.parse(sheet.stoppedAt))
            : null
        }
        nextObjective={endSession ? (compositionOf(endSession)?.nextObjective ?? "") : ""}
        onSave={(values) => {
          if (sheet?.kind !== "end" || endSession === null) return;
          void end(endSession, sheet.stoppedAt, values, sheet.thenStart);
        }}
        onDelete={() => {
          if (endSession !== null) void remove(endSession);
        }}
        onClose={() => setSheet(null)}
      />
      <SessionFormSheet
        open={sheet?.kind === "log"}
        session={null}
        today={today}
        initialStage={stage}
        onSave={(values) => void log(values)}
        onClose={() => setSheet(null)}
      />
      <SessionFormSheet
        open={editSession !== null}
        session={editSession}
        today={today}
        initialStage={stage}
        onSave={(values) => {
          if (editSession !== null) void edit(editSession, values);
        }}
        onDelete={() => {
          if (editSession !== null) void remove(editSession);
        }}
        onClose={() => setSheet(null)}
      />
      <BusySheet
        running={busySession}
        title={busyTitle}
        onResume={() => {
          setSheet(null);
          if (busySession !== null) router.push(compositionHref(busySession.compositionId));
        }}
        onEndAndStart={() => {
          if (busySession !== null) openEnd(busySession, true);
        }}
        onClose={() => setSheet(null)}
      />
      {sheet?.kind === "nextObjective" ? (
        <TextSheet
          open
          title={t("musicPractice.nextObjective.title")}
          label={t("musicPractice.session.objective")}
          initial={composition.nextObjective ?? ""}
          maxLength={SESSION_OBJECTIVE_MAX}
          testId="composition-next-objective-sheet"
          onClose={() => setSheet(null)}
          onSave={(value) => {
            setSheet(null);
            void getMusicCompositionUseCases().then((uc) =>
              uc.setNextObjective(id, value.trim() === "" ? null : value.trim()),
            );
          }}
        />
      ) : null}
      {notice !== null ? <Toast message={notice} /> : null}
    </>
  );

  return { running, area, sheets, requestStart, runningSession: runningHere };
}
