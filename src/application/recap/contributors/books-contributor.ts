import type { RecapAchievement } from "@/domain/recap";
import { recapDateInRange } from "@/application/recap/period";
import type { DomainRecapContributor } from "@/application/recap/contributor-types";
import { finishDayOf } from "@/application/shared/finish-day";

export const booksRecapContributor: DomainRecapContributor = {
  domainId: "book",
  async collectAchievements(deps, range) {
    const items = await deps.items.query({ type: "book" });
    const achievements: RecapAchievement[] = [];
    for (const item of items) {
      if (item.deletedAt != null) continue;
      // Explicit day, else the legacy status day; a book read on an unknown day is no event.
      const finish = finishDayOf(item, range.timeZone);
      if (finish?.kind !== "dated") continue;
      if (!recapDateInRange(finish.day, range.startDate, range.endDate)) continue;
      achievements.push({
        domainId: "book",
        occurredOn: finish.day,
        sortInstant: finish.sortInstant,
        title: item.title,
        sourceItemId: item.id,
        deepLinkHref: `/items/${item.id}`,
      });
    }
    return achievements;
  },
};
