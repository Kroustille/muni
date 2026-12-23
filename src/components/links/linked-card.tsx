"use client";

import { Feather, Plus, X } from "lucide-react";
import Link from "next/link";
import { useId, useState, type ReactNode, type Ref } from "react";

import type { EntityRef, LinkedEntry, LinkedGroup } from "@/application/links/link-view";
import { toSouvenirLink } from "@/application/links/souvenir-link-actions";
import { SouvenirSheet } from "@/components/memories/souvenir-sheet";
import { Button } from "@/components/ui/Button";
import { cardClasses } from "@/components/ui/Card";
import { t } from "@/i18n";
import { hrefForRef, LINKED_KIND_LABEL } from "./link-visual";
import { LinkedRowContent, roleLine } from "./linked-row";

const ROW =
  "grid min-h-14 grid-cols-[2.25rem_minmax(0,1fr)] items-center gap-3 py-2 rounded-control";

function LinkedRow({ entry, onRemove }: { entry: LinkedEntry; onRemove?: () => void }) {
  const detail = roleLine(entry.role, entry.since);
  if (entry.summary === null || entry.summary.deleted) {
    // 017 FR-017: a deleted person or place stays visible, and the item can let it go.
    const name =
      entry.summary === null
        ? t("links.missing")
        : t("links.deleted", { name: entry.summary.title });
    return (
      <div
        className={`${ROW} ${onRemove ? "grid-cols-[2.25rem_minmax(0,1fr)_2.75rem]" : ""}`}
        data-testid="linked-row-missing"
      >
        <LinkedRowContent kind={entry.ref.kind} summary={entry.summary} detail={detail} />
        {onRemove ? (
          <button
            type="button"
            onClick={onRemove}
            aria-label={t("people.field.remove", { name })}
            className="inline-flex size-11 items-center justify-center rounded-full text-sourdine hover:text-encre"
            data-testid="linked-row-remove"
          >
            <X className="size-4" strokeWidth={2} aria-hidden />
          </button>
        ) : null}
      </div>
    );
  }
  return (
    <Link
      href={hrefForRef(entry.ref)}
      className={`${ROW} hover:bg-brume`}
      data-testid="linked-row"
      data-role={entry.role}
    >
      <LinkedRowContent kind={entry.ref.kind} summary={entry.summary} detail={detail} />
    </Link>
  );
}

/** What « Liés » shows, whichever way its links are saved. */
export function LinkedCard({
  target,
  groups,
  testId,
  pickerTestId,
  onLink,
  sectionRef,
  removeFor,
  children,
}: {
  target: EntityRef;
  groups: readonly LinkedGroup[];
  testId: string;
  pickerTestId: string;
  /** « Relier à… »; nothing without it. */
  onLink?: () => void;
  sectionRef?: Ref<HTMLElement>;
  /** Lets go of an entry whose target is deleted; undefined: it stays. */
  removeFor?(entry: LinkedEntry): (() => void) | undefined;
  /** The picker. */
  children: ReactNode;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const titleId = useId();
  // Souvenirs can link to this kind: « Créer un souvenir » (015 sheet).
  const souvenirLink = toSouvenirLink(target);
  return (
    <section
      ref={sectionRef}
      aria-labelledby={titleId}
      className={cardClasses({ padding: "sm", className: "flex flex-col gap-1 px-4" })}
      data-testid={testId}
    >
      <h2 id={titleId} className="pt-1 text-lg">
        {t("links.title")}
      </h2>
      {groups.map((group) => (
        <div key={group.kind} className="flex flex-col">
          {groups.length > 1 ? (
            <h3 className="surtitre pt-2">{t(LINKED_KIND_LABEL[group.kind])}</h3>
          ) : null}
          <ul className="flex flex-col">
            {group.entries.map((entry) => (
              <li
                key={`${entry.ref.kind}:${entry.ref.id}:${entry.role ?? "linked"}`}
                className="border-t border-trait first:border-t-0"
              >
                <LinkedRow entry={entry} onRemove={removeFor?.(entry)} />
              </li>
            ))}
          </ul>
        </div>
      ))}
      {souvenirLink !== null ? (
        <div className="flex flex-wrap gap-x-2 border-t border-trait pt-1">
          {onLink ? (
            <Button
              variant="quiet"
              size="sm"
              className="-ml-3"
              onClick={onLink}
              data-testid={pickerTestId}
            >
              <Plus className="size-4" strokeWidth={2} aria-hidden />
              {t("links.link")}
            </Button>
          ) : null}
          <Button
            variant="quiet"
            size="sm"
            className={onLink ? undefined : "-ml-3"}
            onClick={() => setCreateOpen(true)}
            data-testid="detail-create-souvenir"
          >
            <Feather className="size-4" strokeWidth={1.75} aria-hidden />
            {t("links.createSouvenir")}
          </Button>
        </div>
      ) : null}
      {children}
      {souvenirLink !== null ? (
        <SouvenirSheet
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          prefill={{ links: [souvenirLink] }}
        />
      ) : null}
    </section>
  );
}
