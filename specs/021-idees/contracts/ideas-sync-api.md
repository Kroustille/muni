# Contract: items sync — ideas

**Applies to**: FR-011 to FR-015, FR-053 to FR-059, SC-003, SC-005, SC-015. Changes the **existing** items channel only ([001 sync](../../001-typed-lists-companion/), `src/app/api/sync/push/route.ts` and `src/app/api/sync/pull/route.ts`). There is no new channel, endpoint or table.

## Wire change

1. `type` accepts a new value, **`idea`**.
2. Item rows gain two **optional** keys:

| Key | Type | Allowed on | Absent means |
|---|---|---|---|
| `resurfaced_on` | `YYYY-MM-DD` or `null` | `type = "idea"`; must be `null` (or absent) on every other type | `null` |
| `snoozed_until` | `YYYY-MM-DD` or `null` | `type = "idea"`; must be `null` (or absent) on every other type | `null` |

3. For `type = "idea"`:
   - `notes` is **required** and holds the full text, with a non-whitespace character;
   - `title` is the derived first line ([data-model](../data-model.md#text-rules-srcdomainideasidea-textts)), and its stamp equals the `notes` stamp when written by the idea use cases (the server does not enforce the equality, see « Merge semantics »);
   - `status` is `null`, `open`, `realized` or `archived`;
   - every other type-specific key is `null` (or absent), and `checked` is `false`.

Example (an idea noted on the phone, shown on Aujourd'hui, then snoozed):

```json
{
  "id": "0f9d2c4e-5a1b-4c3d-9e8f-7a6b5c4d3e2f",
  "type": "idea",
  "title": "Repeindre le banc du jardin en bleu",
  "notes": "Repeindre le banc du jardin en bleu\ndemander des chutes de peinture au voisin",
  "status": "open",
  "resurfaced_on": "2026-12-10",
  "snoozed_until": "2027-01-09",
  "created_at": "2026-11-09T18:42:10.000Z",
  "deleted_at": null,
  "checked": false,
  "fields_updated_at": {
    "title": "1762713730000-0-dev1",
    "notes": "1762713730000-0-dev1",
    "status": "1762713730000-0-dev1",
    "resurfaced_on": "1765357200000-0-dev1",
    "snoozed_until": "1765357260000-0-dev1"
  },
  "server_updated_at": "2026-12-10T09:01:00.000Z"
}
```

(Every other item key is present with `null`, as `itemToWire` emits every key; they are left out above.)

## Push validation (server)

`itemWireSchema` and `itemSchema` are shared with the client, so the server rejects (row error, **422 for the batch**, as today):

| Row | Error |
|---|---|
| `type: "idea"` with `notes` null, empty or only whitespace | `notes must not be blank for type idea` |
| `type: "idea"` with any other type-specific field set (e.g. `author`, `rating`, `quantity`, `finished_on`) | `{field} must be null for type idea` |
| `type: "idea"` with `checked: true` | `checked must be false outside shopping` |
| `type: "idea"` with `status: "read"` (or any status outside the three) | the existing status error |
| any other type with `resurfaced_on` or `snoozed_until` set | `resurfacedOn must be null for type {type}` / `snoozedUntil …` |
| `resurfaced_on` or `snoozed_until` not a valid `YYYY-MM-DD` | schema error |
| `notes` longer than 50 000 characters | the existing text-length error |

`user_id` in a row is still rejected; rows are scoped to the session user.

## Merge semantics

- `resurfaced_on` and `snoozed_until` join `MERGED_FIELDS` automatically (derived from `itemWireSchema`): per-field LWW on their own HLC stamps; equal stamps fall back to the deterministic value comparison; a stamped side wins over an unstamped one.
- **The text pair**: `createIdea` and `updateIdeaText` stamp `title` and `notes` with the same HLC stamp. Each field is still merged on its own stamp, so both sides of a merge resolve both fields from the same write: the merged title is always the title of the merged text (SC-005). A row written by any other path (none exists in 021) would still merge safely, and the display title is derived from `notes` anyway (FR-015).
- `status` merges alone: a state change on one device and a text edit on another are both kept.
- A claim (`resurfaced_on`) or a snooze never touches `title`, `notes` or `status`.
- Soft delete is unchanged: `deleted_at` merges on its stamp; restore clears it.

## Pull

- Pulled rows carry `resurfaced_on` and `snoozed_until` (null for non-ideas) and may carry `type: "idea"`.
- **Older tabs**: a tab running a bundle older than 021 fails to parse these rows (`itemWireSchema` is strict; the type is unknown). The pull loop throws before it advances the cursor, so that tab stops receiving item changes until it reloads; its pushes still go through before the pull, and the server accepts them because the new keys are optional. Nothing is lost. The app-update bar offers « Recharger ». This is the rollout of `finished_on` (0024) and of 018's `not_owned` ([research R16](../research.md#r16--rollout-strict-wire-old-tabs-and-the-deploy-order)).

## Postgres

- Enum `item_type` gains `idea`; columns `resurfaced_on date`, `snoozed_until date` (nullable); check `items_type_fields` gains the `idea` branch; check `items_idea_fields` keeps the two dates null outside ideas ([data-model](../data-model.md#postgres-migration-0027_idea_items)).
- `src/adapters/postgres/item-repository.ts` maps both columns in `toWire`, `toRow` (`wire.resurfaced_on ?? null`) and `doUpdateSet`. Dates are read and written as `YYYY-MM-DD` strings (the `date` type parser already used for `finished_on`).

## Tests

- **Unit** `tests/unit/ideas/idea-item.test.ts`: `idea` accepted with a non-blank `notes`; blank, whitespace-only and null `notes` rejected; every foreign field rejected (loop over `TYPE_SPECIFIC_FIELDS`); the three statuses and null accepted, others rejected; `resurfacedOn` and `snoozedUntil` accepted on ideas, rejected on each other type; wire round trip; absent keys read as null.
- **Unit** `tests/unit/ideas/idea-text-merge.test.ts` (property test): two devices edit one idea's text from a common base in every interleaving of pushes and pulls; after convergence, `title === ideaTitleFromText(notes)` on both devices and on the server copy.
- **Unit** `tests/unit/domain-merge-every-field.test.ts`: gains an idea fixture so the two new fields are checked by the existing loop.
- **Integration** `tests/integration/ideas-sync.test.ts` (own test database via `scripts/dev/test-db.sh ideas`):
  - device A pushes an idea with a 3-line text; device B pulls it byte for byte;
  - A edits the text, B changes the status concurrently; both pull: the new text and the new status are kept;
  - A and B edit the text concurrently; the later stamp wins both `title` and `notes`;
  - a claim and a snooze from B merge with a text edit from A;
  - push of a book with `resurfaced_on`, of an idea with blank `notes`, and of an idea with `author` → 422;
  - direct SQL inserts of the same rows are rejected by `items_type_fields` / `items_idea_fields`;
  - another account can neither pull the idea nor overwrite it by id;
  - migration `up` / `down` / `up` round trip under the schema lock, with pre-021 rows untouched (following `item-finish-date-sync.test.ts`).
