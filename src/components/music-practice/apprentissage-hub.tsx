"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import {
  getLearningPieceUseCases,
  getPracticeExerciseUseCases,
  getPracticeInstrumentUseCases,
  getPracticeLogUseCases,
  getPracticePlanUseCases,
} from "@/composition/client";
import {
  hydrateTodayExercises,
  resolveTodayExercises,
} from "@/application/music-practice/practice-today";
import { localCalendarDate } from "@/domain/music-practice-dates";
import {
  isExercisePractisedOn,
  lastPracticeDayByExercise,
} from "@/domain/music-practice/exercise-practice";
import { learningPieceStatusLabel } from "@/components/music-practice/status-labels";
import type { LearningPiece } from "@/domain/learning-piece";
import type { PracticeExercise } from "@/domain/practice-exercise";
import type { PracticeInstrument } from "@/domain/practice-instrument";
import type { PracticeLog } from "@/domain/practice-log";
import { normalizeText } from "@/domain/text";
import { displayDate } from "@/components/format-date";
import { buttonClasses } from "@/components/ui/button-styles";
import { t } from "@/i18n";
import { formatDaysAgoFr, formatRelativeDayFr } from "@/i18n/format";
import { PlanEditor } from "@/components/music-practice/plan-editor";
import { InstrumentChooser } from "@/components/music-practice/instrument-chooser";
import { PractisedToggle } from "@/components/music-practice/practised-toggle";
import { usePracticeTap } from "@/components/music-practice/use-practice-tap";
import { useOnLogsChange } from "@/components/music-practice/use-logs-change";
import { fieldClasses } from "@/components/ui/field-styles";

