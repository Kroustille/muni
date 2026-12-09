import type { RecapDateRange, RecapDeps } from "@/application/recap/contributor-types";
import { RECAP_CONTRIBUTORS, type DomainRecapContributor } from "@/application/recap/contributors";
import type { RecapAchievement, RecapDomainId } from "@/domain/recap";

/**
 * Dated domain events (books finished, films and episodes watched, tracks listened to, recipes
 * cooked, workouts completed, plant care…) read exclusively through the récap (011)
 * contributors, so Fil de vie, Objectifs and Récap count the same things (015 research R1).
 */
export type DomainEventsQuery = {
  /** Events in `range` (inclusive calendar days); `domains` omitted = every domain, `[]` = none. */
  list(range: RecapDateRange, domains?: readonly RecapDomainId[]): Promise<RecapAchievement[]>;
};

/** Runs every contributor of the requested domains for `range` and flattens the results. */
export function createDomainEventsQuery(
  deps: RecapDeps,
  contributors: readonly DomainRecapContributor[] = RECAP_CONTRIBUTORS,
): DomainEventsQuery {
  return {
    async list(range, domains) {
      const wanted = domains === undefined ? null : new Set(domains);
      const active =
        wanted === null ? contributors : contributors.filter((c) => wanted.has(c.domainId));
      if (active.length === 0) return [];
      const chunks = await Promise.all(
        active.map((contributor) => contributor.collectAchievements(deps, range)),
      );
      const events = chunks.flat();
      return wanted === null ? events : events.filter((event) => wanted.has(event.domainId));
    },
  };
}
