import { domainColor, type DomainId } from "@/components/list-type-visual";

/** Domains whose light colour is dark enough for a white title (design spec § 3.4). */
const LIGHT_TITLE_ON: ReadonlySet<DomainId> = new Set(["book", "movie", "music", "fitness"]);

/**
 * Generated cover: fill in the domain colour; the title is white on livre, film, musique and
 * sport in light (`--sur-domaine`, which turns dark in the dark theme) and `sur-aube` elsewhere.
 */
export function coverPlaceholderStyle(domain: DomainId): {
  backgroundColor: string;
  color: string;
} {
  return {
    backgroundColor: domainColor(domain),
    color: LIGHT_TITLE_ON.has(domain) ? "var(--sur-domaine)" : "var(--sur-aube)",
  };
}
