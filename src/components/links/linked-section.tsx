"use client";

import { Feather, Plus, X } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import type { LinkCandidate } from "@/application/links/link-search";
import type {
  EntityRef,
  LinkedEntry,
  LinkedGroup,
  LinkedKind,
  LinkRole,
} from "@/application/links/link-view";
import type { PickedEntity } from "@/application/people-places/link-actions";
import { isLinkableItemType } from "@/domain/entity-link";
import type { ItemType } from "@/domain/item";
import { applySouvenirSelection, toSouvenirLink } from "@/application/links/souvenir-link-actions";
import { SouvenirSheet } from "@/components/memories/souvenir-sheet";
import { Button } from "@/components/ui/Button";
import { cardClasses } from "@/components/ui/Card";
import { t } from "@/i18n";
import { LinkPicker } from "./link-picker";
import { hrefForRef, LINKED_KIND_LABEL } from "./link-visual";
import { LinkedRowContent, roleLine } from "./linked-row";
import { useLinked } from "./use-linked";

export type LinkedSectionProps = {
  /** The entity whose links are shown (an item, a workout, a plant…). */
  target: EntityRef;
  testId?: string;
  /** Test id of « Relier à… » (default `detail-link-picker`). */
  pickerTestId?: string;
  /** 017: on an item, its type says whether it links people and which roles they hold. */
  itemType?: ItemType;
};

/** Roles a person can hold on an item of `type` (FR-007); none on recipes. */
function roleChoicesFor(type: ItemType): LinkRole[] | undefined {
  if (type === "book") return ["linked", "recommended_by", "loaned_to"];
  if (type === "movie" || type === "music_artist" || type === "music_track") {
    return ["linked", "recommended_by"];
  }
  return undefined;
}

const refKey = (ref: EntityRef): string => `${ref.kind}:${ref.id}`;

const ROW =
  "grid min-h-14 grid-cols-[2.25rem_minmax(0,1fr)] items-center gap-3 py-2 rounded-control";

function LinkedRow({ entry, onRemove }: { entry: LinkedEntry; onRemove?: () => void }) {
  const detail = roleLine(entry.role, entry.since);
  if (entry.summary === null || entry.summary.deleted) {
    // 017 FR-017: a deleted person or place stays visible, and the item can let it go.
    const name =
      entry.summary === null
        ? t("links.missing")
        : t("links.deleted").replace("{name}", entry.summary.title);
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
            aria-label={t("people.field.remove").replace("{name}", name)}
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
  itemType,
}: LinkedSectionProps) {
  const { groups, actions, projectActions = null, peopleActions = null } = useLinked(target);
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
  // 017: an item (never shopping nor ideas) links people and places, stored on the item.
  const peopleSide =
    peopleActions !== null &&
    target.kind === "item" &&
    itemType !== undefined &&
    isLinkableItemType(itemType);
  const linkedPeople: { candidate: LinkCandidate; role: LinkRole }[] = [];
  if (peopleSide) {
    for (const kind of ["person", "place"] as const) {
      for (const group of groups.filter((entry) => entry.kind === kind)) {
        for (const entry of group.entries) {
          if (entry.direction !== "outgoing") continue;
          const role = entry.role ?? "linked";
          const existing = linkedPeople.find(
            (picked) => refKey(picked.candidate.ref) === refKey(entry.ref),
          );
          // One chip per person, holding its role (a simple link never hides a role).
          if (existing) {
            if (existing.role === "linked") existing.role = role;
            continue;
          }
          linkedPeople.push({
            candidate: {
              ref: entry.ref,
              summary: entry.summary ?? {
                title: t("links.missing"),
                date: null,
                excerpt: null,
                itemType: null,
              },
            },
            role,
          });
        }
      }
    }
  }
  const pickerKinds: LinkedKind[] = [
    "souvenir",
    ...(projectSide ? [projectSide.kind] : []),
    ...(peopleSide ? (["person", "place"] as const) : []),
  ];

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
                key={`${entry.ref.kind}:${entry.ref.id}:${entry.role ?? "linked"}`}
                className="border-t border-trait first:border-t-0"
              >
                <LinkedRow
                  entry={entry}
                  onRemove={
                    peopleSide &&
                    peopleActions !== null &&
                    entry.direction === "outgoing" &&
                    (entry.ref.kind === "person" || entry.ref.kind === "place")
                      ? () =>
                          void peopleActions.applyItemPeople(
                            target.id,
                            linkedPeople
                              .filter(
                                (picked) => refKey(picked.candidate.ref) !== refKey(entry.ref),
                              )
                              .map((picked) => ({
                                ref: {
                                  kind: picked.candidate.ref.kind as PickedEntity["ref"]["kind"],
                                  id: picked.candidate.ref.id,
                                },
                                role: picked.role,
                              })),
                          )
                      : undefined
                  }
                />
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
          initialSelection={[
            ...linkedSouvenirs,
            ...linkedProjectSide,
            ...linkedPeople.map((picked) => picked.candidate),
          ]}
          roleChoices={peopleSide && itemType ? roleChoicesFor(itemType) : undefined}
          initialRoles={Object.fromEntries(
            linkedPeople.map((picked) => [refKey(picked.candidate.ref), picked.role]),
          )}
          onDone={async (selection, roles) => {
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
            if (peopleSide && peopleActions !== null) {
              const picked: PickedEntity[] = selection.flatMap((candidate) =>
                candidate.ref.kind === "person" || candidate.ref.kind === "place"
                  ? [
                      {
                        ref: { kind: candidate.ref.kind, id: candidate.ref.id },
                        role: roles[refKey(candidate.ref)] ?? "linked",
                      },
                    ]
                  : [],
              );
              await peopleActions.applyItemPeople(target.id, picked);
            }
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
