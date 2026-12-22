"use client";

import { useRef, useState, type ReactNode } from "react";

import { getReadingDayUseCases } from "@/composition/client";
import { useTodayGreeting } from "@/components/today/use-today-greeting";
import { useUndoDelete } from "@/components/UndoToast";
import type { Item } from "@/domain/item";
import { t } from "@/i18n";
import { withClampedTitle } from "./clamped-title";
import { isSettled, recordedToast, shownPressed, tapKey, type Tap } from "./use-read-today-logic";
import { WhereAreYouSheet } from "./where-are-you-sheet";

/**
 * « J'ai lu aujourd'hui » on a tile and in the fiche (026 US1). The pressed state shows on the
 * tap itself, before the write, and is taken back if the write fails. A tap on « ✓ Lu
 * aujourd'hui » opens « Où en es-tu ? » and changes nothing by itself. Render `sheet` next to the
 * button, outside any link.
 */
export function useReadToday({
  book,
  recorded,
  todayPage,
  canRemove,
}: {
  book: Pick<Item, "id" | "title" | "pagesRead" | "pageCount">;
  /** Today counts for this book: a recorded day, or its finish day. */
  recorded: boolean;
  /** The page noted for today, if any. */
  todayPage: number | null;
  /** Today is a recorded day, and not the finish day. */
  canRemove: boolean;
}): { pressed: boolean; onPress(): void; sheet: ReactNode } {
  const { showUndo } = useUndoDelete();
  const today = useTodayGreeting()?.dateKey ?? "";
  const key = tapKey(book.id, today);
  const [tap, setTap] = useState<Tap | null>(null);
  /** The day the sheet was opened for: it closes when that day is over. */
  const [sheetDay, setSheetDay] = useState<string | null>(null);
  const writing = useRef(false);

  if (tap !== null && isSettled(tap, key, recorded)) setTap(null);

  /** Shows `pressed` at once, then writes; gives the button back to the data on a failure. */
  async function write(pressed: boolean, task: () => Promise<void>): Promise<void> {
    if (writing.current) return;
    writing.current = true;
    setTap({ key, pressed, saved: false });
    try {
      await task();
      setTap((current) => (current?.key === key ? { ...current, saved: true } : current));
    } catch (error) {
      setTap(null);
      console.error("J'ai lu aujourd'hui: local write failed", error);
    } finally {
      writing.current = false;
    }
  }

  const mark = () =>
    write(true, async () => {
      const useCases = await getReadingDayUseCases();
      const result = await useCases.markDay(book.id);
      // Recorded meanwhile on another device: nothing was written, so nothing to undo.
      if (result.kind === "already_recorded") return;
      showUndo({
        message: withClampedTitle(recordedToast(book.title, result.previousStatus), book.title),
        actionLabel: t("action.cancel"),
        onUndo: () => write(false, () => useCases.undoMark(result)),
      });
    });

  const remove = (day: string) =>
    write(false, async () => {
      const useCases = await getReadingDayUseCases();
      await useCases.removeDay(book.id, day);
      showUndo({
        message: t("readingDays.toast.removed"),
        actionLabel: t("action.cancel"),
        onUndo: () => write(true, () => useCases.restoreDay(book.id, day)),
      });
    });

  const pressed = shownPressed(tap, key, recorded);

  return {
    pressed,
    onPress() {
      // The second tap of a double tap says the same thing as the first.
      if (writing.current) return;
      if (pressed) setSheetDay(today);
      else void mark();
    },
    sheet: (
      <WhereAreYouSheet
        open={sheetDay !== null && sheetDay === today}
        title={book.title}
        page={todayPage ?? book.pagesRead}
        pageCount={book.pageCount}
        canRemove={canRemove}
        onSave={async (text) => (await getReadingDayUseCases()).setTodayPage(book.id, text)}
        onRemove={() => void remove(today)}
        onClose={() => setSheetDay(null)}
      />
    ),
  };
}
