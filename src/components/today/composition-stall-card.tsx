"use client";

import Link from "next/link";
import { useState } from "react";

import type { CompositionStallCard as StallCard } from "@/application/music-practice/composition-focus";
import { FEATURE_VISUAL, domainColor } from "@/components/list-type-visual";
import {
  compositionHref,
  fill,
  stageLabel,
  whenLabel,
} from "@/components/music-practice/composition-format";
import { useUndoDelete } from "@/components/UndoToast";
import { buttonClasses } from "@/components/ui/button-styles";
import { Card } from "@/components/ui/Card";
import { getMusicCompositionUseCases } from "@/composition/client";
import { addDays } from "@/domain/music-practice/composition-day";
import { STALL_SNOOZE_DAYS } from "@/domain/music-practice/composition-rules";
import { t } from "@/i18n";

/** The card fades out with the standard 150 ms transition before it leaves (none under reduced motion). */
const LEAVE_MS = 150;
const Icon = FEATURE_VISUAL.musicPractice.icon;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * « Une composition au repos » (022 US5, ui-routes § Stall card): one resting composition, rarely,
 * with « Reprendre », « Mettre en pause » and « Plus tard ». An answer writes one field; the card
 * leaves and the toast's « Annuler » writes the previous value back. Render it with
 * `key={card.compositionId}`. No notification, ever.
 */
export function CompositionStallCard({ card, today }: { card: StallCard | null; today: string }) {
  const { showUndo } = useUndoDelete();
  const [leaving, setLeaving] = useState(false);
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false);

  if (card === null || gone) return null;
  const { compositionId: id, title } = card;
  const headingId = `today-composition-stall-${id}`;
  const meta =
    card.lastSessionDay !== null
      ? fill(t("today.composition.stall.meta"), {
          stage: stageLabel(card.stage),
          when: whenLabel(card.lastSessionDay, today),
        })
      : card.addedDay !== null
        ? fill(t("today.composition.stall.metaAdded"), {
            stage: stageLabel(card.stage),
            when: whenLabel(card.addedDay, today),
          })
        : stageLabel(card.stage);

  const answer = async (choice: "pause" | "later") => {
    if (busy) return;
    setBusy(true);
    try {
      const uc = await getMusicCompositionUseCases();
      const before = await uc.getComposition(id);
      if (before === undefined) return;
      if (choice === "pause") await uc.setStatus(id, "paused");
      else await uc.snoozeStall(id, addDays(today, STALL_SNOOZE_DAYS));
      setLeaving(true);
      setTimeout(() => setGone(true), prefersReducedMotion() ? 0 : LEAVE_MS);
      showUndo({
        message:
          choice === "pause"
            ? fill(t("musicPractice.composition.toast.paused"), { title })
            : fill(t("today.composition.stall.laterToast"), { title }),
        actionLabel: t("action.cancel"),
        onUndo: async () => {
          await uc.restoreFields(
            id,
            choice === "pause"
              ? { status: before.status }
              : { stallSnoozedUntil: before.stallSnoozedUntil },
          );
          setLeaving(false);
          setGone(false);
        },
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      as="section"
      data-testid="today-composition-stall"
      aria-labelledby={headingId}
      className={`flex flex-col gap-3 transition-opacity duration-150 motion-reduce:transition-none ${
        leaving ? "opacity-0" : "opacity-100"
      }`}
    >
      <h2
        id={headingId}
        className="flex items-center gap-2 text-[0.9375rem] leading-snug font-semibold text-encre"
      >
        <Icon
          aria-hidden
          className="size-[18px] shrink-0"
          style={{ color: domainColor("musicPractice") }}
          strokeWidth={2}
        />
        <span>{t("today.composition.stall.title")}</span>
      </h2>
      <div className="flex flex-col gap-1">
        <Link
          href={compositionHref(id)}
          data-testid="today-composition-stall-title"
          className="w-fit text-[1.0625rem] leading-snug font-semibold break-words text-encre hover:underline"
        >
          {title}
        </Link>
        <p className="text-sm text-sourdine" data-testid="today-composition-stall-meta">
          {meta}
        </p>
        {card.nextObjective !== null ? (
          <p
            className="font-voice text-[1.0625rem] leading-relaxed break-words text-encre italic"
            data-testid="today-composition-stall-objective"
          >
            {fill(t("today.composition.stall.objective"), { objective: card.nextObjective })}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={compositionHref(id, "start")}
          data-testid="today-composition-stall-resume"
          className={buttonClasses({ variant: "secondary", size: "sm" })}
        >
          {t("today.composition.stall.resume")}
        </Link>
        <button
          type="button"
          data-testid="today-composition-stall-pause"
          disabled={busy}
          onClick={() => void answer("pause")}
          className={buttonClasses({ variant: "quiet", size: "sm" })}
        >
          {t("today.composition.stall.pause")}
        </button>
        <button
          type="button"
          data-testid="today-composition-stall-later"
          disabled={busy}
          onClick={() => void answer("later")}
          className={buttonClasses({ variant: "quiet", size: "sm" })}
        >
          {t("today.composition.stall.later")}
        </button>
      </div>
    </Card>
  );
}
