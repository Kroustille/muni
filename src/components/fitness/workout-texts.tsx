"use client";

import { NotebookPen } from "lucide-react";

import { TEXT_RULES } from "@/application/direct-edit/text-rules";
import { dayNoteEdit, workoutTitleEdit } from "@/application/direct-edit/workout-edits";
import { useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectText } from "@/components/direct-edit/direct-text";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { IconButton } from "@/components/ui/IconButton";
import type { DayNoteField } from "@/domain/fitness/exercise-identity";
import type { FitnessWorkoutLog } from "@/domain/fitness/workout-log";
import { t } from "@/i18n";

/** A workout's title, edited where it is read (028). `live`: only its words open it. */
export function WorkoutTitle({
  workout: { id, title },
  live,
}: {
  workout: FitnessWorkoutLog;
  live: boolean;
}) {
  return (
    <>
      {/* Between two sets, a tap beside the title only puts the keyboard away. */}
      <div className={live ? "w-fit max-w-full" : ""}>
        <DirectText
          field="title"
          name={t("edit.name.title")}
          as="h1"
          value={title}
          rules={TEXT_RULES.workout.title!}
          className="text-2xl leading-[1.1] tracking-[-0.01em]"
          edit={(value) => workoutTitleEdit(id, value ?? "")}
          messages={{ changed: t("edit.saved.title"), tooLong: t("validation.titleTooLong") }}
        />
      </div>
      <UnfinishedOffer field="title" />
    </>
  );
}

export type DayNoteProps = {
  workoutId: string;
  field: DayNoteField;
  /** The exercise's name, for a screen reader: a workout has several notes. */
  exercise: string;
  note: string | undefined;
};

/** « Note du jour » of an exercise, edited in its card. */
export function DayNote({ workoutId, field, exercise, note }: DayNoteProps) {
  return (
    <>
      <DirectText
        field={field}
        name={t("fitness.workout.edit.name.dayNote", { exercise })}
        value={note ?? null}
        rules={TEXT_RULES.workout.dayNote!}
        className="font-voice text-sm leading-normal text-encre"
        placeholder={t("fitness.workout.dayNotePlaceholder")}
        edit={(value) => dayNoteEdit(workoutId, field, value)}
        messages={{
          changed: t("edit.saved.dayNote"),
          added: t("edit.added.dayNote"),
          removed: t("edit.removed.dayNote"),
          tooLong: t("fitness.workout.dayNoteTooLong"),
        }}
      />
      <UnfinishedOffer field={field} />
    </>
  );
}

/** In the corner of a card without a note, where « ⋯ » is while editing: it takes no room. */
export function AddDayNote({ field, exercise, note }: DayNoteProps) {
  const { openField, open } = useDirectEdit();
  if (note !== undefined || openField === field) return null;
  return (
    <IconButton
      label={t("edit.add", { field: t("fitness.workout.edit.addName.dayNote", { exercise }) })}
      icon={<NotebookPen className="size-5" strokeWidth={1.75} />}
      className="text-sourdine"
      data-testid="edit-add"
      data-add={field}
      onClick={() => open(field)}
    />
  );
}
