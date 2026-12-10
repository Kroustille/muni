import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { QuickAddProvider } from "@/components/quick-add/quick-add-context";
import { SessionGate } from "@/components/SessionGate";
import { UndoDeleteShell } from "@/components/UndoDeleteShell";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    // The one place that clears the status bar (standalone PWA, viewport-fit=cover): every
    // screen, the re-auth banner and the desktop sidebar start below it.
    <div className="pt-safe">
      <SessionGate>
        <UndoDeleteShell>
          <QuickAddProvider>
            <AppShell>{children}</AppShell>
          </QuickAddProvider>
        </UndoDeleteShell>
      </SessionGate>
    </div>
  );
}
