# Implementation Plan: Quantités dans les courses (025)

**Spec**: [spec.md](spec.md) · **Tasks**: [tasks.md](tasks.md) · **Catalog to review**: [catalog.md](catalog.md) · **Created**: 2026-12-17

## Summary

A shopping item's free-text `quantity` becomes a structured quantity with three new item fields:
- `quantityHundredths`: the number, in integer hundredths;
- `quantityUnit`: `piece`, `g`, `kg`, `ml`, `cl` or `l`;
- `quantityNote`: the précision.

The three fields are written as **one group with one stamp**. The group also writes a formatted text into the old `quantity` field, which keeps it readable on older builds. A device reads a line's quantity from whichever side was written last: the structured fields, or the old text read by the shared rule (FR-028).

Everything that knows about products is pure domain code shipped with the app:
- the unit vocabulary;
- the number rules;
- name normalization;
- the catalog of about 200 products;
- the reading of typed text;
- the merge and revive decision.

The remembered unit is **derived from the shopping items themselves**. It needs no new record or sync group.

The feature ships in **two releases**, like 024:

| Release | Content | Why |
|---|---|---|
| **1 — stored rows keep what they don't know** | The IndexedDB item store reads rows tolerantly. Unknown keys and stamps are dropped on read and carried over on every write. The items push leaves a queued row with unknown keys for a newer tab. | An open tab on the previous build shares the device's IndexedDB with a reloaded tab. Its strict local schema throws on a row the new tab wrote (`updateItem` → `itemSchema.parse`). Its push would send unknown camelCase keys, and the server would quarantine the row (see [Release 1](#release-1--stored-rows-keep-what-they-dont-know)). 024 release 1 only covered rows that come **over the wire**. |
| **Gate** | Release 1 is deployed and serving. The owner has reloaded Muni on each device and closed or reloaded every open tab. | Same rule as 024 T2405 |
| **2 — the feature** | Migration 0032, the fields, the domain modules, the UI | — |

Pure domain modules nothing calls yet (`units.ts`, `shopping/*` without item fields) may merge before the gate. Anything that writes the new keys merges after it.

## Technical context

- **Items** (001, 016, 024): `src/domain/item.ts`.
  - `FIELDS_BY_TYPE.shopping = ["quantity", "checked"]`.
  - `quantity` is free text up to `ITEM_TEXT_MAX_LENGTH`, with the strict `itemSchema` / `itemWireSchema`, `SNAKE`, `OMITTED_WHILE_NULL`, `withStoredItemDefaults`, and 024's `effectiveRealizedOn` (the precedent for « read whichever side was written last »).
  - `wireToItem` is already tolerant (024 release 1).
  - The per-field merge in `src/domain/merge.ts` reads its field list from `itemWireSchema.shape`, so new wire keys merge by their own stamps with no change there.
- **Item writes**: `src/application/items.ts`.
  - `createItem` stamps only the fields it is given non-null.
  - `patchItem` stamps only the fields that changed, unless `stampTogether`.
  - Both are serialized per device.
- **IndexedDB**: `src/adapters/indexeddb/item-repository.ts` (`get`, `query`, `put`, `resolveRemote` through `remote-row.ts`) and `db.ts` (version 13, `items` store with `type`, `updatedAt` and `deletedAt` indexes). `query({ type: "shopping", includeDeleted: true })` exists.
- **Server**:
  - `src/application/server/sync-service.ts` (`validatePushItems`, the per-field `merge`);
  - `src/adapters/postgres/item-repository.ts` (`toWire` omits null 024 keys, `toRow`, `doUpdateSet`);
  - `db-types.ts`;
  - migrations up to `0031_project_ideas.ts`, which adds its own check beside the per-type check.
- **Quick add**:
  - `src/application/quick-add/quick-add-actions.ts`: `addManual("shopping", query)` → `createItem("shopping", title)`;
  - `quick-add-query.ts`: chips, `RETURN_ADDS.shopping`, `trimQuery`;
  - `src/components/quick-add/quick-add-sheet.tsx`: the manual rows, `shoppingAdded` footer chips, focus kept after a shopping add (016 FR-022);
  - `quick-add-labels.ts`: `manualRowText`, `itemMatchText`, which shows `item.quantity` as a match's meta.
- **Rows**:
  - `src/components/rows/ShoppingRow.tsx`: the quantity is the meta line;
  - `ListRow.tsx`: `meta`, a `trailing` slot, and the link's accessible name = `title`;
  - `src/application/lists/list-view.ts` (`metaParts` for shopping = the quantity text, `buildListGroups` « toBuy » / « cart »).
- **Fiche**:
  - `src/components/items/item-read-view.tsx`: `QuickActions`, with the shopping « Dans le panier » button and `PagesStepper`, the − / number / + pattern to reuse;
  - `item-read-model.ts` (`creatorLine` shows the quantity in the hero);
  - `item-detail-shared.ts` (`itemToShoppingValues`, `shoppingValuesToPatch`);
  - `ItemDetailForm.tsx` + `src/components/fields/shopping-fields.tsx` (a text « Quantité » field).
- **Format**: `src/i18n/format.ts` (dates and durations; imports `t`, `tPlural`). The domain may not import `src/i18n` (`tests/unit/architecture.test.ts`).
- **Name keys**: `src/domain/entity-name-key.ts` (`entityNameKey`: trim, collapse spaces, NFD without marks, lower case). It is the base of the product key.
- **Only quick add creates shopping items.** The Aujourd'hui capture and the list's add button open it. Other creation paths: none (`createItem("shopping", …)` appears only in `addManual`).
- **E2E**:
  - `tests/e2e/list-row-helpers.ts` `row(page, title)` matches the row **link by exact name**;
  - `lists-calm.spec.ts` seeds « Œufs » with `quantity: "12"`;
  - `quick-add.spec.ts` checks 016 SC-002 (4 taps for 3 courses).

## Decisions

| # | Decision | Rationale |
|---|---|---|
| D1 | **The number is stored as integer hundredths** (`quantityHundredths`, 1 … 999 900) on the item, on the wire and in Postgres (`integer`) | FR-003, FR-006: no float anywhere, so sums are exact by construction. Postgres returns `integer` as a JS number, whereas `numeric` comes back as a string. The bounds become one integer check. |
| D2 | **The unit is stored explicitly, `piece` included.** `quantityHundredths` and `quantityUnit` are both null (the default: 1, no unit) or both set. The domain canonicalizes 1 `piece` to the default (both null). | « Number alone » is a unit like the others for memory and chips (spec Interpretation). « Both or none » is one easy invariant on both sides. |
| D3 | **One group, one stamp**: `quantityHundredths`, `quantityUnit`, `quantityNote` and the legacy `quantity` are always written together. `items.ts` enforces it: a create or patch touching any field of the group stamps all four with the same stamp. | FR-030. Enforced where stamps are made, not left to each caller: 024 relied on callers passing `stampTogether`, and a form save that changes only the unit would otherwise stamp the unit alone (`changedOnly`). |
| D4 | **The legacy `quantity` text stays in step**: every 025 write puts `legacyQuantityText(q)` into it. Examples: « 2 kg », « 3 », « 1 · bio », « 1,5 L · le moins cher », or null at the default without précision. `readLegacyQuantity(legacyQuantityText(q))` equals `q` for every valid `q` (property test). | FR-029: an older build shows a readable quantity and can edit it. Round-tripping also makes every degraded path safe: a row whose structured fields an older tab dropped locally still reads the same quantity from the text. |
| D5 | **Read whichever side was written last** (`shoppingQuantityOf(item)`): the structured fields when the group stamp (`fieldsUpdatedAt.quantityHundredths`) exists and is not older than the `quantity` stamp (or there is no `quantity` stamp); otherwise `readLegacyQuantity(item.quantity)`. A 025 group write stamps both alike, so they are equal. | FR-028, US5-3: an older build's later text edit wins as a whole. Same pattern as 024's `effectiveRealizedOn`. |
| D6 | **No backfill**, neither on the server nor in IndexedDB. Pre-025 rows are read by D5 each time. A line gets structured fields the next time 025 writes it. | One deterministic rule on every device (FR-028). It needs no invented stamps: a server backfill would need a stamp, which could lose to or beat a real offline edit inconsistently. Rows an older build writes during the transition need the read-time path anyway, so a backfill would add a second path without removing the first. |
| D7 | **The remembered unit is derived**, not stored. For each normalized name, it is the unit of the shopping item (live **or deleted**) with a non-default quantity whose quantity stamp is the latest. | FR-010's behaviour exactly: « the unit of the last line saved for that name with a quantity other than the default », per-name LWW by HLC stamp, synced because items sync. It needs no table, sync group, IndexedDB store or version bump, and no older-build exposure. Soft-deleted items are never purged, so the memory survives « Vider le panier ». Pre-025 lines feed it from day one through D5. *Deviation from the spec's key-entity shape (a record), not from its behaviour; see the report.* |
| D8 | **No IndexedDB version change** (stays 13). | New fields live on items; D7 needs no store. |
| D9 | **The catalog is a static TS module** generated from the reviewed `catalog.md`, and imported by `product-lookup.ts`. | It is needed synchronously, within 100 ms of a keystroke (SC-002), and by every shopping row (lot display), so no loading state and no flash on egg rows. Estimated ~4–5 KB gzip. SC-008 allows 15 KB, enforced by a unit test (§ Catalog). |
| D10 | **The précision's 80-character bound is an input bound.** The stored `quantityNote` accepts the item text cap, like the legacy `quantity`. | FR-001 vs FR-028/SC-006: a pre-025 text longer than 80 characters must be kept verbatim (0 lost). See the report's gaps. |

## Release 1 — stored rows keep what they don't know

`src/domain/item.ts`:
- `readStoredItem(row)`: `knownKeys` + `knownFieldStamps` (`wire-tolerance.ts`) on the camelCase row, then `withStoredItemDefaults`. It replaces the bare `withStoredItemDefaults` in the adapter's `get` and `query`, and wraps the stored row handed to `resolveRemote`.
- `unknownItemEntries(row)`: the stored row's unknown keys and their stamps.

`src/adapters/indexeddb/item-repository.ts`:
- `put` reads the stored row in its transaction and writes the new item **plus** the stored row's unknown keys and stamps.
- `resolveRemote` does the same around `resolve`.

An older tab therefore never erases what a newer tab wrote on the same device. The newer tab's per-field reading (D5) still picks the right side, because the older tab only stamps the fields it knows.

The items push (`collectQueuedRows` for items in `src/application/sync/engine.ts`) **leaves queued** any row whose stored copy has unknown keys. A newer tab on the device pushes it whole. Without this, an older tab maps `quantityHundredths` through `snakeOf` unchanged, the server's strict `itemWireSchema` rejects the key, and the row is quarantined.

Pulled rows keep 024 release 1's behaviour.

Release 1 is generic: every later item field benefits.

Tests:
- a stored row with an unknown key and stamp reads without them;
- `updateItem` on it succeeds;
- `put` and `resolveRemote` keep the unknown entries;
- a queued row with unknown keys is not pushed, and is pushed by a build that knows them;
- rows without unknown keys are unchanged (every item type).

*Observation*: 024's project idea fields had the same same-device exposure during their transition. It is past, but it is the reason for this release.

## Release 2 — data

### Item fields (shopping only)

| Field (camel / snake) | Type | Rule |
|---|---|---|
| `quantityHundredths` / `quantity_hundredths` | integer \| null | 1 … 999 900; null with `quantityUnit` null = the default (1, no unit) |
| `quantityUnit` / `quantity_unit` | `"piece" \| "g" \| "kg" \| "ml" \| "cl" \| "l"` \| null | null iff `quantityHundredths` is null |
| `quantityNote` / `quantity_note` | text \| null | the précision; trimmed, non-empty; input ≤ 80 (D10), stored ≤ `ITEM_TEXT_MAX_LENGTH` |
| `quantity` (001) | text \| null | kept, always written with the group as `legacyQuantityText` (D4) |

- `FIELDS_BY_TYPE.shopping` gains the three. `TYPE_SPECIFIC_FIELDS` gains them, which keeps them off every other type. The cross-type check adds « both or none ».
- The three join `OMITTED_WHILE_NULL` and get the `.optional()` wire shape of 024's keys.
- `withShoppingQuantityDefaults` joins `withStoredItemDefaults`: a pre-025 stored row reads the three as null.
- `SHOPPING_QUANTITY_FIELDS = ["quantityHundredths", "quantityUnit", "quantityNote", "quantity"] as const` is exported. `items.ts` gets a `STAMPED_TOGETHER` list of groups (this one only) for D3:
  - `patchItem`: if any changed key is in a group, every key of the group joins `changed`, with the patch's value or the current one;
  - `createItem`: if any group key is provided non-null, every key of the group is stamped.

  Tests prove a unit-only form save stamps all four alike.
- `src/domain/shopping/item-quantity.ts` (pure; imports `item.ts` and `quantity-text.ts`):

  ```ts
  shoppingQuantityOf(item: Item): ShoppingQuantity        // D5
  shoppingQuantityStamp(item: Item): string | undefined   // the stamp of the side D5 picked (D7)
  shoppingQuantityPatch(q: ShoppingQuantity): Pick<ItemPatch, "quantityHundredths" | "quantityUnit" | "quantityNote" | "quantity">
  ```

### Migration `NNNN_shopping_quantities` (next free at merge: 0032 today)

- `ALTER TABLE items ADD COLUMN quantity_hundredths integer, ADD COLUMN quantity_unit text, ADD COLUMN quantity_note text`.
- A separate check, `items_shopping_quantity_fields`, beside 0029's per-type check (as 0027 and 0031 did):
  - the three columns are null outside `shopping`;
  - `quantity_hundredths` is between 1 and 999900;
  - `quantity_unit IN ('piece','g','kg','ml','cl','l')`;
  - `(quantity_hundredths IS NULL) = (quantity_unit IS NULL)`.
- `down` drops the check and the columns. No index, no backfill (D6).
- Safe while release 1 serves: its writes never name the columns, and its push merge keeps the server's values (024 T2403's proof, extended to `quantity_hundredths`).
- `src/adapters/postgres/item-repository.ts`:
  - `toWire` omits the three while null, like `project_id`;
  - `toRow` and `doUpdateSet` map them;
  - `db-types.ts` is regenerated.
- `sync-service.ts`: no change. The strict wire schema validates the new keys, and `merge` picks them up from the schema shape.

### Remembered unit (D7)

`src/domain/shopping/unit-memory.ts`:

```ts
type UnitMemoryEntry = { name: string; quantity: ShoppingQuantity; stamp: string | undefined; createdAt: string };
rememberedUnits(entries: readonly UnitMemoryEntry[]): ReadonlyMap<string /* productNameKey */, QuantityUnit>
```

- Entries at the default are skipped.
- Per key, the latest `stamp` wins (`compareHlc`), with `createdAt` when there is no stamp.
- The application builds the entries from `query({ type: "shopping", includeDeleted: true })` with `shoppingQuantityOf` and `shoppingQuantityStamp`. It caches the map and rebuilds it on item writes (`subscribe`).

Consequences, by construction:
- changing the unit in the fiche « remembers » it (FR-025 US4-4);
- an add at the default never erases it;
- renaming a line moves its memory to the new name.

## Release 2 — domain modules (pure, unit-tested)

| Module | Exports | Notes |
|---|---|---|
| `src/domain/units.ts` | `QUANTITY_UNITS`, `QuantityUnit`, `UnitFamily` (`"liquid" \| "weight" \| "piece"`), `FAMILY_UNITS` (`liquid: ["l","cl","ml"]`, `weight: ["kg","g"]`, `piece: ["piece"]`), `ALL_UNITS_ORDER` (`["piece","g","kg","ml","cl","l"]`), `UNIT_STEP_HUNDREDTHS` (`piece 100`, `g 10000`, `kg 50`, `ml 5000`, `cl 1000`, `l 50`), `UNIT_SYMBOL` (`g`, `kg`, `ml`, `cl`, `L`), `UNIT_ALIASES` (typed spellings) | Not under `shopping/`: recipe ingredients reuse it next (FR-002). The symbols are fixed by decision 15, not translated. |
| `src/domain/shopping/quantity.ts` | `ShoppingQuantity = { hundredths: number; unit: QuantityUnit; note: string \| null }`, `DEFAULT_QUANTITY` (`100`, `piece`, null), `QUANTITY_MAX_HUNDREDTHS = 999_900`, `PRECISION_MAX_LENGTH = 80`, `isDefaultQuantity`, `sameUnit`, `addQuantities(a, b): ShoppingQuantity \| null` (null above the max), `stepQuantity(q, direction: 1 \| -1, lot: number \| null): ShoppingQuantity \| null` (null = that button is disabled), `decimalText(hundredths)` (« 1,5 », « 0,25 », « 500 »: comma, no trailing zeros, no grouping), `parseNumberInput(text)` → `{ ok: true; hundredths } \| { ok: false; reason: "empty" \| "invalid" \| "range" \| "decimals" }` (« , » or « . »), `lotsToBuy(q, lot): number \| null` | Steps per FR-009. On a lot product with `piece`, + goes to the next multiple of the lot (1 → 6 → 12) and − to the previous one, never below the lot (spec decision 24). − is disabled where the result would be ≤ 0. `lotsToBuy` is `ceil(count / lot)` for `piece` above 1, else null. |
| `src/domain/shopping/product-name.ts` | `productNameKey(name)`, `productNameTokens(name)` | On top of `entityNameKey`: « œ » → « oe », « æ » → « ae », ’ ‘ → ', hyphens and underscores → space. Each word drops **one** trailing « s » or « x ». The tokens also split on apostrophes (« d'avoine » → « d », « avoine »). This is a deterministic key, not linguistics: « jus » → « ju » on both sides, so it still matches. Irregular plurals are listed as forms in the catalog. |
| `src/domain/shopping/quantity-text.ts` | `readTypedProduct(text): { name: string; quantity: ShoppingQuantity; read: boolean }` (FR-013/014), `readLegacyQuantity(text: string \| null): ShoppingQuantity` (FR-028), `legacyQuantityText(q): string \| null` (D4) | One token grammar shared by both readers (FR-028), below. |
| `src/domain/shopping/grocery-catalog.ts` | `GroceryProduct = { id: string; forms: readonly string[]; family: UnitFamily; lot?: number }`, `GROCERY_PRODUCTS` | Generated from `catalog.md`: `forms[0]` / `forms[1]` are the singular / plural display spellings. |
| `src/domain/shopping/product-lookup.ts` | `findProduct(name): GroceryProduct \| null`, `unitChoice({ name, remembered, current }): { putForward: QuantityUnit[]; others: QuantityUnit[]; lot: number \| null }` | An index from the first token's key to the entries starting with it, longest first. The match that **starts earliest** wins; at the same start, the **longest** wins (spec Interpretation). Order: the remembered unit, then the family's units, then « Autre unité » with the rest. An unknown product shows all units, `piece` first. The `current` unit is always visible: it joins `putForward` when it is not there. |
| `src/domain/shopping/unit-memory.ts` | `rememberedUnits` | D7 |
| `src/domain/shopping/shopping-add-decision.ts` | `ShoppingLine = { id; name; checked; createdAt; checkedStamp: string \| undefined; quantity: ShoppingQuantity }`, `ShoppingAddDecision = { kind: "merge"; line; next } \| { kind: "revive"; line; next } \| { kind: "create" }`, `decideShoppingAdd(lines, add: { name; quantity })` | Below |

