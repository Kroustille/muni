# Data model: Personnes & Lieux (017)

**Spec**: [spec.md](spec.md) | **Research**: [research.md](research.md)

Synced entities follow the foundation (001) conventions: composite PK **`(user_id, id)`**, client-generated uuid `id`, **`fields_updated_at`** jsonb of HLC stamps for per-field LWW, **`deleted_at`** soft delete (tombstones pulled), **`server_updated_at`** for pull cursors. Wire and columns are snake_case, domain types camelCase.

Migration: **`db/migrations/0030_people_places.ts`** (provisional: `main` is at 0028, 022 takes 0029; numbers follow merge order — research R16). IndexedDB: version **13** (provisional: `main` is at 11, 022 takes 12).

---

## Personne (`person`) — synced

| Field | Type | Rules |
|---|---|---|
| `id` | uuid | random for user-created; **deterministic** for migration-created (§ Migration) |
| `name` | text | trimmed, 1–100 chars |
| `note` | text \| null | ≤ 2 000 chars; the user's own words (Newsreader italic) |
| `mergedIntoId` | uuid \| null | set by merge; ≠ `id`; same-user person (not FK-enforced, resolved client-side) |
| `createdAt` | timestamptz | |
| `deletedAt` | timestamptz \| null | soft delete; set together with `mergedIntoId` on merge |
| `fieldsUpdatedAt` | jsonb | per-field HLC (`name`, `note`, `merged_into_id`, `deleted_at`) |

## Lieu (`place`) — synced

Same shape as `person`, with `name` 1–120 chars.

### Postgres (`0030_people_places.ts`)

```text
person (user_id uuid FK users ON DELETE CASCADE, id uuid, name text NOT NULL, note text,
        merged_into_id uuid, created_at timestamptz NOT NULL, deleted_at timestamptz,
        fields_updated_at jsonb NOT NULL, server_updated_at timestamptz NOT NULL,
        PK (user_id, id),
        CHECK char_length(btrim(name)) BETWEEN 1 AND 100,
        CHECK note IS NULL OR char_length(note) <= 2000,
        CHECK merged_into_id IS NULL OR merged_into_id <> id)
INDEX person_user_server_updated_at_idx (user_id, server_updated_at)

place  (same columns; CHECK name length BETWEEN 1 AND 120)
INDEX place_user_server_updated_at_idx (user_id, server_updated_at)

ALTER TABLE items
  ADD COLUMN recommended_by_person_id uuid,   -- book, movie, music_artist, music_track
  ADD COLUMN loaned_to_person_id uuid,        -- book
  ADD COLUMN links jsonb,                     -- EntityLink[] (person | place), all types but shopping and idea
  ADD CHECK (links IS NULL OR jsonb_typeof(links) = 'array')
```

`items.recommended_by` and `items.loaned_to` stay (deprecated): older clients may still write them; the reconcile pass converts them (§ Migration). `souvenir.place` stays (deprecated) for the same reason. Dropping these columns is a later migration, out of scope.

Regenerate `src/adapters/postgres/db-types.ts` with `yarn db:codegen`.

---

## Links

### Reference shape (extends 015 `SouvenirLink`)

```ts
// src/domain/entity-link.ts
export const STORED_LINK_KINDS = ["item", "fitness_workout", "plant", "code_project", "person", "place"] as const;
export type EntityLink = { kind: (typeof STORED_LINK_KINDS)[number]; id: string }; // uuid

// Kinds that can appear as a backlink source or a picker target (UI only)
export type EntityKind = EntityLink["kind"] | "souvenir" | "achievement";
export type EntityRef = { kind: EntityKind; id: string };
```

*(Refreshed 2026-12-13)*: `souvenirLinkKinds` already holds `code_project` (020); the UI-side `EntityRef` and `LinkedKind` already live in `src/application/links/link-view.ts` (with `person` and `place` reserved by 016), so `entity-link.ts` only holds the item-side link schema (`person | place`) and the owner rules.

