"use client";

import { createContext, useContext } from "react";

import type { DirectEdits } from "@/application/direct-edit/direct-edits";
import type { createTextSession } from "@/application/direct-edit/text-session";
import type { UnfinishedTexts } from "@/application/direct-edit/unfinished-texts";

/** What the fields save through. The trial page (T2822) gives its own, in memory. */
export type DirectEditBackend = {
  edits(): Promise<Pick<DirectEdits, "apply" | "undo">>;
  unfinished(): UnfinishedTexts;
  createSession: typeof createTextSession;
};

export const DirectEditBackendContext = createContext<DirectEditBackend | null>(null);

export function useDirectEditBackend(): DirectEditBackend {
  const backend = useContext(DirectEditBackendContext);
  // T2811 brings `getDirectEdits` and `getUnfinishedTexts`: they become the default here.
  if (backend === null) throw new Error("Direct edits have no backend yet (T2811)");
  return backend;
}
