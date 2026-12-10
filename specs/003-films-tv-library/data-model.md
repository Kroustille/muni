# Data Model: Films & TV feature 003

## Phase A — Movie item extensions (`type = movie`) *(shipped)*

| Field | Type | Rules |
|-------|------|-------|
| `imdbId` | text null | `tt\d+` when set; dedupe key |
| `synopsis` | text null | |
| `releaseYear` | smallint null | |
| `catalogRating` | numeric null | 0–10 display; not personal `rating` |
| `mediaKind` | text null | `film` \| `series` |
| `director` | text null | Catalog + editable |
| `cast` | jsonb null | string[] read-only in UI after save |

Existing: `title`, `status`, `rating` (1–5 personal), `recommendedBy`, `notes`.

## Phase B — Library fields on movie item

| Field | Type | Rules |
|-------|------|-------|
| `tags` | jsonb null | string[]; max 50 × 40 chars |
| `franchiseId` | text null | Shared uuid for saga/franchise grouping |
| `franchiseName` | text null | Display label (denormalized for list) |
| `franchiseOrder` | smallint null | Suggested watch order within franchise |
| `watchedAt` | date null | Day watched (« Vu quand ? », Phase E): today on **vu** by default, or another day ≥ 1900-01-01 and never after today; null with `finishDateUnknown` (FR-B05) |
| `finishDateUnknown` | boolean | Default `false`. `true` = watched on a day the user no longer knows (« Je ne sais plus »); then `watchedAt` is null. Same column as books (002 Phase E) |
| `episodeProgress` | jsonb null | Only when `mediaKind === 'series'`. Map key `S{n}E{m}` → `{ watchedAt?: date }` (FR-B08) |
| `nextEpisodeKey` | text null | Derived cache `S{n}E{m}` for UX (recomputed on write) |

**Status enum (films)**: `to_watch` | `watched` | `paused` — MUST NOT use `in_progress`.

**Status enum (séries)**: `to_watch` | `in_progress` (UI **En cours**) | `paused` | `watched`.

**Notes**: `notes` = private notes (FR-B06). No lending columns (denied).

### Server + client: `movie_quotes`

| Field | Type | Rules |
|-------|------|-------|
| `user_id` | uuid | Owner |
| `id` | uuid | PK with user_id |
| `movie_item_id` | uuid | FK → `items.id` where `type = movie` |
| `text` | text | Required |
| `context` | text null | Optional (character/scene) |
| `created_at` | timestamptz | Immutable |
| `deleted_at` | timestamptz null | Soft delete |
| `fields_updated_at` | jsonb | Per-field LWW |
| `server_updated_at` | timestamptz | Pull cursor |

Domain type `MovieQuote`: `{ id, movieItemId, text, context?, createdAt, deletedAt?, fieldsUpdatedAt }`.

## Phase C — Discovery fields on movie item

| Field | Type | Rules |
|-------|------|-------|
| `mood` | text null | Controlled vocab (see research.md) |
| `pace` | text null | Controlled vocab |
| `streamingProviders` | jsonb null | Cached snapshot `{ name, url? }[]` from server; optional |

## Phase D — Watch goals (`watch_goals`)

| Field | Type | Rules |
|-------|------|-------|
| `user_id` | uuid | Owner |
| `year` | smallint | Calendar year |
| `target_count` | integer | ≥ 1 finished films/séries in year |
| `fields_updated_at` | jsonb | LWW |
| `server_updated_at` | timestamptz | Sync cursor |

Unique `(user_id, year)`. Progress derived: films/séries marked `watched` in year per their finish day (Phase E: `watchedAt`, never on an unknown day, else the legacy status transition).

## Phase D — Watch activity (derived, not a table v1)

**Activity day** (FR-D02): calendar day `D` is active if any movie item has:

1. Status change timestamp on `D` among allowed transitions (`in_progress`, `paused`, `watched`, `to_watch`), or
2. `episodeProgress` key gains `watchedAt` on `D`, or
3. Film/série marked `watched` on `D`.

A watched film/série whose « Vu quand ? » was answered (Phase E) is dated by that answer alone: `watchedAt` marks its day, « Je ne sais plus » marks none, and rules 1 and 3 do not apply to it. Rule 2 (episodes) is unchanged.

No session timer. Streak private + optional in UI.

## Phase E — Finish date (« Vu quand ? »)

Same model as books (002 data-model Phase E), reusing `watchedAt` as the finish day:

| State | `watchedAt` | `finishDateUnknown` | Meaning |
|-------|-------------|---------------------|---------|
| Dated | `YYYY-MM-DD` | `false` | « Aujourd'hui » or « Une autre date » |
| Unknown | null | `true` | « Je ne sais plus » |
| Unrecorded | null | `false` | Marked Vu before `watchedAt` was always set (legacy rows) |

The dating rule (`src/application/shared/finish-day.ts`) applies everywhere a watched film/série is dated: récap contributor, « Ta semaine », Fil de vie and goal progress, watch goal and stats (which now use `watchedAt` instead of the status stamp), heatmap and streak, recommendations, list row date and sort, detail status chip (« Vu le 12 mars 2019 », « Vu, date inconnue »), celebrations (only a film watched today celebrates).

**Episodes**: `episodeProgress` is unchanged; each episode keeps the day it was ticked. A série marked « Je ne sais plus » still lists the episodes ticked this week in the récap.

**Sync**: `watched_at` joins `MERGED_FIELDS` (it is a per-field LWW column that did not propagate to a device that already had the row); `finish_date_unknown` comes with migration `0024_item_finish_date`.

## DTOs (Phase A)

- **MovieSearchHit**: `{ wikidataId, title, releaseYear?, imdbId?, mediaKind, catalogRating?, director? }`
- **MovieCatalogDetail**: extends hit with `synopsis?`, `cast?`, optional `episodes?[]` for série seed

## State transitions

- Upsert by `imdbId` (Phase A). Episode progress only on série rows.
- **Vu** (quick add, add after search, detail status tabs, edit form, list swipe or action sheet): `watchedAt` = today, `finishDateUnknown` = false. « Vu quand ? » then offers « Une autre date » or « Je ne sais plus » (`watchedAt` null, `finishDateUnknown` true). Saving the edit form never redates a legacy film.
- **Leaving Vu**: `watchedAt` null, `finishDateUnknown` false; the list undo restores both.
