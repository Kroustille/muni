"use client";

import type { ReactNode } from "react";
import type { UndoPlan } from "@/application/direct-edit/types";
import { UndoDeleteProvider } from "@/components/UndoToast";
import { getDirectEdits } from "@/composition/client";

const undoPlan = async (plan: UndoPlan) => (await getDirectEdits()).undo(plan);

export function UndoDeleteShell({ children }: { children: ReactNode }) {
  return <UndoDeleteProvider undoPlan={undoPlan}>{children}</UndoDeleteProvider>;
}
