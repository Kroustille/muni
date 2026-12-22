"use client";

import { createContext, useContext } from "react";

import type { DirectEdits } from "@/application/direct-edit/direct-edits";
import type { UnfinishedTexts } from "@/application/direct-edit/unfinished-texts";
import { getDirectEdits, getUnfinishedTexts } from "@/composition/client";

/** What the fields save through. */
export type DirectEditBackend = {
  edits(): Promise<Pick<DirectEdits, "apply" | "undo">>;
  unfinished(): UnfinishedTexts;
};

const deviceBackend: DirectEditBackend = {
  edits: getDirectEdits,
  unfinished: getUnfinishedTexts,
};

export const DirectEditBackendContext = createContext<DirectEditBackend>(deviceBackend);

export function useDirectEditBackend(): DirectEditBackend {
  return useContext(DirectEditBackendContext);
}
