# Research: Personnes & Lieux (017)

**Date**: 2026-12-09, refreshed 2026-12-13 (R4, R6, R11, R12, R16; new R17–R19) | **Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Data model**: [data-model.md](data-model.md)

Format: **Decision** / **Rationale** / **Alternatives rejected**. Decisions shared with the redesign (no graph view, no wiki-links) are recorded in [016 research R12](../016-refonte-aube/research.md#r12--links-typed-and-bidirectional-no-graph-view-no-wiki-links).

---

## R1 — Typed entities, not tags or free text

**Decision**: Two new synced entities, **Personne** (`person`) and **Lieu** (`place`), each with a name and an optional note, referenced by id.

**Rationale**: The owner's decision (2026-12-09). Ids survive renames, enable backlinks, merging and search, and keep « Camille » and « camille » as one person. Matches constitution III: each type has its own fields and interactions (person page groups, place page groups, role fields).

**Alternatives rejected**: Free-text tags (no identity, duplicates, no page); importing device contacts (privacy, third-party permission, irrelevant fields); a generic "entity" type with custom fields (constitution IV: no custom list builder).

---

## R2 — Minimal fields

**Decision**: `name` + `note` only (plus sync columns and `mergedIntoId`).

**Rationale**: Capture speed (constitution II: a name is enough) and privacy: no contact data to protect. The note carries « Ma sœur », « Le bistrot du coin ».

**Alternatives rejected**: Birthday (implies reminders/notifications, out of scope), photo/avatar (file storage, 015 OD-015-1), relationship enum (rigid; the note does it), coordinates or address (geocoding means a third party; maps out of scope).

---

## R3 — Link storage: extend 015's `{ kind, id }`; role fields on items

**Decision**:
- Keep 015's shape and storage: a souvenir's `links` jsonb gains kinds `person` and `place`.
- Items get a `links` jsonb of `{ kind: "person" | "place", id }` and two scalar **role fields**, `recommendedByPersonId` and `loanedToPersonId`.
- `MAX_LINKS` 10 → 20 (a dinner with friends easily exceeds 10 people + place + items).

**Rationale**: One reference shape across Muni; whole-value LWW for sets edited together (015 R3); role fields keep per-field LWW, a single recommender per item, and simple filters (« Conseillé par Camille »). Roles inside the generic array would need array-level conflict handling and validation of "one recommender".

**Alternatives rejected**: A join table `entity_link` (extra entity and sync channel, per-row merge semantics nobody needs — 015 R3 rejected it for the same reasons); storing links on both sides (two writes per link, drift on conflicts); a `role` property in every stored link (unnecessary: the field implies the role).

---

## R4 — Backlinks computed locally

**Decision** *(refreshed 2026-12-13)*: Backlinks come from 016's link view (`src/application/links/link-view.ts`), which already merges one edge source per link owner (souvenirs; 020 added projects). 017 adds an **item edge source** (`item.links` plus the two role fields) and an **achievement edge source** limited to people and places, and lets an edge carry an optional **role** (`linked`, `recommended_by`, `loaned_to`, with the loan date) so the person page can group by role and an item page can label « Camille · T'a conseillé ». Merged people and places resolve to their survivor before the edges are matched. The server never computes backlinks.

**Rationale**: Offline-first (constitution I); personal scale (≤ a few thousand items, SC-003 < 200 ms); one source of truth per link, so backlinks can never drift. A second index next to the link view would duplicate its edge sources, resolvers and subscriptions.

**Alternatives rejected**: Stored reverse arrays on people/places (drift, double writes); a server-side index endpoint (breaks offline); an IDB multi-entry index on `links[].id` (would not cover role fields and adds an index migration for no measured need).

---

## R5 — Canonical owner for links created anywhere

**Decision**: The table in [data-model § Canonical owner](data-model.md#canonical-owner-which-side-stores-a-link-created-from-the-picker): souvenir links live on the souvenir, item ↔ person/place links on the item, manual réalisation links on the réalisation. People and places never store outgoing links in v1. The picker on any page writes to the owner side.

**Rationale**: Each link has exactly one home, so conflicts stay single-row LWW. The user experience is symmetric (« Relier à… » works from Camille's page too).

**Alternatives rejected**: Person ↔ place links (no clear use beyond what souvenirs express; adds outgoing links on people); item ↔ item links (e.g. book ↔ adaptation — useful, but a separate feature).

---

## R6 — Role choice when linking a person to an item

**Decision**: After picking a person from an item's « Relier à… », a role chip row appears: « Lien simple » (default, item `links`; gender-neutral and shown without a label afterwards), « T'a conseillé » (`recommendedByPersonId`), « Prêté à » (books; `loanedToPersonId` + `loanedAt` = today). *(Refreshed 2026-12-13)*: a role is held by one person at a time; choosing « T'a conseillé » for Camille while Léa holds it moves Léa back to « Lien simple » in the same sheet, visibly, before « Terminé » — no second confirmation sheet on top of the picker. « Terminé » writes only the fields whose value changed.

**Rationale**: Keeps links typed (the owner asked for typed links) without a second screen; the default needs no extra tap. A modal over a sheet over a page is heavy; the visible chip move is as explicit and is undone the same way.

*Amended by [028](../028-edition-directe/spec.md), 2026-12-23: books, films and series first: their picker has no role chips and no « Terminé ». Each role has its own line and sheet, so a role no longer moves from one person to another inside the picker.*

*Amended by [028](../028-edition-directe/spec.md), 2026-12-23: stage 3: artists and tracks too. No item page's picker sets a role any more, so this decision no longer applies.*

---

## R7 — Migration of legacy text: client-side deterministic reconcile

**Decision**: A client-side, idempotent **reconcile** use case (algorithm in [data-model § Migration](data-model.md#migration-of-legacy-free-text-client-side-reconcile)): names grouped by a normalised key, entity id = **UUIDv5** of the key under a fixed `PEOPLE_PLACES_NAMESPACE`, rows created with the **genesis stamp `0-0-migration`**, the source item/souvenir patched (role field or place link set, legacy text cleared) with a normal stamp. Runs after pulls and on start.

**Rationale**:
- **Deterministic**: every device computes the same ids from the same names, so two devices migrating offline converge to the same rows (same trick as 015's auto réalisations, R7 there).
- **Idempotent**: once text is cleared there is nothing left to do; reruns are no-ops.
- **Safe with edits**: the genesis stamp makes any real rename win over a late re-creation by another device; display-name differences between devices are resolved by the existing LWW value tie-break.
- **Covers stragglers**: offline edits made before the update and text written by older app versions are converted at the next run — a one-shot server migration would miss both.
- The client already holds all items and souvenirs (offline-first), and the server keeps no domain logic about people.

**Alternatives rejected**: A server-side SQL data migration in `0023` (needs server-minted HLC stamps, misses unsynced offline edits and later writes from old clients, and duplicates normalisation logic on the server); random ids per device (duplicates on every device, needing merges); splitting « Camille et Léa » heuristically (non-deterministic guessing; constitution IV no AI); keeping text and links side by side (two sources of truth).

---

## R8 — Inline creation and duplicates

**Decision**: User-created people/places get **random** ids. The picker always shows an exact-name match first, so duplicates only appear when two offline devices create the same name; lists flag equal normalised names as « Doublon possible » with a merge shortcut.

**Rationale**: Deterministic ids for user creation would forbid two real people sharing a name and collide after renames.

---

## R9 — Merge semantics

**Decision**: Merge rewrites all local references to the target, sets `mergedIntoId` on the source and soft-deletes it; a **repair pass** after each pull rewrites late references (≤ 5 hops) and resolves merge **cycles** by keeping the smallest id. Explicit confirmation, no undo.

**Rationale**: References arriving from offline devices after a merge still land on the right person; cycles (opposite merges on two devices) converge deterministically. An undo would have to reverse many rewritten rows across devices; a clear confirmation (« Les 3 liens de Cam iront vers Camille. ») is simpler and honest.

**Alternatives rejected**: Server-side merge endpoint (offline-first); keeping the source as an alias forever (complicates search and lists).

---

## R10 — Delete semantics

**Decision**: Soft delete with the 001 undo toast; no cascade. Links to a deleted person or place stay and render « {name} · supprimé » (the tombstone keeps the name locally) or « Élément supprimé » when the target was never seen; each has a remove action.

**Rationale**: The owner's rule ("links show « supprimé »"); deleting a person must never delete souvenirs or books.

---

## R11 — Sync channel

**Decision**: `/api/sync/people-places/{push,pull}` with `persons[]` and `places[]`, mirroring 012/013/015 ([contract](contracts/people-places-sync-api.md)). Item role fields and links ride the items channel; souvenir links the memories-growth channel. The server validates shapes and lengths and scopes by session user; it does not cross-validate link targets or `merged_into_id` (they may arrive in any order — 015 R9).

**Rollout note** *(refreshed 2026-12-13)*: item, souvenir and achievement wire schemas are strict; a tab still running an older bundle rejects pulls containing the new fields or kinds until it reloads. The service worker (`skipWaiting`, `clientsClaim`) updates on next load, as for earlier additions (0008, 0011, 020's `code_project` kind, 021's idea fields). Such a tab cannot lose data: it never parses those rows, so it never writes them back, and its older stamps lose every merge. **Mitigation**: the server leaves `recommended_by_person_id`, `loaned_to_person_id` and `links` out of an item row while they are null (all three are optional on the wire), so an older tab keeps syncing every item without people. A tolerant item reader (019 R13) would only help the *next* addition, so it is not part of 017.

---

## R12 — Search integration

**Decision**: Global search returns people and places by normalised name in « Personnes » and « Lieux » groups; the LinkPicker and person fields use the same local data; Livres and Films Filtres gain « Conseillé par » by person. Notes are not indexed (predictable results). *(Refreshed 2026-12-13)*: like 020's « Projets », each domain has its own search function and page group (`src/application/people-places/people-search.ts`); there is no `SearchHit` union on `main` to extend.

**Alternatives rejected**: Returning items recommended by a person when searching their name (surprising; the person page does it better).

---

## R13 — Navigation placement

**Decision**: `/people`, `/people/[id]`, `/places`, `/places/[id]` (English segments like 016's `/library`, `/pratiques`); entries in Souvenirs under « Ton carnet » (2 taps; owner, 2026-12-10, after « Plus » became « Pratiques »); chips and Liés rows link to the pages from anywhere.

**Alternatives rejected**: Extra tabs in the Souvenirs hub (already four tabs; people also relate to books and films); a sixth bottom-bar slot (016 fixed five).

---

## R14 — Privacy

**Decision**: People and places live in IndexedDB and the user's own Postgres only, scoped by `user_id` and covered by isolation tests; never included in catalog or cover requests (which only carry catalog keys); no contact import, geocoding, maps or sharing.

---

## R15 — Constitution check: no amendment needed

| Principle / constraint | Why 017 complies |
|---|---|
| I. Offline-first | Creation, linking, merge, delete, backlinks, search and migration all run locally |
| II. Capture speed | A name is enough; inline creation in one tap from the picker |
| III. Typed lists, not generic notes | People and places are typed entities with their own pages and role fields; links are typed references; no free-text mentions |
| IV. Simplicity | Reuses 015's link shape and LWW patterns; no join table, no graph, no AI, no new dependency |
| V. Privacy | Per-user tables and isolation tests; nothing sent to third parties |
| VI. Portable backend | Versioned migration `0023`; repositories behind ports |
| VII. Hexagonal | Domain (`person`, `place`, `entity-link`, `entity-name-key`), use cases (reconcile, merge, repair, link index) with ports; UI renders |

The constitution names "shopping, books, movies, recipes" as examples of typed lists; adding typed people and places is the deliberate, incremental growth principle III asks for, so no amendment is required.

---

## R16 — Migration numbering and IndexedDB version

**Decision** *(refreshed 2026-12-13)*: Postgres **`0029_people_places.ts`** (`main` holds 0001–0028) and IndexedDB version **12** (`main` is at 11); fixed by the orchestrator at merge on 2026-12-13, where 017 merged before 022 (022 takes 0030 and 13), since Kysely refuses out-of-order migrations; an applied migration is never renumbered. The migration is additive (two tables, three nullable columns on `items`), so the previous release keeps serving while it applies.

---

## R17 — Swapping 018's recommender field

**Decision**: `RecommenderField` (018) becomes a thin wrapper over 017's `PersonField`; `recommenderLabel(name)` receives the person's name (resolved from `recommendedByPersonId`, falling back to legacy text until the reconcile ran). The field keeps its label (`recommendedByLabel()`, « Conseillé par »), its `combobox` role and an input whose text is the chosen person's name, so forms, quick add (018 « Conseillé par… ») and existing e2e locators keep working. Text typed without picking a suggestion is resolved on save: an exact normalised-name match reuses the person, otherwise a person is created. « Prêté à » uses the same field.

**Rationale**: 018 built exactly this swap point (018 FR-010, R4). An input that shows the name is the usual combobox pattern; the chosen person shows as a token (initials and a remove button) inside it.

**Alternatives rejected**: A chip replacing the input (every form, quick add and their e2e locators would change for no user benefit).

---

## R18 — Quick add « Avec qui ? »

**Decision** *(owner, 2026-12-13)*: The Souvenir row of quick add keeps saving on one tap with the title alone. Once added, the row shows an optional « Avec qui ? » button that opens the person field; each picked or created person is added to the souvenir's links at once (offline, through the souvenir use cases). Nothing is asked before saving.

**Rationale**: Capture speed (constitution II): the second step is optional and comes after the save, like 018's « Conseillé par… » under a book just added.

---

## R19 — Projects and people (020 FR-030)

**Decision**: Optional, last: `code_project.links` accepts `person` and `place` (≤ 20), the project picker offers Personnes and Lieux, and a person or place page picker offers projects (stored on the project, 020 R11). Same rollout as R11 (an older tab fails a code-projects pull meeting such a link until it reloads).
