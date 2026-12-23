"use client";

import { useEffect, useState } from "react";

import { EditTargetGoneError } from "@/application/direct-edit/types";
import { DirectEditScope, useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { DirectPair } from "@/components/direct-edit/direct-pair";
import { recoverOnce } from "@/components/direct-edit/found-words";
import { UnfinishedOffer } from "@/components/direct-edit/unfinished-offer";
import { getDirectEdits, getUnfinishedTexts } from "@/composition/client";
import { t } from "@/i18n";

import { quoteEdit, quoteName, type QuoteKind } from "./quote-edits";

export type QuoteRow = { id: string; text: string; secondary: string };

export type QuoteDirectProps = {
  kind: QuoteKind;
  quote: QuoteRow;
  /** « p. 112 »; null: nothing to read. */
  meta(secondary: string): string | null;
  color: string;
  /** A crash left words in it: they are offered under it. */
  wordsLeft: boolean;
  /** `byKey`: the focus it had must go somewhere. */
  onRemoved(byKey: boolean): void;
};

/** A citation edited where it is read (028 FR-042): it is its own thing, with its own undo. */
export function QuoteDirect(props: QuoteDirectProps) {
  const { kind, quote } = props;
  return (
    <li>
      <DirectEditScope owner={{ kind, id: quote.id }}>
        <Quote {...props} />
      </DirectEditScope>
    </li>
  );
}

function Quote({ kind, quote, meta, color, wordsLeft, onRemoved }: QuoteDirectProps) {
  const { owner, show } = useDirectEdit();
  const [removeFailed, setRemoveFailed] = useState(false);
  const field = `quote:${quote.id}`;
  const isBook = kind === "book_quote";

  const remove = async (byKey: boolean) => {
    setRemoveFailed(false);
    try {
      show(await (await getDirectEdits()).remove(owner), t("edit.removed.quote"));
    } catch (error) {
      if (!(error instanceof EditTargetGoneError)) return setRemoveFailed(true);
    }
    onRemoved(byKey);
  };

  return (
    <>
      <DirectPair
        field={field}
        name={quoteName(quote.text)}
        first={{
          value: quote.text,
          name: t("edit.name.quote"),
          words: "font-voice text-[1.0625rem] leading-[1.45]",
        }}
        second={{
          value: quote.secondary,
          name: t(isBook ? "edit.name.quotePage" : "edit.name.quoteContext"),
          inputMode: isBook ? "numeric" : "text",
          mark: isBook ? t("detail.quotes.pageMark") : undefined,
        }}
        edit={(words, second) => quoteEdit({ kind, id: quote.id }, words, second)}
        messages={{ changed: t("edit.saved.quote"), gone: t("edit.quote.gone") }}
        frame={(parts) => (
          <figure className="border-l-3 pl-3" style={{ borderColor: color }}>
            {parts}
          </figure>
        )}
        onRemove={remove}
      >
        {(second) => {
          const line = meta(second);
          return line === null ? null : (
            <figcaption className="text-[0.8125rem] font-medium text-sourdine">{line}</figcaption>
          );
        }}
      </DirectPair>
      {wordsLeft ? <UnfinishedOffer field={field} /> : null}
      {removeFailed ? (
        <p role="alert" className="text-sm font-medium text-erreur">
          {t("edit.failed")}
        </p>
      ) : null}
    </>
  );
}

const NONE: ReadonlySet<string> = new Set();

/** Asked once for the whole list, when the page opens. */
export function useQuotesWithWordsLeft(asked: boolean): ReadonlySet<string> {
  const [ids, setIds] = useState(NONE);
  useEffect(() => {
    if (!asked) return;
    let gone = false;
    void recoverOnce()
      .then(() => getUnfinishedTexts().leftovers())
      .then((copies) => {
        if (!gone && copies.length > 0) setIds(new Set(copies.map(({ owner }) => owner.id)));
      });
    return () => {
      gone = true;
    };
  }, [asked]);
  return ids;
}
