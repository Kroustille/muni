# Contract: items sync — ownership mention

**Applies to**: FR-001, FR-004, FR-007, FR-035, FR-036. Changes the **existing** items channel only ([001 sync](../../001-typed-lists-companion/), `src/app/api/sync/{push,pull}/route.ts`). No new channel: the share link is not synced ([wishlist-share-api.md](wishlist-share-api.md)).

## Wire change

Item rows gain one **optional** key:

| Key | Type | Allowed on | Absent means |
|---|---|---|---|
| `not_owned` | boolean | `type` in `WISHLIST_ITEM_TYPES` (`book` in v1); must be `false` (or absent) on every other type | `false` (« chez moi ») |

Example (book on the wishlist, recommended by Camille):

```json
{
  "id": "6b0e…",
  "type": "book",
  "title": "Veiller sur elle",
  "author": "Jean-Baptiste Andrea",
  "status": "to_read",
  "recommended_by": "Camille",
  "not_owned": true,
  "isbn": "9782378803759",
  "fields_updated_at": {
    "title": "1765380000000-0-dev1",
    "recommended_by": "1765380004000-0-dev1",
    "not_owned": "1765380002000-0-dev1"
  },
  "server_updated_at": "2026-12-10T15:20:04.000Z"
}
```

## Push validation (server)

- `itemWireSchema` (shared with the client): `not_owned` is a boolean when present; `checkCrossType` rejects `true` on a type outside `WISHLIST_ITEM_TYPES` → row error `notOwned must be false outside wishlist types` (422 for the batch, as today).
- No rule links `not_owned` to `status`, `loaned_to` or any other field.
- `user_id` in a row is still rejected; rows are scoped to the session user.

## Merge semantics

- `not_owned` is in `MERGED_FIELDS` automatically (derived from `itemWireSchema` keys): per-field LWW on its own HLC stamp; equal stamps fall back to the deterministic value comparison; a stamped side wins over an unstamped one.
- Setting or clearing the mention stamps `not_owned` only (FR-004); « Annuler » after « Je l'ai » writes `true` with a new stamp.
- Older clients: rows without the key never clear a stamped value; a row created by an older client stores `false`.

## Pull

Pulled rows always carry `not_owned` (the column is `NOT NULL DEFAULT false`). A tab running a bundle older than this change rejects rows with the unknown key until it reloads (same rollout as `finished_on`, migration 0024).

## Postgres

`items.not_owned boolean NOT NULL DEFAULT false`, check `items_wishlist_types` (`not_owned = false OR type::text IN ('book')`) — [data-model.md](../data-model.md#postgres-0025_item_wishlistts). `item-repository.ts` maps it in `toWire`, `toRow` (`wire.not_owned ?? false`) and `doUpdateSet`.

## Tests

- Unit `tests/unit/wishlist/item-not-owned.test.ts`: default false for new items and for stored items without the key; `true` accepted on books with every status; rejected on every other type; wire round trip; absent wire key → false; merge picks the later stamp; a stamped `true` survives a remote row without the key; no interaction with `loanedTo`.
- Integration `tests/integration/item-wishlist-sync.test.ts`: push `not_owned: true` from device A, pull on device B; « Je l'ai » from B wins over an older A stamp; a push without the key (older client) keeps the stored `true`; a movie with `not_owned: true` is rejected with 422; the database check rejects a direct insert of a non-book with `not_owned = true`; migration `up`/`down` round trip under the schema lock (as `item-finish-date-sync.test.ts`).
