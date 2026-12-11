import { domainColor } from "@/components/list-type-visual";
import type { RecapDomainId } from "@/domain/recap";

/** Recap domains share the app-wide domain colours (CSS variables, theme-aware). */
export const RECAP_DOMAIN_ACCENTS: Record<RecapDomainId, string> = {
  book: domainColor("book"),
  movie: domainColor("movie"),
  music_track: domainColor("music"),
  recipe: domainColor("recipe"),
  fitness: domainColor("fitness"),
  plants: domainColor("plants"),
  code: domainColor("code"),
};

export function heatmapSegmentStyles(
  domainsPresent: RecapDomainId[],
): { domainId: RecapDomainId; flex: number; color: string }[] {
  if (domainsPresent.length === 0) return [];
  const flex = 1 / domainsPresent.length;
  return domainsPresent.map((domainId) => ({
    domainId,
    flex,
    color: RECAP_DOMAIN_ACCENTS[domainId],
  }));
}
