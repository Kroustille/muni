"use client";

import { Sprout } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import type { ResolvedSouvenirLink } from "@/application/memories-growth/souvenir-links";
import { souvenirCalendarDay } from "@/application/memories-growth/souvenir-use-cases";
import { getAchievementUseCases } from "@/composition/client";
import { DetailBackLink } from "@/components/DetailBackLink";
import { domainTint } from "@/components/list-type-visual";
import {
  linkHref,
  linkKey,
  linkTitle,
  linkVisual,
  souvenirDetailDate,
} from "@/components/memories/souvenir-format";
import { useResolvedLinks } from "@/components/memories/use-souvenirs";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-styles";
import { Card } from "@/components/ui/Card";
import { Toast } from "@/components/ui/Toast";
import { t } from "@/i18n";
import { ACHIEVEMENTS_HREF, achievementOriginLabel } from "./achievement-format";
import { useLiveAchievements } from "./achievement-live";
import { AchievementSheet } from "./achievement-sheet";

const UNDO_MS = 5_000;

/** Souvenirs and réalisations wear the aube motif reserved for moments (design spec § 7). */
const MOMENT =
  "rounded-[1.125rem] border border-[color-mix(in_srgb,var(--aube)_40%,var(--trait))] bg-[linear-gradient(160deg,var(--aube-pale),var(--carte)_75%)]";

/** What earned it (the 10th book…) or what the user linked, opening its page. */
function LinkedRow({ resolved }: { resolved: ResolvedSouvenirLink }) {
  const title = linkTitle(resolved);
  if (resolved.state === "missing") {
    return (
      <li className="flex min-h-14 items-center gap-3" data-testid="achievement-linked-row">
        <span aria-hidden className="size-9 shrink-0 rounded-[10px] bg-brume" />
        <span className="min-w-0 flex-1 text-sourdine">{title}</span>
      </li>
    );
  }
  const visual = linkVisual(resolved.targetType);
  const Icon = visual.icon;
  return (
    <li data-testid="achievement-linked-row">
      <Link
        href={linkHref(resolved.link)}
        className="-mx-2 flex min-h-14 items-center gap-3 rounded-control px-2 hover:bg-brume"
      >
        <span
          aria-hidden
          className="flex size-9 shrink-0 items-center justify-center rounded-[10px] text-encre"
          style={{ backgroundColor: domainTint(visual.domain, 18) }}
        >
          <Icon className="size-5" strokeWidth={1.75} />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-semibold">{title}</span>
          <span className="text-[13px] font-medium text-sourdine">{visual.kindLabel}</span>
        </span>
      </Link>
    </li>
  );
}

/**
 * Réalisation detail (`/progression/realisations/[id]`, 015 T1563): the day, the title, what
 * earned it. A manual réalisation can be edited; an auto one is read-only except for deletion
 * (never earned again once deleted). Delete happens in place with an undo toast, offline too.
 */
