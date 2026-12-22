"use client";

import { createContext, useContext } from "react";

import type { DirectEdits } from "@/application/direct-edit/direct-edits";
import type { UnfinishedTexts } from "@/application/direct-edit/unfinished-texts";
import { getUnfinishedTexts } from "@/composition/client";

/** What the fields save through: the device's store, or a page's own (the trial page, T2822). */
export type DirectEditBackend = {
  edits(): Promise<Pick<DirectEdits, "apply" | "undo">>;
  unfinished(): UnfinishedTexts;
  /** « Annuler » goes through this backend, not through the app's own `undoPlan`. */
  ownUndo?: boolean;
};

const deviceBackend: DirectEditBackend = {
  // To wire once T2811 is on `main`: `edits: getDirectEdits`.
  edits: () => Promise.reject(new Error("Direct edits have no store yet (T2811)")),
  unfinished: getUnfinishedTexts,
};

export const DirectEditBackendContext = createContext<DirectEditBackend>(deviceBackend);

export function useDirectEditBackend(): DirectEditBackend {
  return useContext(DirectEditBackendContext);
}
