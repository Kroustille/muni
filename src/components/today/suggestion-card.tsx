"use client";

import Link from "next/link";
import { useState } from "react";

import type { DailySuggestionsState } from "@/components/home/use-daily-suggestions";
import { buttonClasses } from "@/components/ui/button-styles";
import { Card } from "@/components/ui/Card";
import { t, type MessageKey } from "@/i18n";

/**
 * « Une suggestion » (FR-043, renamed by 021 FR-061): one of 014's two daily suggestions at a time, with its own action and
 * « Plus tard », which dismisses it for today (014 FR-012) and brings the other one.
 */
export function SuggestionCard({ state }: { state: DailySuggestionsState }) {
  const { viewModel, loading, dismissSlot } = state;
  const [busy, setBusy] = useState(false);
  const slot = loading || viewModel === null || viewModel.hidden ? null : viewModel.visibleSlots[0];
  if (!slot) return null;
  const { candidate } = slot;

  const later = async () => {
    setBusy(true);
    try {
      await dismissSlot(slot.slotId);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      as="section"
      data-testid="today-suggestion"
      aria-labelledby="today-suggestion-title"
      className="flex flex-col gap-3"
    >
      <h2 id="today-suggestion-title" className="surtitre">
        {t("today.suggestion.title")}
      </h2>
      <div className="flex flex-col gap-0.5">
        <p className="text-[0.8125rem] font-medium text-sourdine">
          {t(`suggestions.kind.${candidate.kind}` as MessageKey)}
        </p>
        <p className="line-clamp-2 font-semibold text-encre" data-testid="today-suggestion-subject">
          {candidate.title}
        </p>
        {candidate.subtitle ? (
          <p className="truncate text-[0.8125rem] text-sourdine">{candidate.subtitle}</p>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Link
          href={candidate.deepLink}
          className={buttonClasses({ variant: "secondary", size: "sm" })}
        >
          {t(candidate.primaryActionKey as MessageKey)}
        </Link>
        <button
          type="button"
          disabled={busy}
          onClick={() => void later()}
          className={buttonClasses({
            variant: "quiet",
            size: "sm",
            className: "bg-plume-pale text-plume hover:brightness-95",
          })}
        >
          {t("today.suggestion.later")}
        </button>
      </div>
    </Card>
  );
}