export function AchievementDetail({ id }: { id: string }) {
  const [today] = useState(() => souvenirCalendarDay());
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const [undoVisible, setUndoVisible] = useState(false);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const achievement = useLiveAchievements(
    async (useCases) => (await useCases.getAchievement(id, { includeDeleted: true })) ?? null,
    [id],
  );
  const resolved = useResolvedLinks(achievement?.links ?? []);

  useEffect(() => () => clearTimeout(undoTimer.current), []);

  const remove = useCallback(async () => {
    const useCases = await getAchievementUseCases();
    await useCases.deleteAchievement(id);
    setSaved(false);
    setUndoVisible(true);
    clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setUndoVisible(false), UNDO_MS);
  }, [id]);

  const undo = useCallback(async () => {
    clearTimeout(undoTimer.current);
    const useCases = await getAchievementUseCases();
    await useCases.restoreAchievement(id);
    setUndoVisible(false);
  }, [id]);

  if (achievement === undefined) return <main className="p-4" aria-busy="true" />;

  const back = (
    <DetailBackLink href={ACHIEVEMENTS_HREF} label={t("progression.tab.achievements")} />
  );
  const toast = undoVisible ? (
    <Toast
      message={t("progression.achievement.deleted")}
      action={
        <Button variant="secondary" onClick={() => void undo()} data-testid="achievement-undo">
          {t("action.undo")}
        </Button>
      }
    />
  ) : null;

  if (achievement === null || achievement.deletedAt !== null) {
    return (
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 md:pt-8">
        {back}
        <div className="flex flex-col items-center gap-4 py-12 text-center">
          <p role="status" className="text-sourdine" data-testid="achievement-gone">
            {undoVisible
              ? t("progression.achievement.detail.deleted")
              : t("progression.achievement.detail.notFound")}
          </p>
          <Link href={ACHIEVEMENTS_HREF} className={buttonClasses({ variant: "secondary" })}>
            {t("progression.achievement.detail.backToList")}
          </Link>
        </div>
        {toast}
      </main>
    );
  }

  const manual = achievement.origin === "manual";
  const links = achievement.links
    .map((link) => resolved.get(linkKey(link)))
    .filter((row): row is ResolvedSouvenirLink => row !== undefined);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-4 md:pt-8">
      <div className="flex min-h-11 items-center justify-between gap-3">
        {back}
        {manual ? (
          <Button variant="quiet" onClick={() => setEditing(true)} data-testid="achievement-edit">
            {t("action.edit")}
          </Button>
        ) : null}
      </div>

      <header
        className={`flex items-start gap-3 p-4 text-encre ${MOMENT}`}
        data-testid="achievement-header"
        data-origin={achievement.origin}
      >
        <span
          aria-hidden
          className="flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-carte text-aube-texte"
        >
          <Sprout className="size-6" strokeWidth={1.75} />
        </span>
        <span className="flex min-w-0 flex-col gap-1.5">
          <span
            className="surtitre"
            style={{ color: "var(--aube-texte)" }}
            data-testid="achievement-date"
          >
            {souvenirDetailDate(achievement.earnedOn, today)}
          </span>
          <h1
            className="text-2xl leading-[1.1] tracking-[-0.01em] break-words"
            data-testid="achievement-title"
          >
            {achievement.title}
          </h1>
          <span className="text-sm text-sourdine" data-testid="achievement-origin">
            {manual
              ? achievementOriginLabel(achievement)
              : t("progression.achievement.detail.auto")}
          </span>
        </span>
      </header>

      {achievement.body ? (
        <p
          className="border-l-3 border-souvenir pl-3 font-voice text-[1.0625rem] leading-[1.45] break-words whitespace-pre-line"
          data-testid="achievement-body"
        >
          {achievement.body}
        </p>
      ) : null}

      {links.length > 0 ? (
        <Card as="section" aria-labelledby="achievement-linked" data-testid="achievement-linked">
          <h2 id="achievement-linked" className="mb-1 text-base">
            {t("progression.achievement.detail.links")}
          </h2>
          <ul className="flex flex-col">
            {links.map((row) => (
              <LinkedRow key={linkKey(row.link)} resolved={row} />
            ))}
          </ul>
        </Card>
      ) : null}

      <p
        role="status"
        className="min-h-5 text-sm text-sourdine"
        data-testid="achievement-save-status"
      >
        {saved ? t("memories.saved") : ""}
      </p>

      <div>
        <button
          type="button"
          onClick={() => void remove()}
          className="-ml-3 min-h-11 rounded-control px-3 font-semibold text-sourdine hover:bg-brume hover:text-encre"
          data-testid="achievement-delete"
        >
          {t("action.delete")}
        </button>
      </div>

      {manual ? (
        <AchievementSheet
          open={editing}
          achievement={achievement}
          onClose={() => setEditing(false)}
          onSaved={() => setSaved(true)}
        />
      ) : null}
      {toast}
    </main>
  );
}
