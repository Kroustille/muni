"use client";

import { Lightbulb } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import type { ResurfaceAnswer, ResurfacedIdea } from "@/application/ideas/resurfacing-use-case";
import { useUndoDelete } from "@/components/UndoToast";
import { buttonClasses } from "@/components/ui/button-styles";
import { Card } from "@/components/ui/Card";
import { getResurfacingUseCase } from "@/composition/client-today";
import { ideaDisplayTitle } from "@/domain/ideas/idea-text";
import { t } from "@/i18n";

import { resurfacingHeading } from "./idea-resurfacing-copy";

/** The card fades out with the standard 150 ms transition before it leaves (none under reduced motion). */
const LEAVE_MS = 150;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Aujourd'hui's resurfaced idea (021 US3, FR-039 to FR-042): the idea in Newsreader, a link to its
 * page, then « Réalisée », « Archiver » and « Plus tard ». An answer writes one field; the card
 * leaves for the day and the toast's « Annuler » brings it back. No notification, ever. Render it
 * with `key={idea.item.id}` so another idea starts from a fresh card.
 */
export function IdeaResurfacingCard({ idea }: { idea: ResurfacedIdea | null }) {
  const { showUndo } = useUndoDelete();
  const [leaving, setLeaving] = useState(false);
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false);

  if (idea === null || gone) return null;
  const { item } = idea;
  const title = ideaDisplayTitle(item);
  const headingId = `today-idea-resurfacing-${item.id}`;

  const answer = async (choice: ResurfaceAnswer) => {
    if (busy) return;
    setBusy(true);
    try {
      const resurfacing = await getResurfacingUseCase();
      const undo = await resurfacing.answer(item.id, choice, idea.today);
      setLeaving(true);
      setTimeout(() => setGone(true), prefersReducedMotion() ? 0 : LEAVE_MS);
      showUndo({
        message:
          choice === "later"
            ? t("ideas.resurface.laterToast")
            : t("list.statusChanged")
                .replace("{title}", title)
                .replace(
                  "{status}",
                  t(choice === "realize" ? "status.realized" : "status.archived"),
                ),
        actionLabel: t("action.cancel"),
        onUndo: async () => {
          await undo();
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
      data-testid="today-idea-resurfacing"
      aria-labelledby={headingId}
      className={`flex flex-col gap-3 transition-opacity duration-150 motion-reduce:transition-none ${
        leaving ? "opacity-0" : "opacity-100"
      }`}
    >
      <h2
        id={headingId}
        className="flex items-center gap-2 text-[0.9375rem] leading-snug font-semibold text-encre"
      >
        <Lightbulb aria-hidden className="size-[18px] shrink-0 text-plume" strokeWidth={2} />
        <span>{resurfacingHeading(idea)}</span>
      </h2>
      <Link
        href={`/items/${item.id}`}
        data-testid="today-idea-resurfacing-text"
        className="line-clamp-4 font-voice text-[1.0625rem] leading-relaxed break-words whitespace-pre-line text-encre italic hover:text-plume"
      >
        {item.notes ?? title}
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="today-idea-resurfacing-realize"
          disabled={busy}
          onClick={() => void answer("realize")}
          className={buttonClasses({ variant: "secondary", size: "sm" })}
        >
          {t("ideas.resurface.realize")}
        </button>
        <button
          type="button"
          data-testid="today-idea-resurfacing-archive"
          disabled={busy}
          onClick={() => void answer("archive")}
          className={buttonClasses({ variant: "quiet", size: "sm" })}
        >
          {t("ideas.resurface.archive")}
        </button>
        <button
          type="button"
          data-testid="today-idea-resurfacing-later"
          disabled={busy}
          onClick={() => void answer("later")}
          className={buttonClasses({ variant: "quiet", size: "sm" })}
        >
          {t("ideas.resurface.later")}
        </button>
      </div>
    </Card>
  );
}
