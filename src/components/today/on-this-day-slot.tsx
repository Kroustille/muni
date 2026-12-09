/**
 * Ce jour-là position on Aujourd'hui (016 FR-041 block 4, T1679). 015 US4 provides
 * `OnThisDayCard` (src/components/memories/on-this-day-card.tsx), which loads its own data and
 * renders nothing when there is no souvenir, it was dismissed today, or the setting is off.
 * Until that lands this slot stays empty; swap the body for `<OnThisDayCard />` then.
 */
export function OnThisDaySlot() {
  return null;
}
