"use client";

import Link from "next/link";
import { Lightbulb } from "lucide-react";

import { localCalendarDate } from "@/domain/music-practice-dates";
import type { IdeasRecap } from "@/domain/ideas/ideas-recap";
import { t, tPlural } from "@/i18n";
import { formatCalendarDateFr } from "@/i18n/format";
import { ideasRecapSentence } from "./recap-ideas-copy";

/** Lines shown before « et {n} autres » (021 contract ui-routes § Récap). */
export const RECAP_IDEAS_MAX_LINES = 10;

/**
 * 021 US5: the récap's « Idées » section after the domain sections — the sentence, then one
 * line per idea realised in the period, newest first, each opening the idea.
 */
export function RecapIdeasSection({ ideas }: { ideas: IdeasRecap }) {
  const today = localCalendarDate();
  const shown = ideas.lines.slice(0, RECAP_IDEAS_MAX_LINES);
  const more = ideas.lines.length - shown.length;
  return (
    <section data-testid="recap-ideas" aria-labelledby="recap-ideas-title">
      <h2 id="recap-ideas-title" className="mb-2 text-lg font-medium">
        {t("recap.ideas.title")}
      </h2>
      <p data-testid="recap-ideas-summary" className="mb-2 text-sm text-sourdine">
        {ideasRecapSentence(ideas)}
      </p>
      {shown.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {shown.map((line) => (
            <li
              key={line.id}
              data-testid="recap-ideas-line"
              className="rounded-xl border border-trait bg-carte px-3 py-2"
            >
              <Link href={`/items/${line.id}`} className="flex items-start gap-2 hover:underline">
                <Lightbulb
                  aria-hidden="true"
                  className="mt-0.5 size-4 shrink-0 text-plume"
                  strokeWidth={1.9}
                />
                <span className="min-w-0">
                  <span className="block font-medium break-words">{line.title}</span>
                  <span className="mt-0.5 block text-sm text-sourdine">
                    {t("status.realized")} · {formatCalendarDateFr(line.realizedOn, today)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {more > 0 ? (
        <p data-testid="recap-ideas-more" className="mt-2 text-sm text-sourdine">
          {tPlural("recap.ideas.more", more)}
        </p>
      ) : null}
    </section>
  );
}
