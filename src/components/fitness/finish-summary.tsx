"use client";

import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { FilterChip } from "@/components/ui/Chip";
import { buttonClasses } from "@/components/ui/button-styles";
import { readRecoveryInput, type RecoveryScoreField } from "@/domain/fitness/field-input";
import type { FitnessWorkoutLog, RecoveryCheckIn } from "@/domain/fitness/workout-log";
import { t, tPlural, type MessageKey } from "@/i18n";
import { fillMessage } from "./fitness-format";

const SCORES = [1, 2, 3, 4, 5] as const;
const FIELDS: { field: RecoveryScoreField; label: MessageKey }[] = [
  { field: "sleep", label: "fitness.recovery.sleep" },
  { field: "energy", label: "fitness.recovery.energy" },
  { field: "soreness", label: "fitness.recovery.soreness" },
];
const NOTE_MAX = 2000;

/** Sommeil, Énergie, Courbatures as 1–5 chips, and a note; each saves on its own (A16). */
function RecoveryCheckInForm({
  initial,
  onChange,
}: {
  initial: RecoveryCheckIn | null;
  onChange: (recovery: RecoveryCheckIn | null) => void;
}) {
  const id = useId();
  const [recovery, setRecovery] = useState(initial);
  const [note, setNote] = useState(initial?.note ?? "");

  const save = (next: RecoveryCheckIn | null) => {
    setRecovery(next);
    onChange(next);
  };

  const pick = (field: RecoveryScoreField, score: number) => {
    const typed = recovery?.[field] === score ? "" : String(score);
    const read = readRecoveryInput(recovery, field, typed);
    if (read.ok) save(read.recovery);
  };

  const saveNote = () => {
    const trimmed = note.trim().slice(0, NOTE_MAX);
    if (trimmed === (recovery?.note ?? "")) return;
    const next: RecoveryCheckIn = { ...recovery };
    if (trimmed === "") delete next.note;
    else next.note = trimmed;
    save(Object.keys(next).length === 0 ? null : next);
  };

  return (
    <section
      className="rounded-card bg-carte p-4 shadow-carte"
      data-testid="fitness-recovery-sheet"
    >
      <h2>{t("fitness.recovery.title")}</h2>
      <div className="mt-3 flex flex-col gap-3">
        {FIELDS.map(({ field, label }) => (
          <div key={field} role="group" aria-labelledby={`${id}-${field}`}>
            <p id={`${id}-${field}`} className="mb-1 text-sm font-semibold text-encre">
              {t(label)}
            </p>
            <div className="flex gap-2">
              {SCORES.map((score) => (
                <FilterChip
                  key={score}
                  selected={recovery?.[field] === score}
                  className="min-w-11 justify-center"
                  data-testid={`fitness-recovery-${field}-${score}`}
                  onClick={() => pick(field, score)}
                >
                  {score}
                </FilterChip>
              ))}
            </div>
          </div>
        ))}
        <div>
          <label htmlFor={`${id}-note`} className="mb-1 block text-sm font-semibold text-encre">
            {t("fitness.recovery.note")}
          </label>
          <textarea
            id={`${id}-note`}
            rows={2}
            maxLength={NOTE_MAX}
            value={note}
            data-testid="fitness-recovery-note"
            onChange={(event) => setNote(event.target.value)}
            onBlur={saveNote}
            className="w-full rounded-control border border-trait bg-carte px-3 py-2 text-base text-encre"
          />
        </div>
      </div>
    </section>
  );
}

/**
 * After **Terminer la séance** (019 ui-routes § Finish summary): « Séance terminée »,
 * « 45 min · 16 séries », records, « Pour la prochaine fois », the recovery check-in and
 * **Retour au sport**, the screen's primary action.
 */
export function FinishSummary({
  workout,
  durationMinutes,
  workSetCount,
  records,
  suggestions,
  onRecovery,
}: {
  workout: FitnessWorkoutLog;
  durationMinutes: number | null;
  workSetCount: number;
  records: string[];
  suggestions?: ReactNode;
  onRecovery: (recovery: RecoveryCheckIn | null) => void;
}) {
  const sets = tPlural("fitness.summary.sets", workSetCount);
  return (
    <div className="flex flex-col gap-4" data-testid="fitness-finish-summary">
      <header>
        <h1>{t("fitness.summary.title")}</h1>
        <p className="mt-1 text-sourdine" data-testid="fitness-finish-stats">
          {durationMinutes === null
            ? sets
            : fillMessage(t("fitness.summary.stats"), {
                duration: fillMessage(t("fitness.unit.minutes"), { value: durationMinutes }),
                sets,
              })}
        </p>
      </header>
      {records.length > 0 ? (
        <section
          className="rounded-card bg-carte p-4 shadow-carte"
          data-testid="fitness-finish-records"
        >
          <h2>{t("fitness.summary.records")}</h2>
          <ul className="mt-2 flex flex-col gap-1">
            {records.map((record) => (
              <li key={record} className="text-encre">
                {record}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {suggestions}
      <RecoveryCheckInForm initial={workout.recovery} onChange={onRecovery} />
      <Link
        href="/fitness"
        className={buttonClasses({ fullWidth: true, size: "lg" })}
        data-variant="primary"
        data-testid="fitness-finish-back"
      >
        {t("fitness.summary.back")}
      </Link>
    </div>
  );
}
