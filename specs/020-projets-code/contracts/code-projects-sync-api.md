# Contract: Code projects sync API

**Applies to**: FR-007, FR-010, FR-019–FR-022, FR-029, FR-030. The pattern mirrors the 013 plants-garden and 015 memories-growth channels.

## Entities synced

| Entity | Table / IDB store | Outbox | Push | Pull |
|---|---|---|---|---|
| Projet de code | `code_project` / `codeProjects` | `codeProjectOutbox` | yes | yes |
| Avancée | `code_progress` / `codeProgress` | `codeProgressOutbox` | yes | yes |

Also changed, on an **existing** channel:

| Channel | Change |
|---|---|
| Memories-growth `/api/sync/memories-growth/{push,pull}` | `souvenir.links` and `achievement.links` accept the kind `code_project` (shared `souvenirLinkKinds`). Nothing else changes. |

The items channel (`/api/sync/{push,pull}`) is **not** changed: items never store a link to a project; the project stores it.

## Routes

| Method | Path | Body / query | Auth |
|---|---|---|---|
| POST | `/api/sync/code-projects/push` | `{ projects?: unknown[], progress?: unknown[] }` (a missing key means `[]`); 500 rows at most in total, else 422 `batch exceeds 500 rows` | session, plus `isSameOriginRequest` (POST) |
| GET | `/api/sync/code-projects/pull` | `?since=<cursor>&limit=<1..500>` (default 100) | session only, **no Origin check on GET** (2026-11-10 incident) |

Push response: `{ projects[], progress[] }`, the merged rows as stored.
Pull response: `{ projects[], progress[], cursor, hasMore }`. Each table is ordered by `server_updated_at`, tombstones included, and paged with the shared `pullCursor` (`src/application/server/pull-cursor.ts`).

## Wire rows

```json
{
  "id": "3f1c2b8e-9a41-4c55-8d0e-1a2b3c4d5e6f",
  "name": "Carnet de recettes",
  "url": "https://forge.example/someone/carnet",
  "links": [{ "kind": "item", "id": "a7d1…" }],
  "archived_at": null,
  "created_at": "2026-12-10T19:02:11.000+01:00",
  "deleted_at": null,
  "fields_updated_at": {
    "name": "1796925731000-0-dev1",
    "url": "1796925731000-0-dev1",
    "links": "1796925731000-0-dev1",
    "archived_at": "1796925731000-0-dev1",
    "deleted_at": "1796925731000-0-dev1"
  },
  "server_updated_at": "2026-12-10T18:02:12.104Z"
}
```

```json
{
  "id": "4afdf899-d925-5c2d-93e5-531248c632af",
  "project_id": "00000000-0000-4000-8000-000000000001",
  "progress_on": "2026-12-10",
  "note": null,
  "created_at": "2026-12-10T21:40:03.000+01:00",
  "deleted_at": null,
  "fields_updated_at": {
    "project_id": "1796935203000-0-dev1",
    "progress_on": "1796935203000-0-dev1",
    "note": "1796935203000-0-dev1",
    "deleted_at": "1796935203000-0-dev1"
  },
  "server_updated_at": "2026-12-10T20:40:04.311Z"
}
```

Wire schemas are `z.strictObject`. A `user_id` key is rejected per row (« user_id must not be present »), as in the existing services.

## Merge semantics

- **Projects**: per-field LWW on `name`, `url`, `links`, `archived_at`, `deleted_at` with `fields_updated_at` (HLC). Equal stamps fall back to `mergeLwwWire`'s deterministic value comparison.
- **Progress**: per-field LWW on `note` and `deleted_at`. Two devices recording the same project and day produce the **same id** (derived), so the server merges them as one row. `project_id` and `progress_on` never differ for one id.
- **Server push** (`pushRows`, as in memories-growth): an incoming row identical to the stored one (ignoring `server_updated_at`) keeps the stored stamp. Otherwise the merged row gets `server_updated_at = now()`. Projects are written before progress in the same request.
- **Client** (`src/application/code-projects/sync-apply.ts`): `applyRemoteRows`, `applyPushedRows` and `collectQueuedRows` from `src/application/sync/remote-rows.ts`. A local row holding a field change the server lacks is merged and stays queued (`resolveRemoteRow`).

