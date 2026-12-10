# Data model: Livres — envies et lien de partage (018)

**Spec**: [spec.md](spec.md) | **Research**: [research.md](research.md)

Item fields follow the foundation (001) conventions: per-field LWW with HLC stamps in `fields_updated_at`, soft delete, wire and columns in snake_case, domain in camelCase. The share link is a **server-only** row (not synced to devices).

Migration: **`db/migrations/0025_item_wishlist.ts`** (number by merge order, research R25). IndexedDB: **no version change**.

---

## Item: ownership mention (synced)

| Domain field | Wire / column | Type | Rules |
|---|---|---|---|
| `notOwned` | `not_owned` | boolean | default `false` (« chez moi »); `true` only for types in `WISHLIST_ITEM_TYPES` (`["book"]` in v1); independent of `status`; optional on the wire |

Domain changes (`src/domain/item.ts`, `src/domain/item-book.ts`, new `src/domain/wishlist.ts`):

- `Item.notOwned: boolean`; `itemShape.notOwned = z.boolean().default(false)` (rows stored on a device before the field existed have no key).
- `WISHLIST_ITEM_TYPES = ["book"] as const` in `wishlist.ts`; `checkCrossType` adds « notOwned must be false outside wishlist types » (same pattern as `finishDateUnknown`).
- `BOOK_ITEM_FIELD_KEYS` gains `"notOwned"` (so `BOOK_LIBRARY_WIRE_COLUMNS` and library field lists carry it).
- `SNAKE`: `notOwned: "not_owned"`; `itemWireSchema`: `not_owned: z.boolean().optional()` (no default on the wire, like `finish_date_unknown`); `coalesceCatalogWireFields`: `notOwned: wire.not_owned ?? false`; `restWithoutCatalog` drops `not_owned`.
- `NewItemInput` accepts `notOwned`; `newItem` defaults it to `false`.
- **No cross-field rule**: `refineBookItem` keeps its loan rule unchanged; nothing ties `notOwned` to `status` or `loanedTo` (research R2).
- Merge: nothing to change in `src/domain/merge.ts` — `MERGED_FIELDS` derives from `itemWireSchema` keys, so `not_owned` is merged by its own stamp.

### « Conseillé par » (existing, no change in storage)

`recommendedBy` (`recommended_by`, free text, `itemTextSchema`) is unchanged. 018 only changes where books show it and its label, « Conseillé par » on every type (research R3). With 017 it becomes `recommendedByPersonId` (017 data model); 018 never reads it on the server.

### Postgres (`0025_item_wishlist.ts`)

```text
ALTER TABLE items
  ADD COLUMN not_owned boolean NOT NULL DEFAULT false;     -- constant default: no table rewrite
ALTER TABLE items
  ADD CONSTRAINT items_wishlist_types
  CHECK (not_owned = false OR type::text IN ('book'));    -- widened when films or music join

CREATE TABLE wishlist_shares (
  user_id      uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id           uuid        NOT NULL,
  token_hash   text        NOT NULL,                       -- SHA-256 hex of the HMAC-derived token, never the token
  display_name text        NOT NULL,
  created_at   timestamptz NOT NULL,                       -- creation or last regeneration (server clock)
  expires_at   timestamptz NOT NULL,                       -- created_at + 3 calendar months, UTC
  PRIMARY KEY (user_id, id),
  CONSTRAINT wishlist_shares_token_hash_key UNIQUE (token_hash),
  CONSTRAINT wishlist_shares_user_key UNIQUE (user_id),    -- a single link per account (owner decision 6)
  CONSTRAINT wishlist_shares_token_hash_format CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT wishlist_shares_display_name CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 60),
  CONSTRAINT wishlist_shares_expiry CHECK (expires_at > created_at)
)
```

`down` drops the table, the constraint and the column. Regenerate `src/adapters/postgres/db-types.ts` (`yarn db:codegen`). Map `not_owned` in `src/adapters/postgres/item-repository.ts` (`toWire`, `toRow` with `wire.not_owned ?? false`, `doUpdateSet`).

No index is added on `items` for the wishlist query: it filters one user's rows through the `(user_id, id)` primary key (a few thousand rows at most, constitution scale).

**Safe while the previous release serves** (research R20): old code inserts the default and never names the column in its upsert, so the value survives; its merge keeps the unknown `not_owned` stamp; it never reads `wishlist_shares`.

---

## Share link (`wishlist_shares`) — server only