### The reading grammar (`quantity-text.ts`)

Shared tokens:
- `NUM` = `\d+([.,]\d+)?`. It is in bounds when 0 < n ≤ 9999 with at most 2 decimals. It is never next to « / » (fractions) and never followed by « % » (with or without a space).
- `UNIT` = `UNIT_ALIASES`, case-insensitive: `g`, `gr`, `gramme(s)`, `kg`, `kilo(s)`, `kilogramme(s)`, `ml`, `millilitre(s)`, `cl`, `centilitre(s)`, `l`, `litre(s)`. A unit must end at a space or at the end, so « l'eau » is not a unit.
- `MULT` = `x`, `X`, `×`.
- The text is trimmed and its spaces collapsed first.

**Typed product (FR-013/014).** The first matching form wins, so only one quantity is read:

| # | Form | Example | Result |
|---|---|---|---|
| 1 | `^MULT ?NUM REST` / `^NUM ?MULT REST` | « x2 lait », « 2x lait » | 2 `piece` |
| 2 | `^NUM ?UNIT REST`, then a leading « de » / « d' » dropped from REST | « 2 kg pommes », « 2kg pommes », « 500 g de farine », « 1,5 L lait » | number + unit |
| 3 | `^NUM REST` | « 6 œufs » | number `piece` |
| 4 | `REST NUM ?UNIT$` | « pommes 2kg », « lait 1,5 L » | number + unit |
| 5 | `REST MULT ?NUM$` / `REST NUM ?MULT$` | « lait x2 », « lait 2x » | number `piece` |

