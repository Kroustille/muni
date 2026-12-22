"use client";

import { useEffect, useState } from "react";

import type { UnfinishedText } from "@/application/ports/unfinished-text-store";
import { Button } from "@/components/ui/Button";
import { t } from "@/i18n";

import { useDirectEditBackend } from "./direct-edit-backend";
import { useDirectEdit } from "./direct-edit-scope";
import { foundFor, recoverOnce, stillThere } from "./found-words";
import { getOpenField } from "./open-field";

/**
 * « Tu avais commencé à écrire ici. » (028 US4), right under its field, or where it would open:
 * the words a crash left, when the field has changed since or refused them.
 */
export function UnfinishedOffer({ field }: { field: string }) {
  const { owner, openField, open } = useDirectEdit();
  const backend = useDirectEditBackend();
  const { kind, id } = owner;
  const editing = openField === field;
  const [found, setFound] = useState<readonly UnfinishedText[]>([]);

  // Read when the page opens, after the recovery took what it could save. Words refused later in
  // this field are its own to show.
  useEffect(() => {
    let gone = false;
    setFound([]);
    void recoverOnce()
      .then(() => backend.unfinished().leftovers())
      .then((copies) => {
        if (!gone) setFound(foundFor({ owner: { kind, id }, field }, copies));
      });
    return () => {
      gone = true;
    };
  }, [backend, kind, id, field]);

  // The field was edited meanwhile, here or in another tab.
  useEffect(() => {
    if (editing) return;
    let gone = false;
    void backend
      .unfinished()
      .leftovers()
      .then((copies) => {
        if (!gone) setFound((before) => stillThere(before, copies));
      });
    return () => {
      gone = true;
    };
  }, [backend, editing]);

  const copy = found[0];
  if (copy === undefined || editing) return null;

  const forget = () => {
    backend.unfinished().drop(copy);
    setFound((before) => before.filter((other) => other !== copy));
  };
  const resume = () => {
    open(field, { resumed: copy.text });
    // Another text, too long to be saved, may have kept its place: the words stay on offer.
    const opened = getOpenField()?.ref;
    if (opened?.field === field && opened.owner.id === id) forget();
  };
  return <OfferLine onResume={resume} onForget={forget} />;
}

export function OfferLine({ onResume, onForget }: { onResume(): void; onForget(): void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 text-sm" data-testid="edit-found">
      <p className="text-sourdine">{t("edit.found")}</p>
      <div className="-ml-3 flex flex-wrap">
        <Button variant="quiet" size="sm" onClick={onResume} data-testid="edit-found-resume">
          {t("edit.found.resume")}
        </Button>
        <Button
          variant="quiet"
          size="sm"
          className="text-sourdine!"
          onClick={onForget}
          data-testid="edit-found-forget"
        >
          {t("edit.found.forget")}
        </Button>
      </div>
    </div>
  );
}
