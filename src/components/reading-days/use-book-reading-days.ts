"use client";

import { useEffect, useState } from "react";

import type { BookReadingDay } from "@/application/reading-days/reading-day-use-cases";
import { countReadingDays } from "@/application/reading-days/reading-days-query";
import { shiftDay } from "@/components/code-projects/code-projects-format";
import { useTodayGreeting } from "@/components/today/use-today-greeting";
import { useUndoDelete } from "@/components/UndoToast";
import { getReadingDayUseCases } from "@/composition/client";
import type { Item } from "@/domain/item";
import { t } from "@/i18n";
import { bookToday, notedToast } from "./book-reading-days-logic";
import { withClampedTitle } from "./clamped-title";
import type { ReadingDaysSectionProps } from "./reading-days-section";

export type BookReadingDays = {
  /** What `useReadToday` needs of today; `loaded` is false until the days are read. */
  today: ReturnType<typeof bookToday> & { loaded: boolean };
  /** « Jours de lecture », or null for another item and until the days are read. */
  section: ReadingDaysSectionProps | null;
};

/**
 * A book's reading days in its fiche (026 US2): read from the device, kept fresh, with « Hier »,
 * « Autre jour… » and « Retirer ce jour ». Any other item has none.
 */
export function useBookReadingDays({
  id,
  type,
  title,
}: Pick<Item, "id" | "type" | "title">): BookReadingDays {
  const bookId = type === "book" ? id : null;
  const { showUndo } = useUndoDelete();
  const today = useTodayGreeting()?.dateKey ?? null;
  const [days, setDays] = useState<BookReadingDay[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setDays(null);
    setNotice(null);
    if (bookId === null) return;
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    void getReadingDayUseCases().then((useCases) => {
      if (cancelled) return;
      const refresh = () =>
        void useCases.listForBook(bookId).then((next) => {
          if (!cancelled) setDays(next);
        });
      refresh();
      unsubscribe = useCases.subscribe(refresh);
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [bookId]);

  if (bookId === null || days === null || today === null) {
    return { today: { ...bookToday([], ""), loaded: false }, section: null };
  }

  async function note(book: string, day: string, currentDay: string): Promise<void> {
    // Said again on a second tap: the line empties first, or it would not be announced.
    setNotice(null);
    const useCases = await getReadingDayUseCases();
    const result = await useCases.markDay(book, day);
    if (result.kind === "already_recorded") {
      setNotice(t("readingDays.already"));
      return;
    }
    showUndo({
      message: withClampedTitle(notedToast(result, title, currentDay), title),
      actionLabel: t("action.cancel"),
      onUndo: () => useCases.undoMark(result),
    });
  }

  async function remove(book: string, day: string): Promise<void> {
    setNotice(null);
    const useCases = await getReadingDayUseCases();
    await useCases.removeDay(book, day);
    showUndo({
      message: t("readingDays.toast.removed"),
      actionLabel: t("action.cancel"),
      onUndo: () => useCases.restoreDay(book, day),
    });
  }

  const orLog = (writing: Promise<void>) =>
    void writing.catch((error) => console.error("Jours de lecture: local write failed", error));

  return {
    today: { ...bookToday(days, today), loaded: true },
    section: {
      days,
      count: countReadingDays(days),
      today,
      notice,
      onYesterday: () => orLog(note(bookId, shiftDay(today, -1), today)),
      onPickDay: (day) => note(bookId, day, today),
      onRemove: (day) => orLog(remove(bookId, day)),
    },
  };
}