| Field | Type | Rules |
|---|---|---|
| `userId` | uuid | owner; every owner endpoint scopes by the session user; an HMAC input |
| `id` | uuid | random (server `IdGenerator`, CSPRNG), new on create **and** on regenerate; an HMAC input, so a new id means a new token |
| `tokenHash` | text | `TokenGenerator.hash(token)` (SHA-256 hex) of the derived token, for lookup only; the token itself, a ciphertext of it and the secret are never stored |
| `displayName` | text | trimmed, 1–60 characters; escaped on render; never prefilled from the email |
| `createdAt` | timestamptz | server `now()` at create or regenerate |
| `expiresAt` | timestamptz | `addCalendarMonthsUtc(createdAt, 3)`; valid iff server now < `expiresAt` |

**Token** (never stored, research R8–R9): `token = base64url(HMAC-SHA256(key, shareTokenMessage(userId, id)))`, 43 characters, where `key` is the decoded `SHARE_LINK_SECRET`. The server recomputes it for the owner's session and, on public lookups, after the hash matched, to compare in constant time. A row whose `tokenHash` differs from the hash of the recomputed token was made under an earlier secret: it is **invalidated** (public 404, owner status `invalidated`).

### Server configuration (`src/composition/config.ts`, research R26)

| Variable | Parsed as | Rules |
|---|---|---|
| `SHARE_LINK_SECRET` | `ServerConfig.sharing`: `{ enabled: true, key: Uint8Array }` or `{ enabled: false, reason: "unset" \| "invalid" }` | optional; base64url or standard base64, padding optional, decodes to **≥ 32 bytes** (≥ 43 characters); unset or empty → `unset`; anything else that fails → `invalid` (sharing off, one start-up log line without the value; never a thrown config error); used only as the HMAC key |

### Domain (`src/domain/wishlist.ts`)

```ts
export const WISHLIST_ITEM_TYPES = ["book"] as const;
export type WishlistItemType = (typeof WISHLIST_ITEM_TYPES)[number];

export const SHARE_LINK_LIFETIME_MONTHS = 3;
export const SHARE_DISPLAY_NAME_MAX = 60;
export const SHARE_PAGE_MAX_ENTRIES = 500;

/** 43 base64url characters (a 32-byte HMAC-SHA256 output); checked before any lookup. */
export function isShareTokenFormat(raw: string): boolean;

/** Versioned HMAC input: "muni/wishlist-share/v1" ‖ 0x00 ‖ userId ‖ 0x00 ‖ shareId (UTF-8). */
export const SHARE_TOKEN_CONTEXT = "muni/wishlist-share/v1";
export function shareTokenMessage(userId: string, shareId: string): Uint8Array;

/** Same UTC time of day, day clamped to the target month's last day. */
export function addCalendarMonthsUtc(instant: Date, months: number): Date;
export function shareExpiresAt(createdAt: Date): Date;            // + SHARE_LINK_LIFETIME_MONTHS
export function isShareActive(expiresAt: Date, now: Date): boolean; // now < expiresAt

export function normalizeDisplayName(raw: string): string | null; // trimmed, 1–60, else null

/** The only item fields the public projection may read. */
export type WishlistSource = Pick<
  Item,
  "type" | "title" | "author" | "publisher" | "publicationYear" | "isbn" | "workId"
>;

export type WishlistEntry = {
  type: "book";                                  // union widened when films or music join
  title: string;
  author: string | null;
  edition: { publisher: string | null; year: number | null };
  isbn: string | null;
  cover: { isbn: string | null; work: string | null } | null; // public catalog keys, null = no request
};

export function isOnWishlist(item: Pick<Item, "type" | "notOwned" | "deletedAt">): boolean;
export function toWishlistEntry(source: WishlistSource): WishlistEntry;
/** French collation on title, then author. */
export function sortWishlistEntries(entries: readonly WishlistEntry[]): WishlistEntry[];
```

A unit test pins `Object.keys(toWishlistEntry(…))` (and nested keys) to the allow-list.

### Server ports (`src/application/ports/`)

