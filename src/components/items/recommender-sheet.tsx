"use client";

import { useEffect, useState, type ReactNode } from "react";

import { recommenderEdit } from "@/application/direct-edit/work-edits";
import { useDirectEdit } from "@/components/direct-edit/direct-edit-scope";
import { PersonSheet } from "@/components/direct-edit/person-sheet";
import { useSheetFocus } from "@/components/direct-edit/use-sheet-focus";
import type { Item } from "@/domain/item";
import { t } from "@/i18n";

import {
  createItemPicks,
  isRecommended,
  RECOMMENDER_FIELDS,
  recommenderMessage,
  setPerson,
} from "./item-picks";

/** « Conseillé par » (028 FR-019): a tap on a name saves it and closes; « Retirer » empties it. */
export function RecommenderSheet({
  item,
  open,
  onClose,
}: {
  item: Item;
  open: boolean;
  onClose(): void;
}): ReactNode {
  const { apply, show } = useDirectEdit();
  const [picks] = useState(() =>
    createItemPicks({ apply, show, fields: RECOMMENDER_FIELDS, say: recommenderMessage }),
  );
  const focus = useSheetFocus("recommendedBy", isRecommended(item));

  // The page left with the sheet open is one more way of closing it.
  useEffect(() => () => void picks.closed(), [picks]);

  return (
    <PersonSheet
      open={open}
      onClose={() => {
        onClose();
        focus.closed();
        void picks.closed();
      }}
      title={t("field.recommendedBy")}
      personId={setPerson(item.recommendedByPersonId, item.recommendedBy)}
      onPick={async ({ id, created }) => {
        await picks.pick(recommenderEdit(item.id, id), created ? id : null);
        focus.leaves(true);
      }}
      onRemove={async () => {
        await picks.pick(recommenderEdit(item.id, null));
        focus.leaves(false);
      }}
    />
  );
}
