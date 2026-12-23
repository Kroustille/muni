"use client";

import { Plus } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { getBookQuoteUseCases, getMovieQuoteUseCases } from "@/composition/client";
import type { Item } from "@/domain/item";
import { getOpenField, useAnyFieldOpen } from "@/components/direct-edit/open-field";
import { MultilineField } from "@/components/fields/multiline-field";
import { domainColor } from "@/components/list-type-visual";
import { Button } from "@/components/ui/Button";
import { Sheet } from "@/components/ui/Sheet";
import { TextField } from "@/components/ui/TextField";
import { t } from "@/i18n";
import { itemDomain } from "./item-read-model";
import { QuoteDirect, useQuotesWithWordsLeft, type QuoteRow } from "./quote-direct";
import { shownQuotes } from "./quote-edits";

type QuotesAdapter = {
  list(): Promise<QuoteRow[]>;
  subscribe(listener: () => void): () => void;
  add(text: string, secondary: string): Promise<unknown>;
};

function parsePage(value: string): number | null {
  const parsed = Number.parseInt(value.trim(), 10);
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : null;
}

async function bookAdapter(itemId: string): Promise<QuotesAdapter> {
  const useCases = await getBookQuoteUseCases();
  return {
    list: async () =>
      (await useCases.listQuotes(itemId)).map((quote) => ({
        id: quote.id,
        text: quote.text,
        secondary: quote.page === null ? "" : String(quote.page),
      })),
    subscribe: (listener) => useCases.subscribe(itemId, listener),
    add: (text, secondary) => useCases.addQuote(itemId, { text, page: parsePage(secondary) }),
  };
}

async function movieAdapter(itemId: string): Promise<QuotesAdapter> {
  const useCases = await getMovieQuoteUseCases();
  return {
    list: async () =>
      (await useCases.listQuotes(itemId)).map((quote) => ({
        id: quote.id,
        text: quote.text,
        secondary: quote.context ?? "",
      })),
    subscribe: (listener) => useCases.subscribe(itemId, listener),
    add: (text, secondary) =>
      useCases.addQuote(itemId, {
        text,
        context: secondary.trim() === "" ? null : secondary.trim(),
      }),
  };
}

/** « » with no-break spaces, as French typography wants. */
export function quoted(text: string): string {
  return `« ${text.trim()} »`;
}

/**
 * The citations of a book or a film: Newsreader blocks, each edited where it is read (028), inside
 * the page's `DirectEditScope`. A new one is written in a sheet.
 */
export function ItemQuotes({ item }: { item: Item }) {
  const isBook = item.type === "book";
  const [adapter, setAdapter] = useState<QuotesAdapter | null>(null);
  const [quotes, setQuotes] = useState<QuoteRow[]>([]);
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const [secondary, setSecondary] = useState("");
  const [busy, setBusy] = useState(false);
  const color = domainColor(itemDomain(item));

  useEffect(() => {
    let cancelled = false;
    void (isBook ? bookAdapter(item.id) : movieAdapter(item.id)).then((next) => {
      if (!cancelled) setAdapter(next);
    });
    return () => {
      cancelled = true;
    };
  }, [isBook, item.id]);

  const refresh = useCallback(async () => {
    if (!adapter) return;
    const stored = await adapter.list();
    setQuotes((before) => shownQuotes(stored, before, getOpenField()?.ref.owner.id ?? null));
  }, [adapter]);

  useEffect(() => {
    if (!adapter) return;
    void refresh();
    return adapter.subscribe(() => void refresh());
  }, [adapter, refresh]);

  // A citation deleted elsewhere stays while it is being edited; it goes once it is left.
  const anyFieldOpen = useAnyFieldOpen();
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !anyFieldOpen) void refresh();
    wasOpen.current = anyFieldOpen;
  }, [anyFieldOpen, refresh]);

  const withWordsLeft = useQuotesWithWordsLeft();
  const sectionRef = useRef<HTMLElement>(null);
  /** The citation just deleted with the keyboard: the focus it had goes to « Ajouter une citation ». */
  const removed = useRef<string | null>(null);
  useEffect(() => {
    if (removed.current === null || quotes.some(({ id }) => id === removed.current)) return;
    removed.current = null;
    if (document.activeElement === document.body)
      sectionRef.current
        ?.querySelector<HTMLElement>("[data-testid=detail-add-quote]")
        ?.focus({ preventScroll: true });
  }, [quotes]);

  const open = () => {
    setAdding(true);
    setText("");
    setSecondary("");
  };

  const submit = async () => {
    if (!adapter || text.trim() === "") return;
    setBusy(true);
    try {
      await adapter.add(text.trim(), secondary);
      setAdding(false);
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const secondaryLabel = isBook ? t("books.quotes.page") : t("movies.quotes.context");
  const meta = (row: QuoteRow): string | null =>
    row.secondary === ""
      ? null
      : isBook
        ? t("detail.quotes.pageShort", { page: row.secondary })
        : row.secondary;
  const titleId = useId();

  return (
    <section
      ref={sectionRef}
      aria-labelledby={quotes.length > 0 ? titleId : undefined}
      className="flex flex-col gap-3"
      data-testid="detail-quotes"
    >
      {quotes.length > 0 ? (
        <>
          <h2 id={titleId} className="surtitre">
            {t("books.quotes.title")}
          </h2>
          <ul className="flex flex-col gap-3">
            {quotes.map((quote) => (
              <QuoteDirect
                key={quote.id}
                kind={isBook ? "book_quote" : "movie_quote"}
                quote={quote}
                meta={(secondary) => meta({ ...quote, secondary })}
                color={color}
                wordsLeft={withWordsLeft.has(quote.id)}
                onRemoved={(byKey) => {
                  if (byKey) removed.current = quote.id;
                  void refresh();
                }}
              />
            ))}
          </ul>
        </>
      ) : null}
      <Button
        variant="quiet"
        size="sm"
        className="-ml-3 self-start"
        onClick={open}
        data-testid="detail-add-quote"
      >
        <Plus className="size-4" strokeWidth={2} aria-hidden />
        {t("books.quotes.add")}
      </Button>
      <Sheet
        open={adding}
        onClose={() => setAdding(false)}
        title={t("books.quotes.add")}
        footer={
          <div className="flex justify-end">
            <Button disabled={busy || text.trim() === ""} onClick={() => void submit()}>
              {t("action.add")}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4 pt-1">
          <MultilineField
            label={t("detail.quotes.text")}
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="font-voice text-[1.0625rem]"
          />
          <TextField
            label={secondaryLabel}
            value={secondary}
            onChange={(event) => setSecondary(event.target.value)}
            inputMode={isBook ? "numeric" : undefined}
            autoComplete="off"
          />
        </div>
      </Sheet>
    </section>
  );
}