```ts
// wishlist-share-repository.ts
export type WishlistShareRow = {
  userId: string; id: string; tokenHash: string; displayName: string;
  createdAt: Date; expiresAt: Date;
};
export interface WishlistShareRepository {
  findByUser(userId: string): Promise<WishlistShareRow | null>;
  findByTokenHash(tokenHash: string): Promise<WishlistShareRow | null>;
  /** Deletes the user's row (if any) and inserts `row`, in one transaction. */
  replaceForUser(row: WishlistShareRow): Promise<void>;
  rename(userId: string, displayName: string): Promise<WishlistShareRow | null>;
  deleteForUser(userId: string): Promise<void>;
}

// share-token-deriver.ts — adapter src/adapters/node/share-token-deriver.ts (createHmac, timingSafeEqual);
// built by composition/server.ts only when config.sharing.enabled, else absent (fail closed)
export interface ShareTokenDeriver {
  /** base64url HMAC-SHA256 of shareTokenMessage(userId, shareId) under the server secret. */
  derive(userId: string, shareId: string): string;
  /** Constant-time comparison of a well-formed presented token with derive(userId, shareId). */
  matches(presented: string, userId: string, shareId: string): boolean;
}

// wishlist-reader.ts
export interface WishlistReader {
  /** Non-deleted items of `types` carrying the mention, newest first, at most `limit`; only WishlistSource columns. */
  listForShare(userId: string, types: readonly WishlistItemType[], limit: number):
    Promise<{ sources: WishlistSource[]; total: number }>;
}
```

### Server use cases (`src/application/server/wishlist-share-service.ts`)

The service takes `deriver: ShareTokenDeriver | undefined`; `undefined` is the **disabled** mode (fail closed, research R26).

| Operation | Behaviour |
|---|---|
| `status(userId)` | Disabled: `{ available: false, share }` with a date-based `state` (`active` / `expired`) and **no** `url`. Enabled: `{ available: true, share: null }` when no row; else `token = deriver.derive(userId, row.id)`; `state` = `invalidated` when `tokens.hash(token) ≠ row.tokenHash`, else `expired` unless `isShareActive`, else `active` with `url: appUrl + "/envies/" + token`. Never the hash or the share id |
| `create(userId, displayName)` / `regenerate(userId, displayName?)` | Disabled → `sharing_unavailable` (503), nothing written. Enabled: `id = ids.newId()`; `token = deriver.derive(userId, id)`; `replaceForUser({ id, tokenHash: tokens.hash(token), createdAt: now, expiresAt: shareExpiresAt(now) })`; returns the `active` status with its `url` |
| `rename(userId, displayName)` | Disabled → `sharing_unavailable`. Keeps `expiresAt`; `null` when no row (404) |
| `revoke(userId)` | `deleteForUser`; idempotent; allowed in both modes |
| `resolvePublic(rawToken)` | Disabled → `null` with no repository call. `isShareTokenFormat` else `null`; `findByTokenHash(hash)`; `null` unless `deriver.matches(rawToken, row.userId, row.id)`; `null` unless `isShareActive`; then `listForShare` → `{ displayName, entries: sortWishlistEntries(sources.map(toWishlistEntry)), hidden: total − shown, shareId, userId }` (`userId`/`shareId` stay server-side: used only for the cover budget key, never rendered) |
| `resolvePublicCover(rawToken, key)` | as above, then the key must equal the cover key of one listed entry, else `null`; then `resolveCover(key, "share:" + shareId)` |

Nothing in the service logs a token, a URL or a status answer.

---

## Local-only (devices)

**Nothing.** No IndexedDB store or key, no `localStorage` entry, no outbox record and no synced field holds the share URL or the token (owner answer 7, research R9). The share sheet and the Réglages card read the status from `/api/wishlist-share` when they open (online) and keep the URL in component state while it is on screen; closing the sheet drops it. The first design's `meta.wishlistShareUrl` key is not created.

---

## Sync

- **Items channel** (`/api/sync/push`, `/api/sync/pull`): items gain the optional `not_owned` key ([contract](contracts/wishlist-sync-api.md)). Push validation is `itemWireSchema` (type rule included). No other channel changes.
- **Share link**: not synced; owner devices read and change it through `/api/wishlist-share` ([contract](contracts/wishlist-share-api.md)).

## State transitions

- **Mention**: absent (default) → set (quick add extra, edit switch, row action) → cleared (« Je l'ai », edit switch, row action) → set again…; « Annuler » after « Je l'ai » sets it back with a new stamp.
- **Share link**: none → active (create) → active with a new token and a new expiry (regenerate) / renamed (rename, same expiry) → expired (server time reaches `expiresAt`; row kept) or invalidated (the server secret changed; row kept) → active (« Générer un nouveau lien ») or none (« Arrêter le partage », from any state).
- **Sharing on the server**: disabled (no valid `SHARE_LINK_SECRET`) ⇄ enabled (valid secret at start-up). Disabled hides every URL and answers the uniform 404 on `/envies/*`; re-enabling with the **same** secret brings back links that were not stopped or regenerated; with a new secret they are invalidated.
- **Public page for a token**: 200 while sharing is enabled, the row exists with this hash, the token recomputed under the current secret equals the presented one, and server now < `expiresAt`; uniform 404 otherwise.
