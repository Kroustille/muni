"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";

import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import type { FieldEdit } from "@/application/direct-edit/types";
import type { PracticeExercisePatch } from "@/application/music-practice/exercise";
import { getPracticeLogUseCases } from "@/composition/client";
import { DetailBackLink } from "@/components/DetailBackLink";
import { AddLine } from "@/components/direct-edit/add-line";
import { DirectChoice } from "@/components/direct-edit/direct-choice";
import { DirectEditScope, useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectText } from "@/components/direct-edit/direct-text";
import { EditHint } from "@/components/direct-edit/edit-hint";
import { GoneRestore } from "@/components/direct-edit/gone-restore";
import { SettingsLine, SettingsSection } from "@/components/direct-edit/settings-section";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { useLastLive } from "@/components/direct-edit/use-last-live";
import { domainColor } from "@/components/list-type-visual";
import { InstrumentChooser } from "@/components/music-practice/instrument-chooser";
import { PractisedToggle } from "@/components/music-practice/practised-toggle";
import { useExercise } from "@/components/music-practice/use-exercise";
import { usePracticeTap } from "@/components/music-practice/use-practice-tap";
import { useUndoDelete } from "@/components/UndoToast";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-styles";
import { Card } from "@/components/ui/Card";
import { filterChipClasses } from "@/components/ui/chip-styles";
import { IconButton } from "@/components/ui/IconButton";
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

const LIST_HREF = "/music-practice/apprentissage#exercises";
const MAIN = "flex flex-col gap-5";

/** `change` may run twice: a pure function. */
const exerciseEdit = (id: string, patch: PracticeExercisePatch): FieldEdit => ({
  owner: { kind: "practice_exercise", id },
  change: () => patch,
});

/**
 * Exercise page (012 C1): « Pratiqué aujourd'hui » in one tap, « Hier », another day or a note,
 * and the days it was practised (per instrument when there are several). Its title, its instrument
 * and its notes are edited where they are read (028).
 */
export function ExerciseDetail({ id }: { id: string }) {
  return (
    <DirectEditScope key={id} owner={{ kind: "practice_exercise", id }}>
      <ExercisePage id={id} />
    </DirectEditScope>
  );
}

function Back() {
  return <DetailBackLink href={LIST_HREF} label={t("musicPractice.apprentissage.exercises")} />;
}

function ExercisePage({ id }: { id: string }) {
  const { reading, refresh } = useExercise(id);
  const { shown } = useLastLive(reading?.exercise);

  if (reading === undefined) return <main className={MAIN} aria-busy="true" />;
  if (shown === null) return <GoneExercise id={id} exists={reading.exercise !== null} />;
  return (
    <LiveExercise
      exercise={shown}
      instruments={reading.instruments}
      logs={reading.logs}
      refresh={refresh}
    />
  );
}

/** Deleted, or never there. */
function GoneExercise({ id, exists }: { id: string; exists: boolean }) {
  return (
    <main className={MAIN}>
      <Back />
      <div className="flex flex-col items-center gap-4 py-12 text-center">
        <p role="status" className="text-sourdine" data-testid="exercise-gone">
          {t(exists ? "edit.gone" : "musicPractice.exercise.notFound")}
        </p>
        {exists ? <GoneRestore owner={{ kind: "practice_exercise", id }} /> : null}
        <Link href={LIST_HREF} className={buttonClasses({ variant: "secondary" })}>
          {t("musicPractice.apprentissage.exercises")}
        </Link>
      </div>
    </main>
  );
}

