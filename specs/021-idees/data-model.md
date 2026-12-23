# Data model: Idées (021)

**Spec**: [spec.md](spec.md) | **Research**: [research.md](research.md) | **Sync contract**: [contracts/ideas-sync-api.md](contracts/ideas-sync-api.md)

An idea is an **item** (`type: "idea"`) and follows the foundation (001) conventions: per-field LWW with HLC stamps in `fields_updated_at`, soft delete through `deleted_at`, snake_case on the wire and in columns, camelCase in the domain ([research R1](research.md#r1--an-idea-is-a-new-item-type)).

Migration: **`db/migrations/0027_idea_items.ts`** (fixed at merge on 2026-12-11: 018 took 0025, 020 took 0026, 021 merged before 019; number fixed at merge time, [research R17](research.md#r17--migration-numbering)). IndexedDB: **no version change** (ideas live in the existing `items` store).

---

## Item type `idea`

### Fields used by an idea

| Domain field | Wire / column | Type | Rules |
|---|---|---|---|
| `type` | `type` | `"idea"` | new value of `ITEM_TYPES` and of the PostgreSQL enum `item_type` |
| `notes` | `notes` | text | **the idea's full text**. Required and non-blank for ideas. Line endings `\n`, leading and trailing whitespace removed on write, inner line breaks kept. ≤ 50 000 characters (`ITEM_TEXT_MAX_LENGTH`) |
| `title` | `title` | text | **derived**: `ideaTitleFromText(notes)` (below). Written with `notes` under one stamp. Never edited directly |
| `status` | `status` | `"open" \| "realized" \| "archived" \| null` | `null` reads as `open`. Default on creation: `open` |
| `createdAt` | `created_at` | ISO instant | the date noted |
| `deletedAt` | `deleted_at` | ISO instant \| null | soft delete |
| `resurfacedOn` | `resurfaced_on` | `YYYY-MM-DD` \| null | **new**. Last Aujourd'hui day the idea was shown (the claim). Ideas only |
| `snoozedUntil` | `snoozed_until` | `YYYY-MM-DD` \| null | **new**. The idea sleeps while `snoozedUntil > today`. Set by « Plus tard » to today + 30. Ideas only |
| `fieldsUpdatedAt` | `fields_updated_at` | map of HLC stamps | `title` and `notes` always carry the **same** stamp when written by the idea use cases |

Every other type-specific field (author, rating, quantity, ingredients, catalog fields, `finishedOn`, `notOwned` if 018 has landed, …) MUST be null or false for an idea; `checked` MUST be false.

### Derived values (never stored)

| Value | Rule |
|---|---|
| Display title | `ideaDisplayTitle(item)` = `ideaTitleFromText(item.notes)` when `notes` is non-blank, else `item.title` ([research R2](research.md#r2--the-text-lives-in-notes-the-title-is-derived-and-both-are-stamped-together)) |
| Date noted | local day of `createdAt` (Europe/Paris) |
| Realisation / archive date | local day of `fieldsUpdatedAt.status` while the status is `realized` / `archived` (same pattern as `listenedStamp`) |
| Age (days) | `daysBetween(dateNoted, today)` |

### Text rules (`src/domain/ideas/idea-text.ts`)

```ts
export const IDEA_TITLE_MAX_LENGTH = 120;      // code points, « … » included

/** CRLF/CR → LF; leading and trailing whitespace (blank lines included) removed. */
export function normalizeIdeaText(raw: string): string;

/** Non-blank after normalisation and ≤ ITEM_TEXT_MAX_LENGTH. */
export function ideaTextIssue(raw: string): "empty" | "too_long" | null;

/**
 * First line of the normalised text, whitespace runs collapsed to one space. A line longer than
 * 120 code points is cut at the last space within the first 119 code points (at 119 when there
 * is none), trailing spaces removed, and « … » appended.
 */
export function ideaTitleFromText(text: string): string;
```

Examples:

| Text (`\n` shown as ⏎) | Stored `notes` | Title |
|---|---|---|
| `"  ⏎⏎Repeindre le banc⏎acheter du bleu ⏎ "` | `"Repeindre le banc⏎acheter du bleu"` | `Repeindre le banc` |
| `"Un\r\nDeux"` | `"Un⏎Deux"` | `Un` |
| one 300-character line | unchanged | first ≤ 119 code points up to a space, then `…` |
| `"🌱 Semer des radis⏎"` | `"🌱 Semer des radis"` | `🌱 Semer des radis` |
| `"   ⏎  "` | refused (`empty`) | — |

### Domain schema changes (`src/domain/item.ts`)

- `ITEM_TYPES` gains `"idea"`; `STATUSES.idea = ["open", "realized", "archived"]` (exported as `IDEA_STATUSES`, type `IdeaStatus`); `ItemStatus` widens with `IdeaStatus`.
- `Item` gains `resurfacedOn: string | null` and `snoozedUntil: string | null`; `itemShape` declares both as nullable calendar dates (`z.iso.date()`, like `calendarDateSchema` in `memories-growth-shared.ts`) with default `null` (rows stored before the field existed have no key).
- `FIELDS_BY_TYPE.idea = ["notes", "status", "resurfacedOn", "snoozedUntil"]`; `TYPE_SPECIFIC_FIELDS` gains `"resurfacedOn"` and `"snoozedUntil"`, so `checkCrossType` rejects them on every other type.
- `checkCrossType` adds one single-field rule: for `type === "idea"`, `notes` must be non-null and contain a non-whitespace character.
- `SNAKE` gains `resurfacedOn: "resurfaced_on"` and `snoozedUntil: "snoozed_until"`. `itemWireSchema` gains `resurfaced_on` and `snoozed_until` as `z.iso.date().nullable().optional()` (no default on the wire, like `finished_on`). `coalesceCatalogWireFields` maps them with `?? null`; the rest-dropping helper drops them.
- `NewItemInput` accepts `resurfacedOn` and `snoozedUntil`; `newItem` defaults them to `null`.
- **No cross-field rule** ties `title` to `notes` (research R2).
- Merge: nothing to change in `src/domain/merge.ts`. `MERGED_FIELDS` derives from the `itemWireSchema` keys, so both new keys merge by their own stamp. `tests/unit/domain-merge-every-field.test.ts` covers them without edits once a fixture for ideas exists.

### Use cases (`src/application/ideas/`)

| Use case | Writes | Notes |
|---|---|---|
| `createIdea({ text })` | new item: `notes`, `title`, `status: "open"` | `title` and `notes` stamped with one HLC stamp; refuses `ideaTextIssue` ≠ null |
| `updateIdeaText(id, text)` | `notes`, `title` | both stamped with one stamp **even when the title is unchanged**; refuses empty or too long; no-op when the normalised text is unchanged |
| `editIdeaText(id, change)` (028) | `notes`, `title` | `updateIdeaText` with a text computed from the idea as it is at the write; returns the row it replaced, for « Annuler » |
| `setIdeaStatus(id, status)` | `status` | through `updateItem`, so the celebration wrapper sees it (single item) |
| `claimResurfacedIdea(id, today)` | `resurfacedOn` | `patchItem`; never celebrates; never touches other fields |
| `snoozeIdea(id, today)` / `unsnoozeIdea(id, previous)` | `snoozedUntil` | today + 30 / the previous value (undo) |
| delete / restore | `deletedAt` | existing `deleteItem` / `restoreItem` |

Every use case is a local write in IndexedDB first, then pushed by the existing sync engine.

---

## Resurfacing (derived, pure)

`pickResurfacedIdea(input)` in `src/domain/ideas/resurfacing.ts`, fully specified in [contracts/resurfacing-rule.md](contracts/resurfacing-rule.md). Inputs: today's day key, the time zone, and every idea row on the device (deleted ones included). Output: `{ kind: "show", ideaId, claim, ageDays }` or `{ kind: "none", reason }`. Nothing is stored apart from the two fields above. *Amended 2026-12-17 by [024](../024-idees-projets/spec.md) (FR-011): Aujourd'hui leaves a live project's ideas out of the input (`withoutProjectIdeas`, orphan rule: `isFreeIdea`).*

---

## Récap summary (derived)

```ts
type IdeasRecapSummary = {
  noted: number;                       // live ideas whose createdAt day is in the period
  realized: number;                    // live ideas with status realized whose status-stamp day is in the period
  realizedIdeas: { id: string; title: string; realizedOn: string }[]; // newest first
};
```

`RecapSnapshot` gains `ideas: IdeasRecapSummary | null` (null when both counts are 0). `empty` is false when `ideas` is non-null. Ideas are **not** a `RecapDomainId` ([research R12](research.md#r12--the-récap-a-summary-not-a-domain-event)). *Amended 2026-12-17 by [024](../024-idees-projets/spec.md) (FR-021): `noted`, `realized` and `realizedIdeas` count free ideas only (`isFreeIdea` against the live projects, `ideas-recap-query.ts`); realized project ideas are counted on the « Code » line by `realizedOn`.*

---

## Réalisation rule (015 table, no schema change)

| Field | Value |
|---|---|
| `ruleId` | `ideas_realized` |
| `version` | 1 |
| `metric` | `"ideas_realized"` (widens the rule metric union, like `"goals_completed"`) |
| `thresholds` | 1, 10, 25, 50, 100 |
| `titleKey` | `progression.achievement.rule.ideas_realized` (`_one` « Première idée réalisée », `_other` « {count} idées réalisées ») |
| input | `realizedIdeas`: live ideas with status `realized`, each with the local day of its status stamp, sorted oldest first |
| link | none |

Earned rows use the existing deterministic id and are never revoked. *Amended 2026-12-17 by [024](../024-idees-projets/spec.md) (FR-021): the input keeps free ideas only (`achievement-rules.ts`); the rule's version is unchanged, as earned rows are never revoked.*

---

## Celebration (session queue, no storage)

| Field | Value |
|---|---|
| `CelebrationKind` | `idea_realized` (new) |
| key | `idea_realized:{itemId}` |
| trigger | local single-item update whose status enters `realized` |
| retract | the status leaves `realized`, or the change is undone |
| copy | `celebration.ideaRealized` « Idée réalisée : {title}. » |

---

## Postgres migration `0027_idea_items`

```text
-- up
ALTER TYPE item_type ADD VALUE IF NOT EXISTS 'idea';     -- no idea row is written in this transaction

ALTER TABLE items
  ADD COLUMN resurfaced_on date,                         -- nullable, no default: no table rewrite
  ADD COLUMN snoozed_until date;

ALTER TABLE items DROP CONSTRAINT items_type_fields;
ALTER TABLE items ADD CONSTRAINT items_type_fields CHECK (
  -- every existing condition and branch copied unchanged from the latest version (0011 today)
  ...
  AND (
    CASE type::text
      -- WHEN 'shopping' … WHEN 'music_track' … unchanged
      WHEN 'idea' THEN
        notes IS NOT NULL
        AND notes ~ '[^[:space:]]'
        AND (status IS NULL OR status IN ('open', 'realized', 'archived'))
        AND checked = false
        AND author IS NULL AND recommended_by IS NULL AND rating IS NULL
        AND quantity IS NULL AND ingredients IS NULL AND steps IS NULL
        -- … and every other type-specific column of the latest check IS NULL
      ELSE false
    END
  )
);

ALTER TABLE items ADD CONSTRAINT items_idea_fields CHECK (
  (resurfaced_on IS NULL OR type::text = 'idea')
  AND (snoozed_until IS NULL OR type::text = 'idea')
  AND (resurfaced_on IS NULL OR resurfaced_on >= DATE '1900-01-01')
  AND (snoozed_until IS NULL OR snoozed_until >= DATE '1900-01-01')
);

-- down (refuses to run while rows of type 'idea' exist)
ALTER TABLE items DROP CONSTRAINT items_idea_fields;
ALTER TABLE items DROP CONSTRAINT items_type_fields;
ALTER TABLE items ADD CONSTRAINT items_type_fields CHECK ( /* the previous check, unchanged */ );
ALTER TABLE items DROP COLUMN snoozed_until, DROP COLUMN resurfaced_on;
-- the enum value 'idea' stays: PostgreSQL cannot drop an enum value
```

- `db/migrations/shared/item-type-status-sql.ts` gains `IDEA_STATUSES_SQL` (`'open', 'realized', 'archived'`).
- `db/migrations/index.ts` registers `0027_idea_items`.
- `src/adapters/postgres/db-types.ts` is regenerated (`yarn db:codegen`): `ItemType` gains `"idea"`, `Items` gains the two date columns.
- `src/adapters/postgres/item-repository.ts` maps both columns in `toWire`, `toRow` and `doUpdateSet` (dates as `YYYY-MM-DD`).
- `tests/unit/migration-item-type-fields-check.test.ts` reads `0027_idea_items.ts` as the latest items check.

**Safe while the previous release serves** (the migration runs before the new app): the previous code never writes `idea` and never names the two new columns, so its upsert keeps them as they are. Every row it writes still satisfies `items_type_fields` (its other branches are unchanged) and `items_idea_fields` (both columns null). Adding nullable columns without a default does not rewrite the table. Branches compare `type::text`, so the check never casts the new enum literal within the migration's transaction.

---

## Local-only (devices)

Nothing new. No `localStorage` key (the list does not remember its tab for ideas), no device store. The quick-add footer count (« 2 idées notées ») lives in component state for the open sheet only.

---

## State transitions

```text
          ┌──────────── Réalisée (swipe right, sheet, page, card) ───────────┐
          │                                                                   ▼
       ┌──────┐  Archiver (sheet, page, card)   ┌──────────┐   sheet    ┌──────────┐
 new ─▶│ open │ ──────────────────────────────▶ │ archived │ ◀────────▶ │ realized │
       └──────┘ ◀────────── Rouvrir ─────────── └──────────┘            └──────────┘
          ▲                                                                   │
          └────────────────────────── Rouvrir ────────────────────────────────┘

 any state ── Supprimer ──▶ deleted (state kept) ── Annuler / restore ──▶ same state
 any change ── Annuler (toast) ──▶ previous state, fresh stamp
```

Resurfacing marks are independent of the state: a claim (`resurfacedOn = today`) and a snooze (`snoozedUntil = today + 30`) never change the status, and changing the status never clears them.
