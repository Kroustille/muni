# Contract: People & places sync API

**Applies to**: FR-003, FR-024, FR-025. Pattern mirrors [015 memories-growth sync](../../015-memories-growth/contracts/memories-growth-sync-api.md).

## Entities synced

| Entity | Table / IDB store | Push | Pull |
|---|---|---|---|
| Personne | `person` / `persons` | yes | yes |
| Lieu | `place` / `places` | yes | yes |

Also changed, on **existing** channels:

| Channel | Change |
|---|---|
| Items `/api/sync/{push,pull}` | item wire gains optional `recommended_by_person_id` (uuid \| null), `loaned_to_person_id` (uuid \| null), `links` (`{ kind: "person" \| "place", id }[]` \| null, ≤ 20, unique, not on shopping items or ideas); all three merged per field (`MERGED_FIELDS` reads the wire schema). The server **omits each of the three keys from a row while its value is null**, so a tab on the previous bundle keeps parsing items without people (research R11). Migration `0030_people_places.ts` (provisional number) adds the columns. |
| Memories-growth `/api/sync/memories-growth/{push,pull}` | `souvenir.links` and `achievement.links` accept kinds `person`, `place`; max 20 |

## Routes

| Method | Path | Body / query | Auth |
|---|---|---|---|
| POST | `/api/sync/people-places/push` | `{ persons[], places[] }` (omitted keys = `[]`) | session + `isSameOriginRequest` (POST) |
| GET | `/api/sync/people-places/pull` | `?since=<cursor>&limit=<1..500>` | session only — **no Origin check on GET** (2026-11-10 incident) |

Pull response: `{ persons[], places[], cursor, hasMore }`, ordered by `server_updated_at`, tombstones included.

## Wire rows

```json
{
  "id": "uuid",
  "name": "Camille",
  "note": null,
  "merged_into_id": null,
  "created_at": "2026-12-09T18:30:00.000+01:00",
  "deleted_at": null,
  "fields_updated_at": { "name": "1765301400000-0-dev1", "note": "…", "merged_into_id": "…", "deleted_at": "…" },
  "server_updated_at": "…"
}
```

Same shape for places.

## Merge semantics

- Per-field LWW on `name`, `note`, `merged_into_id`, `deleted_at` using `fields_updated_at` (HLC); equal stamps fall back to the deterministic value comparison already used by `mergeLwwWire`.
- Migration-created rows carry the genesis stamp `0-0-migration` on every field, so any real edit wins (research R7).
- Tombstones win over older field writes; a merged row is a tombstone with `merged_into_id`.

## Server validation (push)

- `user_id` always from the session; rows for other users rejected (400 for the batch).
- `name` trimmed: 1–100 (person), 1–120 (place); `note` ≤ 2 000; `merged_into_id` null or a uuid ≠ `id`.
- Items: `recommended_by_person_id` only on book/movie/music_artist/music_track, `loaned_to_person_id` only on book, `links` never on shopping; uuid shapes only.
- **Not** cross-validated: whether referenced people/places exist (they sync on this channel and may arrive later), whether `merged_into_id` exists.

## Client

- Engine `src/application/sync/people-places-sync-engine.ts`, remote store `src/adapters/http/people-places-remote-store.ts`, wiring `src/composition/client-people-places-sync.ts`, registered in the `runSync` engine list (`src/composition/client.ts`) — a failure does not stop other engines.
- After each pull of items, memories-growth or people-places: run `repairReferences()` then `reconcileLegacyText()` (both idempotent, local, non-blocking).

## Tests

- Integration `tests/integration/people-places-sync.test.ts`: round trip per entity; two-user isolation (read and write); tombstone wins; same deterministic id pushed from two "devices" → one row; genesis-stamped row loses to a real rename; items channel accepts and returns the three new fields; memories-growth channel accepts `person`/`place` links and rejects 21 links.
