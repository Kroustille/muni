"use client";

import { useEffect } from "react";
import { startVisualViewportTracking } from "@/composition/client-visual-viewport";

/** Mount once (AppShell): the on-screen keyboard's CSS variables follow the visual viewport. */
export function useVisualViewportVariables(): void {
  useEffect(() => startVisualViewportTracking(), []);
}
