# Data Model: Books feature 002

## Phase A — Book item extensions (`type = book`)

| Field | Type | Rules |
|-------|------|-------|
| `isbn` | text null | ISBN-13 normalized when known; unique per user among non-deleted rows (enforced in use case) |
| `synopsis` | text null | From catalog; editable |
| `genres` | jsonb null | Array of strings; empty array treated as null |
| `publicationYear` | smallint null | 1000–2100 when set |
| `publisher` | text null | |
| `pageCount` | integer null | ≥ 1 when set (N1) |

Existing book fields unchanged: `title` required; `author` optional (B8); `status`, `rating`, `recommendedBy`, `notes`.

**Status enum (Phase B extension)**: `to_read` | `reading` | `read` | **`paused`** (UI **En pause**). DB check constraint updated accordingly.

## Phase B — Library fields on book item

| Field | Type | Rules |
|-------|------|-------|
| `workId` | text null | Open Library work key (`OL…W`) from catalog, or `local:{uuid}` for manual grouping; editions sharing value group in UI (FR-B07) |
| `tags` | jsonb null | string[]; normalized trim; max 50 × 40 chars |
| `seriesName` | text null | Free text series title |
| `seriesPosition` | numeric null | Order within series; nullable if unknown |
| `pagesRead` | integer null | ≥ 0; meaningful when `status` is `reading` or `paused` (FR-B03) |
| `loanedTo` | text null | Borrower display name; **at most one active loan** — if set, book treated as lent (FR-B04) |
| `loanedAt` | date null | Optional loan start; must be null when `loanedTo` is null |
| `finishedOn` | date null | Day the book was read (« Terminé quand ? », see Phase E). Calendar day ≥ 1900-01-01, never after today; only on books |
| `finishDateUnknown` | boolean | Default `false`. `true` = read on a day the user no longer knows (« Je ne sais plus »); then `finishedOn` is null. Shared with films (003) |

**Notes**: `notes` remains the private notes field (FR-B05). No loan history columns in v1.

### Server + client: `book_quotes`

| Field | Type | Rules |
|-------|------|-------|
| `user_id` | uuid | Owner (same as items) |
| `id` | uuid | Primary key with user_id |
| `book_item_id` | uuid | FK → `items.id` where `type = book` |
| `text` | text | Required, non-empty after trim |
| `page` | integer null | ≥ 1 when set |
| `created_at` | timestamptz | Set on create; immutable |
| `deleted_at` | timestamptz null | Soft delete |
| `fields_updated_at` | jsonb | Per-field LWW map |
| `server_updated_at` | timestamptz | Pull cursor |

Indexes: `(user_id, book_item_id)`, `(user_id, server_updated_at)`.

**Domain type `BookQuote`**: `{ id, bookItemId, text, page?, createdAt, deletedAt?, fieldsUpdatedAt }`.

## Phase C — Discovery fields on book item

| Field | Type | Rules |
|-------|------|-------|
| `mood` | text null | One of controlled keys (see research.md §16) |
| `pace` | text null | One of controlled keys (see research.md §16) |

Filters combine mood, pace, and tags (AND within dimension, OR across selected tags — document in UI contract).

## Phase D — Reading goals (`reading_goals`)

| Field | Type | Rules |
|-------|------|-------|
| `user_id` | uuid | Owner |
| `year` | smallint | Calendar year e.g. 2026 |
| `target_count` | integer | ≥ 1 |
| `fields_updated_at` | jsonb | LWW |
| `server_updated_at` | timestamptz | Sync cursor |

Unique `(user_id, year)`.

**Progress** (derived, not stored): count of books finished in `year` per activity/finish rules in research.md §13–14.

## Phase D — Activity (derived model, not a table v1)

**Activity day** (for heatmap + streaks, FR-D02):

A local-calendar-day `D` is active if ∃ book item where any of:

1. `fieldsUpdatedAt.status` maps to a timestamp on `D` and the change reflects a book status change (any of `to_read`, `reading`, `read`, `paused`), or
2. `fieldsUpdatedAt.pagesRead` maps to a timestamp on `D`, or
3. Current `status === 'read'` and `fieldsUpdatedAt.status` on `D` corresponds to entering `read`.

Implementation may inspect patch history only via stored `fieldsUpdatedAt` keys (no full audit log). A read book whose « Terminé quand ? » was answered (Phase E) is dated by that answer alone: `finishedOn` marks its day, « Je ne sais plus » marks none, and rules 1 and 3 do not apply to it. **Streak**: consecutive active days ending today; **heatmap**: count active days per day (0 or 1 for display).

