"use client";

import { useEffect, useRef, useState } from "react";

import type { EntityRef, LinkedEntry, LinkedKind } from "@/application/links/link-view";
import { toSouvenirLink } from "@/application/links/souvenir-link-actions";
import { useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { isLinkableItemType } from "@/domain/entity-link";
import type { ItemType } from "@/domain/item";
import { t } from "@/i18n";

import {
  createDirectLinkPicks,
  isPlainLink,
  linkEdit,
  pickable,
  withoutRoles,
} from "./direct-links";
import { LinkPicker } from "./link-picker";
import { LinkedCard } from "./linked-card";
import { projectSideOf } from "./linked-candidates";
import { useLinked } from "./use-linked";

export type LinkedSectionProps = {
  /** The entity whose links are shown (an item, a workout, a plant…). */
  target: EntityRef;
  testId?: string;
  /** Test id of « Relier à… ». */
  pickerTestId?: string;
  /** 017: on an item, its type says whether it links people. */
  itemType?: ItemType;
};

/**
 * « Liés » card, in both directions (016 FR-035, 015 T1526), inside a page's `DirectEditScope` (028 FR-019): « Relier à… » saves each pick at once.
 * « Conseillé par » and « Prêté à » are read and set on their own line only.
 */
export function LinkedSection({
  target,
  testId = "detail-linked",
  pickerTestId = "detail-link-picker",
  itemType,
}: LinkedSectionProps) {
  const { groups } = useLinked(target);
  const { apply, show, save } = useDirectEdit();
  const [picking, setPicking] = useState(false);
  const { kind, id } = target;
  // One sheet at a time, and one target: another one gets its own.
  const picks = useRef<{ key: string; of: ReturnType<typeof createDirectLinkPicks> } | null>(null);
  const picksOf = () => {
    const key = `${kind}:${id}`;
    if (picks.current?.key !== key) {
      const of = createDirectLinkPicks({
        target: { kind, id },
        apply,
        show: (undo) => show(undo, t("edit.saved.links")),
      });
      picks.current = { key, of };
    }
    return picks.current.of;
  };

  /** The entry just let go: once its row is gone, « Relier à… » takes the focus it had. */
  const letGo = useRef<LinkedEntry | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const gone = letGo.current;
    if (gone === null || groups === null) return;
    const still = groups.some((group) =>
      group.entries.some((entry) => isPlainLink(entry) && entry.ref.id === gone.ref.id),
    );
    if (still) return;
    letGo.current = null;
    if (document.activeElement === document.body)
      sectionRef.current
        ?.querySelector<HTMLElement>(`[data-testid="${pickerTestId}"]`)
        ?.focus({ preventScroll: true });
  }, [groups, pickerTestId]);

  if (groups === null) return null;
  const shown = withoutRoles(groups);
  if (shown.length === 0 && toSouvenirLink(target) === null) return null;

  const { selection, named } = pickable(target, groups);
  const projectSide = projectSideOf(target);
  // 017: an item (never shopping nor ideas) links people and places, stored on the item.
  const linksPeople = kind === "item" && itemType !== undefined && isLinkableItemType(itemType);
  const kinds: LinkedKind[] = [
    "souvenir",
    ...(projectSide ? [projectSide.kind] : []),
    ...(linksPeople ? (["person", "place"] as const) : []),
  ];

  // A kind this page doesn't link isn't shown, so it must not look removed either.
  const initial = selection.filter(({ ref }) => kinds.includes(ref.kind));

  const removeFor = (entry: LinkedEntry) =>
    linksPeople && isPlainLink(entry)
      ? () => {
          letGo.current = entry;
          void save(linkEdit(target, entry.ref, false), t("edit.removed.link")).then((saved) => {
            if (!saved) letGo.current = null;
          });
        }
      : undefined;

  return (
    <LinkedCard
      target={target}
      groups={shown}
      testId={testId}
      pickerTestId={pickerTestId}
      sectionRef={sectionRef}
      onLink={() => {
        picksOf().opened(initial);
        setPicking(true);
      }}
      removeFor={removeFor}
    >
      <LinkPicker
        open={picking}
        onClose={() => setPicking(false)}
        kinds={kinds}
        initialSelection={initial}
        exclude={named}
        live={{
          onPick: (next, created) => picksOf().pick(next, created),
          onClosed: () => picksOf().closed(),
        }}
      />
    </LinkedCard>
  );
}
