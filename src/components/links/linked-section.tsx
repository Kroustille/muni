"use client";

import { useState } from "react";
import type { EntityRef, LinkedKind } from "@/application/links/link-view";
import type { ItemType } from "@/domain/item";
import { applySouvenirSelection, toSouvenirLink } from "@/application/links/souvenir-link-actions";
import { LinkPicker } from "./link-picker";
import { LinkedCard } from "./linked-card";
import { linkedCandidates } from "./linked-candidates";
import { DirectLinkedSection } from "./linked-section-direct";
import { useLinked } from "./use-linked";

export type LinkedSectionProps = {
  /** The entity whose links are shown (an item, a workout, a plant…). */
  target: EntityRef;
  testId?: string;
  /** Test id of « Relier à… » (default `detail-link-picker`). */
  pickerTestId?: string;
  /** 017: on an item, its type says whether it links people. */
  itemType?: ItemType;
  /** 028: each pick is saved at once, with undo. */
  direct?: boolean;
};

/**
 * « Liés » card (016 FR-035; fulfils 015 T1526): links in both directions, « Relier à… » and
 * « Créer un souvenir ». Hidden when nothing is linked and no action is available.
 */
export function LinkedSection({ direct = false, itemType, ...props }: LinkedSectionProps) {
  return direct ? (
    <DirectLinkedSection itemType={itemType} {...props} />
  ) : (
    <SheetLinkedSection {...props} />
  );
}

/** On a page not edited in place yet (a workout, a plant, a project): « Terminé » saves the picks. */
function SheetLinkedSection({
  target,
  testId = "detail-linked",
  pickerTestId = "detail-link-picker",
}: Omit<LinkedSectionProps, "direct" | "itemType">) {
  const { groups, actions, projectActions = null } = useLinked(target);
  const [pickerOpen, setPickerOpen] = useState(false);
  // Souvenirs can link to this kind: « Créer un souvenir » (015 sheet) and, with a writer, « Relier à… ».
  const canCreate = toSouvenirLink(target) !== null;

  if (groups === null) return null;
  if (groups.length === 0 && !canCreate) return null;

  // Souvenirs linking here are the picker's starting selection (links live on the souvenir).
  const linkedSouvenirs = linkedCandidates(groups, "souvenir", "incoming");
  // 020: a project picks its items too. It owns these links: a gone item stays until removed here
  // (spec US6 §4).
  const setItems = target.kind === "code_project" ? projectActions?.setProjectItems : undefined;
  const linkedItems = setItems ? linkedCandidates(groups, "item", "outgoing", true) : [];

  return (
    <LinkedCard
      target={target}
      groups={groups}
      testId={testId}
      pickerTestId={pickerTestId}
      onLink={canCreate && actions !== null ? () => setPickerOpen(true) : undefined}
    >
      {canCreate && actions !== null ? (
        <LinkPicker
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          kinds={setItems ? ["souvenir", "item"] : ["souvenir"]}
          initialSelection={[...linkedSouvenirs, ...linkedItems]}
          onDone={async (selection) => {
            const idsOf = (kind: LinkedKind) =>
              selection.filter(({ ref }) => ref.kind === kind).map(({ ref }) => ref.id);
            await applySouvenirSelection(
              actions,
              target,
              linkedSouvenirs.map(({ ref }) => ref.id),
              idsOf("souvenir"),
            );
            await setItems?.(target.id, idsOf("item"));
          }}
        />
      ) : null}
    </LinkedCard>
  );
}