Optional future: `activity_events` materialized table if derivation cost exceeds budget (not v1).

## Phase E — Finish date (« Terminé quand ? »)

Lets a book read long ago join the library without counting as this week's reading.

**Representation**: `finishedOn` (date null) + `finishDateUnknown` (boolean). Three states while `status === 'read'`:

| State | `finishedOn` | `finishDateUnknown` | Meaning |
|-------|--------------|---------------------|---------|
| Dated | `YYYY-MM-DD` | `false` | « Aujourd'hui » (today's day) or « Une autre date » |
| Unknown | null | `true` | « Je ne sais plus » |
| Unrecorded | null | `false` | Marked Lu before this field existed (legacy rows) |

**Dating rule** (`src/application/shared/finish-day.ts`, every place a finished book is dated: récap contributor, « Ta semaine », Fil de vie and goal progress through the récap events, reading goal and stats, heatmap and streak, recommendations, list row date and « Terminé » sort, detail status chip, celebrations):

1. Dated → that day.
2. Unknown → not a dated event: no week sentence, récap line, Fil de vie entry, goal progress, achievement or celebration. It still counts as read in the library, its tabs, filters and counts.
3. Unrecorded → the existing fallback, the day of `fieldsUpdatedAt.read` / `fieldsUpdatedAt.status`.

**Celebrations**: only a finish dated today celebrates (« Lu : … »). Choosing another day or « Je ne sais plus » retracts a pending one.

**Validation**: a real calendar day, ≥ 1900-01-01, not after today. Client: `createItem` / `updateItem` refuse a day after the later of the device day and the Paris day. Server push: refuses a day after UTC today + 1 (time zones ahead of UTC). DB check `items_finish_date`: `finished_on` only on books, ≥ 1900-01-01; `finish_date_unknown` only on books and films.

**Sync**: `finished_on` and `finish_date_unknown` are per-field LWW columns (`fields_updated_at`, `MERGED_FIELDS`), migration `0024_item_finish_date` (additive: nullable date + boolean default false). Rows from clients that do not send them keep their stored values; local rows stored before the fields existed read as unrecorded.

## Server: `catalog_cache` (Phase A)

| Field | Type | Rules |
|-------|------|-------|
| `provider` | text | e.g. `open_library` |
| `cache_key` | text | ISBN-13 or search key |
| `payload` | jsonb | Raw normalized catalog DTO |
| `fetched_at` | timestamptz | For TTL eviction |

Primary key `(provider, cache_key)`.

## Naming aliases (implementation)

| Task / API name | Stored field |
|-----------------|--------------|
| `catalogWorkId` on `BookCatalogHit` / catalog JSON | **`workId`** (Open Library work key, e.g. `OL45804W`) |
| Manual edition **`workKey`** / grouping id | **`workId`** with prefix `local:{uuid}` when not from catalog |
| Reading goal “settings” (migration `0010_user_reading_settings`) | Table **`reading_goals`** (`year`, `target_count`) |

## Domain types

- **BookCatalogHit** (Phase A + B): Phase A fields plus optional **`workId`** (`catalogWorkId` in task IDs) when edition lookup provides it.
- **BookQuote**: see table above.
- **ReadingGoal**: `{ year, targetCount, fieldsUpdatedAt }`.

## State transitions

- Scan confirm → create or upsert per FR-008 (active update, soft-delete restore); populate `workId` when catalog hit includes it.
- **Paused**: from any status → `paused`; may set `pagesRead`; resume → `reading` or `read`.
- **Lu** (quick add, detail status tabs, edit form, list swipe or action sheet): `finishedOn` = today, `finishDateUnknown` = false (« Aujourd'hui », one tap). « Terminé quand ? » then offers « Une autre date » (native date input, max today) or « Je ne sais plus » (`finishedOn` null, `finishDateUnknown` true). The list swipe and action sheet stay one tap; the day is changed on the detail.
- **Leaving Lu** (En cours, À lire, En pause): `finishedOn` null, `finishDateUnknown` false; the list undo restores both.
- **Loan**: set `loanedTo` (+ optional `loanedAt`); clear both on return.
- **Quote**: create/update/delete via quote sync; deleting parent book soft-deletes or orphans quotes per use case (recommend: cascade soft-delete quotes when book deleted).

## Sync

- **Items**: existing per-field LWW (`fields_updated_at`). All new book columns participate.
- **Quotes**: same merge algorithm on `BookQuote` wire shape; separate push/pull endpoint.
- **Goals**: same LWW; small table synced with dedicated pull/push or piggyback on user meta sync (implementer choice — prefer dedicated `reading_goals` sync in same family as quotes).