Guards, each falling back to « not read », with the whole text as the name:
- REST is empty, or starts with a digit, « % » or « / » (« 1 000 g », « 2 kg »);
- NUM is out of bounds (« 0 pomme », « 12000 g »);
- a fraction (« 1/2 »);
- a number glued to letters other than a unit (« 7up »);
- a trailing bare number (« Pastis 51 »);
- « Yaourt 0 % ».

The name keeps the typed case (as quick add does today).

**Legacy text (FR-028).** On the trimmed text:
1. Empty → the default.
2. The whole text is `NUM ?UNIT?` or a multiplier form → that quantity.
3. `NUM ?UNIT?` followed by a space or « · », then a rest → the number and unit, with the rest as the précision. A leading « · » is dropped: « 2 paquets » → 2, « paquets »; « 1 · bio » → default, « bio ».
4. Otherwise → the default, with the **whole text verbatim** as précision (« un peu », « le gros », « 1/2 »). Nothing is ever dropped (SC-006).

`legacyQuantityText` writes:
- `decimalText` + NBSP + symbol (« 2 kg ») or `decimalText` alone for `piece` (« 3 »);
- then « · précision » when there is one;
- « 1 · précision » at the default with a précision, so a précision that starts with a number still round-trips;
- null at the default without one.

### The add decision (`decideShoppingAdd`, FR-017–019, decisions 12, 13, 27, 28, 31)

