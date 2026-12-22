"use client";

import { DirectChoice } from "@/components/direct-edit/direct-choice";
import { BOOK_MOODS } from "@/domain/item-book";
import type { Souvenir } from "@/domain/souvenir";
import { t } from "@/i18n";

import { MoodPill } from "./souvenir-chips";
import { souvenirEdit } from "./souvenir-edits";
import { moodLabel } from "./souvenir-format";

/** « Humeur » (028): the pill, then the eight moods in its place. Nothing while empty and closed. */
export function SouvenirMoodField({ souvenir }: { souvenir: Souvenir }) {
  const { id, mood } = souvenir;
  return (
    <DirectChoice
      field="mood"
      name={t("edit.name.mood")}
      value={mood}
      options={BOOK_MOODS.map((value) => ({ value, label: moodLabel(value) }))}
      clearable
      edit={(next) => souvenirEdit(id, () => ({ mood: next }))}
      messages={{
        changed: t(mood === null ? "edit.added.mood" : "edit.saved.mood"),
        removed: t("edit.removed.mood"),
      }}
    >
      {mood === null ? null : <MoodPill mood={mood} />}
    </DirectChoice>
  );
}