function LiveExercise({
  exercise,
  instruments,
  logs,
  refresh,
}: {
  exercise: PracticeExercise;
  instruments: PracticeInstrument[];
  logs: PracticeLog[];
  refresh(): Promise<void>;
}) {
  const { id, notes } = exercise;
  const { open, openField } = useDirectEdit();
  const { showUndo } = useUndoDelete();
  const [form, setForm] = useState<FormFocus | null>(null);
  const [formDate, setFormDate] = useState("");
  const [formInstrument, setFormInstrument] = useState<string | null>(null);
  const [formNote, setFormNote] = useState("");
  const [formError, setFormError] = useState<string | undefined>();
  const today = localCalendarDate();
  const yesterday = previousDay(today);

  const practice = usePracticeTap({ instruments, logs, onChanged: refresh });
  const summary = summarizeExercisePractice(logs, exercise, today);
  /** Null once it was removed: the exercise then reads as one without an instrument. */
  const instrument = instruments.find((row) => row.id === exercise.instrumentId) ?? null;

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

  // Someone who plays one instrument never reads its name; with several, each day says which.
  const nameInstruments =
    summary.severalInstruments || (instruments.length > 1 && summary.lastByInstrument.length > 0);
  const lastLine = nameInstruments
    ? t("musicPractice.exercise.lastPractisedPerInstrument", {
        list: summary.lastByInstrument
          .map((row) =>
            t("musicPractice.exercise.lastOnInstrument", {
              instrument: instrumentName(row.instrumentId),
              when: formatDaysAgoFr(row.date, today),
            }),
          )
          .join(" · "),
      })
    : summary.practisedToday
      ? null
      : summary.lastDay === null
        ? t("musicPractice.exercise.neverPractised")
        : t("musicPractice.exercise.lastPractised", {
            when: formatDaysAgoFr(summary.lastDay, today),
          });

  const practisedYesterday = isExercisePractisedOn(logs, id, yesterday);
  const pending = practice.pending?.exerciseId === id ? practice.pending : null;

  const add = (field: "instrument" | "notes") => ({
    field,
    label: t(`musicPractice.exercise.${field}`),
    name: t(`musicPractice.exercise.edit.addName.${field}`),
    onOpen: () => open(field),
  });

  return (
    <main className={MAIN} data-editing="direct" data-testid="exercise-detail">
      <Back />
      <header className="flex flex-col gap-1">
        <DirectText
          field="title"
          name={t("edit.name.title")}
          as="h1"
          value={exercise.title}
          rules={TEXT_RULES.practice_exercise.title!}
          className="text-2xl leading-[1.1] tracking-[-0.01em]"
          edit={(value) => exerciseEdit(id, { title: value ?? "" })}
          messages={{ changed: t("edit.saved.title"), tooLong: t("validation.titleTooLong") }}
        />
        <UnfinishedOffer field="title" />
        {summary.count > 0 && (
          <p className="text-sm font-medium text-sourdine" data-testid="exercise-meta">
            {tPlural("musicPractice.exercise.practiceDays", summary.count)}
          </p>
        )}
      </header>

      <EditHint />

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
                <span className="text-sm text-sourdine">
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

      <Notes id={id} notes={notes} />

      <SettingsSection>
        {instrument !== null || openField === "instrument" ? (
          <SettingsLine field="instrument" label={t("musicPractice.exercise.instrument")}>
            <DirectChoice
              field="instrument"
              name={t("musicPractice.exercise.edit.name.instrument")}
              value={instrument?.id ?? null}
              options={instruments.map((row) => ({ value: row.id, label: row.name }))}
              clearable
              edit={(instrumentId) => exerciseEdit(id, { instrumentId })}
              messages={{
                changed: t(
                  instrument === null
                    ? "musicPractice.exercise.edit.added.instrument"
                    : "musicPractice.exercise.edit.saved.instrument",
                ),
                removed: t("musicPractice.exercise.edit.removed.instrument"),
              }}
            >
              {instrument?.name}
            </DirectChoice>
          </SettingsLine>
        ) : null}
      </SettingsSection>

      <AddLine
        fields={[
          // Without any instrument, there is nothing to choose: they are added in the library.
          ...(instrument === null && instruments.length > 0 ? [add("instrument")] : []),
          ...(notes === null ? [add("notes")] : []),
        ]}
      />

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
                        ? t("musicPractice.exercise.removeDay", { date: day })
                        : t("musicPractice.exercise.removeDayOn", { date: day, instrument })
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
    </main>
  );
}

/** « Notes », with its title as soon as there is a word, or a cursor. */
function Notes({ id, notes }: Pick<PracticeExercise, "id" | "notes">): ReactNode {
  return (
    <>
      {/* Always mounted: typed words stay on screen until they are read back. */}
      <section
        aria-labelledby="exercise-notes-title"
        className="flex flex-col gap-1 not-has-[[data-field]]:hidden"
        data-testid="exercise-notes"
      >
        <h2 id="exercise-notes-title" className="text-base">
          {t("musicPractice.exercise.notes")}
        </h2>
        <DirectText
          field="notes"
          name={t("musicPractice.exercise.edit.name.notes")}
          value={notes}
          rules={TEXT_RULES.practice_exercise.notes!}
          className="font-voice text-[1.0625rem] leading-[1.45]"
          placeholder={t("musicPractice.exercise.notesPlaceholder")}
          edit={(value) => exerciseEdit(id, { notes: value })}
          messages={{
            changed: t("musicPractice.exercise.edit.saved.notes"),
            added: t("musicPractice.exercise.edit.added.notes"),
            removed: t("musicPractice.exercise.edit.removed.notes"),
            tooLong: t("musicPractice.exercise.notesTooLong"),
          }}
          frame={(text) => (
            <div className="border-l-3 pl-3" style={{ borderColor: domainColor("music") }}>
              {text}
            </div>
          )}
        />
      </section>
      <UnfinishedOffer field="notes" />
    </>
  );
}
