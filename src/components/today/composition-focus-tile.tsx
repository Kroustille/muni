"use client";

import { Pin } from "lucide-react";
import Link from "next/link";

import type { CompositionFocusCard } from "@/application/music-practice/composition-focus";
import { CompositionIconTile } from "@/components/music-practice/composition-icon-tile";
import {
  compositionHref,
  stageLabel,
  whenLabel,
} from "@/components/music-practice/composition-format";
import { runningHeading, useElapsedNow } from "@/components/music-practice/composition-running";
import { buttonClasses } from "@/components/ui/button-styles";
import { t } from "@/i18n";

/**
 * Aujourd'hui › En cours, the composition in focus (022 US3, ui-routes § Focus tile): the running
 * session with « Terminer », or the next objective with « Commencer une séance ». Secondary
 * buttons: the capture field stays the screen's one primary action.
 */
export function CompositionFocusTile({
  card,
  today,
}: {
  card: CompositionFocusCard;
  today: string;
}) {
  const running = card.running;
  const now = useElapsedNow(running?.startedAt ?? null);
  const line =
    card.nextObjective !== null
      ? t("today.composition.nextObjective", { objective: card.nextObjective })
      : card.lastSessionDay !== null
        ? t("musicPractice.composition.lastSession", {
            when: whenLabel(card.lastSessionDay, today),
          })
        : null;
  return (
    <div
      data-testid="today-composition-focus"
      aria-label={t("today.composition.focusAria", { title: card.title })}
      role="group"
      className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-[min(0.625rem,10px)] rounded-card border border-trait bg-carte p-[min(0.625rem,10px)]"
    >
      <CompositionIconTile size="sm" />
      <div className="flex min-w-0 flex-col gap-0.5">
        <div className="flex items-start justify-between gap-2">
          <Link
            href={compositionHref(card.compositionId)}
            className="line-clamp-2 text-sm leading-tight font-semibold text-encre hover:underline"
            data-testid="today-composition-focus-title"
          >
            {card.title}
          </Link>
          {card.pinned ? (
            <Pin
              className="mt-0.5 size-4 shrink-0 text-musique"
              strokeWidth={2}
              role="img"
              aria-label={t("musicPractice.composition.pinned")}
            />
          ) : null}
        </div>
        {running !== null ? (
          <>
            <span className="text-xs text-encre" data-testid="today-composition-focus-running">
              {runningHeading(
                { startedAt: running.startedAt, endedAt: null, deletedAt: null },
                now,
                today,
              )}
            </span>
            {running.objective !== null ? (
              <span className="truncate text-xs text-sourdine">
                {t("musicPractice.session.objectiveLine", { objective: running.objective })}
              </span>
            ) : null}
          </>
        ) : (
          <>
            <span className="truncate text-xs text-sourdine">{stageLabel(card.stage)}</span>
            {line !== null ? (
              <span
                className="truncate text-xs text-sourdine"
                data-testid="today-composition-focus-line"
              >
                {line}
              </span>
            ) : null}
          </>
        )}
      </div>
      {/* Under the icon too when the tile is narrow for its text (320 px at 200 %). */}
      <Link
        href={compositionHref(card.compositionId, running !== null ? "end" : "start")}
        className={buttonClasses({
          variant: "secondary",
          size: "sm",
          className: "col-start-2 mt-2 w-fit text-center @max-[12rem]:col-span-full",
        })}
        data-testid={
          running !== null ? "today-composition-focus-end" : "today-composition-focus-start"
        }
      >
        {t(running !== null ? "today.composition.end" : "today.composition.start")}
      </Link>
    </div>
  );
}
