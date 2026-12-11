# Contract: Music-practice sync — compositions and sessions (022)

**Amends**: [012 music-practice sync API](../../012-music-practice/contracts/music-practice-sync-api.md) | **Spec**: [../spec.md](../spec.md) | **Data model**: [../data-model.md](../data-model.md) | **Research**: [R17](../research.md#r17--rollout-tolerant-readers-first-then-writers), [R18](../research.md#r18--per-table-paging-of-the-music-practice-pull)

The routes stay `POST /api/sync/music-practice/push` and `GET /api/sync/music-practice/pull?since&limit`. Authentication, the same-origin check on push, per-user scoping, `server_updated_at`, soft delete and per-field LWW through `mergeLwwWire` are unchanged (012). 022 changes the wire in **two releases**.

---

## Release order

| Step | Release | Ships | Gate before the next step |
|---|---|---|---|
| 1 | **1 — Tolerant** | Tolerant client readers for the seven entities; per-table paging (`hasMore`) and the client loop; the server's Paris day + 1; a strict push body | Release 1 **live in production** (deployed after green CI on `main`) |
| 2 | **2 — Writers** | Migration 0029; the composition fields; `compositionSessions`; every writer and screen | — |

After release 2 the service rolls forward only ([FR-098](../spec.md#functional-requirements)).

| Client \ Server | Pre-022 server | Release-1 server | Release-2 server |
|---|---|---|---|
| **Pre-022 tab** | today | works (the server never sends new keys) | pushes work (new keys optional); **pulls fail** on composition rows carrying the new keys until the tab reloads (C1) |
| **Release-1 tab** | works (no `hasMore`: one page, as today) | works | works: unknown keys and their stamps dropped, `compositionSessions` ignored |
| **Release-2 tab** | not deployed together (migration first) | not supported (rollback forbidden); a push with `compositionSessions` gets **400** and the outbox is kept | works |

---

## Release 1 — tolerant readers, paging, the Paris day, a strict body

### 1a. Client pull readers

Each wire reader used on the **pull path** strips unknown top-level keys and keeps only the stamps of fields it knows, with `knownFieldStamps` (moved from `src/domain/fitness/wire-tolerance.ts` to `src/domain/wire-tolerance.ts`; fitness imports it from there).

| Entity | Reader (pull path) | Known fields | Nested objects |
|---|---|---|---|
| Composition | `wireToMusicComposition` | `MERGED_COMPOSITION_FIELDS` + `deletedAt` | `session_notes[]` entries loose |
| DJ set | `wireToDjSet` | its merged fields + `deletedAt` | any nested entry loose |
| Instrument | `wireToPracticeInstrument` | idem | — |
| Exercise | `wireToPracticeExercise` | idem | — |
| Practice plan | `wireToPracticePlan` | idem | plan items loose |
| Practice log | `wireToPracticeLog` | idem | log entries loose |
| Learning piece | `wireToLearningPiece` | idem | — |

- The domain schemas used on **writes** (`musicCompositionSchema` and the others) stay strict: a device never stores a key it does not know.
- The reader parses with `z.object` (strip), then validates the domain row as today. A row that still fails (a known field with a bad value) is skipped and logged, as today.
- The client ignores unknown top-level keys of the pull **payload** (`compositionSessions` for a release-1 tab). It already does, since the payload is not parsed as a whole; a test pins it.

### 1b. Per-table paging

```text
GET /api/sync/music-practice/pull?since=<iso|absent>&limit=<1..500>

200 {
  "compositions": [...], "djSets": [...], "instruments": [...], "exercises": [...],
  "plans": [...], "logs": [...], "learningPieces": [...],
  "cursor": "<iso>",       // pullCursor(pages, limit, since).cursor
  "hasMore": true | false  // pullCursor(...).hasMore
}
```

- The server computes `{ cursor, hasMore }` with `pullCursor` from `src/application/server/pull-cursor.ts` (fitness and memories-growth already use it): when a table fills its page, the cursor stops at that table's last row, so no table skips rows.
- The client engine (`music-practice-sync-engine.ts`) pulls again while `hasMore` is true, up to `MAX_PULL_PAGES = 20` per run, storing the cursor after each page (as `fitness-sync-engine.ts`). A missing `hasMore` (a pre-022 server) reads `false`.
- `SYNC_PULL_LIMIT` stays 100.

### 1c. The server's day

`validatePushMusicPractice(body, { today })` receives `today = addDays(parisDayKey(now), 1)` from the service (Europe/Paris, one day of tolerance). Every « not in the future » rule of the channel (composition `startedAt`, `finishedAt`, `lastWorkedAt`, DJ set dates, and in release 2 `releasedOn` and session `date`) compares with it. `localCalendarDate()` is no longer used on the server.

### 1d. Strict push body

The route's body schema becomes `z.strictObject` over the known table keys. An unknown top-level key answers **400**. The HTTP store already treats a 400 like a network error: the engine retries, then keeps its outbox for the next run, so nothing is dequeued. Release 2 adds `compositionSessions` to the schema.

---

## Release 2 — wire changes

### Composition

New keys, snake_case on the wire:

| Key | Type | Push | Pull |
|---|---|---|---|
| `stage` | one of the seven stages, or `null` | optional | always |
| `released_on` | `YYYY-MM-DD` or `null` | optional | always |
| `checklist` | `{ done: string[], own: { id, stage, label }[] }` (loose) | optional | always |
| `next_objective` | string ≤ 200 or `null` | optional | always |
| `focus_pinned_at` | ISO instant or `null` | optional | always |
| `stall_reminded_on` | `YYYY-MM-DD` or `null` | optional | always |
| `stall_snoozed_until` | `YYYY-MM-DD` or `null` | optional | always |

- `MERGED_COMPOSITION_FIELDS` gains `stage`, `releasedOn`, `checklist`, `nextObjective`, `focusPinnedAt`, `stallRemindedOn`, `stallSnoozedUntil`. `checklist` is merged whole.
- **Absent key on push**: the incoming row has neither the value nor its stamp; `mergeLwwWire` keeps the stored value and stamp (the stamped side wins). This is how a release-1 or pre-022 tab's push leaves the new fields alone.
- **Pairs under one stamp**: `stage` + `released_on` (every stage write), and, on « Sorti », also `status` + `finished_at`. Because both sides of a pair carry the same stamp, the merge resolves them from the same device.
- `status` still accepts `idea` (release 2 never writes it; pre-022 tabs may).
- `session_notes` is unchanged; release 2 never appends to it, and rewrites it only when converting an old note.

Validation on push (after the merge, per row; 422 for the batch with `{ errors: [{ table, id, message }] }`):

| Rule | Message |
|---|---|
| `stage = released` and `released_on` null, or the reverse | `releasedOn must be set iff stage is released` |
| `released_on` more than 365 days after the server's day (1c) | `release date too far` |
| `stage` outside the list | schema error |
| `next_objective` empty or over 200 | schema error |
| `checklist` not an object; an own item with an unknown stage, a label outside 1–80, a duplicate id; more than 5 own items for one stage | `checklist …` |

### Composition sessions (new table)

Push body key and pull payload key: **`compositionSessions`**. Push answers with the merged rows under the same key, like the other tables.

```json
{
  "id": "6f1c…",
  "composition_id": "a2b9…",
  "date": "2026-12-10",
  "started_at": "2026-12-10T20:05:00.000Z",
  "ended_at": "2026-12-10T21:30:00.000Z",
  "duration_minutes": 85,
  "objective": "finir le break",
  "objective_reached": true,
  "stage": "arrangement",
  "approach": null,
  "note": "le break respire mieux sans la nappe",
  "deleted_at": null,
  "fields_updated_at": {
    "composition_id": "…", "date": "…", "started_at": "…", "ended_at": "…", "duration_minutes": "…",
    "objective": "…", "objective_reached": "…", "stage": "…", "approach": "…", "note": "…"
  },
  "server_updated_at": "2026-12-10T21:31:02.000Z"
}
```

- Server push schema: `z.strictObject` (unknown keys → 422 for the batch, as the other music-practice tables). Client pull reader: tolerant (1a).
- Merged fields: `compositionId`, `date`, `startedAt`, `endedAt`, `durationMinutes`, `objective`, `objectiveReached`, `stage`, `approach`, `note`, `deletedAt`. **`endedAt` and `durationMinutes` are always written under one stamp.**
- Validation after the merge (422):

| Rule | Message |
|---|---|
| `duration_minutes` outside 1–720 | schema error |
| `ended_at` without `started_at`, or before it | `endedAt requires a startedAt before it` |
| running (`started_at`, no `ended_at`) with a `duration_minutes` | `a running session has no duration` |
| `date` after the server's day (1c) | `date cannot be in the future` |
| `stage` or `approach` outside its list; `objective` empty or over 200; `note` over 2 000 | schema error |

- `composition_id` is not checked against `music_composition` (no foreign key; tables are pushed in parallel transactions). Readers hide sessions whose composition is missing or deleted.
- `PUSH_MAX` (500 rows) counts the eight arrays together. The client sends its whole outbox in one push, as today; one person's outbox stays far below the limit.
- Pull: `music_composition_session` joins the per-table paging of 1b.

---

## Integration tests (Vitest, PostgreSQL, through the routes)

Run with `eval "$(scripts/dev/test-db.sh composition)"`. File names are given in [tasks.md](../tasks.md).

1. **Release 1, tolerant read**: a composition row with extra top-level keys and extra stamps is stored by the client without them; a nested `session_notes` entry with an extra key is kept without it.
2. **Release 1, paging**: 250 changed practice logs and 3 compositions changed in between, `limit = 100`: three pulls with `hasMore` true, true, false; every row arrives once.
3. **Release 1, Paris day**: at 23:30 UTC on 10 Dec (00:30 Paris on 11 Dec), a composition with `last_worked_at = 2026-12-11` is accepted; `2026-12-13` is refused.
4. **Release 1, strict body**: a push with `{ "compositionSessions": [...] }` to a release-1 route answers 400.
5. **Round trip**: a composition with every new field and three sessions pushed by device A is pulled identically by device B.
6. **Release-1 push on a release-2 row**: device B (release-1 reader) pulls a release-2 composition, edits its title, pushes it without the new keys: the server keeps `stage`, `released_on`, `checklist`, `next_objective`, `focus_pinned_at`, `stall_reminded_on` and `stall_snoozed_until` with their stamps.
7. **Pre-022 row**: a row with `status = idea` and no stage is accepted and pulled with `stage: null`.
8. **Two-device timer**: A pushes a running session; B pulls it, ends it, pushes; A pulls: the ended session, same `ended_at` and `duration_minutes`.
9. **Concurrent stops**: A and B end the same session offline with different stops; after both push and pull, both hold the stop with the later stamp, and its own duration.
10. **Concurrent sessions**: A and B each log a session offline: both rows exist after sync.
11. **Concurrent fields**: A writes the note, B the objective answer of the same session: both kept.
12. **Release pair**: A sets « Sorti » with a date while B (offline) moves the stage back to « Mixage » with a later stamp: the result is `mixing` with `released_on = null`, and the status from A (`finished`).
13. **Validation**: each rule of both tables answers 422 and stores nothing of the batch; the database checks refuse the same rows when inserted directly.
14. **Paging over eight tables**: 250 sessions and 3 compositions changed in between: no row skipped.
15. **Isolation**: user B can neither pull nor overwrite user A's sessions or composition fields (same id pushed by B creates B's own row).
16. **Old notes conversion with an older tab**: A converts an old note (new session with the deterministic id, `session_notes` rewritten); a release-1 tab B appends a note to the old array with an older stamp; after sync, the composition holds B's array or A's (LWW), and the reader shows each note once.
17. **Midnight session**: a session started 22:40 UTC on 10 Dec (23:40 Paris) and ended 23:50 UTC, dated `2026-12-10`, is accepted at 00:20 UTC with a 70-minute duration.
18. **Migration**: `up`, `down`, `up`; then the release-1 repository code inserts and updates a composition: new columns keep their values (or defaults), every check passes.