Candidates are the live lines whose `productNameKey(name)` equals the add's.

1. **Merge** into an unchecked candidate when all of these hold:
   - same unit (the default and `piece` are the same unit, so « Kinder Bueno » twice makes 2);
   - compatible précision: equal by `productNameKey`, or one side empty;
   - `addQuantities` is not null (the sum stays ≤ 9999).

   Among several, take an exact précision match first, then the **oldest** (`createdAt`, then `id`), as in decision 31. `next` keeps the line's précision, or takes the add's when the line has none.
2. Else **revive** the checked candidate with the latest `checkedStamp`. `next` is the add's number and unit, and the line's précision unless the add carries one.
3. Else **create**.

A sum above the maximum therefore creates a second line (spec edge case). Different units or précisions never merge.

## Catalog

- **Source**: [catalog.md](catalog.md), reviewed by the owner before it ships (spec Assumptions; task T2509).
- `scripts/dev/grocery-catalog.mjs` reads its tables and writes `src/domain/shopping/grocery-catalog.ts`, which carries a « generated » header. A unit test re-parses `catalog.md` and fails when the two disagree, so the reviewed document stays the source.
- **Encoding**: a compact array of tuples (`[id, "forme|formes|variante", "l"|"w"|"p", lot?]`), expanded once at module load into the lookup index. The first form is the singular and the second the plural; a single form (« jus », « riz ») is its own plural. Only `forms`, the family and the lot ship. The « nom affiché » and note columns are for the review. The ids are stable kebab-case ASCII, which leaves room for an aisle later (FR-007).
- **Loading**: a static import by `product-lookup.ts` (D9). It is used only by:
  - the quick-add shopping row;
  - `ShoppingRow` (lots);
  - the fiche's quantity control.

  Since the quick-add sheet is mounted in the app shell, the catalog rides in the shell chunk. That is allowed, because SC-008 budgets what opens a page at **15 KB gzip**.
