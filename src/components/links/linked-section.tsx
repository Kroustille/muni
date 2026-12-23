"use client";

import { useState } from "react";
import type { LinkCandidate } from "@/application/links/link-search";
import type { EntityRef, LinkedEntry, LinkedKind, LinkRole } from "@/application/links/link-view";
import type { PickedEntity } from "@/application/people-places/link-actions";
import { isLinkableItemType } from "@/domain/entity-link";
import type { ItemType } from "@/domain/item";
import { applySouvenirSelection, toSouvenirLink } from "@/application/links/souvenir-link-actions";
import { t } from "@/i18n";
import { LinkPicker } from "./link-picker";
import { LinkedCard } from "./linked-card";
import { linkedCandidates, projectSideOf } from "./linked-candidates";
import { DirectLinkedSection } from "./linked-section-direct";
import { useLinked } from "./use-linked";

export type LinkedSectionProps = {
  /** The entity whose links are shown (an item, a workout, a plant…). */
  target: EntityRef;
  testId?: string;
  /** Test id of « Relier à… » (default `detail-link-picker`). */
  pickerTestId?: string;
  /** 017: on an item, its type says whether it links people and which roles they hold. */
  itemType?: ItemType;
  /** 028: each pick is saved at once, with undo; roles are set on their own line. */
  direct?: boolean;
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

/**
 * « Liés » card (016 FR-035; fulfils 015 T1526): links in both directions, « Relier à… » and
 * « Créer un souvenir ». Hidden when nothing is linked and no action is available.
 */
export function LinkedSection({ direct = false, ...props }: LinkedSectionProps) {
  return direct ? <DirectLinkedSection {...props} /> : <SheetLinkedSection {...props} />;
}

function SheetLinkedSection({
  target,
  testId = "detail-linked",
  pickerTestId = "detail-link-picker",
  itemType,
}: Omit<LinkedSectionProps, "direct">) {
  const { groups, actions, projectActions = null, peopleActions = null } = useLinked(target);
  const [pickerOpen, setPickerOpen] = useState(false);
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

  const removeFor = (entry: LinkedEntry) =>
    peopleSide &&
    peopleActions !== null &&
    entry.direction === "outgoing" &&
    (entry.ref.kind === "person" || entry.ref.kind === "place")
      ? () =>
          void peopleActions.applyItemPeople(
            target.id,
            linkedPeople
              .filter((picked) => refKey(picked.candidate.ref) !== refKey(entry.ref))
              .map((picked) => ({
                ref: {
                  kind: picked.candidate.ref.kind as PickedEntity["ref"]["kind"],
                  id: picked.candidate.ref.id,
                },
                role: picked.role,
              })),
          )
      : undefined;

  return (
    <LinkedCard
      target={target}
      groups={groups}
      testId={testId}
      pickerTestId={pickerTestId}
      onLink={writer !== null ? () => setPickerOpen(true) : undefined}
      removeFor={removeFor}
    >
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
    </LinkedCard>
  );
}
