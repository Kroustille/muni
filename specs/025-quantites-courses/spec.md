# Feature Specification: Quantités dans les courses — combien, et dans quelle unité

**Feature directory**: `specs/025-quantites-courses/`

**Feature Branch**: `025-quantites-courses`

**Created**: 2026-12-17

**Status**: Built on 2026-12-18 (« Construite »): every task is done and live; the owner confirmed the rollout check T2549 on 2026-12-22. The owner locked the product decisions and the spec's proposals on **2026-12-17** ([Clarifications](#clarifications)). Deviations kept from the build: quick add's « Annuler » sits in the sheet's footer while it is open and moves to the app's undo toast on close; `items.ts` derives the structured fields from a patch naming only the legacy `quantity` text, and fills the rest of a patch naming any structured field (« changed » judged on the quantity read); `quantityNote` is trimmed and a blank one is refused in the domain and wire schemas (the DB check does not refuse it); the i18n layer may now import the domain.

If the change needs a schema migration, it takes the **next free migration number at merge time** (**0032** today, after 024's 0031). If an IndexedDB index or store is needed, it takes the next IndexedDB version (**14** today).

**Input**: The owner, in their words: « permettre de mettre des quantités sur les produits de la liste de courses avec certaines unités comme des kg, gramme ou litre, en fonction du type de produit (je ne vais pas acheter 1kg de lait ni 1L de chou de bruxelles) ».

**Depends on**: **001** foundation (shopping item: name, quantity, checked, one list; offline store, per-field HLC LWW, soft delete and undo); **016** « Aube » (quick add and its « Courses » chip, FR-022 chaining, the list rows, read-mode single-field writes FR-033, toasts, 44 px targets); **023** (pages open from the device; an older build can run until it reloads); 024 release 1 (the tolerant item reader: unknown wire keys never break an older build).

**Amends**:

| Spec item | What 025 changes |
|---|---|
| 001 FR-007, key entity « Shopping attributes » | The free-text quantity becomes a **number**, an optional **unit** from a fixed list, and a free-text **précision** (FR-001 to FR-006). |
| 016 FR-020, FR-022, ui-routes « Quick add » | The « Ajouter aux courses » row reads a quantity typed with the name, shows it, and offers − / + and the units before adding. Adding the same product **merges** into the existing line (FR-012 to FR-020). |
| 016 shopping row (`ShoppingRow`) | The quantity leaves the meta line and sits **at the right**, aligned (FR-021 to FR-024). |
| 016 FR-033 (read-mode single-field writes) | The shopping item's read view gains the quantity control (FR-025). |

## Clarifications

### Session 2026-12-17 (the owner, locked)

| # | Topic | Decision |
|---|---|---|
| 1 | **Units** | **Number alone** (à la pièce), **g, kg, ml, cl, L**. No containers (paquet, boîte, bouteille, pot) for now; the owner will see with use. |
| 2 | **Numbers** | Decimals with the French comma (« 1,5 kg », « 0,5 L »). **No fractions.** |
| 3 | **Conversion** | **None.** 1000 g stays 1000 g. |
| 4 | **Units that fit** | The units that fit the product are **put forward**. The others stay reachable. **Never a hard block.** |
| 5 | **Knowing the product** | (a) A **built-in list** of about 200 common French grocery products, each in a family: **liquid** (L, cl, ml), **by weight** (kg, g), **by the piece** (number alone). (c) Muni **remembers the unit last used** for a product name and puts it first next time. An unknown product offers every unit, number alone first. |
| 6 | **Matching names** | Case, accents and plural are ignored. **The first known word counts**: « lait demi-écrémé », « Laits », « lait d'avoine » → liquid. |
| 7 | **Remembered units** | They **sync** across devices. |
| 8 | **Quick add** | It understands a quantity typed with the name: « 2 kg pommes », « pommes 2kg », « 6 œufs », « lait x2 ». Before adding, it **shows what it understood**, with **− / +** and the **units**, so a correction is quick. |
| 9 | **The item's fiche** | A number field with **− / +**, then the units as **chips**. − / + exist **only in the fiche and at add time**, never on the list row. |
| 10 | **Steps** | **1** for number alone, **100** for g, **0,5** for kg and L, **10** for cl. Typing the number always works. |
| 11 | **Default** | A product without a quantity counts as **1, with no unit, and shows nothing** (« Kinder Bueno » is one packet). A quantity with a unit shows even at 1 (« 1 L »). A number alone shows from 2 (« 3 »). |
| 12 | **Merging** | Adding a product whose name is **exactly the same** (after case, accent and plural) as an unchecked line **with the same unit** adds up the quantities (lait 2 L + 1 L → 3 L) and says so. « Lait » and « lait d'avoine » never merge. **Different units** (500 g and 1 kg, or 2 and 500 g) give **two lines**, with no conversion. |
| 13 | **Already bought** | Adding a product that matches a **checked** line **unchecks it** and **replaces its quantity** with the new one. |
| 14 | **The row** | The quantity sits **at the right, aligned**, easier to read in the shop. |
| 15 | **Writing** | Capital « L », a non-breaking space between number and unit: « 500 g », « 1,5 L ». |
| 16 | **Partial purchase** | Not handled. The owner edits the quantity by hand. |
| 17 | **Existing quantities** | Converted where understood (« 2 », « 1kg », « 500 g », « 1,5 L », « 75cl »). What is not understood (« un peu », « le gros ») is **kept as the précision**. |
| 18 | **Précision** | A free-text field next to the quantity (« bio », « le moins cher », « marque X »), shown after the quantity. |
| 19 | **Eggs** | Sold by **boxes of 6**. The exact count is stored (7 œufs), + moves by 6, and the row shows the **boxes to buy** (7 → « 2 boîtes de 6 », 12 → « 2 boîtes de 6 »). The exact count stays in the fiche and for screen readers. The catalog carries an optional **lot size** per product; only eggs get one now. |
| 20 | **Next specs** | Recipe ingredients get the same units right after this spec. « Ajouter les ingrédients d'une recette aux courses » is a later, separate spec. Sorting by aisle is later too. |

### Session 2026-12-17, second round (the owner, locked)

The spec's proposals, all accepted:

| # | Topic | Decision |
|---|---|---|
| 21 | **− / + in quick add** | Only under the « Courses » chip. Under « Tout », the row shows what it understood and adds in one tap. |
| 22 | **Numbers in names** | FR-014 as written: a trailing bare number (« Pastis 51 »), a number glued to letters (« 7up »), « % », fractions and out-of-bounds numbers stay in the name. |
| 23 | **Step for ml** | 50. |
| 24 | **Eggs** | + and − snap to multiples of 6 (1 → 6 → 12), − stops at 6; 2 to 6 eggs read « 1 boîte de 6 »; the default still shows nothing. |
| 25 | **Other lot products** | None in this spec (yaourts, packs d'eau, bières maybe later). |
| 26 | **Précision on the row** | On the line under the name; after the quantity in the fiche and the accessible name. |
| 27 | **Different précisions** | Two lines. A merge keeps the one précision there is. |
| 28 | **Re-adding a default product** | « Kinder Bueno » twice makes « 2 », told with « Annuler ». |
| 29 | **Bounds** | At most 9999, 2 decimals; précision at most 80 characters. |
| 30 | **« Number alone » chip** | « à la pièce ». |
| 31 | **Two offline adds of one product** | Sync never merges lines; two lines may appear, and the next add merges into the oldest. |

### Interpretation (follows from the answers; the owner can veto any line)

- **« The same product »** means the same **normalized name**: lower case, no accents, « œ » read as « oe », spaces collapsed, and each word's plural reduced (« Pommes » = « pomme », « Œufs » = « oeuf »). The **whole** name must match for a merge. The catalog family, on the other hand, comes from the first known word (decision 6).
- **Where the family comes from, in order**: the unit remembered for this exact normalized name, then the catalog entry found in the name (the one that starts earliest; at the same start, the longest, so « pomme de terre » beats « pomme »), then « unknown ».
- **Which units come first**: the remembered unit, then the family's units in the order above, then **« Autre unité »**, which reveals the rest. For an unknown product, every unit shows: number alone, g, kg, ml, cl, L.
- **What is remembered**: the unit of the last line saved for that name with a quantity **other than the default**. Adding « lait » alone (1, no unit) does not erase the memory that « lait » is bought in L. « Number alone » is a unit like the others and is remembered too. A remembered unit never applies itself: it is only put first.
- **Merging and the précision**: a merge keeps the existing line's précision. If the existing line has none, it takes the new one. If both have one and they differ, the two stay **separate lines** (« lait · bio » and « lait · le moins cher » are two purchases).
- **Which line a new add goes to**: an unchecked line with the same name, unit and compatible précision first (merge, decision 12); else the most recently checked line with the same name (revive, decision 13: unchecked, its quantity and unit replaced, its précision kept unless the add carries one); else a new line.
- **Eggs**: the box count is `ceil(count / 6)`. On a lot product, + goes to the **next multiple of 6** (1 → 6 → 12) and − to the previous one, never below 6. The default (1, no unit) still shows nothing. A lot product with a unit (« 500 g d'œufs ») has no box display.
- **Quick add, « Tout » and « Courses »**: the reading applies to the « Ajouter aux courses » row only; the other rows (catalogs, souvenir, idea) keep the raw text. Under the « Courses » chip (the chip quick add opens on from the shopping list), the row shows − / + and the units. Under « Tout », it shows what it understood (« Pommes · 2 kg ») and adds in one tap; a correction goes through the « Courses » chip or the fiche.

## User Scenarios & Testing

### User Story 1 — Note a product with its quantity in one go (Priority: P1)

In quick add on « Courses », the owner types « 2 kg pommes ». The row reads « Pommes · 2 kg », with − / + and the chips « kg · g · Autre unité ». They press Return: « Pommes » is added with 2 kg, the field clears, and they type « lait x2 »: the row reads « Lait · 2 », with « L · cl · ml » put forward. They tap « L »: « Lait · 2 L ». Return. Then « Pastis 51 »: the name stays « Pastis 51 », with no quantity.

**Why this priority**: this is the request: a quantity, in the unit that fits, without slowing the capture.

**Independent test**: offline, add « 2 kg pommes », « pommes 2kg », « 6 œufs », « lait x2 », « 500 g de farine », « Pastis 51 » and « 7up » from quick add. Each line has the expected name, number and unit, and no network request is made.

**Acceptance scenarios**:

1. **Given** quick add on « Courses », **When** the owner types a name with a quantity in one of the understood forms (FR-013), **Then** the row shows the name and the quantity it understood, written as on the list, before anything is added.
2. **Given** the row shows a quantity, **When** the owner taps + or −, or a unit chip, or « Autre unité » then another unit, **Then** the quantity changes by the step of its unit (FR-009), the typed text is left alone, and Return or a tap on the row adds the line with the shown quantity.
3. **Given** a known product (« lait »), **When** the row shows, **Then** its family's units come first; for an unknown product, every unit shows, number alone first; for a product with a remembered unit, that unit comes first.
4. **Given** a name with a number that is not a quantity (« Pastis 51 », « 7up », « Yaourt 0 % »), **When** the row shows, **Then** the name keeps the number and the quantity stays the default (FR-014).
5. **Given** a line was added, **When** the field clears, **Then** the quantity controls reset to the default, the field keeps focus, and the « Ajoutés : » footer shows « Pommes · 2 kg » (016 FR-022).
6. **Given** a typed quantity out of bounds (0, « 12000 g ») or a fraction (« 1/2 »), **When** the row shows, **Then** it is not read as a quantity and stays in the name, so nothing is silently changed.

---

### User Story 2 — Read the list in the shop (Priority: P1)

In the shop, the list reads like a ticket: the names at the left, the quantities aligned at the right, « 2 kg », « 1,5 L », « 3 », « 2 boîtes de 6 ». « Kinder Bueno » shows no quantity. A précision « bio » sits under « Pommes ». Checked lines keep their quantity, greyed in the « Panier ».

**Why this priority**: the quantity exists to be read at a glance while shopping.

**Independent test**: with 30 lines of varied quantities and names up to 60 characters, at 390 px, every quantity is whole and right-aligned, no quantity is cut, and a screen reader reads « Pommes, quantité : 2 kilogrammes ».

**Acceptance scenarios**:

1. **Given** a line with a unit, **When** the list shows it, **Then** the quantity shows at the right, in French notation with a non-breaking space (« 1,5 L », « 500 g »), even at 1 (« 1 L »).
2. **Given** a line at the default (1, no unit), **When** the list shows it, **Then** no quantity shows. A number alone from 2 shows bare (« 3 »).
3. **Given** a line « œufs » with 7, **When** the list shows it, **Then** it reads « 2 boîtes de 6 », and its accessible name reads « Œufs, quantité : 7 œufs, 2 boîtes de 6 ».
4. **Given** a line with a précision, **When** the list shows it, **Then** the précision shows on the line under the name (FR-023).
5. **Given** a checked line, **When** it moves to the « Panier », **Then** it keeps its quantity, in `sourdine`, and unchecking it brings it back unchanged.

---

### User Story 3 — Adding it again adds up (Priority: P1)

« Lait · 2 L » is on the list. On the bus, offline, the owner adds « lait 1 L »: Muni says « Lait : 3 L au total » and the list still has one « Lait » line, now 3 L. Later they add « lait d'avoine »: a second line. They add « farine 1 kg » while « Farine · 500 g » is there: two lines. Last week's « Beurre » is in the « Panier »: adding « beurre » brings it back to the list with the new quantity.

**Why this priority**: without it, a quantity list fills with duplicates and the totals are wrong.

**Independent test**: in an offline session, run the five adds above and check the lines, quantities, messages and undo.

**Acceptance scenarios**:

1. **Given** an unchecked line with the same name and the same unit, **When** the owner adds the product with a quantity, **Then** the quantities add up on that line, in one write, and a calm message says the new total (« Lait : 3 L au total »), with « Annuler » that restores the previous quantity.
2. **Given** an unchecked line with the same name and another unit, **When** the owner adds, **Then** a second line is created and nothing is converted.
3. **Given** a name that only starts the same (« lait » and « lait d'avoine »), **When** the owner adds, **Then** they never merge.
4. **Given** a checked line with the same name, and no unchecked line to merge into, **When** the owner adds, **Then** that line is unchecked and takes the new quantity and unit, and the message says « Beurre : remis dans ta liste ».
5. **Given** quick add, **When** the typed product would merge or revive a line, **Then** the row says so before adding (« Déjà dans ta liste : 2 L → 3 L »).

---

### User Story 4 — Change a quantity in the fiche (Priority: P2)

The owner opens « Lait » from the list. The fiche shows « Quantité » with − « 2 » +, then the chips « L · cl · ml · Autre unité », then « Précision ». One tap on + makes it 2,5 L. They type « 3 » directly: 3 L.

**Why this priority**: the fiche is where a quantity is corrected; quick add already covers the common case.

**Acceptance scenarios**:

1. **Given** the item's read view, **When** the owner taps + or −, **Then** the quantity changes by its unit's step and is saved at once, offline, as a single-field write (016 FR-033).
2. **Given** the number field, **When** the owner types « 1,5 » or « 1.5 », **Then** it saves 1,5. When they clear the field, the line returns to the default (1, no unit).
3. **Given** a value that would reach 0 or less, **When** the owner taps −, **Then** − is disabled at that point; the line is never removed by −.
4. **Given** a unit chip, **When** the owner picks another unit, **Then** the number stays as it is (no conversion) and the new unit is remembered for this name.
5. **Given** an invalid number (« abc », 10 000, three decimals), **When** the owner leaves the field, **Then** a calm message shows under it and the previous quantity is kept.

---

### User Story 5 — Nothing is lost from before (Priority: P2)

The owner's list holds lines from before 025: « 2 », « 1kg », « 75cl », « un peu ». After the update, they read « 2 », « 1 kg », « 75 cl », and « un peu » shows as the précision. Their old iPad, still on the previous build for a day, keeps showing and editing the list without errors.

**Acceptance scenarios**:

1. **Given** a free-text quantity, **When** 025 reads it, **Then** it becomes a number and unit if the whole text is understood, or a number with the rest as précision if only its start is (« 2 paquets » → 2, précision « paquets »), or is kept verbatim as précision otherwise.
2. **Given** an older build, **When** it reads, shows or edits a line a 025 device changed, **Then** it shows a readable quantity, raises no error, and loses no field.
3. **Given** an older build edits a line's free-text quantity, **When** a 025 device syncs it, **Then** the 025 device reads it by the rule of scenario 1, and the later write wins as a whole.

### Edge cases

- **Two devices add the same product offline**: after sync, two lines may exist; sync never merges lines by itself (no write is ever dropped). The next add merges into the oldest one.
- **A merge on one device while another edits the same line's quantity**: the later write wins, as for every field. Number, unit and précision win **together** (FR-030), so « 2 g » can never come out of « 2 kg » and « 500 g ».
- **Changing the unit keeps the number**: 500 g switched to kg reads 500 kg; the owner fixes it. Nothing is converted, by decision.
- **Sums**: 0,1 + 0,2 kg reads « 0,3 kg », never « 0,30000000000000004 kg ». A sum above the maximum keeps two lines.
- **Long names**: the name wraps or cuts with « … »; the quantity is never cut.
- **Unknown words**: « chou de bruxelles » is in the catalog by weight; « truc » is unknown and offers every unit. No suggestion ever blocks a unit.
- **Selection mode and swipes** on the list behave as today; the quantity column hides nothing they need.
- **Search** (list search and « Chercher dans tout Muni ») matches names as today; quantities never match.

## Requirements

### Functional requirements

**The quantity**

- **FR-001**: A shopping item MUST hold a **quantity**: a number, an optional **unit**, and an optional **précision** (free text, at most 80 characters). Without a quantity, the item counts as 1 with no unit.
- **FR-002**: The units MUST be exactly: **number alone**, **g**, **kg**, **ml**, **cl**, **L**. The vocabulary MUST live in the domain, apart from shopping, so recipe ingredients can use it next.
- **FR-003**: The number MUST be greater than 0, at most **9999**, with at most **2 decimals**. Input MUST accept « , » and « . » as the decimal mark. Fractions are not numbers.
- **FR-004**: A quantity MUST be written in French notation with a non-breaking space between number and unit, capital « L », no trailing zeros (« 1,5 L », « 0,25 kg », « 500 g »), through `src/i18n/format.ts`.
- **FR-005**: Nothing MUST ever convert between units.
- **FR-006**: Adding up two quantities MUST be exact to 2 decimals.

**Knowing the product**

- **FR-007**: Muni MUST ship a **catalog** of about 200 common French grocery products, each with its family (liquid, by weight, by the piece), the singular and plural forms it answers to, and an optional **lot size** (6 for eggs, none for the others in this spec). Each entry MUST have a stable id, so an **aisle** can be added later without renaming anything. The catalog is part of the app: no network, offline from install.
- **FR-008**: Muni MUST find a product's family by the rule in [Interpretation](#interpretation-follows-from-the-answers-the-owner-can-veto-any-line), ignoring case, accents and plural, and MUST order the units the same way everywhere (quick add, fiche).
- **FR-009**: The − / + steps MUST be: number alone **1**, g **100**, kg **0,5**, ml **50**, cl **10**, L **0,5**; on a lot product with number alone, the next or previous multiple of the lot. − MUST be disabled where the result would be 0 or less.
- **FR-010**: Muni MUST remember, per normalized product name, the unit last used with a non-default quantity, and MUST sync that memory across devices (per-name LWW).
- **FR-011**: A unit that does not fit the product MUST always stay reachable behind « Autre unité », never refused.

**Adding**

- **FR-012**: Every place that adds a shopping item from text (quick add, and the Aujourd'hui capture through it) MUST read the quantity by the same rule (FR-013, FR-014).
- **FR-013**: These forms MUST be read as a quantity: a **leading number**, with or without a unit (« 6 œufs », « 2 kg pommes », « 1,5 L lait »); a **trailing number glued to or followed by a unit** (« pommes 2kg », « lait 1,5 L »); a **multiplier** at the start or end (« x2 », « ×2 », « 2x »). Units are read in their usual spellings (g, gr, gramme(s), kg, kilo(s), ml, cl, l, L, litre(s)). « de » or « d' » after a unit is dropped (« 500 g de farine » → « farine »).
- **FR-014**: These MUST stay in the name: a **trailing bare number** (« Pastis 51 »), a number **glued to letters** (« 7up »), a number followed by « % », a fraction, and any number out of FR-003's bounds. Only one quantity is read per entry.
- **FR-015**: Before adding, quick add MUST show the understood name and quantity on the « Ajouter aux courses » row. Under the « Courses » chip, the row MUST offer − / +, the put-forward unit chips and « Autre unité ». Return adds with the shown quantity.
- **FR-016**: After an add, the field MUST clear and keep focus, the controls reset, and the footer list the added line with its quantity (016 FR-022). The number of taps of 016 SC-002 MUST not grow.

**Merging**

- **FR-017**: An add MUST merge into an unchecked line with the same normalized name, the same unit and a compatible précision: one write that adds up the numbers.
- **FR-018**: Failing that, an add MUST revive the most recently checked line with the same normalized name: unchecked, its number and unit replaced by the add's.
- **FR-019**: Otherwise, the add MUST create a line. Different units or different précisions never merge.
- **FR-020**: A merge or a revival MUST be told in a calm message with « Annuler », which restores the line exactly, and announced to screen readers. Quick add MUST tell it on the row before the add.

**The list row**

- **FR-021**: The shopping row MUST show the quantity **at the right**, in a column aligned across rows (tabular figures), never cut, and nothing at the default.
- **FR-022**: On a lot product with number alone above 1, the row MUST show the lots to buy (« 1 boîte de 6 », « 2 boîtes de 6 »), with real plurals.
- **FR-023**: The précision MUST show on the meta line under the name.
- **FR-024**: The row's accessible name MUST include « quantité : » with units spelled out (« 2 kilogrammes », « 75 centilitres », « 7 œufs, 2 boîtes de 6 »). The row MUST have no − / +.

**The fiche**

- **FR-025**: The read view and the edit form MUST show « Quantité »: − , the number field, +, then the unit chips (put-forward first, then « Autre unité »), then « Précision ». In the read view, each change saves at once.
  *Amended 2026-12-23 by [028](../028-edition-directe/spec.md) (FR-040): the edit form goes. « Quantité » and the unit chips stay as they are, without a toast. A précision is a text touched where it is read, saved on leaving with « Annuler » in a toast; an empty one is « + Précision ». The name is touched the same way, and a quantity typed in it stays in the name, as in the form. The « Annuler » of a précision puts back that précision only, with one stamp for the group (FR-030): a number or a unit changed since stays.*
- **FR-026**: − / + and each chip MUST be at least 44 × 44 px, labelled (« Retirer 0,5 L », « Ajouter 0,5 L »), and the new value announced.
- **FR-027**: The fiche MUST show the exact count of a lot product (« 7 »), with the lots under it (« 2 boîtes de 6 »).

**Existing data and older builds**

- **FR-028**: Every pre-025 free-text quantity MUST be read as in User Story 5, scenario 1, by one deterministic rule shared with FR-013, so two devices reading the same text agree. No pre-025 text MUST ever be lost.
- **FR-029**: An older build MUST keep reading, showing and editing shopping lines without errors or lost fields while 025 devices write them, and MUST keep showing a readable quantity. A quantity an older build writes MUST be read by FR-028. *(How the old field stays in step is the plan's choice.)*
- **FR-030**: Number, unit and précision MUST be written and win together under per-field LWW (one stamp), as 024 did for `status` and `realizedOn`.
- **FR-031**: Everything in this spec MUST work offline (add, merge, revive, edit, suggestions) and converge after sync.

### Key entities

- **Shopping item (001)**: gains a quantity (number, unit or none, précision). The free-text quantity of older builds stays readable during the transition.
- **Unit**: a fixed list (number alone, g, kg, ml, cl, L), each with its symbol, spoken name, singular and plural, and step. Shared with recipe ingredients next.
- **Catalog product**: stable id, canonical name, the forms it answers to, family, optional lot size. Ships with the app; room for an aisle later.
- **Remembered unit**: per user, a normalized product name and the unit last used. Synced, LWW per name.

## Success Criteria

- **SC-001**: Adding « 2 kg pommes » takes **one entry**: typing, then Return or one tap, with the right name, number and unit, offline.
- **SC-002**: The put-forward units show with the row, **within 100 ms** of the keystroke at 4× CPU, with **no network request**.
- **SC-003**: On a fixed corpus of at least 60 entries (the forms of FR-013 and FR-014, including « Pastis 51 », « 7up », « Yaourt 0 % », « 1/2 », « 500 g de farine »), the reading matches the expected name and quantity for **100 %** of them.
- **SC-004**: Every catalog product is found in its singular and plural, with any case and with or without accents.
- **SC-005**: In a property test over sequences of adds, checks and edits on one device, no add ever creates a second unchecked line with the same normalized name, unit and précision, and every sum is exact to 2 decimals.
- **SC-006**: Every pre-025 quantity in a corpus of real-life texts is either converted with the same meaning or kept verbatim as précision: **0 lost**.
- **SC-007**: An older build and a 025 build editing the same lines raise **no error** and lose **no field**.
- **SC-008**: At 390 px with 30 lines and names up to 60 characters, every quantity is whole and right-aligned; the list stays within 016's performance budgets and 023's page-open times, and the catalog adds at most **15 KB** (gzip) to what opens a page.
- **SC-009**: Correcting a quantity in the fiche by one step takes **one tap**.

## Assumptions

- One owner, a single shopping list of a few dozen lines (001).
- The owner shops with the installed iPhone PWA, mostly offline or on poor network.
- The catalog's 200 products are listed in the plan, and the owner reviews the list before it ships.
- Most products are bought in one unit, so the remembered unit is right most of the time.
- French UI terms: **Quantité**, **Précision**, **Autre unité**, **à la pièce** (the « number alone » chip), **« {n} boîte(s) de 6 »**, **« {nom} : {total} au total »**, **« {nom} : remis dans ta liste »**.

## Out of scope

- Containers as units (paquet, boîte, bouteille, pot); the owner will see with use.
- Converting between units, or merging lines across units.
- Sorting or grouping the list by aisle. The catalog ids make it possible later.
- Units in recipe ingredients (next spec) and « Ajouter les ingrédients d'une recette aux courses » (a later spec).
- Prices, budget, stores.
- Partial purchase (« j'en ai pris la moitié »).
- − / + on the list row.
- Editing the catalog in the app, several shopping lists, barcodes.