## Server validation (push)

Every rule rejects only the offending rows, reported as `{ index, id, message }` in a 422 `{ errors }` (`SyncValidationError`). Nothing in the batch is written when any row fails.

| Rule | Message |
|---|---|
| `user_id` comes from the session only; a `user_id` key in a row is rejected | `user_id must not be present` |
| Project `name` trimmed length 1–100 | zod issue |
| Project `url` null, or `^https?://` and ≤ 2 048 characters, parsable by `new URL` | `invalid url` |
| Project `links`: array ≤ 20, items `{ kind, id }` with kind in the allowed set (`item`; plus `person`, `place` once 017's kinds exist), uuid ids, no duplicate pair | zod issue / `duplicate link` |
| Progress `id` equals `codeProgressId(project_id, progress_on)` | `id does not match project and day` |
| Progress `progress_on` ≤ server UTC date + 1 day | `progress_on is in the future` |
| Progress `note` null or ≤ 280 characters | zod issue |
| Progress `project_id` exists in `code_project` for this user, in the database or earlier in the same batch | `project_id not found` |
| An existing progress row with this id has the same `project_id` and `progress_on` | `progress identity is immutable` |

**Not** cross-validated: whether a linked item, person or place exists (it may sync later on its own channel; 015 R9, 017).

## Client wiring

- `src/application/code-projects/sync-engine.ts` (or the shared engine shape of `music-practice-sync-engine.ts`): push with 2 attempts and a 1 s backoff, quarantines validation errors, then pulls with the meta key `codeProjectsPullCursor`.
- `src/adapters/http/code-projects-remote-store.ts`.
- `src/composition/client-code-projects.ts` wires the repositories, use cases (wrapped with `wrapUseCasesAfterLocalWrite` for every mutation), the sync apply and the engine. The engine is registered in `runSync`'s engine list in `src/composition/client.ts`; a failure does not stop the other engines.
- Server: `src/application/server/code-projects-sync-service.ts`, `src/adapters/postgres/code-projects-repositories.ts`, wired in `src/composition/server.ts` and `src/app/api/_lib/server-container.ts`; routes `src/app/api/sync/code-projects/push/route.ts` and `pull/route.ts`.

## Tests (integration, `tests/integration/code-projects-sync.test.ts`)

Through the route handlers against PostgreSQL (own test database via `scripts/dev/test-db.sh`):

1. Round trip of a project and a progress: push, pull from `since = null`, pull again from the cursor (empty).
2. **Isolation**: user B's pull never returns A's rows. B pushing a progress whose `project_id` is A's project gets `project_id not found`. B pushing a project with A's project id creates B's own row and leaves A's untouched.
3. **Same day from two devices**: two pushes with the same derived id (different `created_at` and HLC device ids) → one row. A later `deleted_at` stamp wins over an earlier creation. A note stamped later survives a removal stamped earlier.
4. Rejections: a random id for a progress, a day two days ahead of the server's UTC date, a 281-character note, a `javascript:` url, 21 links, a `user_id` key — each returns 422 and writes nothing.
5. Project and progress in the same batch (project first) are accepted. A progress alone whose project is only in a later batch is rejected.
6. Pull paging: with `limit = 2` and 3 progress rows plus 1 project, two pulls return everything with no skip (`hasMore` then false).
7. Memories-growth push accepts a souvenir link `{ kind: "code_project" }` and still rejects an unknown kind.
8. Migration: `up` then `down` then `up` on an empty schema. The previous release's sync routes answer unchanged with the new tables present (SC-012).
9. IndexedDB (`tests/integration/indexeddb-code-projects.test.ts`, fake-indexeddb): a note edited locally after a push survives the pull of an older server row (stays queued). The derived-id row created on two simulated devices converges after both apply each other's rows.