`src/domain/memories-growth-shared.ts`: `souvenirLinkKinds` gains `"person"` and `"place"`; `MAX_LINKS` becomes **20** (souvenir and achievement). Server validation in the memories-growth sync service follows.

### Where links are stored

| Owner | Field | Allowed target kinds | Merge |
|---|---|---|---|
| Souvenir (015) | `links` jsonb | item (not shopping), fitness_workout, plant, **person**, **place** | whole value LWW (015 R3) |
| Réalisation (015) | `links` jsonb | same (auto: as 015; manual: user-picked) | whole value LWW |
| Item (books, films/séries, artistes, morceaux, recettes; never shopping or ideas) | **`links`** jsonb | **person**, **place** | whole value LWW |
| Item (books, films/séries, artistes, morceaux) | **`recommendedByPersonId`** | person | scalar LWW |
| Item (books) | **`loanedToPersonId`** (+ existing `loanedAt`) | person | scalar LWW |

Item rules: `links` ≤ 20, no duplicates, never on shopping items or ideas (021 FR-064); `loanedAt` requires `loanedToPersonId` (or the legacy `loanedTo` until reconciled) — `validateLoanPair` updated. Item domain additions: `FIELDS_BY_TYPE`, `TYPE_SPECIFIC_FIELDS`, wire (`recommended_by_person_id`, `loaned_to_person_id`, `links`, all optional on the wire), `MERGED_FIELDS` in `src/domain/merge.ts`.

### Canonical owner (which side stores a link created from the picker)

| Picker opened on ↓ / target picked → | Item | Souvenir | Personne | Lieu | Séance / Plante |
|---|---|---|---|---|---|
| **Souvenir** | souvenir.links | — | souvenir.links | souvenir.links | souvenir.links |
| **Item** | — *(v1: no item ↔ item)* | souvenir.links (adds the item) | item.links, or a role field (FR-007) | item.links | — |
| **Personne** | item.links (adds the person), or a role field | souvenir.links (adds the person) | — | — | — |
| **Lieu** | item.links (adds the place) | souvenir.links (adds the place) | — | — | — |
| **Séance / Plante** (015) | — | souvenir.links | — | — | — |
| **Réalisation manuelle** | achievement.links | — | achievement.links | achievement.links | achievement.links |

### Backlinks (derived, never stored)

