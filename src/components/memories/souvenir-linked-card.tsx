"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import type { FieldEdit } from "@/application/direct-edit/types";
import type { ResolvedSouvenirLink } from "@/application/memories-growth/souvenir-links";
import { useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { domainTint } from "@/components/list-type-visual";
import { Card } from "@/components/ui/Card";
import { IconButton } from "@/components/ui/IconButton";
import type { SouvenirLink } from "@/domain/souvenir";
import { t } from "@/i18n";

import { createLinkPicks, type LinkChange } from "./souvenir-edits";
import { linkHref, linkKey, linkTitle, linkVisual } from "./souvenir-format";
import { SOUVENIR_LINK_PICKER } from "./souvenir-link-picker-slot";
import { isEntityLink } from "./souvenir-sheet";

/**
 * « Liés » on the page of a souvenir or a réalisation: each row opens its page. With `edit`, each
 * pick of the picker is saved at once, one « Annuler » for the sheet (028 FR-015).
 */
export function SouvenirLinkedCard({
  owner,
  links,
  shown = links,
  resolved,
  edit,
}: {
  owner: "souvenir" | "achievement";
  links: readonly SouvenirLink[];
  /** The rows, when some links are read elsewhere on the page. */
  shown?: readonly SouvenirLink[];
  resolved: ReadonlyMap<string, ResolvedSouvenirLink>;
  /** Read only without it. */
  edit?(change: LinkChange): FieldEdit;
}) {
  const { save } = useDirectEdit();
  const letGo = (row: ResolvedSouvenirLink) => {
    // The picker lets go of the others; it offers neither what is gone, nor people and places.
    if (edit === undefined || !(row.state === "missing" || isEntityLink(row.link))) return;
    return () =>
      void save(
        edit((current) => current.filter((link) => linkKey(link) !== linkKey(row.link))),
        t("edit.removed.link"),
      );
  };

  return (
    <Card as="section" aria-labelledby={`${owner}-linked`} data-testid={`${owner}-linked`}>
      <h2 id={`${owner}-linked`} className="mb-1 text-base">
        {t("memories.field.links")}
      </h2>
      <ul className="flex flex-col">
        {shown
          .flatMap((link) => resolved.get(linkKey(link)) ?? [])
          .map((row) => (
            <LinkedRow
              key={linkKey(row.link)}
              testId={`${owner}-linked-row`}
              resolved={row}
              onRemove={letGo(row)}
            />
          ))}
      </ul>
      {edit ? <LivePicker links={links} edit={edit} /> : null}
    </Card>
  );
}

function LivePicker({
  links,
  edit,
}: {
  links: readonly SouvenirLink[];
  edit(change: LinkChange): FieldEdit;
}) {
  const { apply, show } = useDirectEdit();
  const [picks] = useState(() =>
    createLinkPicks({ edit, apply, show, say: () => t("edit.saved.links") }),
  );
  return SOUVENIR_LINK_PICKER?.({
    links,
    live: { onPick: (change) => picks.pick(change), onClosed: picks.closed },
  });
}

function LinkedRow({
  resolved,
  testId,
  onRemove,
}: {
  resolved: ResolvedSouvenirLink;
  testId: string;
  onRemove?: () => void;
}) {
  const title = linkTitle(resolved);
  const remove = onRemove ? (
    <IconButton
      label={t("memories.links.remove", { title })}
      icon={<X className="size-5" strokeWidth={2} />}
      onClick={onRemove}
    />
  ) : null;
  if (resolved.state === "missing") {
    return (
      <li className="flex min-h-14 items-center gap-3" data-testid={testId}>
        <span aria-hidden className="size-9 shrink-0 rounded-[10px] bg-brume" />
        <span className="min-w-0 flex-1 text-sourdine">{title}</span>
        {remove}
      </li>
    );
  }
  const visual = linkVisual(resolved.targetType);
  const Icon = visual.icon;
  return (
    // At 200 % text on a 320 px screen, the cross goes under the name.
    <li className="flex flex-wrap items-center justify-end gap-x-3" data-testid={testId}>
      <Link
        href={linkHref(resolved.link)}
        className="-mx-2 flex min-h-14 min-w-0 flex-1 basis-44 items-center gap-3 rounded-control px-2 py-1 hover:bg-brume"
      >
        <span
          aria-hidden
          className="flex size-9 shrink-0 items-center justify-center rounded-[10px] text-encre"
          style={{ backgroundColor: domainTint(visual.domain, 18) }}
        >
          <Icon className="size-5" strokeWidth={1.75} />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="font-semibold wrap-anywhere">{title}</span>
          <span className="text-[13px] font-medium text-sourdine">{visual.kindLabel}</span>
        </span>
      </Link>
      {remove}
    </li>
  );
}
