# Contract: Music practice sync API

**Applies to**: Offline-first push/pull for all 012 entities (FR-001–FR-021, foundation sync). Pattern mirrors [008 fitness sync](../../008-fitness-training/contracts/fitness-sync-api.md) and [010 cookbook sync](../../010-recipe-source-book/contracts/cookbook-sync-api.md).

> **Amended by [022 — Suivi de composition](../../022-suivi-composition/spec.md), release 1 (2026-12-13).** No new data; the details are in [022 composition-sync-api § Release 1](../../022-suivi-composition/contracts/composition-sync-api.md#release-1--tolerant-readers-paging-the-paris-day-a-strict-body).
> - **Tolerant readers**: the client's pull readers drop top-level keys they do not know, and their stamps, so a device never pushes a stamp for a value it does not hold. Session notes, setlist lines and plan items are loose: known keys are checked, keys from a later version are kept on rewrite. A practice log keeps its per-exercise stamps (`exercise:<id>`). The push schemas stay strict at the top level.
> - **Paging**: each pulled row carries its `server_updated_at`; each table is paged on its own and the answer adds `hasMore` (`pullCursor`, as fitness): when a table fills its page, `cursor` stops at that table's last row. The client pulls again while `hasMore`, at most 20 pages a run, storing the cursor after each page; a missing `hasMore` reads `false`. Each row written by a push takes its own server time, stored as answered. Before this, every pull started over and no device received a table's rows beyond its first page.
> - **The server's day**: « not in the future » checks (composition `startedAt`, `finishedAt`, `lastWorkedAt`, DJ set `performedAt`) compare with the Europe/Paris day of the server clock **plus one day**, not the container's local (UTC) day. Clients keep the strict check against their own day.
> - **Strict body**: the push body rejects an unknown top-level key with **400**; the client keeps its outbox and retries on its next run.

> **Amended by [022 — Suivi de composition](../../022-suivi-composition/contracts/composition-sync-api.md), release 2 (2026-12-13).** Composition rows push and pull seven new fields (`stage`, `released_on`, `checklist`, `next_objective`, `focus_pinned_at`, `stall_reminded_on`, `stall_snoozed_until`) with their stamps, and a new table `compositionSessions` (`music_composition_session`, per-field LWW, paged like the others) joins the push body and the pull answer. Validation answers 422 for the batch (for example a `released` stage without a date, or a running session with a duration); a session is not checked against its composition (readers hide sessions whose composition is missing or deleted).

## Entities synced

| Entity | Table / store | Push | Pull |
|--------|---------------|------|------|
| Music composition | `music_composition` | yes | yes |
| DJ set | `dj_set` | yes | yes |
| Practice instrument | `practice_instrument` | yes | yes |
| Practice exercise | `practice_exercise` | yes | yes |
| Practice plan | `practice_plan` | yes | yes |
| Practice log | `practice_log` | yes | yes |
| Learning piece | `learning_piece` | yes | yes |

**Not synced**: 004 music library rows (read-only reference by id).

## Routes

| Method | Path | Body / query |
|--------|------|----------------|
| POST | `/api/sync/music-practice/push` | `{ compositions[], djSets[], instruments[], exercises[], plans[], logs[], learningPieces[] }` |
| GET | `/api/sync/music-practice/pull` | `?since=<iso>&limit=<n>` |

Implementation MAY split push/pull per entity if payload limits require; semantics unchanged.

## Merge semantics

- Per-field LWW using `fields_updated_at` on each scalar field.
- `sessionNotes`, `setlist`, `assignments`, `exerciseIds` are **single jsonb fields** — latest whole-value write wins (same as fitness `loggedExercises`).
- Soft delete: `deleted_at` set; pull includes tombstones per existing sync policy.

## Server validation (push)

- Reject rows for other `user_id`.
- When `dj_set.status === performed`, require `performedAt`.
- When `music_composition.status === finished`, require `finishedAt` (default server may coerce today if missing — prefer client default).
- `practice_plan.isActive`: if push sets `true`, demote other active plans for user (transaction) OR reject second active — **implementation picks demote** (008 pattern).
- Optional uuid refs (`instrumentId`, `exerciseId`, `linkedTrackId`) MUST belong to same user when present; orphaned refs allowed if target soft-deleted.

## Authorization

- Session required; `user_id` from session only; isolation tests required.

## Client queue

- Outbound queue tags `music_practice_*` registered in `sync-run.ts`.
- Local CRUD never blocked on network; expired session does not block local writes.

## Wire naming

Snake_case on API: `music_composition` rows use `genre_style`, `tempo_bpm`, `session_notes`, `linked_track_ids`, etc., aligned with Postgres columns.
