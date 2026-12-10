"use client";

import { X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import {
  getPracticeExerciseUseCases,
  getPracticeInstrumentUseCases,
  getPracticeLogUseCases,
} from "@/composition/client";
import { DetailBackLink } from "@/components/DetailBackLink";
import { MultilineField } from "@/components/fields/multiline-field";
import { InstrumentChooser } from "@/components/music-practice/instrument-chooser";
import { PractisedToggle } from "@/components/music-practice/practised-toggle";
import { usePracticeTap } from "@/components/music-practice/use-practice-tap";
import { useOnLogsChange } from "@/components/music-practice/use-logs-change";
import { useUndoDelete } from "@/components/UndoToast";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { filterChipClasses } from "@/components/ui/chip-styles";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { TextField } from "@/components/ui/TextField";
import { localCalendarDate, validateDateNotFuture } from "@/domain/music-practice-dates";
import {
  EXERCISE_NOTE_MAX,
  isExercisePractisedOn,
  lastUsedInstrumentId,
  orderedInstrumentChoices,
  summarizeExercisePractice,
} from "@/domain/music-practice/exercise-practice";
import type { PracticeExercise } from "@/domain/practice-exercise";
import type { PracticeInstrument } from "@/domain/practice-instrument";
import type { PracticeLog } from "@/domain/practice-log";
import { t, tPlural } from "@/i18n";
import { formatCalendarDateFr, formatDaysAgoFr, formatRelativeDayFr } from "@/i18n/format";

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

function previousDay(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! - 1)).toISOString().slice(0, 10);
}

type FormFocus = "date" | "note";

/**
 * Exercise page (012 C1): « Pratiqué aujourd'hui » in one tap, « Hier », another day or a note,
 * the days it was practised (per instrument when there are several), and its details.
 */
