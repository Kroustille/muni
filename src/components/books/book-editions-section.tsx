"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { canUnlinkWorkId, workSiblings } from "@/application/books/work-grouping";
import type { DirectEdits } from "@/application/direct-edit/direct-edits";
import type { UndoPlan } from "@/application/direct-edit/types";
import { linkEditions, unlinkEdition } from "@/application/direct-edit/work-edits";
import { getDirectEdits, getItemUseCases } from "@/composition/client";
import { useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { useSheetFocus } from "@/components/direct-edit/use-sheet-focus";
import { Button } from "@/components/ui/Button";
import { cardClasses } from "@/components/ui/Card";
import { Sheet } from "@/components/ui/Sheet";
import { TextField } from "@/components/ui/TextField";
import type { Item } from "@/domain/item";
import { t } from "@/i18n";

type Book = Item & { type: "book" };

export type BookEditionsSectionProps = {
  item: Book;
  onChanged?: () => void;
  pickerOpen?: boolean;
  onPickerClose?(): void;
};

function editionCountLabel(count: number): string {
  return t("books.editions.count", { count });
}

/** Read again after a sync, or an « Annuler » that reached other books than this one. */
function useLiveBooks(item: Item): { books: Item[] | null; refresh(): Promise<void> } {
  const [books, setBooks] = useState<Item[] | null>(null);
  const isBook = item.type === "book";
  const gone = useRef(false);

  const refresh = useCallback(async () => {
    const next = await (await getItemUseCases()).listItems("book");
    if (!gone.current) setBooks(next);
  }, []);

  useEffect(() => {
    gone.current = false;
    if (!isBook) return;
    let unsubscribe: (() => void) | undefined;
    void refresh();
    void getItemUseCases().then((useCases) => {
      if (!gone.current) unsubscribe = useCases.subscribe(() => void refresh());
    });
    return () => {
      gone.current = true;
      unsubscribe?.();
    };
  }, [isBook, refresh]);

  return { books, refresh };
}

/**
 * Whether the page shows this book's other editions, or offers « + Autre édition »; null until the
 * library is read, and for anything but a book.
 */
export function useHasEditions(item: Item): boolean | null {
  const { books } = useLiveBooks(item);
  if (item.type !== "book" || books === null) return null;
  return workSiblings(books, item as Book).length > 0;
}

/**
 * The other editions of a book, on its page edited in place (028), inside `DirectEditScope`:
 * nothing shows without one but the picker, which « + Autre édition » opens, and each change can be
 * undone.
 */
export function BookEditionsSection({
  item,
  onChanged,
  pickerOpen = false,
  onPickerClose,
}: BookEditionsSectionProps): ReactNode {
  const { show } = useDirectEdit();
  const { books, refresh } = useLiveBooks(item);
  const [picking, setPicking] = useState(false);
  const [failed, setFailed] = useState<"link" | "unlink" | null>(null);
  /** Not a disabled button: the one that has the focus would lose it. */
  const busy = useRef(false);
  const library = useMemo(() => books ?? [], [books]);
  const siblings = useMemo(() => workSiblings(library, item), [library, item]);
  const focus = useSheetFocus("edition", siblings.length > 0);

  const change = async (
    how: "link" | "unlink",
    write: (edits: DirectEdits, books: readonly Item[]) => Promise<UndoPlan>,
  ) => {
    if (busy.current) return;
    busy.current = true;
    setFailed(null);
    try {
      const undo = await write(
        await getDirectEdits(),
        await (await getItemUseCases()).listItems("book"),
      );
      focus.leaves(how === "link");
      if (how === "link") closePicker();
      else focus.closed();
      await refresh();
      onChanged?.();
      if (undo.length === 0) return;
      show(undo, t(how === "link" ? "edit.added.edition" : "edit.removed.edition"));
    } catch {
      setFailed(how);
    } finally {
      busy.current = false;
    }
  };

  const closePicker = () => {
    setPicking(false);
    setFailed(null);
    onPickerClose?.();
    focus.closed();
  };

  return (
    <>
      {siblings.length > 0 ? (
        <EditionsCard
          item={item}
          siblings={siblings}
          onLink={() => setPicking(true)}
          onUnlink={() => void change("unlink", (edits, all) => unlinkEdition(edits, all, item.id))}
        >
          {failed === "unlink" ? <SaveFailed /> : null}
        </EditionsCard>
      ) : null}
      <EditionPicker
        open={pickerOpen || picking}
        onClose={closePicker}
        library={library}
        item={item}
        onPick={(targetId) =>
          void change("link", (edits, all) =>
            linkEditions(edits, all, item.id, targetId, crypto.randomUUID()),
          )
        }
      >
        {failed === "link" ? <SaveFailed /> : null}
      </EditionPicker>
    </>
  );
}

function SaveFailed() {
  return (
    <p role="alert" className="text-sm font-medium text-erreur">
      {t("edit.failed")}
    </p>
  );
}

/** Exported for its test. */
export function EditionsCard({
  item,
  siblings,
  onLink,
  onUnlink,
  children,
}: {
  item: Book;
  siblings: readonly Book[];
  onLink(): void;
  onUnlink(): void;
  children?: ReactNode;
}) {
  const showUnlink = canUnlinkWorkId(item.workId) && siblings.length > 0;

  return (
    <section
      className={cardClasses({ className: "flex flex-col gap-3" })}
      data-field="edition"
      data-pattern="people"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base">{t("books.editions.other")}</h2>
        {siblings.length > 0 ? (
          <span className="text-xs text-sourdine">{editionCountLabel(siblings.length + 1)}</span>
        ) : null}
      </div>

      {siblings.length > 0 ? (
        <ul className="flex flex-col gap-1">
          {siblings.map((sibling) => (
            <li key={sibling.id}>
              <Link
                href={`/items/${sibling.id}`}
                className="flex min-h-11 flex-wrap items-center rounded-control border border-trait px-3 py-2 text-sm hover:bg-brume"
              >
                <span className="min-w-0 font-medium [overflow-wrap:anywhere]">
                  {sibling.title}
                </span>
                {sibling.isbn ? (
                  <span className="ml-2 text-xs text-sourdine">{sibling.isbn}</span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button
          variant="quiet"
          size="sm"
          className="-ml-3"
          onClick={onLink}
          data-testid="edit-change"
        >
          <Plus className="size-4 shrink-0" strokeWidth={2} aria-hidden />
          {t("books.editions.link")}
        </Button>
        {showUnlink ? (
          <Button type="button" variant="secondary" onClick={onUnlink}>
            {t("books.editions.unlink")}
          </Button>
        ) : null}
      </div>

      {children}
    </section>
  );
}

type EditionPickerProps = {
  open: boolean;
  onClose(): void;
  library: readonly Item[];
  item: Book;
  onPick(targetId: string): void;
  children?: ReactNode;
};

/** A title typed is forgotten when the picker closes. */
function EditionPicker(props: EditionPickerProps) {
  return props.open ? <OpenEditionPicker {...props} /> : null;
}

function OpenEditionPicker({ onClose, library, item, onPick, children }: EditionPickerProps) {
  const [query, setQuery] = useState("");
  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return library
      .filter((entry) => entry.type === "book" && entry.id !== item.id && entry.deletedAt === null)
      .filter((entry) => item.workId === null || entry.workId !== item.workId)
      .filter((entry) => q === "" || entry.title.toLowerCase().includes(q));
  }, [library, item, query]);

  return (
    <Sheet open onClose={onClose} title={t("books.editions.link")}>
      <div className="flex flex-col gap-3">
        <TextField
          label={t("books.catalog.search.placeholder")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {children}
        <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto">
          {candidates.length === 0 ? (
            <li className="text-sm text-sourdine">{t("books.catalog.empty")}</li>
          ) : (
            candidates.map((candidate) => (
              <li key={candidate.id}>
                <button
                  type="button"
                  className="min-h-11 w-full rounded-control border border-trait px-3 py-2 text-left text-sm hover:bg-brume"
                  onClick={() => onPick(candidate.id)}
                >
                  <span className="font-medium [overflow-wrap:anywhere]">{candidate.title}</span>
                  {candidate.author ? (
                    <span className="mt-0.5 block text-xs text-sourdine">{candidate.author}</span>
                  ) : null}
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </Sheet>
  );
}
