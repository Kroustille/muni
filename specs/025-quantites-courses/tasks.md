# Tasks: Quantités dans les courses (025)

**Input**: `/specs/025-quantites-courses/`

**Prerequisites**: 016 and 024 release 1 on `main` (they are). Design docs: [spec.md](spec.md), [plan.md](plan.md), [catalog.md](catalog.md).

**Task IDs**: **T2501–T2599** (the feature 025 band).
- `[P]` = can run in parallel (different files, no dependency).
- `[USn]` = user story.
- **Tests come first** and must fail before the task they cover.

**Two releases**:
1. Release 1 (T2501–T2504) merges alone.
2. **Nothing that writes the new item keys merges before the gate T2505.** Pure domain modules that nothing calls yet (T2510–T2519) may merge earlier.

**E2E rules**: the same as 020–024.
- Run through `scripts/dev/e2e.sh <port> <spec…>` (production build, its own database), viewport **390 × 844**.
- Seeding through the sync API needs a `page.reload()` before the device sees the data.
- Wait for the stored write (IndexedDB or outbox) before navigating, reloading or checking a second device.
- Offline steps use `context.setOffline(true)`, and assert that no request was made.
- Edits to the shared helpers (`list-row-helpers.ts`, `list-helpers.ts`, the quick-add helpers) are small and additive.

**Integration rules**: `eval "$(scripts/dev/test-db.sh shopping-quantities)"` for an isolated database. A file that fails once is rerun alone before concluding.

---

## Release 1 — stored rows keep what they don't know

- [x] T2501 [P] Write unit tests in `tests/unit/item-stored-tolerance.test.ts` (failing first):
  - a stored item with an unknown key and an unknown stamp reads without them (`get`, `query`);
  - `updateItem` on it succeeds;
  - `put` and `resolveRemote` keep the stored row's unknown keys and stamps;
  - the items push leaves a queued row with unknown keys in the outbox, and a build that knows the keys pushes it;
  - rows without unknown keys are unchanged, for every item type.
