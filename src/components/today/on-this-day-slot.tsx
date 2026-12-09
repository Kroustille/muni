"use client";

import { OnThisDayCard } from "@/components/memories/on-this-day-card";

/**
 * Ce jour-là position on Aujourd'hui (016 FR-041 block 4, T1679): 015 US4's card, which loads
 * its own data and renders nothing when there is no souvenir, it was dismissed today, or the
 * setting is off.
 */
export function OnThisDaySlot() {
  return <OnThisDayCard />;
}