- **Budget test**: `tests/unit/shopping/catalog-size.test.ts` gzips the sources of `grocery-catalog.ts`, `product-lookup.ts`, `product-name.ts`, `quantity-text.ts`, `quantity.ts` and `units.ts` (an upper bound: minification only shrinks) and asserts ≤ 15 KB.

  Fallback, only if a later catalog outgrows it: load the catalog with `import()` when the quick-add sheet opens, and let `unitChoice` answer « unknown » until it arrives.
- **Checks**:
  - SC-004 for every product: singular, plural, upper case, without accents;
  - no two ids share a form key;
  - every compound head (« sauce », « jus », « tarte », « compote », « confiture », « pâte à tartiner », « soupe », « crème dessert »…) wins over an ingredient later in the name. For example, « tarte aux pommes » is `piece`, not `weight`.

## Release 2 — application

`src/application/shopping/` (ports only; composition wires them in `src/composition/client.ts` as two small additive getters):

| Module | API |
|---|---|
| `shopping-lines.ts` | `toShoppingLine(item): ShoppingLine` (`shoppingQuantityOf`, the `checked` stamp) |
| `shopping-add.ts` (US1, US3) | `loadShoppingAddContext(): Promise<ShoppingAddContext>` (`{ lines, memory }`, refreshed on item writes) · `previewShoppingAdd(ctx, text, pinned?: ShoppingQuantity \| null): ShoppingAddPreview` (**synchronous**: `{ name, quantity, read, units, lot, decision }`) · `addShoppingProduct({ name, quantity }): Promise<ShoppingAddResult>` (`{ outcome: "created" \| "merged" \| "revived"; item; total; undo: ShoppingUndo \| null }`) · `undoShoppingAdd(undo)` |
| `shopping-quantity-edits.ts` (US4) | `setShoppingQuantity(id, q)` · `stepShoppingQuantity(id, direction)` · `setShoppingUnit(id, unit)` (keeps the number, FR-005) · `setShoppingNumber(id, text)` → `{ ok, item } \| { ok: false, reason }` (empty → the default, US4-2) · `setShoppingPrecision(id, text)` → `{ ok, item } \| { ok: false, reason: "tooLong" }` |

