"use client";

import Link from "next/link";
import { X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import type { ResolvedSouvenirLink } from "@/application/memories-growth/souvenir-links";
import {
  SouvenirError,
  souvenirCalendarDay,
  type SouvenirErrorCode,
  type SouvenirUseCases,
} from "@/application/memories-growth/souvenir-use-cases";
import { getSouvenirUseCases } from "@/composition/client";
import { DetailBackLink } from "@/components/DetailBackLink";
import { domainTint } from "@/components/list-type-visual";
import { Button } from "@/components/ui/Button";
import { buttonClasses } from "@/components/ui/button-styles";
import { Card } from "@/components/ui/Card";
import { IconButton } from "@/components/ui/IconButton";
import { Toast } from "@/components/ui/Toast";
import type { Souvenir } from "@/domain/souvenir";
import { t } from "@/i18n";
import { FavouriteMark, MoodPill, PlaceChip } from "./souvenir-chips";
import {
  linkHref,
  linkKey,
  linkTitle,
  linkVisual,
  souvenirDetailDate,
  souvenirErrorMessage,
} from "./souvenir-format";
import { SOUVENIR_LINK_PICKER, type SouvenirLinkPicker } from "./souvenir-link-picker-slot";
import { SouvenirEntityField } from "@/components/people-places/souvenir-entity-field";
import { isEntityLink, SouvenirSheet } from "./souvenir-sheet";
import { useLiveSouvenirs, useResolvedLinks } from "./use-souvenirs";

const UNDO_MS = 5_000;
const LIST_HREF = "/souvenirs/liste";

function LinkedRow({
  resolved,
  onRemove,
}: {
  resolved: ResolvedSouvenirLink;
  onRemove: () => void;
}) {
  const title = linkTitle(resolved);
  if (resolved.state === "missing") {
    return (
      <li className="flex min-h-14 items-center gap-3" data-testid="souvenir-linked-row">
        <span aria-hidden className="size-9 shrink-0 rounded-[10px] bg-brume" />
        <span className="min-w-0 flex-1 text-sourdine">{title}</span>
        <IconButton
          label={t("memories.links.remove").replace("{title}", title)}
          icon={<X className="size-5" strokeWidth={2} />}
          onClick={onRemove}
        />
      </li>
    );
  }
  const visual = linkVisual(resolved.targetType);
  const Icon = visual.icon;
  return (
    <li data-testid="souvenir-linked-row">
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
 * Souvenir detail (`/souvenirs/[id]`, 015 T1524): read view first, « Modifier » opens the
 * sheet, « Supprimer » soft-deletes in place with an undo toast (no route change, so it works
 * offline too).
 */
export function SouvenirDetail({
  id,
  linkPicker = SOUVENIR_LINK_PICKER,
}: {
  id: string;
  linkPicker?: SouvenirLinkPicker;
}) {
  const [today] = useState(() => souvenirCalendarDay());
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const [undoVisible, setUndoVisible] = useState(false);
  const [linkError, setLinkError] = useState<SouvenirErrorCode | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const souvenir = useLiveSouvenirs(
    async (useCases) => (await useCases.getSouvenir(id, { includeDeleted: true })) ?? null,
    [id],
  );
  const resolved = useResolvedLinks(souvenir?.links ?? []);

  useEffect(() => () => clearTimeout(undoTimer.current), []);

  const remove = useCallback(async () => {
    const useCases = await getSouvenirUseCases();
    await useCases.deleteSouvenir(id);
    setSaved(false);
    setUndoVisible(true);
    clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setUndoVisible(false), UNDO_MS);
  }, [id]);

  const undo = useCallback(async () => {
    clearTimeout(undoTimer.current);
    const useCases = await getSouvenirUseCases();
    await useCases.restoreSouvenir(id);
    setUndoVisible(false);
  }, [id]);

  /** Link edits save at once (removing a dangling link, or the shared picker when wired). */
  const editLinks = useCallback(
    async (change: (useCases: SouvenirUseCases) => Promise<Souvenir>) => {
      setLinkError(null);
      try {
        await change(await getSouvenirUseCases());
      } catch (caught) {
        setLinkError(caught instanceof SouvenirError ? caught.code : "invalid_link");
      }
    },
    [],
  );

  if (souvenir === undefined) return <main className="p-4" aria-busy="true" />;

  const back = <DetailBackLink href={LIST_HREF} label={t("memories.tab.list")} />;
  const toast = undoVisible ? (
    <Toast
      message={t("memories.deleted")}
      action={
        <Button variant="secondary" onClick={() => void undo()} data-testid="souvenir-undo">
          {t("action.undo")}
        </Button>
      }
    />
  ) : null;

  if (souvenir === null || souvenir.deletedAt !== null) {
    return (
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 md:pt-8">
        {back}
        <div className="flex flex-col items-center gap-4 py-12 text-center">
          <p role="status" className="text-sourdine" data-testid="souvenir-gone">
            {undoVisible ? t("memories.detail.deleted") : t("memories.detail.notFound")}
          </p>
          <Link href={LIST_HREF} className={buttonClasses({ variant: "secondary" })}>
            {t("memories.detail.backToList")}
          </Link>
        </div>
        {toast}
      </main>
    );
  }

  const otherLinks = souvenir.links.filter((link) => !isEntityLink(link));
  const links = otherLinks
    .map((link) => resolved.get(linkKey(link)))
    .filter((row): row is ResolvedSouvenirLink => row !== undefined);
  const showLinked = otherLinks.length > 0 || linkPicker !== undefined;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-5 p-4 md:pt-8">
      <div className="flex items-center justify-between gap-3">
        {back}
        <Button variant="quiet" onClick={() => setEditing(true)} data-testid="souvenir-edit">
          {t("action.edit")}
        </Button>
      </div>

      <header className="flex flex-col gap-2">
        <p className="surtitre" style={{ color: "var(--aube-texte)" }} data-testid="souvenir-date">
          {souvenirDetailDate(souvenir.occurredOn, today)}
        </p>
        <h1 className="text-2xl leading-[1.1] tracking-[-0.01em] break-words">{souvenir.title}</h1>
        {souvenir.mood || souvenir.place || souvenir.favourite ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {souvenir.favourite ? <FavouriteMark /> : null}
            {souvenir.mood ? <MoodPill mood={souvenir.mood} /> : null}
            {souvenir.place ? <PlaceChip place={souvenir.place} /> : null}
          </div>
        ) : null}
      </header>

      {souvenir.body ? (
        <p
          className="border-l-3 border-souvenir pl-3 font-voice text-[1.0625rem] leading-[1.45] break-words whitespace-pre-line"
          data-testid="souvenir-body"
        >
          {souvenir.body}
        </p>
      ) : null}

      <SouvenirEntityField
        kind="person"
        links={souvenir.links}
        onChange={(next) =>
          void editLinks((useCases) => useCases.updateSouvenir(id, { links: next }))
        }
        removable={false}
      />
      <SouvenirEntityField
        kind="place"
        links={souvenir.links}
        onChange={(next) =>
          void editLinks((useCases) => useCases.updateSouvenir(id, { links: next }))
        }
        removable={false}
      />

      {showLinked ? (
        <Card as="section" aria-labelledby="souvenir-linked" data-testid="souvenir-linked">
          <h2 id="souvenir-linked" className="mb-1 text-base">
            {t("memories.field.links")}
          </h2>
          <ul className="flex flex-col">
            {links.map((row) => (
              <LinkedRow
                key={linkKey(row.link)}
                resolved={row}
                onRemove={() =>
                  void editLinks((useCases) => useCases.removeSouvenirLink(id, row.link))
                }
              />
            ))}
          </ul>
          {linkPicker?.({
            links: souvenir.links,
            onChange: (next) =>
              void editLinks((useCases) => useCases.updateSouvenir(id, { links: next })),
          })}
          {linkError ? (
            <p role="alert" className="mt-2 text-sm font-medium text-erreur">
              {souvenirErrorMessage(linkError)}
            </p>
          ) : null}
        </Card>
      ) : null}

      <p role="status" className="min-h-5 text-sm text-sourdine" data-testid="souvenir-save-status">
        {saved ? t("memories.saved") : ""}
      </p>

      <div>
        <button
          type="button"
          onClick={() => void remove()}
          className="-ml-3 min-h-11 rounded-control px-3 font-semibold text-sourdine hover:bg-brume hover:text-encre"
          data-testid="souvenir-delete"
        >
          {t("action.delete")}
        </button>
      </div>

      <SouvenirSheet
        open={editing}
        souvenir={souvenir}
        onClose={() => setEditing(false)}
        onSaved={() => setSaved(true)}
        linkPicker={linkPicker}
      />
      {toast}
    </main>
  );
}
