# Research: Personnes & Lieux (017)

**Date**: 2026-12-09 | **Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Data model**: [data-model.md](data-model.md)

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

**Rationale**: One reference shape across Muni; whole-value LWW for sets edited together (015 R3); role fields keep per-field LWW, a single recommender per item, and simple filters (« Recommandé par Camille »). Roles inside the generic array would need array-level conflict handling and validation of "one recommender".

**Alternatives rejected**: A join table `entity_link` (extra entity and sync channel, per-row merge semantics nobody needs — 015 R3 rejected it for the same reasons); storing links on both sides (two writes per link, drift on conflicts); a `role` property in every stored link (unnecessary: the field implies the role).

---

## R4 — Backlinks computed locally

**Decision**: An in-memory `LinkIndex` built from items, souvenirs and achievements, rebuilt on change (debounced); the server never computes backlinks.

**Rationale**: Offline-first (constitution I); personal scale (≤ a few thousand items, SC-003 < 200 ms); one source of truth per link, so backlinks can never drift. 016's `link-view.ts` already projects links for Liés; the index plugs into it.

**Alternatives rejected**: Stored reverse arrays on people/places (drift, double writes); a server-side index endpoint (breaks offline); an IDB multi-entry index on `links[].id` (would not cover role fields and adds an index migration for no measured need).

---

## R5 — Canonical owner for links created anywhere

**Decision**: The table in [data-model § Canonical owner](data-model.md#canonical-owner-which-side-stores-a-link-created-from-the-picker): souvenir links live on the souvenir, item ↔ person/place links on the item, manual réalisation links on the réalisation. People and places never store outgoing links in v1. The picker on any page writes to the owner side.

**Rationale**: Each link has exactly one home, so conflicts stay single-row LWW. The user experience is symmetric (« Relier à… » works from Camille's page too).

**Alternatives rejected**: Person ↔ place links (no clear use beyond what souvenirs express; adds outgoing links on people); item ↔ item links (e.g. book ↔ adaptation — useful, but a separate feature).

---

## R6 — Role choice when linking a person to an item

**Decision**: After picking a person from an item's « Relier à… », a role chip row appears: « Lien simple » (default, item `links`; gender-neutral and shown without a label afterwards), « Te l'a recommandé » (`recommendedByPersonId`, confirms before replacing an existing recommender), « Prêté à » (books; `loanedToPersonId` + `loanedAt` = today).

**Rationale**: Keeps links typed (the owner asked for typed links) without a second screen; the default needs no extra tap.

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

**Rollout note**: item and souvenir wire schemas are strict; a tab still running an older bundle may reject pulls containing the new fields or kinds until it reloads. The service worker (`skipWaiting`, `clientsClaim`) updates on next load, as for earlier column additions (0008, 0011).

---

## R12 — Search integration

**Decision**: Global search returns people and places by normalised name in « Personnes » and « Lieux » groups; the LinkPicker and person fields use the same local index; Livres and Films Filtres gain « Recommandé par » by person. Notes are not indexed (predictable results).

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

**Decision**: Postgres `0023_people_places.ts` (016's `cover_cache` takes `0022`); IndexedDB version 10 → 11. If 017 merges before 016 US5, the two migration files swap numbers before merge; an applied migration is never renumbered.