- **`addShoppingProduct` re-decides on fresh data**, inside the items queue: it reads the shopping items, then calls `decideShoppingAdd`. The preview's decision is only the row's hint. Two quick adds in a row therefore merge correctly.
- The add path writes in one `updateItem` each:
  - create → `createItem("shopping", name, shoppingQuantityPatch(q))`;
  - merge → `updateItem(id, shoppingQuantityPatch(next))`;
  - revive → `updateItem(id, { checked: false, ...shoppingQuantityPatch(next) })`.

  D3 guarantees the one stamp.
- `ShoppingUndo = { itemId, checked, quantity }`. Undo writes them back with a new stamp, so the line is exactly as before (FR-020).
- The quick-add port: `QuickAddActions.addShopping(text, pinned?)` replaces `addManual("shopping", …)`, which delegates to it. It returns `AddedShopping`: the `AddedItem` fields + `outcome`, `label` (« Pommes · 2 kg ») and `undo`.

## Release 2 — UI

### Format (`src/i18n/format.ts`, FR-004, FR-024)

All on top of the domain's `decimalText` and `UNIT_SYMBOL`:

```ts
formatQuantityFr(q: ShoppingQuantity): string | null     // null at the default; « 3 », « 1 L », « 1,5 L », « 1 500 g »
formatRowQuantityFr(q, lot: number | null): string | null // the lots when lotsToBuy applies (« 2 boîtes de 6 »), else formatQuantityFr
spokenQuantityFr(q, product: GroceryProduct | null): string | null // « 2 kilogrammes », « 75 centilitres », « 7 œufs, 2 boîtes de 6 »
unitChipLabel(unit: QuantityUnit): string                // « à la pièce », « g », « kg », « ml », « cl », « L »
stepLabelFr(q, direction, lot): string                   // « Ajouter 0,5 L », « Retirer 100 g », lots: « Passer à 12 »
```

- Display grouping uses `Intl.NumberFormat("fr-FR")` (« 1 500 g »). The legacy text and the number field use none.
- The NBSP between number and unit comes from the string (« {n} {unit} »).
- `piece` shows from 2 (« 3 »), every other unit even at 1. The default shows nothing.

### Quantity control (`src/components/shopping/quantity-control.tsx`, new; FR-025, FR-026)

```ts
type QuantityControlProps = {
  value: ShoppingQuantity;
  units: { putForward: QuantityUnit[]; others: QuantityUnit[] };
  lot: number | null;
  onChange(next: ShoppingQuantity): void;
  /** Fiche only: the typed number field between − and +; quick add shows the value as text. */
  numberField?: { onCommit(text: string): void; error?: string };
  testId?: string;
};
```

- − / + are 44 × 44 px `IconButton`s with `stepLabelFr` labels. − is disabled per `stepQuantity`.
- The unit chips are `Chip`s with `aria-pressed`, put-forward first. « Autre unité » reveals the other chips in place; there is no sheet.
- A `role="status"` line announces the new value (« Quantité : 2,5 L »).
- It wraps under 200 % text, like `PagesStepper`. No red: the field's error is the calm `TextField` error.
- No new UI-kit API: it composes `IconButton`, `Chip` and `TextField`.

### Quick add (US1, US3; FR-012–FR-016, FR-020)

- The « Ajouter aux courses » row (`quick-add-sheet.tsx` + a new `src/components/quick-add/shopping-quantity-row.tsx`) reads the field through `previewShoppingAdd`, with the context loaded when the sheet opens.
- **Under « Courses »**, the row shows:
  - « {nom} · {quantité} »;
  - the merge or revive hint on the meta line (« Déjà dans ta liste : 2 L → 3 L », « Dans le panier : il revient dans ta liste »);
  - the `QuantityControl` without the number field.

  A control touch **pins** the shown quantity, and the typed text is left alone. Editing the text keeps the pin, unless the text's own reading changes, which then wins and clears the pin. Return or a tap adds with the shown quantity.
- **Under « Tout »**, the same row shows « {nom} · {quantité} » and the hint, without controls, and adds in one tap (decision 21).
- **After an add** (016 FR-022 kept):
  - the field clears and keeps focus;
  - the pin and the controls reset;
  - the « Ajoutés : » chips read « Pommes · 2 kg »;
  - a merge or revive shows the app's undo toast (« Lait : 3 L au total » / « Beurre : remis dans ta liste », « Annuler »), announced.

  016 SC-002 stays at 4 taps for 3 courses: no tap was added.
- `quick-add-labels.ts`: `manualRowText("shopping", …)` takes the reading. `itemMatchText` shows `formatQuantityFr` for a shopping match instead of the raw text.

### List row (US2; FR-021–FR-024)

