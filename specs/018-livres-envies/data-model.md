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

`recommendedBy` (`recommended_by`, free text, `itemTextSchema`) is unchanged. 018 only changes where books show it (research R3). With 017 it becomes `recommendedByPersonId` (017 data model); 018 never reads it on the server.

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
  token_hash   text        NOT NULL,                       -- SHA-256 hex of the token, never the token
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
| `userId` | uuid | owner; every owner endpoint scopes by the session user |
| `id` | uuid | new on create **and** on regenerate (server `IdGenerator`) |
| `tokenHash` | text | `TokenGenerator.hash(token)` (SHA-256 hex); the raw token is never stored |
| `displayName` | text | trimmed, 1–60 characters; escaped on render; never prefilled from the email |
| `createdAt` | timestamptz | server `now()` at create or regenerate |
| `expiresAt` | timestamptz | `addCalendarMonthsUtc(createdAt, 3)`; valid iff server now < `expiresAt` |

### Domain (`src/domain/wishlist.ts`)

```ts
export const WISHLIST_ITEM_TYPES = ["book"] as const;
export type WishlistItemType = (typeof WISHLIST_ITEM_TYPES)[number];

export const SHARE_LINK_LIFETIME_MONTHS = 3;
export const SHARE_DISPLAY_NAME_MAX = 60;
export const SHARE_PAGE_MAX_ENTRIES = 500;

/** 43 base64url characters (32 random bytes); checked before any lookup. */
export function isShareTokenFormat(raw: string): boolean;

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

// wishlist-reader.ts
export interface WishlistReader {
  /** Non-deleted items of `types` carrying the mention, newest first, at most `limit`; only WishlistSource columns. */
  listForShare(userId: string, types: readonly WishlistItemType[], limit: number):
    Promise<{ sources: WishlistSource[]; total: number }>;
}
```

### Server use cases (`src/application/server/wishlist-share-service.ts`)

| Operation | Behaviour |
|---|---|
| `status(userId)` | `{ share: null }` or `{ share: { displayName, createdAt, expiresAt, active } }` — never the hash or token |
| `create(userId, displayName)` / `regenerate(userId, displayName?)` | `token = tokens.generate()`; `replaceForUser({ id: ids.newId(), tokenHash: tokens.hash(token), createdAt: now, expiresAt: shareExpiresAt(now) })`; returns `{ share, url: appUrl + "/envies/" + token }` once |
| `rename(userId, displayName)` | keeps `expiresAt`; `null` when no row (404) |
| `revoke(userId)` | `deleteForUser`; idempotent |
| `resolvePublic(rawToken)` | `isShareTokenFormat` else `null`; `findByTokenHash(hash)`; `null` unless `isShareActive`; then `listForShare` → `{ displayName, entries: sortWishlistEntries(sources.map(toWishlistEntry)), hidden: total − shown, shareId, userId }` (`userId`/`shareId` stay server-side: used only for the cover budget key, never rendered) |
| `resolvePublicCover(rawToken, key)` | as above, then the key must equal the cover key of one listed entry, else `null`; then `resolveCover(key, "share:" + shareId)` |

---

## Local-only (IndexedDB, not synced)

| Store | Key | Value | Wiped |
|---|---|---|---|
| `meta` (existing) | `wishlistShareUrl` | `{ url: string, shareCreatedAt: string }` — the URL held by the device that created (or last regenerated) the link | at sign-out / account switch (`LocalDataWiper`) |

The device shows the held URL only while it matches the server status (`shareCreatedAt` equal to the status `createdAt`); otherwise it drops it (the link was regenerated elsewhere).

---

## Sync

- **Items channel** (`/api/sync/push`, `/api/sync/pull`): items gain the optional `not_owned` key ([contract](contracts/wishlist-sync-api.md)). Push validation is `itemWireSchema` (type rule included). No other channel changes.
- **Share link**: not synced; owner devices read and change it through `/api/wishlist-share` ([contract](contracts/wishlist-share-api.md)).

## State transitions

- **Mention**: absent (default) → set (quick add extra, edit switch, row action) → cleared (« Je l'ai », edit switch, row action) → set again…; « Annuler » after « Je l'ai » sets it back with a new stamp.
- **Share link**: none → active (create) → active with a new token and a new expiry (regenerate) / renamed (rename, same expiry) → expired (server time reaches `expiresAt`; row kept) → active (« Générer un nouveau lien ») or none (« Arrêter le partage », from active or expired).
- **Public page for a token**: 200 while the row exists with this hash and server now < `expiresAt`; uniform 404 otherwise.
