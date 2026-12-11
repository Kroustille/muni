import type { Item } from "../../domain/item";
import {
  isOnWishlist,
  isWishlistItemType,
  normalizeDisplayName,
  sortWishlistEntries,
  toWishlistEntry,
  type ShareAnswer,
  type ShareStatus,
  type WishlistEntry,
} from "../../domain/wishlist";
import type { Connectivity } from "../ports/connectivity";
import type { ItemQuery } from "../ports/item-repository";
import type { LinkSharer } from "../ports/link-sharer";
import type { ShareGatewayResult, WishlistShareGateway } from "../ports/wishlist-share-gateway";

/**
 * The share link from a device (018 US3, owner half). Everything goes through the server: the
 * URL comes back in each answer and lives only in the caller's state while it is on screen.
 * Nothing here writes to a local store (SC-009) — it is given nothing but reads.
 */

export type ShareView =
  | { kind: "loading" }
  /** No status yet because the device is offline or the network dropped. */
  | { kind: "offline" }
  /** The server answered something unexpected. */
  | { kind: "error" }
  /** The server has no valid secret: sharing is off; `share` is a stored link, if any. */
  | { kind: "unavailable"; share: ShareStatus | null }
  | { kind: "none" }
  | { kind: "active"; share: ShareStatus; url: string }
  | { kind: "expired"; share: ShareStatus }
  | { kind: "invalidated"; share: ShareStatus };

export const SHARE_VIEW_LOADING: ShareView = { kind: "loading" };

export type ShareActionFailure = "offline" | "error" | "invalid_display_name" | "rate_limited";

export type ShareActionResult =
  { ok: true; view: ShareView } | { ok: false; reason: ShareActionFailure };

/** How a link left the device: through the share sheet, the clipboard, or not at all. */
export type SendOutcome = "shared" | "copied" | "dismissed" | "failed";

export type WishlistPreview = {
  /** Same projection and order as the public page. */
  entries: WishlistEntry[];
  /** Item changes wait in the outbox: the page will follow at the next sync. */
  pending: boolean;
};

export interface WishlistShareClient {
  status(): Promise<ShareView>;
  create(displayName: string): Promise<ShareActionResult>;
  /** A new link in place of the current one (the old one stops working). */
  regenerate(displayName: string): Promise<ShareActionResult>;
  rename(displayName: string): Promise<ShareActionResult>;
  revoke(): Promise<ShareActionResult>;
  canShare(): boolean;
  /** The share sheet when there is one, else (or when it fails) the clipboard. */
  send(input: { title: string; url: string }): Promise<SendOutcome>;
  copy(url: string): Promise<boolean>;
  preview(): Promise<WishlistPreview>;
}

export type WishlistShareClientDeps = {
  gateway: WishlistShareGateway;
  sharer: LinkSharer;
  connectivity: Pick<Connectivity, "isOnline">;
  /** Local items, read only. */
  items: {
    query(query?: ItemQuery): Promise<Item[]>;
    outbox(): Promise<string[]>;
  };
};

export function shareViewOf(answer: ShareAnswer): ShareView {
  const { share } = answer;
  if (!answer.available) return { kind: "unavailable", share };
  if (share === null) return { kind: "none" };
  switch (share.state) {
    case "active":
      return share.url === undefined
        ? { kind: "error" }
        : { kind: "active", share, url: share.url };
    case "expired":
      return { kind: "expired", share };
    case "invalidated":
      return { kind: "invalidated", share };
  }
}

const offline = { ok: false, reason: "offline" } as const;
const invalidName = { ok: false, reason: "invalid_display_name" } as const;

export function createWishlistShareClient(deps: WishlistShareClientDeps): WishlistShareClient {
  const { gateway, sharer, connectivity, items } = deps;

  async function status(): Promise<ShareView> {
    if (!connectivity.isOnline()) return { kind: "offline" };
    const result = await gateway.status();
    if (result.ok) return shareViewOf(result.answer);
    return result.reason === "network" ? { kind: "offline" } : { kind: "error" };
  }

  /** The answer of a write, reading the status again when the server says it changed meanwhile. */
  async function settle(result: ShareGatewayResult): Promise<ShareActionResult> {
    if (result.ok) return { ok: true, view: shareViewOf(result.answer) };
    switch (result.reason) {
      case "network":
        return offline;
      case "invalid_display_name":
        return invalidName;
      case "rate_limited":
        return { ok: false, reason: "rate_limited" };
      case "unavailable": {
        const view = await status();
        return {
          ok: true,
          view: view.kind === "unavailable" ? view : { kind: "unavailable", share: null },
        };
      }
      case "no_share":
        return { ok: true, view: await status() };
      default:
        return { ok: false, reason: "error" };
    }
  }

  async function post(raw: string): Promise<ShareActionResult> {
    if (!connectivity.isOnline()) return offline;
    const displayName = normalizeDisplayName(raw);
    if (displayName === null) return invalidName;
    return settle(await gateway.create(displayName));
  }

  return {
    status,
    create: post,
    regenerate: post,

    async rename(raw) {
      if (!connectivity.isOnline()) return offline;
      const displayName = normalizeDisplayName(raw);
      if (displayName === null) return invalidName;
      return settle(await gateway.rename(displayName));
    },

    async revoke() {
      if (!connectivity.isOnline()) return offline;
      const result = await gateway.revoke();
      if (!result.ok) return result.reason === "network" ? offline : { ok: false, reason: "error" };
      return { ok: true, view: await status() };
    },

    canShare: () => sharer.canShare(),

    async send(input) {
      if (sharer.canShare()) {
        const outcome = await sharer.share(input);
        if (outcome !== "failed") return outcome;
      }
      return (await sharer.copy(input.url)) ? "copied" : "failed";
    },

    copy: (url) => sharer.copy(url),

    async preview() {
      // Deleted rows too: a book removed from the wishlist offline is a pending change as well.
      const [all, outbox] = await Promise.all([
        items.query({ includeDeleted: true }),
        items.outbox(),
      ]);
      const waiting = new Set(outbox);
      return {
        entries: sortWishlistEntries(all.filter(isOnWishlist).map(toWishlistEntry)),
        pending: all.some((item) => waiting.has(item.id) && isWishlistItemType(item.type)),
      };
    },
  };
}