- `ShoppingRow`:
  - `trailing` = the quantity (`formatRowQuantityFr`), in `tabular-nums whitespace-nowrap text-right`. It is `text-sourdine` when checked, and nothing at the default;
  - `meta` = the précision (one line, cut with « … »);
  - the title wraps or cuts (`line-clamp-2`), the trailing never does.

  Right-aligning every row's trailing at the same edge gives the aligned column. `findProduct(item.title)` is memoized per title.
- **The accessible name** (« Pommes, quantité : 2 kilogrammes », plus « , {précision} ») needs the row link's name to differ from its visible title. **`ListRow` gains one optional prop, `linkLabel?: string`** (`aria-label` on the link; absent = today's behaviour). This is a shared row component; report it.
  - The checkbox keeps `aria-label={title}`.
  - `tests/e2e/list-row-helpers.ts` `row(page, title)` matches the link name by `^{title}(, |$)` instead of an exact name (shared helper, small edit), so every existing spec keeps working.
- `list-view.ts` `metaParts` for shopping: the précision only (the quantity moved to the trailing).
- Selection mode and swipes are unchanged. `ListRow`'s selection branch already renders `trailing`.

### Fiche (US4; FR-025–FR-027)

*Amended 2026-12-23 by 028 (T2873): the page is `shopping-read-view.tsx`, with no edit form. `shopping-quantity-edits.ts` is now `application/direct-edit/shopping-edits.ts` (the edits) and `application/shopping/shopping-unit-choices.ts` (`unitChoiceFor`). The précision is a `DirectText`.*

- **Read view** (`item-read-view.tsx` `QuickActions`, shopping):
  - « Quantité »: the `QuantityControl` with the number field. Each change saves at once through `shopping-quantity-edits`;
  - for a lot product, the exact count with « 2 boîtes de 6 » under it;
  - « Précision »: a one-line `TextField` (placeholder « bio, le moins cher, une marque… »), saved on blur or Return. Over 80 characters, it shows a calm message and keeps the stored value;
  - then the existing « Dans le panier » button.
- **Edit form** (`ShoppingFields`, `item-detail-shared.ts`):
  - `ShoppingFieldValues` becomes `{ title, amount: string, unit: QuantityUnit, note: string }`;
  - `itemToShoppingValues` reads `shoppingQuantityOf`;
  - `shoppingValuesToPatch` returns `shoppingQuantityPatch` (D3 stamps the group as one);
  - the form uses the same `QuantityControl` and a « Précision » field.
- `item-read-model.ts` `creatorLine` for shopping: null. The quantity has its own control right below; showing it in the hero would say it twice.

### French strings (`fr.json`, additive; « tu », calm, real plurals)

| Key | Text |
|---|---|
| `shopping.quantity.label` | Quantité (or reuse `field.quantity`) |
| `shopping.precision.label` / `.placeholder` | Précision / bio, le moins cher, une marque… |
| `shopping.precision.tooLong` | 80 caractères au plus. |
| `shopping.quantity.invalid` | Écris un nombre entre 0,01 et 9 999, avec deux décimales au plus. |
| `shopping.unit.piece` | à la pièce |
| `shopping.unit.other` | Autre unité |
| `shopping.unit.spoken.{g,kg,ml,cl,l}_one/_other` | {count} gramme / grammes, kilogramme(s), millilitre(s), centilitre(s), litre(s) |
| `shopping.quantity.less` / `.more` | Retirer {step} / Ajouter {step} |
| `shopping.quantity.lotStep` | Passer à {count} |
| `shopping.quantity.announce` | Quantité : {value} |
| `shopping.lots_one` / `_other` | {count} boîte de {size} / {count} boîtes de {size} |
| `shopping.lots.spoken` | {count} {noun}, {lots} |
| `shopping.row.label` / `.labelWithPrecision` | {title}, quantité : {quantity} / {title}, quantité : {quantity}, {precision} |
| `shopping.add.merged` | {title} : {total} au total |
| `shopping.add.revived` | {title} : remis dans ta liste |
| `shopping.add.hint.merge` | Déjà dans ta liste : {before} → {after} |
| `shopping.add.hint.revive` | Dans le panier : il revient dans ta liste |
| `quickAdd.manual.shopping.withQuantity` | {name} · {quantity} |

`tests/unit/memories-growth/tone.test.ts` must stay green. Nothing guilt-inducing, no « Erreur ».

## Testing strategy

