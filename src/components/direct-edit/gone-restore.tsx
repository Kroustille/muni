"use client";

import { useEffect, useState } from "react";

import type { OwnerRef } from "@/application/direct-edit/types";
import { Button } from "@/components/ui/Button";
import { getDirectEdits, getUnfinishedTexts } from "@/composition/client";
import { t } from "@/i18n";

/** « Restaurer », on the page of something deleted from somewhere else (028 US4). */
export function GoneRestore({ owner }: { owner: OwnerRef }) {
  const [failed, setFailed] = useState(false);

  const restore = async () => {
    setFailed(false);
    try {
      await (await getDirectEdits()).undo([{ kind: "restore", owner }]);
    } catch {
      setFailed(true);
    }
  };

  return (
    <>
      <Button variant="secondary" onClick={() => void restore()} data-testid="edit-gone-restore">
        {t("edit.gone.restore")}
      </Button>
      {failed ? (
        <p role="alert" className="text-sm font-medium text-erreur">
          {t("edit.failed")}
        </p>
      ) : null}
    </>
  );
}

/** Words typed in it are still on the device; null until they are read. */
export function useWordsLeft({ kind, id }: OwnerRef): boolean | null {
  const [left, setLeft] = useState<boolean | null>(null);
  useEffect(() => {
    let gone = false;
    setLeft(null);
    void getUnfinishedTexts()
      .leftovers()
      .then((copies) => {
        if (!gone) setLeft(copies.some(({ owner }) => owner.kind === kind && owner.id === id));
      });
    return () => {
      gone = true;
    };
  }, [kind, id]);
  return left;
}
