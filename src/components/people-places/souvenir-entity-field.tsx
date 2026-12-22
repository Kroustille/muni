"use client";

import { MapPin, Plus, User, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import type { LinkCandidate } from "@/application/links/link-search";
import type { ResolvedSouvenirLink } from "@/application/memories-growth/souvenir-links";
import { LinkPicker } from "@/components/links/link-picker";
import { linkHref, linkKey, linkTitle } from "@/components/memories/souvenir-format";
import { useResolvedLinks } from "@/components/memories/use-souvenirs";
import { chipClasses } from "@/components/ui/chip-styles";
import { MAX_LINKS } from "@/domain/memories-growth-shared";
import type { SouvenirLink } from "@/domain/souvenir";
import { t } from "@/i18n";

type EntityKind = "person" | "place";

const PLUME_TINT = "color-mix(in srgb, var(--plume) 14%, transparent)";

/**
 * A person or place on a souvenir (017 ui-routes, T1723): plume chip with its icon and name,
 * leading to its page; « Camille · supprimé » in `sourdine` once deleted. In a form, or once it
 * is deleted, it gets a 44 px remove button instead of the link.
 */
export function EntityChip({
  resolved,
  onRemove,
}: {
  resolved: ResolvedSouvenirLink;
  onRemove?: () => void;
}) {
  const title = linkTitle(resolved);
  const Icon = resolved.link.kind === "place" ? MapPin : User;
  const gone = resolved.state !== "present" || resolved.deleted === true;
  const body = (
    <>
      <Icon className="size-3.5 shrink-0 text-plume" strokeWidth={2} aria-hidden />
      <span className={`truncate ${gone ? "text-sourdine" : ""}`}>{title}</span>
    </>
  );
  const style = { backgroundColor: gone ? "var(--brume)" : PLUME_TINT };
  if (onRemove) {
    return (
      <span
        className={chipClasses("max-w-full pr-0 text-sm")}
        style={style}
        data-testid="souvenir-entity-chip"
      >
        {body}
        <button
          type="button"
          onClick={onRemove}
          aria-label={t("people.field.remove", { name: title })}
          className="-my-3 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-sourdine hover:text-encre"
        >
          <X className="size-4" strokeWidth={2} aria-hidden />
        </button>
      </span>
    );
  }
  if (gone || resolved.state !== "present") {
    return (
      <span
        className={chipClasses("min-h-8 max-w-full text-sm")}
        style={style}
        data-testid="souvenir-entity-chip"
      >
        {body}
      </span>
    );
  }
  return (
    // A 32 px chip in a 44 px target.
    <Link
      href={linkHref(resolved.link, resolved.targetId)}
      className="inline-flex min-h-11 max-w-full min-w-11 items-center hover:brightness-95"
      data-testid="souvenir-entity-chip"
    >
      <span className={chipClasses("min-h-8 max-w-full text-sm")} style={style}>
        {body}
      </span>
    </Link>
  );
}

const isKind = (kind: EntityKind) => (link: SouvenirLink) => link.kind === kind;

/**
 * « Avec » (people) or « Où » (places) in the form of a new souvenir: its chips and « Ajouter
 * quelqu'un » / « Ajouter un lieu », which opens the shared LinkPicker on that kind only (create
 * included). `onChange` receives the whole link set; other links are kept as they are. On the
 * page of a souvenir, see `souvenir-entity-row.tsx` (028).
 */
export function SouvenirEntityField({
  kind,
  links,
  onChange,
}: {
  kind: EntityKind;
  links: readonly SouvenirLink[];
  onChange: (links: SouvenirLink[]) => void;
}) {
  const resolved = useResolvedLinks(links);
  const [initial, setInitial] = useState<LinkCandidate[] | null>(null);
  const own = links.filter(isKind(kind));
  const others = links.filter((link) => !isKind(kind)(link));
  const label = kind === "person" ? t("memories.field.with") : t("memories.field.where");
  const add = kind === "person" ? t("memories.with.add") : t("memories.where.add");
  const name = kind === "person" ? "with" : "where";

  const open = () =>
    setInitial(
      own.map((link) => {
        const row = resolved.get(linkKey(link));
        return {
          ref: { kind, id: link.id },
          summary: {
            title: row ? linkTitle(row) : t("links.missing"),
            date: null,
            excerpt: null,
            itemType: null,
          },
        };
      }),
    );

  return (
    <div className="flex flex-col gap-1.5" data-testid={`souvenir-${name}`}>
      <span className="text-[13px] font-semibold text-encre">{label}</span>
      <div className="flex flex-wrap items-center gap-2">
        {own.map((link) => {
          const row = resolved.get(linkKey(link));
          if (row === undefined) return null;
          return (
            <EntityChip
              key={linkKey(link)}
              resolved={row}
              onRemove={() => onChange(links.filter((other) => linkKey(other) !== linkKey(link)))}
            />
          );
        })}
        <button
          type="button"
          onClick={open}
          className="-ml-1 inline-flex min-h-11 items-center gap-1 rounded-control px-2 text-sm font-semibold text-plume hover:bg-plume-pale"
          data-testid={`souvenir-add-${kind}`}
        >
          <Plus className="size-4" strokeWidth={2} aria-hidden />
          {add}
        </button>
      </div>
      <LinkPicker
        open={initial !== null}
        onClose={() => setInitial(null)}
        kinds={[kind]}
        initialSelection={initial ?? []}
        maxSelected={MAX_LINKS - others.length}
        onDone={(selection) =>
          onChange([
            ...others,
            ...selection
              .filter((candidate) => candidate.ref.kind === kind)
              .map((candidate) => ({ kind, id: candidate.ref.id })),
          ])
        }
      />
    </div>
  );
}
