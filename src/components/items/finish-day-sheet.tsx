"use client";

import type { ReactNode } from "react";

import { finishDateEdit } from "@/application/direct-edit/work-edits";
import { DateSheet } from "@/components/direct-edit/date-sheet";
import { useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { useSheetFocus } from "@/components/direct-edit/use-sheet-focus";
import type { Item } from "@/domain/item";
import { isFinished, recordedFinishDate, type FinishDateChoice } from "@/domain/item-finish";
import { t } from "@/i18n";

/**
 * « Lu le 21 déc. » touched in the header (028, 2026-12-23): the day a book or a film was finished,
 * or « Je ne sais plus ». A day only derived (`unrecorded`) isn't an answer: nothing is pressed.
 */
export function FinishDaySheet({
  item,
  today,
  open,
  onClose,
}: {
  item: Item;
  today: string;
  open: boolean;
  onClose(): void;
}): ReactNode {
  const { save } = useDirectEdit();
  const focus = useSheetFocus("finishedOn", true);
  const { id, type } = item;
  const recorded = recordedFinishDate(item);
  const answer = (choice: FinishDateChoice) =>
    void save(finishDateEdit(id, choice, today), t("edit.saved.date"));

  return (
    <DateSheet
      open={open && isFinished(item)}
      onClose={() => {
        onClose();
        focus.closed();
      }}
      title={t(type === "book" ? "finishDate.question.book" : "finishDate.question.movie")}
      value={recorded?.kind === "date" ? recorded.date : null}
      today={today}
      chips={["today", "yesterday"]}
      onPick={(date) => answer({ kind: "date", date })}
      unknown={{
        selected: recorded?.kind === "unknown",
        onPick: () => answer({ kind: "unknown" }),
      }}
    />
  );
}
