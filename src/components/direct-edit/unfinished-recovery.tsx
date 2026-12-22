"use client";

import { useEffect } from "react";

import { useUndoDelete } from "@/components/UndoToast";
import { t } from "@/i18n";

import { takeLastRecovered } from "./found-words";

/** At launch, once (028 FR-027): the words a crash left are saved, and the toast says so. */
export function UnfinishedRecovery() {
  const { showChange } = useUndoDelete();
  useEffect(() => {
    void takeLastRecovered().then((last) => {
      if (last !== undefined) showChange({ message: t("edit.found.saved"), undo: last.undo });
    });
  }, [showChange]);
  return null;
}
