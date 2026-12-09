import { describe, expect, it } from "vitest";

import { plantsRecapContributor } from "@/application/recap/contributors/plants-contributor";
import { recapLineSubtitle } from "@/components/recap/recap-line-subtitle";
import { careEventRecapSubtitleKey, plantCareEventTypes } from "@/domain/plant-care-event";
import { milestoneRecapSubtitleKey, vegetableMilestoneTypes } from "@/domain/vegetable-milestone";
import fr from "@/i18n/fr.json";
import { createRecapTestDeps } from "./recap-fixtures";

const RANGE = { startDate: "2026-12-01", endDate: "2026-12-31", timeZone: "Europe/Paris" };

describe("recapLineSubtitle", () => {
  it("translates plant care and milestone labels instead of showing the i18n key", async () => {
    const deps = createRecapTestDeps({
      plants: {
        async listCareEventsInRange() {
          return [
            {
              id: "e1",
              plantId: "p1",
              occurredAt: "2026-12-09",
              title: "Monstera deliciosa",
              subtitleKey: careEventRecapSubtitleKey("water"),
              parentDeleted: false,
            },
          ];
        },
        async listMilestonesInRange() {
          return [
            {
              id: "m1",
              cultureId: "c1",
              occurredAt: "2026-12-08",
              title: "Tomates",
              subtitleKey: milestoneRecapSubtitleKey("harvest"),
              parentDeleted: false,
            },
          ];
        },
      },
    });

    const [care, milestone] = await plantsRecapContributor.collectAchievements(deps, RANGE);

    expect(recapLineSubtitle(care!, true)).toBe("Décembre · Arrosé · 2026-12-09");
    expect(recapLineSubtitle(milestone!, false)).toBe("Récolte · 2026-12-08");
  });

  it("has a French label for every plant care event and milestone type", () => {
    const keys = [
      ...plantCareEventTypes.map(careEventRecapSubtitleKey),
      ...vegetableMilestoneTypes.map(milestoneRecapSubtitleKey),
    ];
    expect(keys.filter((key) => !(key in fr))).toEqual([]);
  });
});
