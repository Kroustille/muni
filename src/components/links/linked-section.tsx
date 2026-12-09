"use client";

import { Feather, Plus } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import type { LinkCandidate } from "@/application/links/link-search";
import type { EntityRef, LinkedEntry } from "@/application/links/link-view";
import {
  applySouvenirSelection,
  toSouvenirLink,
} from "@/application/links/souvenir-link-actions";
import type { DomainId } from "@/components/list-type-visual";
import { Button } from "@/components/ui/Button";
import { cardClasses } from "@/components/ui/Card";
import { t } from "@/i18n";
import { CreateSouvenirSheet } from "./create-souvenir-sheet";
import { LinkPicker } from "./link-picker";
import { hrefForRef, LINKED_KIND_LABEL } from "./link-visual";
import { LinkedRowContent } from "./linked-row";
import { useLinked } from "./use-linked";

export type LinkedSectionProps = {
  /** The entity whose links are shown (an item, a workout, a plant…). */
  target: EntityRef;
  /** Its title, to prefill « Créer un souvenir ». */
  targetTitle: string;
  targetDomain?: DomainId;
  testId?: string;
};

const ROW =
  "grid min-h-14 grid-cols-[2.25rem_minmax(0,1fr)] items-center gap-3 py-2 rounded-control";

function LinkedRow({ entry }: { entry: LinkedEntry }) {
  if (entry.summary === null) {
    return (
      <div className={ROW} data-testid="linked-row-missing">
        <LinkedRowContent kind={entry.ref.kind} summary={null} />
      </div>
    );
  }
  return (
    <Link href={hrefForRef(entry.ref)} className={`${ROW} hover:bg-brume`} data-testid="linked-row">
      <LinkedRowContent kind={entry.ref.kind} summary={entry.summary} />
    </Link>
  );
}

/**
 * « Liés » card (016 FR-035; fulfils 015 T1526): links in both directions, « Relier à… » and
 * « Créer un souvenir ». Hidden when nothing is linked and no action is available.
 */
export function LinkedSection({
  target,
  targetTitle,
  targetDomain,
  testId = "detail-linked",
}: LinkedSectionProps) {
  const { groups, actions } = useLinked(target);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const titleId = useId();
  const souvenirLink = toSouvenirLink(target);
  const writer = actions !== null && souvenirLink !== null ? { actions, link: souvenirLink } : null;
  const canWrite = writer !== null;

  if (groups === null) return null;
  if (groups.length === 0 && !canWrite) return null;

  // Souvenirs linking here are the picker's starting selection (links live on the souvenir).
  const linkedSouvenirs: LinkCandidate[] = groups
    .filter((group) => group.kind === "souvenir")
    .flatMap((group) => group.entries)
    .filter((entry) => entry.direction === "incoming" && entry.summary !== null)
    .map((entry) => ({ ref: entry.ref, summary: entry.summary! }));

  return (
    <section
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
                key={`${entry.ref.kind}:${entry.ref.id}`}
                className="border-t border-trait first:border-t-0"
              >
                <LinkedRow entry={entry} />
              </li>
            ))}
          </ul>
        </div>
      ))}
      {canWrite ? (
        <div className="flex flex-wrap gap-x-2 border-t border-trait pt-1">
          <Button
            variant="quiet"
            size="sm"
            className="-ml-3"
            onClick={() => setPickerOpen(true)}
            data-testid="detail-link-picker"
          >
            <Plus className="size-4" strokeWidth={2} aria-hidden />
            {t("links.link")}
          </Button>
          <Button
            variant="quiet"
            size="sm"
            onClick={() => setCreateOpen(true)}
            data-testid="detail-create-souvenir"
          >
            <Feather className="size-4" strokeWidth={1.75} aria-hidden />
            {t("links.createSouvenir")}
          </Button>
        </div>
      ) : null}
      {writer !== null ? (
        <>
          <LinkPicker
            open={pickerOpen}
            onClose={() => setPickerOpen(false)}
            kinds={["souvenir"]}
            initialSelection={linkedSouvenirs}
            onDone={(selection) =>
              applySouvenirSelection(
                writer.actions,
                target,
                linkedSouvenirs.map((candidate) => candidate.ref.id),
                selection.map((candidate) => candidate.ref.id),
              )
            }
          />
          <CreateSouvenirSheet
            open={createOpen}
            onClose={() => setCreateOpen(false)}
            targetTitle={targetTitle}
            targetDomain={targetDomain}
            onCreate={async ({ title, occurredOn }) => {
              await writer.actions.createLinkedSouvenir({ title, occurredOn, links: [writer.link] });
            }}
          />
        </>
      ) : null}
    </section>
  );
}
