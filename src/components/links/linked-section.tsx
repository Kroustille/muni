"use client";

import { Feather, Plus } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import type { LinkCandidate } from "@/application/links/link-search";
import type {
  EntityRef,
  LinkedEntry,
  LinkedGroup,
  LinkedKind,
} from "@/application/links/link-view";
import { applySouvenirSelection, toSouvenirLink } from "@/application/links/souvenir-link-actions";
import { SouvenirSheet } from "@/components/memories/souvenir-sheet";
import { Button } from "@/components/ui/Button";
import { cardClasses } from "@/components/ui/Card";
import { t } from "@/i18n";
import { LinkPicker } from "./link-picker";
import { hrefForRef, LINKED_KIND_LABEL } from "./link-visual";
import { LinkedRowContent } from "./linked-row";
import { useLinked } from "./use-linked";

export type LinkedSectionProps = {
  /** The entity whose links are shown (an item, a workout, a plant…). */
  target: EntityRef;
  testId?: string;
  /** Test id of « Relier à… » (default `detail-link-picker`). */
  pickerTestId?: string;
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
 * 020: a project owns its links to items, picked from the project (items) or from the item
 * (projects). The other side of the picker, beside souvenirs, for `target`.
 */
function projectSideOf(
  target: EntityRef,
): { kind: LinkedKind; direction: LinkedEntry["direction"] } | null {
  if (target.kind === "item") return { kind: "code_project", direction: "incoming" };
  if (target.kind === "code_project") return { kind: "item", direction: "outgoing" };
  return null;
}

function linkedCandidates(
  groups: readonly LinkedGroup[],
  kind: LinkedKind,
  direction: LinkedEntry["direction"],
  /** Keep links whose target is gone, as « Élément supprimé » chips the user can remove. */
  withMissing = false,
): LinkCandidate[] {
  return groups
    .filter((group) => group.kind === kind)
    .flatMap((group) => group.entries)
    .filter((entry) => entry.direction === direction && (withMissing || entry.summary !== null))
    .map((entry) => ({
      ref: entry.ref,
      summary: entry.summary ?? {
        title: t("links.missing"),
        date: null,
        excerpt: null,
        itemType: null,
      },
    }));
}

/**
 * « Liés » card (016 FR-035; fulfils 015 T1526): links in both directions, « Relier à… » and
 * « Créer un souvenir ». Hidden when nothing is linked and no action is available.
 */
export function LinkedSection({
  target,
  testId = "detail-linked",
  pickerTestId = "detail-link-picker",
}: LinkedSectionProps) {
  const { groups, actions, projectActions = null } = useLinked(target);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const titleId = useId();
  const souvenirLink = toSouvenirLink(target);
  // Souvenirs can link to this kind: « Créer un souvenir » (015 sheet) and, with a writer, « Relier à… ».
  const canCreate = souvenirLink !== null;
  const writer = actions !== null && souvenirLink !== null ? { actions, link: souvenirLink } : null;

  if (groups === null) return null;
  if (groups.length === 0 && !canCreate) return null;

  // Souvenirs linking here are the picker's starting selection (links live on the souvenir).
  const linkedSouvenirs: LinkCandidate[] = linkedCandidates(groups, "souvenir", "incoming");
  // 020: with project writes, the picker also offers projects (on an item) or items (on a project).
  const projectSide = projectActions !== null ? projectSideOf(target) : null;
  const linkedProjectSide: LinkCandidate[] = projectSide
    ? // The project owns these links: a gone item stays until removed here (spec US6 §4).
      linkedCandidates(
        groups,
        projectSide.kind,
        projectSide.direction,
        target.kind === "code_project",
      )
    : [];
  const pickerKinds: LinkedKind[] = projectSide ? ["souvenir", projectSide.kind] : ["souvenir"];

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
      {canCreate ? (
        <div className="flex flex-wrap gap-x-2 border-t border-trait pt-1">
          {writer !== null ? (
            <Button
              variant="quiet"
              size="sm"
              className="-ml-3"
              onClick={() => setPickerOpen(true)}
              data-testid={pickerTestId}
            >
              <Plus className="size-4" strokeWidth={2} aria-hidden />
              {t("links.link")}
            </Button>
          ) : null}
          <Button
            variant="quiet"
            size="sm"
            className={writer === null ? "-ml-3" : undefined}
            onClick={() => setCreateOpen(true)}
            data-testid="detail-create-souvenir"
          >
            <Feather className="size-4" strokeWidth={1.75} aria-hidden />
            {t("links.createSouvenir")}
          </Button>
        </div>
      ) : null}
      {writer !== null ? (
        <LinkPicker
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          kinds={pickerKinds}
          initialSelection={[...linkedSouvenirs, ...linkedProjectSide]}
          onDone={async (selection) => {
            const idsOf = (kind: LinkedKind) =>
              selection
                .filter((candidate) => candidate.ref.kind === kind)
                .map((candidate) => candidate.ref.id);
            await applySouvenirSelection(
              writer.actions,
              target,
              linkedSouvenirs.map((candidate) => candidate.ref.id),
              idsOf("souvenir"),
            );
            if (projectSide === null || projectActions === null) return;
            if (target.kind === "item") {
              await projectActions.applyItemProjects(
                target.id,
                linkedProjectSide.map((candidate) => candidate.ref.id),
                idsOf("code_project"),
              );
            } else {
              await projectActions.setProjectItems(target.id, idsOf("item"));
            }
          }}
        />
      ) : null}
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