export function ExerciseDetail({ id }: { id: string }) {
  const { showUndo } = useUndoDelete();
  const [exercise, setExercise] = useState<PracticeExercise | null | undefined>();
  const [instruments, setInstruments] = useState<PracticeInstrument[]>([]);
  const [logs, setLogs] = useState<PracticeLog[]>([]);
  const [notes, setNotes] = useState("");
  const [form, setForm] = useState<FormFocus | null>(null);
  const [formDate, setFormDate] = useState("");
  const [formInstrument, setFormInstrument] = useState<string | null>(null);
  const [formNote, setFormNote] = useState("");
  const [formError, setFormError] = useState<string | undefined>();
  const today = localCalendarDate();
  const yesterday = previousDay(today);

  const refresh = useCallback(async () => {
    const [exerciseUc, logUc] = await Promise.all([
      getPracticeExerciseUseCases(),
      getPracticeLogUseCases(),
    ]);
    setExercise((await exerciseUc.getExercise(id)) ?? null);
    setLogs(await logUc.listLogs());
  }, [id]);

  useEffect(() => {
    void (async () => {
      const [exerciseUc, instrumentUc] = await Promise.all([
        getPracticeExerciseUseCases(),
        getPracticeInstrumentUseCases(),
      ]);
      setNotes((await exerciseUc.getExercise(id))?.notes ?? "");
      setInstruments(
        (await instrumentUc.listInstruments()).filter((row) => row.deletedAt === null),
      );
      await refresh();
    })();
  }, [id, refresh]);

  const practice = usePracticeTap({ instruments, logs, onChanged: refresh });
  useOnLogsChange(() => void refresh());

  const summary = summarizeExercisePractice(logs, { id, title: exercise?.title ?? "" }, today);

  if (exercise === undefined) return <p className="text-sm text-muted">…</p>;

  const back = (
    <DetailBackLink
      href="/music-practice/apprentissage#exercises"
      label={t("musicPractice.apprentissage.exercises")}
    />
  );
  if (exercise === null) return back;

  const instrumentName = (instrumentId: string | null): string =>
    instrumentId === null
      ? t("musicPractice.exercise.noInstrumentShort")
      : (instruments.find((row) => row.id === instrumentId)?.name ??
        t("musicPractice.exercise.noInstrumentShort"));

  const openForm = (focus: FormFocus) => {
    const fallback = lastUsedInstrumentId(logs, id);
    const known = (value: string | null) =>
      value !== null && instruments.some((row) => row.id === value) ? value : null;
    setFormDate(today);
    setFormNote("");
    setFormError(undefined);
    setFormInstrument(
      known(exercise.instrumentId) ?? known(fallback) ?? instruments[0]?.id ?? null,
    );
    setForm(focus);
  };

  const submitForm = async () => {
    if (!formDate || validateDateNotFuture(formDate, today) !== null) {
      setFormError(t("musicPractice.validation.dateFuture"));
      return;
    }
    await practice.record({
      exercise,
      date: formDate,
      instrumentId: instruments.length === 0 ? null : formInstrument,
      note: formNote,
    });
    setForm(null);
  };

  const removeEntry = async (date: string, instrumentId: string | null, note: string | null) => {
    await practice.untap(exercise, date, instrumentId);
    showUndo({
      message: t("musicPractice.exercise.dayRemovedToast"),
      actionLabel: t("action.cancel"),
      onUndo: async () => {
        const uc = await getPracticeLogUseCases();
        await uc.markExercisePractised({
          exerciseId: id,
          exerciseTitle: exercise.title,
          instrumentId,
          date,
          note: note ?? undefined,
        });
        await refresh();
      },
    });
  };

  const saveInstrument = async (value: string) => {
    const uc = await getPracticeExerciseUseCases();
    setExercise(await uc.updateExercise(id, { instrumentId: value === "" ? null : value }));
  };

  const saveNotes = async () => {
    if ((exercise.notes ?? "") === notes.trim()) return;
    const uc = await getPracticeExerciseUseCases();
    const saved = await uc.updateExercise(id, { notes });
    setExercise(saved);
    setNotes(saved.notes ?? "");
  };

  const deleted = exercise.deletedAt !== null;
  const meta = [
    exercise.instrumentId === null ? null : instrumentName(exercise.instrumentId),
    summary.count > 0 ? tPlural("musicPractice.exercise.practiceDays", summary.count) : null,
  ].filter((part): part is string => part !== null);

  // Someone who plays one instrument never reads its name; with several, each day says which.
  const nameInstruments =
    summary.severalInstruments || (instruments.length > 1 && summary.lastByInstrument.length > 0);
  const lastLine = nameInstruments
    ? t("musicPractice.exercise.lastPractisedPerInstrument").replace(
        "{list}",
        summary.lastByInstrument
          .map((row) =>
            t("musicPractice.exercise.lastOnInstrument")
              .replace("{instrument}", instrumentName(row.instrumentId))
              .replace("{when}", formatDaysAgoFr(row.date, today)),
          )
          .join(" · "),
      )
    : summary.practisedToday
      ? null
      : summary.lastDay === null
        ? t("musicPractice.exercise.neverPractised")
        : t("musicPractice.exercise.lastPractised").replace(
            "{when}",
            formatDaysAgoFr(summary.lastDay, today),
          );

  const practisedYesterday = isExercisePractisedOn(logs, id, yesterday);
  const pending = practice.pending?.exerciseId === id ? practice.pending : null;

  return (
    <div className="flex flex-col gap-5" data-testid="exercise-detail">
      <div className="flex flex-col gap-1">
        {back}
        <h1>{exercise.title}</h1>
        {meta.length > 0 && (
          <p className="text-sm font-medium text-sourdine" data-testid="exercise-meta">
            {meta.join(" · ")}
          </p>
        )}
      </div>

      {deleted ? (
        <Button
          variant="secondary"
          onClick={async () => {
            const uc = await getPracticeExerciseUseCases();
            setExercise(await uc.restoreExercise(id));
          }}
          data-testid="exercise-restore"
        >
          {t("musicPractice.restore")}
        </Button>
      ) : (
        <>
          <Card as="section" className="flex flex-col gap-3" data-testid="exercise-practice">
            <PractisedToggle
              pressed={summary.practisedToday}
              label={t("musicPractice.exercise.practisedToday")}
              onToggle={() =>
                void (summary.practisedToday
                  ? practice.untap(exercise, today)
                  : pending?.date === today
                    ? practice.cancel()
                    : practice.tap(exercise, today))
              }
              disabled={practice.busy}
              fullWidth
              testId="exercise-practised-today"
            />
            {pending !== null && (
              <InstrumentChooser
                options={practice.chooserOptions(pending)}
                onPick={(instrumentId) =>
                  void practice.record({ exercise, date: pending.date, instrumentId })
                }
                onCancel={practice.cancel}
                disabled={practice.busy}
                testId="exercise-instrument-chooser"
              />
            )}
            {lastLine !== null && (
              <p className="text-sm text-sourdine" data-testid="exercise-last-practised">
                {lastLine}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <PractisedToggle
                pressed={practisedYesterday}
                label={t("musicPractice.exercise.yesterday")}
                onToggle={() =>
                  void (practisedYesterday
                    ? practice.untap(exercise, yesterday)
                    : practice.tap(exercise, yesterday))
                }
                disabled={practice.busy}
                size="sm"
                testId="exercise-practised-yesterday"
              />
              <Button
                variant="quiet"
                size="sm"
                aria-expanded={form === "date"}
                onClick={() => (form === null ? openForm("date") : setForm(null))}
                data-testid="exercise-other-day"
              >
                {t("musicPractice.exercise.otherDay")}
              </Button>
              <Button
                variant="quiet"
                size="sm"
                aria-expanded={form === "note"}
                onClick={() => (form === null ? openForm("note") : setForm(null))}
                data-testid="exercise-add-note"
              >
                {t("musicPractice.exercise.addNote")}
              </Button>
            </div>
            {form !== null && (
              <form
                className="flex flex-col gap-3 border-t border-trait pt-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitForm();
                }}
                data-testid="exercise-practice-form"
              >
                <TextField
                  type="date"
                  label={t("musicPractice.exercise.formDate")}
                  max={today}
                  value={formDate}
                  autoFocus={form === "date"}
                  onChange={(e) => {
                    setFormDate(e.target.value);
                    setFormError(undefined);
                  }}
                  error={formError}
                  className="w-full"
                  data-testid="exercise-form-date"
                />
                {instruments.length > 1 && (
                  <div
                    role="radiogroup"
                    aria-label={t("musicPractice.exercise.instrument")}
                    className="flex flex-col gap-1"
                  >
                    <span className="text-sm text-muted">
                      {t("musicPractice.exercise.instrument")}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {orderedInstrumentChoices(
                        instruments.map((row) => row.id),
                        lastUsedInstrumentId(logs, id),
                      ).map((instrumentId) => (
                        <button
                          key={instrumentId}
                          type="button"
                          role="radio"
                          aria-checked={formInstrument === instrumentId}
                          className={filterChipClasses(formInstrument === instrumentId)}
                          onClick={() => setFormInstrument(instrumentId)}
                          data-testid={`exercise-form-instrument-${instrumentId}`}
                        >
                          {instrumentName(instrumentId)}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <TextField
                  label={t("musicPractice.exercise.formNote")}
                  placeholder={t("musicPractice.exercise.formNotePlaceholder")}
                  value={formNote}
                  maxLength={EXERCISE_NOTE_MAX}
                  autoFocus={form === "note"}
                  onChange={(e) => setFormNote(e.target.value)}
                  className="w-full"
                  data-testid="exercise-form-note"
                />
                <div className="flex gap-2">
                  <Button
                    type="submit"
                    variant="secondary"
                    size="sm"
                    disabled={practice.busy || formDate === ""}
                    data-testid="exercise-form-save"
                  >
                    {t("musicPractice.exercise.otherDaySave")}
                  </Button>
                  <Button variant="quiet" size="sm" onClick={() => setForm(null)}>
                    {t("action.cancel")}
                  </Button>
                </div>
              </form>
            )}
          </Card>

          {summary.count > 0 && (
            <section className="flex flex-col gap-2" data-testid="exercise-history">
              <h2>{t("musicPractice.exercise.history")}</h2>
              <ul className="divide-y divide-trait rounded-card border border-trait bg-carte">
                {summary.entries.map((entry) => {
                  const day = formatCalendarDateFr(entry.date, today);
                  const instrument = nameInstruments ? instrumentName(entry.instrumentId) : null;
                  return (
                    <li
                      key={`${entry.date}|${entry.instrumentId ?? ""}`}
                      className="flex min-h-12 items-center justify-between gap-2 py-1 pl-4 pr-1"
                      data-testid={`exercise-history-${entry.date}-${entry.instrumentId ?? "none"}`}
                    >
                      <div className="min-w-0">
                        <p>
                          {capitalize(formatRelativeDayFr(entry.date, today))}
                          {instrument !== null && (
                            <span className="text-sourdine"> · {instrument}</span>
                          )}
                        </p>
                        {entry.note !== null && (
                          <p className="font-voice text-[15px] text-sourdine">{entry.note}</p>
                        )}
                      </div>
                      <IconButton
                        label={
                          instrument === null
                            ? t("musicPractice.exercise.removeDay").replace("{date}", day)
                            : t("musicPractice.exercise.removeDayOn")
                                .replace("{date}", day)
                                .replace("{instrument}", instrument)
                        }
                        icon={<X className="size-5" strokeWidth={1.75} />}
                        disabled={practice.busy}
                        onClick={() => void removeEntry(entry.date, entry.instrumentId, entry.note)}
                        data-testid={`exercise-history-remove-${entry.date}-${entry.instrumentId ?? "none"}`}
                      />
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          <section className="flex flex-col gap-3" data-testid="exercise-details">
            <h2>{t("musicPractice.exercise.details")}</h2>
            <Select
              label={t("musicPractice.exercise.instrument")}
              value={exercise.instrumentId ?? ""}
              options={[
                { value: "", label: t("musicPractice.exercise.noInstrument") },
                ...instruments.map((row) => ({ value: row.id, label: row.name })),
              ]}
              onChange={(e) => void saveInstrument(e.target.value)}
              data-testid="exercise-instrument"
            />
            <MultilineField
              label={t("musicPractice.exercise.notes")}
              placeholder={t("musicPractice.exercise.notesPlaceholder")}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={() => void saveNotes()}
              data-testid="exercise-notes"
            />
          </section>
        </>
      )}
    </div>
  );
}