/** A search field over a handful of rows is noise: it shows from this many rows on. */
const SEARCH_MIN_ROWS = 6;
const RECENT_LOGS = 8;

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export function ApprentissageHub() {
  const [instruments, setInstruments] = useState<PracticeInstrument[]>([]);
  const [exercises, setExercises] = useState<PracticeExercise[]>([]);
  const [pieces, setPieces] = useState<LearningPiece[]>([]);
  const [logs, setLogs] = useState<PracticeLog[]>([]);
  const [todayRows, setTodayRows] = useState<
    { exercise: PracticeExercise; assignmentId: string }[]
  >([]);
  const [instrumentName, setInstrumentName] = useState("");
  const [exerciseTitle, setExerciseTitle] = useState("");
  const [pieceTitle, setPieceTitle] = useState("");
  const [exerciseSearch, setExerciseSearch] = useState("");
  const [pieceSearch, setPieceSearch] = useState("");

  const refresh = async () => {
    const instrumentUc = await getPracticeInstrumentUseCases();
    const exerciseUc = await getPracticeExerciseUseCases();
    const pieceUc = await getLearningPieceUseCases();
    const logUc = await getPracticeLogUseCases();
    const planUc = await getPracticePlanUseCases();

    const allInstruments = await instrumentUc.listInstruments();
    const allExercises = await exerciseUc.listExercises();
    const allPieces = await pieceUc.listLearningPieces();
    const allLogs = await logUc.listLogs();
    const plan = await planUc.getActivePlan();

    setInstruments(allInstruments.filter((row) => row.deletedAt === null));
    setExercises(allExercises.filter((row) => row.deletedAt === null));
    setPieces(allPieces.filter((row) => row.deletedAt === null));
    setLogs(allLogs.filter((row) => row.deletedAt === null));
    const today = resolveTodayExercises(plan, localCalendarDate());
    setTodayRows(hydrateTodayExercises(today, allExercises));
  };

  useEffect(() => {
    void refresh();
  }, []);
  useOnLogsChange(() => void refresh());

  const filteredExercises = useMemo(() => {
    const q = normalizeText(exerciseSearch.trim());
    if (!q) return exercises;
    return exercises.filter((row) => normalizeText(row.title).includes(q));
  }, [exercises, exerciseSearch]);

  const filteredPieces = useMemo(() => {
    const q = normalizeText(pieceSearch.trim());
    if (!q) return pieces;
    return pieces.filter((row) => normalizeText(row.title).includes(q));
  }, [pieces, pieceSearch]);

  const today = localCalendarDate();
  const lastDays = useMemo(() => lastPracticeDayByExercise(logs), [logs]);

  const instrumentLabel = (id: string | null) =>
    id === null ? "" : (instruments.find((row) => row.id === id)?.name ?? "");

  const exerciseMeta = (row: PracticeExercise): string => {
    const last = lastDays.get(row.id);
    const practice =
      last === undefined
        ? ""
        : last === today
          ? t("musicPractice.exercise.practisedToday")
          : t("musicPractice.exercise.lastPractised", { when: formatDaysAgoFr(last, today) });
    return [instrumentLabel(row.instrumentId), practice].filter(Boolean).join(" · ");
  };

  const logLabel = (log: PracticeLog): string =>
    [logContent(log), instrumentLabel(log.instrumentId)].filter(Boolean).join(" · ");

  const logContent = (log: PracticeLog): string => {
    const piece = log.learningPieceId
      ? pieces.find((row) => row.id === log.learningPieceId)?.title
      : undefined;
    const titles = log.exerciseIds
      .map((id) => exercises.find((row) => row.id === id)?.title)
      .filter((title): title is string => title !== undefined);
    if (piece) return piece;
    if (titles.length > 0) return titles.join(", ");
    if (log.practiceKind === "improvisation") return t("musicPractice.recentLog.improvisation");
    return t("musicPractice.recentLog.free");
  };

  /** « Fait » on a planned exercise and the library row toggle: the same one-tap rule. */
  const plannedTap = usePracticeTap({ instruments, logs, onChanged: refresh });
  const rowTap = usePracticeTap({ instruments, logs, onChanged: refresh });

  const toggle = (practice: typeof rowTap, exercise: PracticeExercise) => {
    if (isExercisePractisedOn(logs, exercise.id, today)) {
      void practice.untap(exercise, today);
    } else if (practice.pending?.exerciseId === exercise.id) {
      practice.cancel();
    } else {
      void practice.tap(exercise, today);
    }
  };

  const chooserFor = (practice: typeof rowTap, exercise: PracticeExercise, testId: string) => {
    const pending = practice.pending;
    if (pending?.exerciseId !== exercise.id) return null;
    return (
      <InstrumentChooser
        options={practice.chooserOptions(pending)}
        onPick={(instrumentId) =>
          void practice.record({ exercise, date: pending.date, instrumentId })
        }
        onCancel={practice.cancel}
        disabled={practice.busy}
        testId={testId}
      />
    );
  };

  return (
    <div className="space-y-8" data-testid="apprentissage-hub">
      <section id="today" className="space-y-3" data-testid="apprentissage-today">
        <h2 className="text-lg font-semibold">{t("musicPractice.apprentissage.today")}</h2>
        {todayRows.length === 0 ? (
          <p className="text-sm text-sourdine">—</p>
        ) : (
          <ul className="space-y-2">
            {todayRows.map(({ exercise }) => (
              <li
                key={exercise.id}
                className="space-y-2 rounded-card border border-trait bg-carte px-3 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium">{exercise.title}</div>
                    {exercise.instrumentId && (
                      <div className="text-xs text-sourdine">
                        {instrumentLabel(exercise.instrumentId)}
                      </div>
                    )}
                  </div>
                  <PractisedToggle
                    pressed={isExercisePractisedOn(logs, exercise.id, today)}
                    label={t("musicPractice.markDone")}
                    onToggle={() => toggle(plannedTap, exercise)}
                    disabled={plannedTap.busy}
                    size="sm"
                    testId={`today-mark-done-${exercise.id}`}
                  />
                </div>
                {chooserFor(plannedTap, exercise, `today-instrument-chooser-${exercise.id}`)}
              </li>
            ))}
          </ul>
        )}
        {logs.length > 0 && (
          <div className="space-y-1">
            <p className="surtitre text-sourdine">{t("musicPractice.recentLogs")}</p>
            <ul className="text-sm text-sourdine">
              {logs.slice(0, RECENT_LOGS).map((log) => (
                <li key={log.id} data-testid={`recent-log-${log.id}`}>
                  {capitalize(formatRelativeDayFr(log.practicedAt, today))} — {logLabel(log)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section id="plan">
        <PlanEditor exercises={exercises} onPlanUpdated={() => void refresh()} />
      </section>

      <section id="exercises" className="space-y-3" data-testid="apprentissage-exercises">
        <h2 className="text-lg font-semibold">{t("musicPractice.apprentissage.exercises")}</h2>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void (async () => {
              const trimmed = exerciseTitle.trim();
              if (!trimmed) return;
              const uc = await getPracticeExerciseUseCases();
              await uc.createQuick({ title: trimmed });
              setExerciseTitle("");
              await refresh();
            })();
          }}
        >
          <input
            value={exerciseTitle}
            onChange={(e) => setExerciseTitle(e.target.value)}
            placeholder={t("musicPractice.exercise.add")}
            aria-label={t("musicPractice.exercise.add")}
            className={fieldClasses({ className: "min-w-0 flex-1" })}
            data-testid="exercise-quick-add"
          />
          <button type="submit" className={buttonClasses({ variant: "secondary", size: "sm" })}>
            {t("action.add")}
          </button>
        </form>
        {(exercises.length >= SEARCH_MIN_ROWS || exerciseSearch !== "") && (
          <input
            type="search"
            value={exerciseSearch}
            onChange={(e) => setExerciseSearch(e.target.value)}
            placeholder={t("musicPractice.exercise.search")}
            aria-label={t("musicPractice.exercise.search")}
            className={fieldClasses({ className: "w-full" })}
            data-testid="exercise-search"
          />
        )}
        {filteredExercises.length === 0 ? (
          <p className="text-sm text-sourdine" data-testid="exercise-empty">
            {t("musicPractice.empty.exercises")}
          </p>
        ) : (
          <ul className="space-y-2">
            {filteredExercises.map((row) => {
              const meta = exerciseMeta(row);
              return (
                <li key={row.id} className="rounded-card border border-trait bg-carte">
                  <div className="flex items-center gap-1 pr-1">
                    <Link
                      href={`/music-practice/apprentissage/exercises/${row.id}`}
                      className="min-w-0 flex-1 rounded-xl px-3 py-2"
                      data-testid={`exercise-row-${row.id}`}
                    >
                      <div className="font-medium">{row.title}</div>
                      {meta && <div className="text-xs text-sourdine">{meta}</div>}
                    </Link>
                    <PractisedToggle
                      iconOnly
                      pressed={isExercisePractisedOn(logs, row.id, today)}
                      label={t("musicPractice.exercise.practisedToday")}
                      onToggle={() => toggle(rowTap, row)}
                      disabled={rowTap.busy}
                      testId={`exercise-row-practised-${row.id}`}
                    />
                  </div>
                  {rowTap.pending?.exerciseId === row.id && (
                    <div className="px-3 pb-3">
                      {chooserFor(rowTap, row, `exercise-row-instrument-chooser-${row.id}`)}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section id="repertoire" className="space-y-3" data-testid="apprentissage-repertoire">
        <h2 className="text-lg font-semibold">{t("musicPractice.apprentissage.repertoire")}</h2>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void (async () => {
              const trimmed = pieceTitle.trim();
              if (!trimmed) return;
              const uc = await getLearningPieceUseCases();
              await uc.createPiece({ title: trimmed });
              setPieceTitle("");
              await refresh();
            })();
          }}
        >
          <input
            value={pieceTitle}
            onChange={(e) => setPieceTitle(e.target.value)}
            placeholder={t("musicPractice.piece.add")}
            aria-label={t("musicPractice.piece.add")}
            className={fieldClasses({ className: "min-w-0 flex-1" })}
            data-testid="piece-quick-add"
          />
          <button type="submit" className={buttonClasses({ variant: "secondary", size: "sm" })}>
            {t("action.add")}
          </button>
        </form>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void (async () => {
              const trimmed = instrumentName.trim();
              if (!trimmed) return;
              const uc = await getPracticeInstrumentUseCases();
              await uc.createQuick({ name: trimmed });
              setInstrumentName("");
              await refresh();
            })();
          }}
        >
          <input
            value={instrumentName}
            onChange={(e) => setInstrumentName(e.target.value)}
            placeholder={t("musicPractice.instrument.add")}
            aria-label={t("musicPractice.instrument.add")}
            className={fieldClasses({ className: "min-w-0 flex-1" })}
            data-testid="instrument-quick-add"
          />
          <button type="submit" className={buttonClasses({ variant: "secondary", size: "sm" })}>
            {t("action.add")}
          </button>
        </form>
        {(pieces.length >= SEARCH_MIN_ROWS || pieceSearch !== "") && (
          <input
            type="search"
            value={pieceSearch}
            onChange={(e) => setPieceSearch(e.target.value)}
            placeholder={t("musicPractice.piece.search")}
            aria-label={t("musicPractice.piece.search")}
            className={fieldClasses({ className: "w-full" })}
            data-testid="piece-search"
          />
        )}
        {filteredPieces.length === 0 ? (
          <p className="text-sm text-sourdine" data-testid="learning-piece-empty">
            {t("musicPractice.empty.learningPieces")}
          </p>
        ) : (
          <ul className="space-y-2">
            {filteredPieces.map((row) => (
              <li key={row.id}>
                <Link
                  href={`/music-practice/apprentissage/pieces/${row.id}`}
                  className="block min-h-14 rounded-card border border-trait bg-carte px-3 py-2 transition-colors duration-150 hover:border-sourdine"
                  data-testid={`learning-piece-row-${row.id}`}
                >
                  <div className="font-medium">{row.title}</div>
                  <div className="text-xs text-sourdine">
                    {learningPieceStatusLabel(row.status)}
                    {row.lastPracticedAt ? ` · ${displayDate(row.lastPracticedAt)}` : ""}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
