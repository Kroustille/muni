# Data model: Projets de code (020)

**Spec**: [spec.md](spec.md) | **Research**: [research.md](research.md)

Synced entities follow the foundation (001) conventions:
- composite primary key **`(user_id, id)`** with a client-generated uuid `id`;
- **`fields_updated_at`**, a jsonb of HLC stamps for per-field LWW;
- **`deleted_at`** for soft delete (tombstones are pulled);
- **`server_updated_at`** for pull cursors.

Wire and columns are snake_case; domain types are camelCase.

- **Migration**: `db/migrations/0026_code_projects.ts` (fixed at merge on 2026-12-11: 018 took 0025 and 020 merged before 019, which moves to 0027). 0025 and 0026 are reserved for 018 and 019, and the number is **fixed at merge time** by merge order ([research R12](research.md#r12--rollout-safety-migration-indexeddb-older-tabs)).
- **IndexedDB**: the next free version. It is **11** on `main` today, or **12** if 017 (which takes 11) merges first. It is fixed at merge time as well.

---

## Projet de code (`code_project`), synced

| Field (domain / wire) | Type | Rules |
|---|---|---|
| `id` / `id` | uuid | random (`IdGenerator`) |
| `name` / `name` | text | trimmed, 1–100 characters |
| `url` / `url` | text \| null | trimmed; `http://` or `https://` only (`safeExternalUrl` accepts it); ≤ 2 048 characters; empty → null |
| `links` / `links` | `EntityLink[]` | `{ kind, id }`; kinds `item` (v1), plus `person` and `place` once 017 is on `main`; ≤ 20; no duplicate `(kind, id)` |
| `archivedAt` / `archived_at` | timestamptz \| null | set by « Archiver », cleared by « Désarchiver » |
| `createdAt` / `created_at` | timestamptz | creation instant (« Ajouté il y a 3 jours », sort fallback, `code_projects_added` rule) |
| `deletedAt` / `deleted_at` | timestamptz \| null | soft delete |
| `fieldsUpdatedAt` / `fields_updated_at` | jsonb | per-field HLC: `name`, `url`, `links`, `archived_at`, `deleted_at` |

**Merged fields** (`mergeLwwWire`): `name`, `url`, `links`, `archived_at`, `deleted_at`. `links` is merged as a whole value, as in 015 research R3.

**Domain validation** (`validateCodeProject`): the name bounds, the URL rule and the links rules. Item targets must not be shopping items. The client enforces that (the server cannot see item types across tables; same rule as 017).

## Avancée (`code_progress`), synced

| Field (domain / wire) | Type | Rules |
|---|---|---|
| `id` / `id` | uuid | **derived** (§ Progress id); never random |
| `projectId` / `project_id` | uuid | the project; **immutable** |
| `progressOn` / `progress_on` | date (`YYYY-MM-DD`) | the device's local calendar day of the tap, or the picked day; not after today on the client; ≤ server UTC date + 1 on the server; **immutable** |
| `note` / `note` | text \| null | trimmed, ≤ 280 characters; empty → null |
| `createdAt` / `created_at` | timestamptz | first creation instant on this device (informational) |
| `deletedAt` / `deleted_at` | timestamptz \| null | set by « Annuler » or « Retirer cette avancée »; cleared when the day is recorded again |
| `fieldsUpdatedAt` / `fields_updated_at` | jsonb | per-field HLC: `note`, `deleted_at` (and `project_id`, `progress_on` stamped once at creation) |

**Merged fields**: `note`, `deleted_at`. `project_id` and `progress_on` are part of the identity. Two rows with the same id always carry the same values for them, and the server rejects a push that differs (FR-020).

### Progress id

```ts
// src/domain/code-progress.ts
/** Fixed namespace for 020 progress ids. Never change it. */
export const CODE_PROJECTS_NAMESPACE = "8b1f3c2a-5d4e-4f60-9a7b-0c0de0200020";

export function codeProgressId(projectId: string, progressOn: string): Promise<string> {
  return deterministicUuid(CODE_PROJECTS_NAMESPACE, `code_progress:${projectId}:${progressOn}`);
}
```

It reuses `deterministicUuid` (RFC 4122 v5, WebCrypto) from `src/domain/deterministic-uuid.ts`. That function is available in browsers and in Node ≥ 20, so the server recomputes the same id. Fixed test vectors (for `tests/unit/code-projects/progress-id.test.ts`):

| Name | Id |
|---|---|
| `code_progress:00000000-0000-4000-8000-000000000001:2026-12-10` | `4afdf899-d925-5c2d-93e5-531248c632af` |
| `code_progress:00000000-0000-4000-8000-000000000001:2026-12-09` | `7954dbd8-bfa5-5e58-8a23-188dccb437bb` |

### Recording rules (use case `recordProgress(projectId, day)`)

| Local row for `(projectId, day)` | Result | Undo (« Annuler ») |
|---|---|---|
| absent | create the row: `note = null`, `deletedAt = null`; stamp every field | soft delete it |
| present, `deletedAt ≠ null` | restore: `deletedAt = null` (new stamp); the note is kept | soft delete it again |
| present, live | **no write**; the result is `already_recorded` and the UI opens the note sheet | nothing to undo |

`day` must be ≤ the device's today (`localCalendarDate(now)`). The project must exist locally and be live: archived is fine, deleted is not.

### Postgres (`0026_code_projects.ts`)

```text
code_project (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  name text NOT NULL,
  url text,
  links jsonb NOT NULL DEFAULT '[]',
  archived_at timestamptz,
  created_at timestamptz NOT NULL,
  deleted_at timestamptz,
  fields_updated_at jsonb NOT NULL,
  server_updated_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, id),
  CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  CHECK (url IS NULL OR (char_length(url) <= 2048 AND url ~* '^https?://')),
  CHECK (jsonb_typeof(links) = 'array' AND jsonb_array_length(links) <= 20)
)
INDEX code_project_user_server_updated_at_idx (user_id, server_updated_at)

code_progress (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  project_id uuid NOT NULL,
  progress_on date NOT NULL,
  note text,
  created_at timestamptz NOT NULL,
  deleted_at timestamptz,
  fields_updated_at jsonb NOT NULL,
  server_updated_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, id),
  FOREIGN KEY (user_id, project_id) REFERENCES code_project (user_id, id),
  UNIQUE (user_id, project_id, progress_on),
  CHECK (note IS NULL OR char_length(note) <= 280)
)
INDEX code_progress_user_server_updated_at_idx (user_id, server_updated_at)
```

- The foreign key is scoped by `user_id`, as for `goal_checkin → goal` (0021). So a progress can only reference a project of the same user, and no cascade is needed because nothing is hard-deleted.
- The `UNIQUE` constraint is a safety net behind the derived id (research R3). The push service rejects a mismatched id with a row error before it would ever trip.
- `down` drops `code_progress`, then `code_project`. No existing table changes.

Regenerate `src/adapters/postgres/db-types.ts` with `yarn db:codegen`.

### IndexedDB (next version)

| Store | Key | Indexes | Outbox |
|---|---|---|---|
| `codeProjects` | `id` | none | `codeProjectOutbox` |
| `codeProgress` | `id` | `projectId`, `progressOn` | `codeProgressOutbox` |

- Both pairs are added to `OUTBOX_OF` in `src/adapters/indexeddb/remote-row.ts`, so `resolveRemoteRow` covers them.
- `isOutboxStore` counts the new outboxes for the sign-out check with no change.
- The browser wiper deletes the whole database, so the new stores are covered.
- A new meta key, `codeProjectsPullCursor`, is added to `MetaValues` in `src/application/ports/item-repository.ts`.

---

## Links (015 / 016 / 017)

### Where each link lives (canonical owner)

| Picker opened on ↓ / target picked → | Projet | Item | Souvenir | Personne / Lieu (017) |
|---|---|---|---|---|
| **Souvenir** | `souvenir.links` += `code_project` | (015) | n/a | (017) |
| **Réalisation manuelle** | `achievement.links` += `code_project` | (015) | n/a | (017) |
| **Projet** | n/a (no project ↔ project) | `code_project.links` += `item` | `souvenir.links` += `code_project` | `code_project.links` += `person` / `place` |
| **Item** | `code_project.links` += `item` | (017: none) | (015) | (017) |
| **Personne / Lieu** (017) | `code_project.links` += `person` / `place` | (017) | (017) | n/a |

Changes to shared code:
- `src/domain/memories-growth-shared.ts`: `souvenirLinkKinds` gains `"code_project"`. It serves both souvenirs and réalisations, client and server. `MAX_LINKS` is unchanged (10, or 20 once 017 lands).
- `src/application/links/link-view.ts`: `LinkedKind` and `LINKED_KINDS` gain `"code_project"` after `"plant"`. New `codeProjectLinkEdges(projects)` edge source (from `code_project.links`), `codeProjectSummary` resolver (title: the name; date: the last progress day; excerpt: null; itemType: null).
- `src/application/links/link-search.ts`: projects are indexed by name.
- New `src/application/code-projects/project-link-actions.ts` writes `code_project.links`. The existing `souvenir-link-actions.ts` handles souvenir-owned links.
  *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: that file is gone. Both pages write these links one by one through the direct edits (`components/links/direct-links.ts`).*

When 017 lands, its `EntityLink` type and `STORED_LINK_KINDS` are reused for `code_project.links` (allowed kinds `item | person | place`). Its LinkIndex (or 016's link view, whichever is on `main`) takes the project edge source like any other. People and places never store outgoing links, as in 017.

---

## Derived values (computed locally, never stored)

| Value | Definition |
|---|---|
| Days of progress (024) | the union of the project's live progress days and the days of its live realized ideas (`effectiveRealizedOn`), each day once: `src/application/code-projects/project-days.ts`. Every value below that reads « progress » reads these days |
| `lastProgressOn(project)` | the newest `progressOn` among the project's live progress rows; null when none |
| `sortKey(project)` | `lastProgressOn ?? localDay(createdAt)`, newest first; then `name` with `Intl.Collator("fr")` |
| `recordedToday(project)` | a live progress exists with `progressOn = today` |
| `daysTotal`, `daysThisMonth` | counts of live progress rows of the project (one per day by construction) |
| Aujourd'hui « Projets » | live, non-archived projects with `sortKey ≥ today − 30 days`, max 3 |
| Pratiques hub line | any live project recorded today → « Avancé aujourd'hui »; else the newest `lastProgressOn` over live projects → « Dernière avancée : {relatif} »; else « Pas encore d'avancée » if projects exist; else « Note tes projets de code » |
| Live progress | `deletedAt = null` **and** its project exists locally with `deletedAt = null` |

*Amended 2026-12-17 by [024](../024-idees-projets/plan.md#as-built-foundation-t2406t2417-2026-12-17): an idea never writes a progress row. A day held only by realized ideas stops counting by itself once none remains on it, and a recorded day is never removed by an idea (024 SC-004). The récap rows carry `realizedIdeas`; an idea-only day takes `codeProgressId(project, day)` as its source id, so `code_progress_days` counts it once.*

Reads go through the `projectId` index, so the cost is per project, not a full scan. The list loads all live progress once and groups it in memory: 5 000 rows < 300 ms (SC-006).

---

## Récap, « Ta semaine », fil de vie, réalisations

- **Récap domain**: `RECAP_DOMAIN_IDS` gains `"code"` at the end. `RecapAchievement` gains `sourceCodeProgressId` and `sourceCodeProjectId`, and `recapAchievementKey` includes them.
- **Contributor** `src/application/recap/contributors/code-projects-contributor.ts`. It produces one line per live progress in range:
  `{ domainId: "code", occurredOn: progressOn, sortInstant: progressOn + "T12:00:00.000Z", title: project.name, subtitle: note ?? undefined, subtitleKey: note ? undefined : "recap.code.line", sourceCodeProgressId, sourceCodeProjectId, deepLinkHref: "/projects/" + projectId }`.
- **Port** `CodeProjectsRecapRepository.listProgressInRange(start, end)` returns rows with `parentDeleted` (same shape as the plants recap port). `RecapDeps` gains `codeProjects`.
- **Récap summary**: `codeRecapSummary(lines, period)` returns the distinct-day count and the period phrase key (`current week | current month | current year | none`), or the distinct-project count for day granularity.
- **« Ta semaine »**: `WEEK_ACTIVITY_KINDS` gains `"codeProject"` (last in sentence order). `weekActivityKind` maps `code` to it, and `buildWeekSentence` counts **distinct `sourceCodeProjectId`** for that kind, both in its part and in `total`.
- **Fil de vie**: no code change beyond the domain id. `parseTimelineFilter` reads a stored filter whose `domains` equals the full list of a previous version (`RECAP_DOMAIN_IDS` minus `"code"`) as « Tout ».
- **Réalisations** (`src/application/memories-growth/achievement-rules.ts`):

| Rule id | Version | Thresholds | Counts | Title key |
|---|---|---|---|---|
| `code_projects_added` | 1 | `[1]` | live projects by local `createdAt` day (as `souvenirs_added`) | `progression.achievement.rule.code_projects_added` (« Premier projet de code noté » / « {count} projets de code notés ») |
| `code_progress_days` | 1 | `[10, 50, 100, 250, 500]` | distinct days among `code` domain events (`firstPerSource` keyed by `occurredOn`) | `progression.achievement.rule.code_progress_days` (« {count} jour de code » / « {count} jours de code ») |

  `ACHIEVEMENT_EVENT_DOMAINS` gains `"code"`, and `AchievementRuleInputs` gains `codeProjects: { id; createdAt; deletedAt }[]`. Both rules carry **no link** (`noLink`), so earning them adds no new link kind to réalisation rows ([research R10](research.md#r10--réalisations-two-rules-no-spam)).

## Search

Global search returns a hit union. If 017's `SearchHit` union is on `main`, 020 adds `{ kind: "code_project"; project }`. Otherwise 020 introduces the union with `item` and `code_project` and 017 extends it. Projects are indexed by `normalizeText(name)`, excluding deleted ones.

## State transitions

- **Projet**: created → edited ⇄ archived ⇄ unarchived; any state → soft-deleted ⇄ restored (undo window, or later through sync LWW).
- **Avancée**: (absent) → recorded → removed ⇄ recorded again (same id, note kept); the note can be edited while recorded or removed.
