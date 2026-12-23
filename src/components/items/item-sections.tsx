"use client";

import { Plus } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import { MovieStreamingSection } from "@/components/movies/movie-streaming-section";
import { ExternalLinkActions } from "@/components/music/external-link-actions";
import { Button } from "@/components/ui/Button";
import { cardClasses } from "@/components/ui/Card";
import { t } from "@/i18n";
import type { InformationRow } from "./item-read-model";

/** The sections of an item's page (016 US6). Each takes values and callbacks, no item to save. */

/** A card with its title, which names it. */
export function TitledCard({
  title,
  testId,
  children,
}: {
  title: string;
  testId?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={cardClasses({ className: "flex flex-col gap-3" })}
      data-testid={testId}
    >
      <h2 id={id} className="text-lg">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** « Tes impressions » around the owner's words, read here or edited in place. */
export function ImpressionsSection({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="flex flex-col gap-2"
      data-testid="detail-impressions"
    >
      <h2 id={titleId} className="surtitre">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** The owner's words as read, or « Ajouter tes impressions » while there are none. */
export function Impressions({
  title,
  addLabel,
  notes,
  color,
  onAdd,
}: {
  title: string;
  addLabel: string;
  notes: string | null;
  /** Of the rule on the left. */
  color: string;
  onAdd: () => void;
}) {
  const words = notes?.trim() ?? "";
  if (words === "") {
    return (
      <Button variant="quiet" size="sm" className="-ml-3 self-start" onClick={() => onAdd()}>
        <Plus className="size-4" strokeWidth={2} aria-hidden />
        {addLabel}
      </Button>
    );
  }
  return (
    <ImpressionsSection title={title}>
      <p
        className="border-l-3 py-0.5 pl-3 font-voice text-[1.0625rem] leading-[1.45] whitespace-pre-wrap"
        style={{ borderColor: color }}
      >
        {words}
      </p>
    </ImpressionsSection>
  );
}

/** « Résumé », cut to four lines when long. */
export function Synopsis({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const long = text.length > 260;
  return (
    <TitledCard title={t("field.synopsis")} testId="detail-synopsis">
      <p
        className={`text-[0.9375rem] leading-relaxed whitespace-pre-line text-sourdine ${
          long && !expanded ? "line-clamp-4" : ""
        }`}
      >
        {text}
      </p>
      {long ? (
        <Button
          variant="quiet"
          size="sm"
          className="-ml-3 self-start"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? t("detail.readLess") : t("detail.readMore")}
        </Button>
      ) : null}
    </TitledCard>
  );
}

/** « Informations »: rows that don't react, then where to listen or watch. Nothing when empty. */
export function Informations({
  rows,
  spotifyUrl = null,
  soundcloudUrl = null,
  imdbId = null,
}: {
  /** `catalogRows(item)`, or `informationRows(…)` on a page without « Rangement ». */
  rows: InformationRow[];
  /** Of an artist or a track. */
  spotifyUrl?: string | null;
  soundcloudUrl?: string | null;
  /** Of a film or a series: where to watch it. */
  imdbId?: string | null;
}) {
  const hasLinks = Boolean(spotifyUrl?.trim() || soundcloudUrl?.trim());
  const streaming = Boolean(imdbId?.trim());
  if (rows.length === 0 && !hasLinks && !streaming) return null;

  return (
    <TitledCard title={t("detail.information")} testId="detail-information">
      {rows.length > 0 ? (
        // Large text on a phone: the value goes under its label, which would leave it no room.
        <div className="@container">
          <dl className="grid grid-cols-[minmax(6.5rem,auto)_minmax(0,1fr)] gap-x-4 gap-y-2 text-[0.9375rem] @max-[12rem]:grid-cols-1">
            {rows.map((entry) => (
              <div key={entry.key} className="contents">
                <dt className="text-sourdine">{entry.label}</dt>
                <dd className="min-w-0 break-words">{entry.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
      {hasLinks ? (
        <ExternalLinkActions spotifyUrl={spotifyUrl} soundcloudUrl={soundcloudUrl} />
      ) : null}
      {streaming ? <MovieStreamingSection imdbId={imdbId} /> : null}
    </TitledCard>
  );
}