- **Unit** (`tests/unit/shopping/`):
  - release 1 tolerance;
  - units and steps (lots included);
  - `decimalText` / `parseNumberInput`;
  - `addQuantities` exactness: a property test that random sums in hundredths equal the decimal sum, so « 0,1 + 0,2 = 0,3 »;
  - `productNameKey`;
  - the **SC-003 corpus** (`tests/unit/shopping/corpus/typed.ts`, ≥ 60 entries: every form of FR-013 and guard of FR-014, the spec's examples, units in every spelling, « de » / « d' », NBSP, upper case);
  - the **SC-006 corpus** (`corpus/legacy.ts`, real-life texts: « 2 », « 1kg », « 500 g », « 1,5 L », « 75cl », « 2 paquets », « un peu », « le gros », « 1/2 », « x3 », long text) with 0 lost;
  - the **D4 round trip** (property);
  - the catalog (SC-004, no shared keys, compound heads, earliest-then-longest, the doc and the TS agree, the size budget);
  - `unitChoice`;
  - `rememberedUnits`;
  - `decideShoppingAdd`, with the **SC-005 property test** over random sequences of adds, checks, unit edits and deletes on one device: no add ever leaves two unchecked live lines with the same key, unit and compatible précision whose sum fits; every sum is exact. Overflow is an example test of its own, since it does create a second line by design;
  - the item fields and cross-type checks;
  - D3 group stamping (create and patch, a unit-only form save);
  - `shoppingQuantityOf` (D5, including an older build's later text);
  - the use cases with fakes (create, merge, revive, undo, the edits);
  - `format.ts` quantity functions;
  - `QuantityControl` (component test: steps, disabled −, chips, « Autre unité », announcements, labels).
- **Integration** (`tests/integration/shopping-quantities-sync.test.ts`, `eval "$(scripts/dev/test-db.sh shopping-quantities)"`):
  - a two-device round trip of the group;
  - concurrent edits win **together** (FR-030: « 2 g » never comes out of « 2 kg » and « 500 g »);
  - an older build's push without the keys keeps them on the server;
  - an older build's later `quantity`-only write is read by D5;
  - the server check refuses the fields on other types, out-of-bounds numbers, unknown units and « one without the other »;
  - migration `up` / `down` / `up` leaves pre-025 rows untouched;
  - `tests/unit/migration-item-type-fields-check.test.ts` reads the new migration as the latest items check;
  - `tests/integration/indexeddb-item-repository.test.ts` gains release 1's carry-over cases.
- **E2E** (390 × 844, `scripts/dev/e2e.sh <port> <spec…>`):
  - `shopping-quantities.spec.ts` (US1, offline, no network request, « Pastis 51 », « 7up »);
  - `shopping-list-quantities.spec.ts` (US2 and SC-008's layout: 30 lines, names up to 60 characters, every quantity whole and right-aligned, accessible names, the Panier);
  - `shopping-merge.spec.ts` (US3, offline: merge, other unit, « lait d'avoine », revive, the hints, undo);
  - `shopping-quantity-fiche.spec.ts` (US4: one tap per step SC-009, typing « 1,5 » / « 1.5 », clearing, − disabled, chips, invalid input, the form);
  - `shopping-legacy-quantities.spec.ts` (US5: legacy texts seeded through the sync API read as specified; a later `quantity`-only push reads as a whole);
  - `shopping-quantities-two-devices.spec.ts` (two offline adds → two lines, the next add merges into the oldest; concurrent edits converge together);
  - **`shopping-quantities-perf.spec.ts`** (`@perf`, SC-002): at 4× CPU (CDP `Emulation.setCPUThrottlingRate`), the put-forward chips show within 100 ms of the last keystroke, with zero requests (`page.on("request")`). SC-008's page-open check reruns `pages-perf` and `launch-perf`.
- **Affected existing e2e**:
  - `quick-add` (SC-002 taps, the « Courses » row);
  - `capture` and `today` (capture through quick add);
  - `lists`, `lists-calm` (« Œufs » seeded with « 12 » now reads « 2 boîtes de 6 », and its link name changes: covered by the `row()` change);
  - `item-detail`;
  - `search` (a match's meta);
  - `library-bulk-delete`;
  - `sync`, `sync-parallel` (`db/**`, `src/adapters/postgres/**` overrides).

  `tests/e2e/affected-map.json` gains an alias (small additive edit): `"shopping": ["shopping-*", "lists*", "quick-add*"]`, and the same for `"courses"` and `"quantity"`.

## Risks

| Risk | Mitigation |
|---|---|
| An older tab on the same device breaks on, or quarantines, a line a newer tab wrote | Release 1 and the gate |
| An older build shows nothing, or garbage, for a structured quantity | D4: the legacy text is always written, and round-trips (property test) |
| Number, unit and précision diverge under concurrent edits | D3 enforced in `items.ts`; integration test |
| The first-word rule picks an ingredient (« tarte aux pommes » → weight) | Compound heads in the catalog; a unit test per head; the owner reviews `catalog.md` |
| A misread quantity (« 4 saisons pizza » → 4) | The row always shows what it understood before adding; the corpus grows with every misread found |
| The catalog grows the shell bundle | The gzip budget test; the `import()` fallback |
| Duplicates from two offline devices | Accepted by the spec (decision 31); the next add merges into the oldest |
| The accessible-name change breaks e2e row lookups | `row()` matches `^{title}(, \|$)`; `lists-calm` and `lists` rerun |

## Build order

1. **Release 1** (T2501–T2504) merges alone; it can merge now. In parallel, the owner reviews `catalog.md` (T2509), and wave 1 (the pure quantity core, T2510–T2515) may run and merge, because nothing calls it.
2. **Gate** T2505.
3. **Release 2, wave 2**, three agents in parallel once the core is on `main`:
   - catalog and decision (T2516–T2519, after T2509);
   - data and sync (T2520–T2523);
   - presentation primitives (T2524–T2528).
4. **Release 2, wave 3**, two agents in parallel:
   - the add path (US1, US3);
   - show and edit (US2, US4, US5 UI).
5. **Polish**: two devices, perf, accessibility, docs, screenshots, rollout.

[tasks.md](tasks.md) fixes each agent's files and the interfaces between them.
