"use client";

import { Pencil, Plus } from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { getBookQuoteUseCases, getMovieQuoteUseCases } from "@/composition/client";
import type { Item } from "@/domain/item";
import { MultilineField } from "@/components/fields";
import { domainColor } from "@/components/list-type-visual";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Sheet } from "@/components/ui/Sheet";
import { TextField } from "@/components/ui/TextField";
import { t } from "@/i18n";
import { itemDomain } from "./item-read-model";

type QuoteRow = { id: string; text: string; secondary: string };

type QuotesAdapter = {
  list(): Promise<QuoteRow[]>;
  subscribe(listener: () => void): () => void;
  save(id: string | null, text: string, secondary: string): Promise<void>;
  remove(id: string): Promise<void>;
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
    async save(id, text, secondary) {
      const page = parsePage(secondary);
      if (id === null) await useCases.addQuote(itemId, { text, page });
      else await useCases.updateQuote(id, { text, page });
    },
    remove: (id) => useCases.deleteQuote(id),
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
    async save(id, text, secondary) {
      const context = secondary.trim() === "" ? null : secondary.trim();
      if (id === null) await useCases.addQuote(itemId, { text, context });
      else await useCases.updateQuote(id, { text, context });
    },
    remove: (id) => useCases.deleteQuote(id),
  };
}

/** « » with no-break spaces, as French typography wants. */
export function quoted(text: string): string {
  return `« ${text.trim()} »`;
}

/** Read-mode quotes (books, films): Newsreader blocks, added and edited in a sheet. */
export function ItemQuotes({ item }: { item: Item }) {
  const isBook = item.type === "book";
  const [adapter, setAdapter] = useState<QuotesAdapter | null>(null);
  const [quotes, setQuotes] = useState<QuoteRow[]>([]);
  const [editing, setEditing] = useState<QuoteRow | "new" | null>(null);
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
    if (adapter) setQuotes(await adapter.list());
  }, [adapter]);

  useEffect(() => {
    if (!adapter) return;
    void refresh();
    return adapter.subscribe(() => void refresh());
  }, [adapter, refresh]);

  const open = (row: QuoteRow | "new") => {
    setEditing(row);
    setText(row === "new" ? "" : row.text);
    setSecondary(row === "new" ? "" : row.secondary);
  };

  const submit = async () => {
    if (!adapter || text.trim() === "") return;
    setBusy(true);
    try {
      await adapter.save(
        editing === "new" || editing === null ? null : editing.id,
        text.trim(),
        secondary,
      );
      setEditing(null);
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!adapter || editing === null || editing === "new") return;
    setBusy(true);
    try {
      await adapter.remove(editing.id);
      setEditing(null);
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
        ? t("detail.quotes.pageShort").replace("{page}", row.secondary)
        : row.secondary;
  const titleId = useId();

  return (
    <section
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
              <li key={quote.id} className="flex items-start gap-2">
                <figure
                  className="min-w-0 flex-1 border-l-[3px] py-0.5 pl-3"
                  style={{ borderColor: color }}
                >
                  <blockquote className="font-voice text-[1.0625rem] leading-[1.45] whitespace-pre-wrap">
                    {quoted(quote.text)}
                  </blockquote>
                  {meta(quote) ? (
                    <figcaption className="mt-1 text-[0.8125rem] font-medium text-sourdine">
                      {meta(quote)}
                    </figcaption>
                  ) : null}
                </figure>
                <IconButton
                  label={t("detail.quotes.edit")}
                  icon={<Pencil className="size-4" strokeWidth={1.75} />}
                  onClick={() => open(quote)}
                />
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <Button
        variant="quiet"
        size="sm"
        className="-ml-3 self-start"
        onClick={() => open("new")}
        data-testid="detail-add-quote"
      >
        <Plus className="size-4" strokeWidth={2} aria-hidden />
        {t("books.quotes.add")}
      </Button>
      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === "new" ? t("books.quotes.add") : t("detail.quotes.edit")}
        footer={
          <div className="flex items-center justify-between gap-2">
            {editing !== null && editing !== "new" ? (
              <Button
                variant="quiet"
                className="text-sourdine"
                disabled={busy}
                onClick={() => void remove()}
              >
                {t("action.delete")}
              </Button>
            ) : (
              <span />
            )}
            <Button disabled={busy || text.trim() === ""} onClick={() => void submit()}>
              {editing === "new" ? t("action.add") : t("action.save")}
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