*(Refreshed 2026-12-13: 016's link view is the index.)*

```ts
// src/application/links/link-view.ts (016), extended
type LinkRole = "linked" | "recommended_by" | "loaned_to";
type LinkEdge = { from: EntityRef; to: EntityRef; role?: LinkRole; since?: string | null /* loanedAt */ };
// LinkedEntry gains the same optional role and since; entries are unique per (neighbour, role).
```

Edge sources: souvenirs (015), projects (020), **items** (017: `links` → `linked`, `recommendedByPersonId` → `recommended_by`, `loanedToPersonId` → `loaned_to` with `loanedAt`; live items only) and **achievements** (017: only their person/place links, so item pages do not change). Endpoints are resolved through `resolveMerged(ref)` (follows `mergedIntoId`, ≤ 5 hops) before matching. Person and place pages group the entries by role with `src/application/people-places/person-groups.ts`.

Role labels: on a person page — `souvenir` « Souvenirs ensemble », `recommended_by` « T'a conseillé », `loaned_to` « Prêtés » (« depuis le 8 nov. »), `linked` « Liés », `achievement` « Réalisations »; on an item page — « Camille · T'a conseillé », « Léa · Prêté depuis le 8 nov. », and a plain « Camille » (no label) for a simple link; on a place page — « Souvenirs ici », « Liés », « Réalisations ».

Display of a missing or deleted target: known tombstone → « {name} · supprimé »; unknown id → « Élément supprimé »; both removable.

---

## Migration of legacy free text (client-side reconcile)

Use case `src/application/people-places/reconcile-legacy-text.ts`, run on app start after the first successful pull, after each items or memories-growth pull, and never blocking the UI.

1. **Collect** non-empty legacy values: `item.recommendedBy` (books, films/séries, artistes, morceaux), `item.loanedTo` (books), `souvenir.place`.
2. **Key**: `entityNameKey(text)` = trim → collapse whitespace → NFD → strip combining marks → lowercase (`src/domain/entity-name-key.ts`). Empty key → only clear the text.
3. **Id**: `deterministicUuid(PEOPLE_PLACES_NAMESPACE, "person:" + key)` (or `"place:" + key`), with a new fixed namespace constant in `src/domain/deterministic-uuid.ts` (never changed).
4. **Create if absent locally**: name = most frequent original trimmed spelling among local values sharing the key (ties: `localeCompare(…, "fr")` first), cut to 100 (120 for places) characters, full text in `note` when cut. All fields stamped with the **genesis HLC `0-0-migration`**, so any real user edit (rename, note) wins over a re-creation by another device; two devices creating the same row with different spellings converge through the existing LWW value tie-break.
5. **Resolve**: if the row exists with `mergedIntoId`, follow it to the survivor; if it is a plain tombstone, link to it anyway (shown « supprimé »).
6. **Patch the source** with a normal HLC stamp: `recommendedByPersonId = id` and `recommendedBy = null`; `loanedToPersonId = id` and `loanedTo = null` (`loanedAt` untouched); souvenir: add `{ kind: "place", id }` to `links` if absent and `place = null`. If a role field is already set and the legacy text is also present (older client wrote it later), the text wins when its stamp is newer than the role field's, else the text is just cleared.
7. **Result**: no legacy text remains, so the next run is a no-op (**idempotent**); the same inputs give the same ids and values on every device (**deterministic**).

No SQL data migration runs on the server: `0030` only adds tables and columns.

## Merge and repair

`mergePeople(sourceId, targetId)` / `mergePlaces(…)` (`src/application/people-places/merge.ts`):
1. Rewrite every local reference from source to target: `item.recommendedByPersonId`, `item.loanedToPersonId`, `item.links`, `souvenir.links`, `achievement.links` (dedupe after rewrite).
2. Target note: kept; if empty, takes the source note.
3. Source: `mergedIntoId = targetId`, `deletedAt = now`.

`repairReferences()` runs after each pull: any reference to an entity with `mergedIntoId` is rewritten to its survivor. **Cycle** (A → B and B → A from two offline devices): the survivor is the smallest id in the cycle; the repair pass clears its `mergedIntoId` and `deletedAt` (new stamps) and rewrites references to it — deterministic on every device.

## Local-only (IndexedDB, not synced)

None. IDB version 13 adds the synced stores `persons`, `places` and their outboxes `personOutbox`, `placeOutbox`; item objects carry the new fields in the existing `items` store.

## Sync

New channel **`/api/sync/people-places/{push,pull}`** carrying `persons[]` and `places[]` ([contract](contracts/people-places-sync-api.md)). Item fields ride the existing items channel (`/api/sync/push`, `/api/sync/pull`); souvenir and achievement links ride the memories-growth channel. Link targets are **not** cross-validated by the server (015 R9): they may arrive before or after the referenced row.

## Search

*(Refreshed 2026-12-13)*: as 020 did for projects, `src/application/people-places/people-search.ts` returns people and places matching `normalizeText(name)` (not the note), excluding tombstones; the search page shows them in « Personnes » and « Lieux » groups after the items, souvenirs and projects.

## State transitions

- **Personne / Lieu**: created (user or migration) → edited → soft-deleted ⇄ restored (undo window); created → merged (soft-deleted + `mergedIntoId`; terminal, except cycle repair restoring the survivor).
- **Item role field**: null ⇄ person id (user), legacy text → person id (reconcile).
