"use client";

import type { ReactNode } from "react";
import { AppUpdateBanner } from "@/components/AppUpdateBanner";
import { BottomNav } from "@/components/BottomNav";
import { CelebrationToast } from "@/components/celebration/celebration-toast";
import { SidebarNav } from "@/components/SidebarNav";
import { useBottomNavHidden } from "@/components/nav-visibility";

/** Sidebar from `md`, bottom tab bar below it. The shell alone reserves room for the tab bar. */
export function AppShell({ children }: { children: ReactNode }) {
  const navHidden = useBottomNavHidden();
  return (
    <div className="flex min-h-dvh">
      <SidebarNav />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className={navHidden ? "flex-1" : "flex-1 pb-nav md:pb-0"}>{children}</div>
        <BottomNav />
      </div>
      {/* 016 US8: one celebration toast for the whole app, above the bottom bar. */}
      <CelebrationToast />
      {/* A new deployed version took over: offer « Recharger » (never reloads by itself). */}
      <AppUpdateBanner />
    </div>
  );
}
