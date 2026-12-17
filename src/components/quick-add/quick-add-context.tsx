"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  chipFromPreset,
  projectIdFromPath,
  quickAddChipFromPath,
  type QuickAddPreset,
} from "@/components/quick-add/item-type-from-path";
import { markIdeaCaptureOpen } from "@/components/quick-add/idea-capture-marks";
import { QuickAddSheet, type QuickAddSession } from "@/components/quick-add/quick-add-sheet";

export type { QuickAddPreset } from "@/components/quick-add/item-type-from-path";

export type OpenQuickAddOptions = {
  /** Prefills the field (welcome chips, « Créer » shortcuts). */
  query?: string;
};

type QuickAddContextValue = {
  /**
   * Opens the unified quick-add sheet (016 US3). Without a preset the chip follows the current
   * route (typed list → its chip, Souvenirs → Souvenir, else Tout).
   */
  openQuickAdd: (preset?: QuickAddPreset, options?: OpenQuickAddOptions) => void;
};

const QuickAddContext = createContext<QuickAddContextValue | null>(null);

export function useQuickAdd(): QuickAddContextValue {
  const value = useContext(QuickAddContext);
  if (value === null) {
    throw new Error("useQuickAdd must be used within QuickAddProvider");
  }
  return value;
}

export function QuickAddProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [session, setSession] = useState<QuickAddSession | null>(null);
  const sessionId = useRef(0);

  const openQuickAdd = useCallback(
    (preset?: QuickAddPreset, options: OpenQuickAddOptions = {}) => {
      sessionId.current += 1;
      const chip = preset === undefined ? quickAddChipFromPath(pathname) : chipFromPreset(preset);
      if (chip === "idea") markIdeaCaptureOpen();
      setSession({
        id: sessionId.current,
        chip,
        query: options.query ?? "",
        // 024: opened on a project page, an idea goes to that project unless cleared.
        projectId: projectIdFromPath(pathname),
      });
    },
    [pathname],
  );

  const close = useCallback(() => setSession(null), []);
  const contextValue = useMemo(() => ({ openQuickAdd }), [openQuickAdd]);

  return (
    <QuickAddContext.Provider value={contextValue}>
      {children}
      <QuickAddSheet session={session} onClose={close} />
    </QuickAddContext.Provider>
  );
}
