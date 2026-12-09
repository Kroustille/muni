import { domainColor, type DomainId } from "@/components/list-type-visual";

/**
 * Generated cover: the domain colour pulled towards ink so white title text stays legible in
 * both themes (dark-theme domain colours are light pastels).
 */
export function coverPlaceholderStyle(domain: DomainId): {
  backgroundColor: string;
  color: string;
} {
  return {
    backgroundColor: `color-mix(in srgb, ${domainColor(domain)} 68%, #171a2f)`,
    color: "#ffffff",
  };
}
