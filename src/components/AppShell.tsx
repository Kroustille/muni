"use client";

import type { ReactNode } from "react";
import { BottomNav } from "@/components/BottomNav";
import { SidebarNav } from "@/components/SidebarNav";

/** Sidebar from `md`, bottom tab bar below it. The shell alone reserves room for the tab bar. */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh">
      <SidebarNav />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex-1 pb-nav md:pb-0">{children}</div>
        <BottomNav />
      </div>
    </div>
  );
}
