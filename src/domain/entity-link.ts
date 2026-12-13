import { z } from "zod";

import type { ItemType } from "./item";

/**
 * Links an item stores itself (017 data-model § Where links are stored): people and places only,
 * at most 20, each once. Souvenir and réalisation links keep 015's shape
 * (`memories-growth-shared.ts`); every link is `{ kind, id }`.
 */

export const itemEntityLinkKinds = ["person", "place"] as const;
export type ItemEntityLinkKind = (typeof itemEntityLinkKinds)[number];

export const itemEntityLinkSchema = z.strictObject({
  kind: z.enum(itemEntityLinkKinds),
  id: z.uuid(),
});
export type ItemEntityLink = z.infer<typeof itemEntityLinkSchema>;

export const ITEM_LINKS_MAX = 20;

/** Never shopping (data-model R3) nor ideas (021 FR-064). */
export const LINKABLE_ITEM_TYPES = [
  "book",
  "movie",
  "recipe",
  "music_artist",
  "music_track",
] as const satisfies readonly ItemType[];

export function isLinkableItemType(type: ItemType): boolean {
  return (LINKABLE_ITEM_TYPES as readonly ItemType[]).includes(type);
}

/** Item types that name who recommended them (« Conseillé par »). */
export const RECOMMENDER_ITEM_TYPES = [
  "book",
  "movie",
  "music_artist",
  "music_track",
] as const satisfies readonly ItemType[];

export const entityLinkKey = (link: { kind: string; id: string }): string =>
  `${link.kind}:${link.id}`;

export function hasDuplicateLink(links: readonly { kind: string; id: string }[]): boolean {
  return new Set(links.map(entityLinkKey)).size !== links.length;
}

/** Stored item links: null when empty, else ≤ 20 unique people and places. */
export const itemLinksSchema = z
  .union([z.array(itemEntityLinkSchema), z.null()])
  .transform((links) => (links === null || links.length === 0 ? null : links))
  .refine((links) => links === null || links.length <= ITEM_LINKS_MAX, {
    message: `links max ${ITEM_LINKS_MAX}`,
  })
  .refine((links) => links === null || !hasDuplicateLink(links), { message: "duplicate link" });
