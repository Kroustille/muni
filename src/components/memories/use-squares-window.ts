"use client";

import type { SquaresWindow } from "@/application/memories-growth/activity-squares";
import { useIsMobile } from "@/components/use-is-mobile";

/** 027 FR-009: the last 12 weeks below 768 px, the last 12 months above. */
export function useSquaresWindow(): SquaresWindow {
  return useIsMobile() ? 84 : 365;
}