- [x] T2502 Implement [plan § Release 1](plan.md#release-1--stored-rows-keep-what-they-dont-know), depending on T2501:
  - `readStoredItem` and `unknownItemEntries` in `src/domain/item.ts`;
  - the tolerant reads and the carry-over writes in `src/adapters/indexeddb/item-repository.ts`;
  - the push skip in the items engine (`src/application/sync/engine.ts`).
- [x] T2503 [P] Add the carry-over cases to `tests/integration/indexeddb-item-repository.test.ts`: two repositories on one database, the « older » one built with a narrower known-field set.
- [x] T2504 Run `scripts/integrate-branch.sh`, then confirm CI is green on `main` and the deploy done. **Release 1 is live.**
- [x] T2505 **Release gate** (owner or orchestrator): release 1 is deployed and serving. The owner has reloaded Muni on each device and closed or reloaded every open tab. Record the date here before any task that writes the new keys merges. **Passed 2026-12-18**: release 1 (2cba127) serving; the owner reloaded every device and closed or reloaded every open tab.

---

## Release 2 — Phase 1: Setup

- [x] T2506 [P] Add the alias `"shopping"`, `"courses"` and `"quantity"` → `["shopping-*", "lists*", "quick-add*"]` to `tests/e2e/affected-map.json` (additive).
- [x] T2507 [P] Write the test corpora (data only, used by T2514 and T2516):
  - `tests/unit/shopping/corpus/typed.ts` (SC-003, ≥ 60 entries `{ text, name, hundredths, unit, read }`):
    - every form of FR-013 and every guard of FR-014;
    - « Pastis 51 », « 7up », « Yaourt 0 % », « 1/2 », « 500 g de farine », « 12000 g », « 0 pomme », « 1 000 g farine »;
    - every unit spelling, NBSP, upper case, « × »;
  - `tests/unit/shopping/corpus/legacy.ts` (SC-006): real-life texts such as « 2 », « 1kg », « 500 g », « 1,5 L », « 75cl », « 2 paquets », « x3 », « un peu », « le gros », « 1/2 », « 0 », a 120-character text, empty and blank.
- [x] T2508 [P] Write the fixtures `tests/unit/shopping/fixtures.ts`:
  - shopping items in every state: default, structured, legacy text only, legacy text newer than structured, checked, deleted;
  - stamps from two devices;
  - a fixed clock.
- [x] T2509 **Catalog review** (owner): read [catalog.md](catalog.md) and settle every row marked ⚠ (family, forms, lot). Record the date here. T2517 generates the TS catalog from the reviewed file only. **Reviewed 2026-12-18**: the owner accepted every row as proposed, ⚠ rows included (the remembered unit corrects a wrong first guess after one use), and the « pâte »/« pâté » clash. Quick add keeps the name as typed (no automatic capital).

---

## Release 2 — Phase 2: Quantity core (wave 1; pure domain, may merge before the gate)

- [x] T2510 [P] Write unit tests for `src/domain/units.ts` and `src/domain/shopping/quantity.ts` (failing first):
  - the unit list, families, steps and symbols;
  - `decimalText` (« 1,5 », « 0,25 », « 500 », no trailing zeros);
  - `parseNumberInput` (« , » and « . », bounds, 3 decimals refused, empty);
  - `addQuantities` exact (property: random hundredths) and null above 9999;
  - `stepQuantity` per unit;
  - lots: 1 → 6 → 12, − never below 6, − disabled where ≤ 0;
  - `lotsToBuy` (7 → 2, 12 → 2, 2–6 → 1, the default → null, a weight unit → null);
  - `isDefaultQuantity`.
- [x] T2511 Implement `units.ts` and `quantity.ts` per [plan § Domain modules](plan.md#release-2--domain-modules-pure-unit-tested). Depends on T2510.
- [x] T2512 [P] Write unit tests for `src/domain/shopping/product-name.ts`:
  - case, accents, « œ », « æ », apostrophes and hyphens;
  - spaces collapsed;
  - one trailing « s » / « x » per word;
  - the tokens split on apostrophes;
  - « Pommes » = « pomme », « Œufs » = « oeuf », « lait » ≠ « lait d'avoine ».
- [x] T2513 Implement `product-name.ts` on top of `entityNameKey`. Depends on T2512.
- [x] T2514 [P] Write unit tests for `src/domain/shopping/quantity-text.ts` (failing first):
  - 100 % of the SC-003 corpus;
  - 0 lost on the SC-006 corpus;
  - the D4 round trip `readLegacyQuantity(legacyQuantityText(q)) = q` as a property, including a précision that starts with a number;
  - `legacyQuantityText` outputs.
- [x] T2515 Implement `quantity-text.ts` ([plan § The reading grammar](plan.md#the-reading-grammar-quantity-textts)). Depends on T2511, T2513, T2514 and T2507.

---

## Release 2 — Phase 3: Foundation (wave 2; three agents in parallel, after T2515 is on `main`)

### Catalog and decision (pure domain)

- [x] T2516 [P] Write unit tests (failing first):
  - `findProduct`: SC-004 for every product (singular, plural, upper case, no accents); earliest start, then longest (« pomme de terre » beats « pomme »); first known word (« lait demi-écrémé », « Laits », « lait d'avoine » → liquid); compound heads (« tarte aux pommes », « sauce tomate », « jus de pomme », « yaourt à la fraise », « crème dessert », « thé glacé », « pâte feuilletée » vs « pâtes »); unknown « truc »;
  - no two ids share a form key;
  - `unitChoice`: the remembered unit first; the family order; « Autre unité » with the rest; an unknown product shows every unit, `piece` first; the current unit always visible; lot 6 for « œufs » only;
  - `catalog-size.test.ts` ≤ 15 KB gzip;
  - `grocery-catalog-doc.test.ts`: `catalog.md` and the TS agree.
- [x] T2517 Write `scripts/dev/grocery-catalog.mjs`, generate `src/domain/shopping/grocery-catalog.ts` from the **reviewed** `catalog.md`, and implement `product-lookup.ts`. Depends on T2509, T2513 and T2516.
- [x] T2518 [P] Write unit tests for `unit-memory.ts` and `shopping-add-decision.ts` (failing first):
  - the memory: latest stamp per key, defaults skipped, deleted items count, `createdAt` without a stamp;
  - the decision: merge (same unit; the default and `piece` alike; compatible précision; exact précision first, then the oldest); revive (latest `checkedStamp`; précision kept unless the add carries one); create (other unit, other précision, a sum above 9999, « lait d'avoine » vs « lait »);
  - the **SC-005 property test** over random sequences of adds, checks, unit edits and deletes.
- [x] T2519 Implement `src/domain/shopping/unit-memory.ts` and `src/domain/shopping/shopping-add-decision.ts`. Depends on T2511, T2513 and T2518.

### Data and sync (merges after the gate)

- [x] T2520 [P] Write unit tests (failing first):
  - the three fields are accepted on shopping items and refused on every other type (loop over `TYPE_SPECIFIC_FIELDS`); « both or none »; the bounds; unknown units;
  - the keys are omitted from the wire while null;
  - a stored pre-025 row reads them as null;
  - `shoppingQuantityOf` (D5): structured; legacy only; an older build's later text wins as a whole; equal stamps; no stamps;
  - `shoppingQuantityStamp`;
  - `shoppingQuantityPatch` writes the legacy text;
  - **D3 in `items.ts`**: `createItem` with a quantity stamps all four alike, and without one stamps none; `updateItem` changing only the unit (a form save) stamps all four alike; a title-only patch stamps no group field.
- [x] T2521 Implement [plan § Item fields](plan.md#item-fields-shopping-only), depending on T2511, T2515 and T2520:
  - in `src/domain/item.ts`: `Item`, `itemShape`, `itemWireSchema`, `FIELDS_BY_TYPE`, `TYPE_SPECIFIC_FIELDS`, `SNAKE`, `OMITTED_WHILE_NULL`, `NewItemInput`, `newItem`, `coalesceCatalogWireFields`, `restWithoutCatalog`, `withShoppingQuantityDefaults` and `SHOPPING_QUANTITY_FIELDS`;
  - `src/domain/shopping/item-quantity.ts`;
  - the `STAMPED_TOGETHER` group rule in `src/application/items.ts`.

  Then add the three null fields to every `Item` literal in the tests and fixtures (mechanical; about 30 files list `quantity: null`).
- [x] T2522 [P] Write the tests (failing first):
  - extend `tests/unit/migration-item-type-fields-check.test.ts` to read `NNNN_shopping_quantities.ts` as the latest items check;
  - `tests/integration/shopping-quantities-sync.test.ts` per [plan § Testing](plan.md#testing-strategy): a round trip; concurrent edits win together; an older build's push keeps the keys on the server; an older build's later `quantity` write; the server check; the migration `up` / `down` / `up`.
- [x] T2523 Write migration `db/migrations/NNNN_shopping_quantities.ts`, with the next free number at merge (0032 today), plus `db/migrations/index.ts`. Then regenerate `src/adapters/postgres/db-types.ts` and map the three columns in `src/adapters/postgres/item-repository.ts` (`toWire` omits them while null; `toRow`, `doUpdateSet`). Depends on T2521 and T2522.

### Presentation primitives

- [x] T2524 [P] Write unit tests in `tests/unit/i18n/quantity-format.test.ts` (failing first):
  - `formatQuantityFr`: NBSP, capital « L », « 1 L » at 1, `piece` from 2, nothing at the default, « 1 500 g »;
  - `formatRowQuantityFr`: lots, real plurals;
  - `spokenQuantityFr`: « 2 kilogrammes », « 1 litre », « 1,5 litre », « 75 centilitres », « 7 œufs, 2 boîtes de 6 »;
  - `unitChipLabel`;
  - `stepLabelFr`: « Ajouter 0,5 L », « Retirer 100 g », « Passer à 12 ».
- [x] T2525 Add the 025 keys to `src/i18n/fr.json` ([plan § French strings](plan.md#french-strings-frjson-additive-tu-calm-real-plurals); additive, no reordering) and implement the functions in `src/i18n/format.ts`. Depends on T2511 and T2524.
- [x] T2526 [P] Write the component test for `QuantityControl`:
  - steps and a disabled −;
  - chips with `aria-pressed`;
  - « Autre unité » reveals the rest;
  - the current unit always visible;
  - the number field commits on blur and Return;
  - the calm error;
  - the `role="status"` announcement;
  - 44 px targets;
  - labels.
- [x] T2527 Implement `src/components/shopping/quantity-control.tsx` (`IconButton`, `Chip`, `TextField`; no UI-kit change). Depends on T2525 and T2526.
- [x] T2528 Add the optional `linkLabel?: string` prop to `src/components/rows/ListRow.tsx` (`aria-label` on the row link; absent = unchanged), with a unit or component test. Change `row(page, title)` in `tests/e2e/list-row-helpers.ts` to match the link name by `^{title}(, |$)`.

---

## Release 2 — Phase 4: User Story 1 — Note a product with its quantity in one go (P1) 🎯 MVP

**Independent test**: `shopping-quantities.spec.ts`.

- [x] T2529 [US1] Write e2e `tests/e2e/shopping-quantities.spec.ts` (failing first), covering US1 scenarios 1–6:
  - offline, add « 2 kg pommes », « pommes 2kg », « 6 œufs », « lait x2 » (then the « L » chip), « 500 g de farine », « Pastis 51 » and « 7up »: each line has the expected name, number and unit, and no request is made;
  - + / − and « Autre unité »;
  - the field clears and keeps focus, and the « Ajoutés : » chips show the quantity;
  - under « Tout », the row shows what it understood and adds in one tap;
  - 016 SC-002 still takes 4 taps.
- [x] T2530 [US1] Write unit tests for `src/application/shopping/shopping-lines.ts` and `shopping-add.ts`, with fakes (failing first):
  - `loadShoppingAddContext` (deleted items feed the memory);
  - `previewShoppingAdd` (synchronous; the reading, the pinned quantity, the units, the hint);
  - `addShoppingProduct`: create, merge and revive in one write each, with one group stamp; the decision re-made on fresh data, so two quick adds in a row merge;
  - `undoShoppingAdd` restores `checked` and the quantity exactly.
- [x] T2531 [US1] Implement `shopping-lines.ts` and `shopping-add.ts`, and wire `getShoppingAdd()` in `src/composition/client.ts` (a small additive edit). Depends on T2517, T2519, T2521 and T2530.
- [x] T2532 [US1] Quick add, depending on T2527, T2531 and T2529:
  - in `quick-add-actions.ts`: `addShopping(text, pinned?)`; `addManual("shopping", …)` delegates to it, and `AddedShopping` carries `outcome`, `label` and `undo`;
  - `src/components/quick-add/shopping-quantity-row.tsx` under « Courses » (`QuantityControl` without the number field; the pin rule);
  - in `quick-add-sheet.tsx`: the context loads when the sheet opens; the reading; the reset after an add; the footer chips with the quantity;
  - in `quick-add-labels.ts`: `manualRowText` for shopping, and `itemMatchText` formatting the quantity;
  - the « Tout » row.

---

## Release 2 — Phase 5: User Story 2 — Read the list in the shop (P1)

**Independent test**: `shopping-list-quantities.spec.ts`.

- [x] T2533 [US2] Write e2e `tests/e2e/shopping-list-quantities.spec.ts` (failing first), covering US2 scenarios 1–5 and SC-008's layout:
  - 30 lines with names up to 60 characters at 390 px: every quantity's box is whole and inside its row, and every right edge is equal;
  - nothing at the default; « 3 »; « 1 L »;
  - « Œufs » 7 → « 2 boîtes de 6 », with the accessible name « Œufs, quantité : 7 œufs, 2 boîtes de 6 »;
  - the précision on the meta line;
  - the Panier keeps the quantity in `sourdine`, and unchecking brings it back unchanged;
  - selection mode and swipes unchanged.
- [x] T2534 [US2] Change four things, depending on T2521, T2525, T2528 and T2533:
  - `ShoppingRow.tsx`: the trailing quantity, the précision as meta, `linkLabel`, and `findProduct` memoized per title;
  - `list-view.ts` `metaParts` for shopping: the précision only;
  - `item-read-model.ts` `creatorLine` for shopping: null;
  - unit tests for `metaParts` and the row's labels.

---

## Release 2 — Phase 6: User Story 3 — Adding it again adds up (P1)

**Independent test**: `shopping-merge.spec.ts`.

- [x] T2535 [US3] Write e2e `tests/e2e/shopping-merge.spec.ts` (failing first), covering US3 scenarios 1–5, offline:
  - « lait 1 L » onto « Lait · 2 L » → one line at 3 L, « Lait : 3 L au total », and « Annuler » restores 2 L;
  - « lait d'avoine » → a second line;
  - « farine 1 kg » onto « Farine · 500 g » → two lines;
  - « beurre » with « Beurre » in the Panier → unchecked with the new quantity, « Beurre : remis dans ta liste », and « Annuler » restores it;
  - the row's hints before each add;
  - « Kinder Bueno » twice → « 2 »;
  - the toasts are announced.
- [x] T2536 [US3] In quick add, depending on T2532 and T2535:
  - the merge and revive hints on the row;
  - the undo toast (the app's `UndoToast`) after a merge or revive, with the « Annuler » path through `undoShoppingAdd`;
  - the screen-reader announcement.

---

## Release 2 — Phase 7: User Story 4 — Change a quantity in the fiche (P2)

**Independent test**: `shopping-quantity-fiche.spec.ts`.

- [x] T2537 [US4] Write e2e `tests/e2e/shopping-quantity-fiche.spec.ts` (failing first), covering US4 scenarios 1–5 and SC-009:
  - + on « Lait · 2 L » → 2,5 L in one tap, saved offline;
  - typing « 3 », « 1,5 » or « 1.5 »;
  - clearing the field → the default;
  - − disabled at 0,5 L;
  - a unit chip keeps the number, and the next quick add puts that unit first;
  - « abc », 10 000 and three decimals → a calm message, the quantity kept;
  - the précision saved on blur, and over 80 characters refused calmly;
  - « Œufs » 7 shows 7 with « 2 boîtes de 6 » under it;
  - the edit form saves the same group.
- [x] T2538 [US4] Write unit tests for `src/application/shopping/shopping-quantity-edits.ts`, with fakes (failing first): every function in [plan § Application](plan.md#release-2--application), one group stamp each, the reasons, and the number kept on a unit change.
- [x] T2539 [US4] Implement `shopping-quantity-edits.ts`, and wire `getShoppingQuantityEdits()` in `src/composition/client.ts` (a small additive edit). Depends on T2521 and T2538.
- [x] T2540 [US4] Change the fiche, depending on T2527, T2539 and T2537:
  - the read view (`item-read-view.tsx` `QuickActions`): the « Quantité » control with the number field, the lots under a lot product, and « Précision »;
  - the edit form: `ShoppingFields`, `itemToShoppingValues` and `shoppingValuesToPatch` in `item-detail-shared.ts`, and `ItemDetailForm.tsx`.

---

## Release 2 — Phase 8: User Story 5 — Nothing is lost from before (P2)

**Independent test**: `shopping-legacy-quantities.spec.ts`.

- [x] T2541 [US5] Write e2e `tests/e2e/shopping-legacy-quantities.spec.ts`, covering US5 scenarios 1 and 3:
  - lines seeded through the sync API with legacy texts « 2 », « 1kg », « 75cl », « 2 paquets » and « un peu » read « 2 », « 1 kg », « 75 cl », « 2 » + « paquets », and « un peu » as the précision;
  - a later push that writes only `quantity` (an older build's edit) over a structured line reads as a whole after a pull.

  (Scenario 2, the older build itself, is covered by T2501–T2503 and T2522: an e2e cannot run the previous build.)
- [x] T2542 [US5] Fix whatever T2541 reveals in the reading or display. If nothing, tick this task with « none needed ». — none needed.

---

## Release 2 — Phase 9: Polish and rollout

- [x] T2543 Write e2e `tests/e2e/shopping-quantities-two-devices.spec.ts`:
  - two devices offline each add « lait 1 L » → after sync, two lines, and the next add merges into the oldest;
  - one device changes the unit while the other merges → both converge on the later write, with number, unit and précision together.
- [x] T2544 Write `tests/e2e/shopping-quantities-perf.spec.ts`, tagged `@perf` (SC-002: the put-forward chips within 100 ms of the keystroke at 4× CPU, with no request). Rerun `pages-perf` and `launch-perf` for SC-008. Add the spec only once it passes, and record the measures in its header.
- [x] T2545 [P] Check accessibility:
  - axe on the list (quantities, Panier, selection), the fiche (read view and form) and quick add (« Courses » row with « Autre unité » open);
  - the screen-reader names and announcements;
  - 320 px and 200 % text.
- [x] T2546 [P] Add amendment notes and update the spec status:
  - 001: `data-model.md` (`quantity` and the three fields), spec FR-007 and « Shopping attributes »;
  - 016: `contracts/ui-routes.md` « Quick add », the shopping row, FR-033;
  - the 025 spec status.
- [x] T2547 Take and review screenshots (mobile light, mobile dark, desktop):
  - the shopping list with varied quantities, a précision, eggs and the Panier;
  - quick add under « Courses » (reading, « Autre unité » open, merge hint) and under « Tout »;
  - the merge toast;
  - the fiche read view and the edit form.
- [x] T2548 Run `scripts/integrate-branch.sh --checks-only --base main` and the affected e2e, then confirm full CI (including e2e) is green on `main`.
- [x] T2549 Do the rollout check after the deploy (owner or orchestrator, with the private operations notes; nothing server-specific in the repo):
  - the migration is applied;
  - no 4xx or 5xx on `/api/sync/pull` or push, and no quarantined item row;
  - the owner adds « 2 kg pommes » on the phone and sees it on the computer;
  - an old line still reads the same.

  **Server half checked 2026-12-18** (83b606e live): 0032 applied, app healthy, no errors in the app log, local affected e2e 84/84 and full CI green. The app keeps no request log, so 4xx answers on sync could not be read there. **Owner half confirmed 2026-12-22**: phone → computer, and an old line unchanged.

---

## Dependencies and order

- **Release 1**: T2501 → T2502; T2503; then T2504 → **T2505 (gate)**.
- **Setup**: T2506, T2507, T2508 at any time. T2509 (owner) before T2517.
- **Wave 1 (core)**:
  - T2510 → T2511;
  - T2512 → T2513;
  - T2514 → T2515 (needs T2511, T2513 and T2507).

  It may run alongside release 1.
- **Wave 2**, once T2515 is on `main`:
  - catalog: T2516 → T2517 (needs T2509); T2518 → T2519;
  - data: T2520 → T2521 → T2523 (with T2522);
  - presentation: T2524 → T2525; T2526 → T2527; T2528.

  The data branch merges only after T2505.
- **Wave 3**, once wave 2 is on `main`:
  - add path: T2529 → T2530 → T2531 → T2532 → T2535 → T2536;
  - show and edit: T2533 → T2534; T2537 → T2538 → T2539 → T2540; T2541 → T2542.
- **Polish**: after wave 3. T2549 after the deploy.

## Parallel areas (agents) and fixed interfaces

Each agent owns the files listed, and touches no other file except the shared ones named, with small additive edits. Signatures are fixed here; an agent that needs a change says so in its report instead of editing another area.

| Wave | Agent | Tasks | Files it owns |
|---|---|---|---|
| 0 | **stored-tolerance** | T2501–T2503 | `src/domain/item.ts` (`readStoredItem`, `unknownItemEntries` only), `src/adapters/indexeddb/item-repository.ts`, `src/application/sync/engine.ts`, `tests/unit/item-stored-tolerance.test.ts`, `tests/integration/indexeddb-item-repository.test.ts` |
| 1 | **quantity-core** | T2507, T2508, T2510–T2515 | `src/domain/units.ts`, `src/domain/shopping/{quantity,product-name,quantity-text}.ts`, `tests/unit/shopping/{units,quantity,product-name,quantity-text}.test.ts`, `tests/unit/shopping/corpus/*`, `tests/unit/shopping/fixtures.ts` |
| 2 | **catalog** | T2516–T2519 | `scripts/dev/grocery-catalog.mjs`, `src/domain/shopping/{grocery-catalog,product-lookup,unit-memory,shopping-add-decision}.ts`, their tests, `catalog-size.test.ts`, `grocery-catalog-doc.test.ts` |
| 2 | **data-sync** | T2520–T2523 | `src/domain/item.ts`, `src/domain/shopping/item-quantity.ts`, `src/application/items.ts`, `db/migrations/NNNN_shopping_quantities.ts`, `db/migrations/index.ts`, `src/adapters/postgres/{item-repository,db-types}.ts`, `tests/integration/shopping-quantities-sync.test.ts`, `tests/unit/migration-item-type-fields-check.test.ts`, and the `Item` literals in tests and fixtures |
| 2 | **presentation** | T2506, T2524–T2528 | `src/i18n/format.ts`, `src/i18n/fr.json` (shared, additive), `src/components/shopping/quantity-control.tsx`, `src/components/rows/ListRow.tsx` (one optional prop), `tests/e2e/list-row-helpers.ts` (`row()` only), `tests/e2e/affected-map.json`, their tests |
| 3 | **add-path** | T2529–T2532, T2535, T2536, T2544 | `src/application/shopping/{shopping-lines,shopping-add}.ts`, `src/application/quick-add/quick-add-actions.ts`, `src/components/quick-add/{quick-add-sheet.tsx,shopping-quantity-row.tsx,quick-add-labels.ts}`, `src/composition/client.ts` (`getShoppingAdd`, additive), e2e `shopping-quantities`, `shopping-merge`, `shopping-quantities-perf`, and `quick-add.spec.ts` if it needs updating |
| 3 | **show-edit** | T2533, T2534, T2537–T2542 | `src/components/rows/ShoppingRow.tsx`, `src/application/lists/list-view.ts`, `src/application/shopping/shopping-quantity-edits.ts`, `src/components/items/{item-read-view.tsx,item-read-model.ts,item-detail-shared.ts,ItemDetailForm.tsx}`, `src/components/fields/shopping-fields.tsx`, `src/composition/client.ts` (`getShoppingQuantityEdits`, additive), e2e `shopping-list-quantities`, `shopping-quantity-fiche`, `shopping-legacy-quantities`, and `lists-calm` / `lists` / `item-detail` if they need updating |

Polish (T2543, T2545–T2549) goes to the orchestrator or a fresh agent after wave 3.

### Interfaces fixed between areas

```ts
// quantity-core → everyone
// src/domain/units.ts
export const QUANTITY_UNITS: readonly ["piece", "g", "kg", "ml", "cl", "l"];
export type QuantityUnit = (typeof QUANTITY_UNITS)[number];
export type UnitFamily = "liquid" | "weight" | "piece";
export const FAMILY_UNITS: Record<UnitFamily, readonly QuantityUnit[]>;  // l,cl,ml · kg,g · piece
export const ALL_UNITS_ORDER: readonly QuantityUnit[];                     // piece,g,kg,ml,cl,l
export const UNIT_STEP_HUNDREDTHS: Record<QuantityUnit, number>;           // 100,10000,50,5000,1000,50
export const UNIT_SYMBOL: Record<Exclude<QuantityUnit, "piece">, string>;  // g,kg,ml,cl,L
// src/domain/shopping/quantity.ts
export type ShoppingQuantity = { hundredths: number; unit: QuantityUnit; note: string | null };
export const DEFAULT_QUANTITY: ShoppingQuantity;                 // { 100, "piece", null }
export const QUANTITY_MAX_HUNDREDTHS = 999_900;
export const PRECISION_MAX_LENGTH = 80;
export function isDefaultQuantity(q: ShoppingQuantity): boolean; // 100 piece; the note is ignored
export function addQuantities(a: ShoppingQuantity, b: ShoppingQuantity): ShoppingQuantity | null;
export function stepQuantity(q: ShoppingQuantity, direction: 1 | -1, lot: number | null): ShoppingQuantity | null;
export function decimalText(hundredths: number): string;
export function parseNumberInput(text: string):
  | { ok: true; hundredths: number }
  | { ok: false; reason: "empty" | "invalid" | "range" | "decimals" };
export function lotsToBuy(q: ShoppingQuantity, lot: number | null): number | null;
// src/domain/shopping/product-name.ts
export function productNameKey(name: string): string;
export function productNameTokens(name: string): string[];
// src/domain/shopping/quantity-text.ts
export function readTypedProduct(text: string): { name: string; quantity: ShoppingQuantity; read: boolean };
export function readLegacyQuantity(text: string | null): ShoppingQuantity;
export function legacyQuantityText(q: ShoppingQuantity): string | null;

// catalog → presentation, add-path, show-edit
// src/domain/shopping/grocery-catalog.ts
export type GroceryProduct = { id: string; forms: readonly string[]; family: UnitFamily; lot?: number };
// src/domain/shopping/product-lookup.ts
export function findProduct(name: string): GroceryProduct | null;
export function unitChoice(input: { name: string; remembered: QuantityUnit | null; current: QuantityUnit | null }):
  { putForward: QuantityUnit[]; others: QuantityUnit[]; lot: number | null };
// src/domain/shopping/unit-memory.ts
export type UnitMemoryEntry = { name: string; quantity: ShoppingQuantity; stamp: string | undefined; createdAt: string };
export function rememberedUnits(entries: readonly UnitMemoryEntry[]): ReadonlyMap<string, QuantityUnit>;
// src/domain/shopping/shopping-add-decision.ts
export type ShoppingLine = { id: string; name: string; checked: boolean; createdAt: string;
  checkedStamp: string | undefined; quantity: ShoppingQuantity };
export type ShoppingAddDecision =
  | { kind: "merge"; line: ShoppingLine; next: ShoppingQuantity }
  | { kind: "revive"; line: ShoppingLine; next: ShoppingQuantity }
  | { kind: "create" };
export function decideShoppingAdd(lines: readonly ShoppingLine[],
  add: { name: string; quantity: ShoppingQuantity }): ShoppingAddDecision;

// data-sync → add-path, show-edit
// src/domain/item.ts: Item gains quantityHundredths: number | null; quantityUnit: QuantityUnit | null; quantityNote: string | null
export const SHOPPING_QUANTITY_FIELDS: readonly ["quantityHundredths", "quantityUnit", "quantityNote", "quantity"];
// src/domain/shopping/item-quantity.ts
export function shoppingQuantityOf(item: Item): ShoppingQuantity;
export function shoppingQuantityStamp(item: Item): string | undefined;
export function shoppingQuantityPatch(q: ShoppingQuantity):
  Pick<ItemPatch, "quantityHundredths" | "quantityUnit" | "quantityNote" | "quantity">;
// items.ts: any create or patch touching a field of SHOPPING_QUANTITY_FIELDS stamps all four with one stamp.

// presentation → add-path, show-edit
// src/i18n/format.ts
export function formatQuantityFr(q: ShoppingQuantity): string | null;
export function formatRowQuantityFr(q: ShoppingQuantity, lot: number | null): string | null;
export function spokenQuantityFr(q: ShoppingQuantity, product: GroceryProduct | null): string | null;
export function unitChipLabel(unit: QuantityUnit): string;
export function stepLabelFr(q: ShoppingQuantity, direction: 1 | -1, lot: number | null): string;
// src/components/shopping/quantity-control.tsx
export type QuantityControlProps = {
  value: ShoppingQuantity;
  units: { putForward: QuantityUnit[]; others: QuantityUnit[] };
  lot: number | null;
  onChange(next: ShoppingQuantity): void;
  numberField?: { onCommit(text: string): void; error?: string };
  testId?: string;
};
// src/components/rows/ListRow.tsx: ListRowProps gains linkLabel?: string

// add-path (application; client.ts getShoppingAdd())
export type ShoppingAddContext = { lines: readonly ShoppingLine[]; memory: ReadonlyMap<string, QuantityUnit> };
export type ShoppingAddPreview = { name: string; quantity: ShoppingQuantity; read: boolean;
  units: { putForward: QuantityUnit[]; others: QuantityUnit[] }; lot: number | null; decision: ShoppingAddDecision };
export type ShoppingUndo = { itemId: string; checked: boolean; quantity: ShoppingQuantity };
export type ShoppingAddResult = { outcome: "created" | "merged" | "revived"; item: Item;
  total: ShoppingQuantity; undo: ShoppingUndo | null };
loadShoppingAddContext(): Promise<ShoppingAddContext>;
previewShoppingAdd(ctx: ShoppingAddContext, text: string, pinned?: ShoppingQuantity | null): ShoppingAddPreview;
addShoppingProduct(input: { name: string; quantity: ShoppingQuantity }): Promise<ShoppingAddResult>;
undoShoppingAdd(undo: ShoppingUndo): Promise<void>;

// show-edit (application; client.ts getShoppingQuantityEdits())
setShoppingQuantity(id: string, q: ShoppingQuantity): Promise<Item>;
stepShoppingQuantity(id: string, direction: 1 | -1): Promise<Item | null>;
setShoppingUnit(id: string, unit: QuantityUnit): Promise<Item>;
setShoppingNumber(id: string, text: string): Promise<{ ok: true; item: Item } | { ok: false; reason: "invalid" | "range" | "decimals" }>;
setShoppingPrecision(id: string, text: string): Promise<{ ok: true; item: Item } | { ok: false; reason: "tooLong" }>;
```

## Parallel opportunities

- Release 1 (T2501–T2503) alongside wave 1 (T2510–T2515), the setup (T2506–T2508) and the owner's catalog review (T2509).
- Wave 2: catalog, data-sync and presentation in three worktrees.
- Wave 3: add-path and show-edit in two worktrees. Their only shared file is `src/composition/client.ts`: two additive getters, a trivial merge.
- Polish: T2545 and T2546 alongside T2543 and T2544.
