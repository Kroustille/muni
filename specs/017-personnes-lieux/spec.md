# Feature Specification: Personnes & Lieux (typed people and places, links and backlinks)

**Feature directory**: `specs/017-personnes-lieux/`

**Feature Branch**: `017-personnes-lieux`

**Created**: 2026-12-09

**Status**: Implemented **2026-12-13** (every task but T1749, project links to people and places, left for later; T1747's CI run on `main` follows the merge) — product decisions from the owner **2026-12-09** and **2026-12-13**; [plan](plan.md), [research](research.md), [data model](data-model.md), [contracts](contracts/) and [tasks](tasks.md) **2026-12-09**, refreshed **2026-12-13** against `main` after 015 and 018–022 (T1701–T1799). Migration `0029_people_places`, IndexedDB version 12.

**Input**: A souvenir makes sense when it is linked to what it holds — *who* was there and *where* it happened. The redesign proposal identified **Personnes** and **Lieux** as the biggest lever for goal (3) "relive memories": « tout ce que j'ai vécu avec Camille ». Today people only exist as free text in « Conseillé par » (books, films/séries, artistes, morceaux) and « Prêté à » (books), and a souvenir's place is free text (015). The owner decided to make them **typed entities** that souvenirs and items link to, with automatic backlinks.

**Depends on**: 001 foundation (offline store, sync, LWW, soft delete); 015 souvenirs and their typed `links` (US1); **016** « Liés » section, shared « Relier à… » LinkPicker (US6), the Souvenirs hub and design system (Fondations); **018** « Conseillé par » wording and its swap points (`RecommenderField`, `recommendedByLabel()`, `recommenderLabel()`, 018 FR-010); **020** the `code_project` link kind and edge source; **021** the `idea` item type (never linked, 021 FR-064). All on `main`.

**Amends**: 015 FR-002 (souvenir « place (free text) » becomes a Lieu link; souvenir links gain kinds `person` and `place`; max links 10 → 20); 002/003/004 « Conseillé par » (018's label for the old « Recommandé par ») and 002 « Prêté à » (free text → link to a Personne, existing text migrated); 016 quick add (the souvenir row offers « Avec qui ? »).

## Clarifications

### Session 2026-12-09 (owner — locked)

| Topic | Decision |
|---|---|
| **Navigation** *(owner, 2026-12-10)* | « Plus » became « Pratiques » (016 amendment). Personnes and Lieux live in **Souvenirs**, in a « Ton carnet » section of the Souvenirs hub next to « Regarder en arrière »; `/people*` and `/places*` highlight the Souvenirs slot. |
| **Model** | Personnes and Lieux are **new typed entities**, not free text and not tags. |
| **Links** | **Typed links** with **automatic backlinks**: a « Liés » section on every detail page, created with a « Relier à… » picker. |
| **Role fields** | « Conseillé par » and « Prêté à » become links to a Personne, **with migration** of existing free text. |
| **Not doing** | No graph view, no `[[ ]]` wiki syntax. |
| **Privacy** | People and places stay on the device and the user's own server. |
| **Quick add « Avec qui ? »** *(owner, 2026-12-13; was OQ-017-1)* | A souvenir created from quick add offers an optional « Avec qui ? » people field right after the title: skippable, never required, and saving with the title alone still takes one gesture. |
| **Plants and workouts** *(owner, 2026-12-13; was OQ-017-2)* | No direct person link on plants (« offerte par ») or workouts (« avec »): the user creates a souvenir that links the person. |

### Refresh 2026-12-13 (against `main`, no new product decision)

| Topic | Consequence for 017 |
|---|---|
| **018 « Conseillé par »** | Every label follows 018: the field reads « Conseillé par », the role « T'a conseillé », the filter « Conseillé par ». `fr.json` holds no « Recommandé par » (018 SC-017). The person field replaces `RecommenderField`, and `recommenderLabel()` takes the person's name (018 FR-010, research R4). |
| **018 public wishlist** | `/envies/[token]` never shows people: its explicit column list (`wishlist-reader.ts`) is left untouched, and it selects neither `recommended_by` nor `recommended_by_person_id`. |
| **020 projects** | Liés already has a `code_project` kind and edge source; 017 extends the same link view and picker rather than adding a parallel index. Projects linking people and places (020 FR-030) is the last, optional task (T1749). |
| **021 ideas** | Ideas are never linked (021 FR-064): items that can link people and places are books, films/séries, artistes, morceaux and recettes. |
| **Migration numbers** | Postgres `0029_people_places.ts` and IndexedDB version 12, fixed at merge on 2026-12-13 (017 merged before 022, which takes 0030 and 13). |

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Who was there: people in my souvenirs and items (Priority: P1)

Writing a souvenir about a concert, the user taps **Relier à…**, types « Cam », sees **Camille** and taps it; or, if Camille does not exist yet, taps **Nouvelle personne « Camille »** — one tap creates and links her, offline included. Camille now appears as a chip on the souvenir. Opening Camille shows everything lived with her: souvenirs together, books she recommended, things linked to her.

**Why this priority**: The core of the feature and of goal (3); people are what make souvenirs come alive.

**Independent Test**: Offline, create a souvenir, link a new person « Camille » from the picker; open Camille's page: the souvenir is listed under « Souvenirs ensemble »; after reconnecting, a second device shows the same.

**Acceptance Scenarios**:

1. **Given** a souvenir detail, **When** the user taps **Relier à…**, types « cam » and taps **Camille**, **Then** a Camille chip appears on the souvenir and Camille's page lists the souvenir.
2. **Given** no person named « Léa », **When** the user types « Léa » in the picker and taps **Nouvelle personne « Léa »**, **Then** the person is created with that name only and linked, in one tap.
3. **Given** a book detail, **When** the user links Camille through **Relier à…**, **Then** a role choice appears (« Lien simple » by default, « T'a conseillé », « Prêté à »); the chosen relation shows in the book's Liés and under the matching group on Camille's page.
   *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: in scenario 3, no role choice appears, on any item page: « Relier à… » makes a simple link, and « T'a conseillé » and « Prêté à » are set on their own line (028 FR-019).*
4. **Given** Camille's page, **When** the user taps **Relier à…** and picks a souvenir, **Then** Camille is added to that souvenir (the link is stored on the souvenir; the user does not see the difference).
5. **Given** the fil de vie or Ce jour-là, **When** a souvenir has people, **Then** their names show as chips; on the souvenir page each chip opens the person's page (the fil de vie and Ce jour-là cards are one link to the souvenir, so their chips are labels).
6. **Given** quick add, **When** the user types « Concert de Feu! Chatterton » and taps the **Souvenir** row, **Then** the souvenir is saved with its title in that one gesture, and an optional **Avec qui ?** field appears under the row; picking or creating « Camille » there links her to the souvenir; ignoring it changes nothing.

---

### User Story 2 - « Conseillé par » and « Prêté à » become people (Priority: P1)

In edit mode, « Conseillé par » and « Prêté à » are person fields: typing proposes existing people or creates one. Existing free text (« Camille », « camille », « Papa ») is converted automatically into people, the same way on every device, without the user doing anything and without losing a name.

**Why this priority**: Without migration, the app would show two parallel notions of the same people; recommenders are the most frequent person data the user already has.

**Independent Test**: Seed books recommended by « Camille », « camille » and « Papa », and a book lent to « Léa » on 8 Nov; after the app starts, there are exactly three people (Camille, Papa, Léa), the books link to them, the loan date is kept; restarting or syncing a second device creates nothing more.

**Acceptance Scenarios**:

1. **Given** items whose « Conseillé par » is « Camille », « camille » or « Camille  », **When** migration runs, **Then** exactly one person « Camille » exists and all three items link to her; the free text is cleared.
2. **Given** a book lent to « Léa » since 8 Nov, **When** migration runs, **Then** the book's « Prêté à » links to the person Léa and « depuis le 8 nov. » is kept.
3. **Given** migration already ran, **When** it runs again or on another device, **Then** no person is created, no item changes, and both devices hold identical people (same ids).
4. **Given** an older version of the app writes « Conseillé par » as text after migration, **When** the new version syncs, **Then** that text is converted the same way.
5. **Given** an edit form, **When** the user types in « Conseillé par », **Then** matching people are proposed with **Nouvelle personne « … »** last; selecting one shows a removable chip.
6. **Given** the Livres **Filtres** sheet, **When** the user picks « Conseillé par : Camille », **Then** only books recommended by Camille are listed.

*Amended by [028](../028-edition-directe/spec.md), 2026-12-23: in scenario 5, a book, a film, a series, an artist or a track has no edit form: « + Conseillé par », or a tap on « Conseillé par … », opens a small sheet where only a tap on a name, or on « Nouvelle personne « … » », sets it.*

---

### User Story 3 - Where it happened: places (Priority: P2)

The user links a souvenir to a place (« Strasbourg », « Chez mamie », « Zénith de Paris ») through the same picker, and a place page shows every souvenir that happened there and anything linked to it. The free-text « Lieu » of existing souvenirs becomes a place.

**Why this priority**: Same mechanics as people and valuable for souvenirs, but people carry more of the emotional value; souvenir places exist only since 015.

**Independent Test**: Link two souvenirs to « Strasbourg » (one existing place, one created inline); the place page lists both, newest first; a souvenir whose free-text place was « strasbourg » is migrated onto the same place.

**Acceptance Scenarios**:

1. **Given** a souvenir, **When** the user links **Nouveau lieu « Strasbourg »**, **Then** the place is created and shown as a chip on the souvenir.
2. **Given** a place page, **When** opened, **Then** « Souvenirs ici » lists its souvenirs newest first with date and first words, then « Liés » items.
3. **Given** souvenirs with free-text place « Strasbourg » and « strasbourg », **When** migration runs, **Then** one place exists and both souvenirs link to it; the free text is cleared.

---

### User Story 4 - Keep people and places tidy (Priority: P2)

The user renames a person or adds a short note in their own words (« Ma sœur »), merges duplicates (« Cam » into « Camille »), and deletes a person or place they no longer want; links that pointed to it stay visible as « supprimé » and can be removed.

**Why this priority**: Inline creation and multi-device use will produce duplicates; without merge and delete, the model degrades.

**Independent Test**: Create « Cam » and « Camille », link each to a souvenir; merge « Cam » into « Camille »: both souvenirs show Camille, « Cam » is gone; delete a place linked to a souvenir: the souvenir shows « Strasbourg · supprimé » with a remove action; undo restores it.

**Acceptance Scenarios**:

1. **Given** a person page, **When** the user edits the name or note, **Then** the change appears everywhere the person is shown.
2. **Given** « Cam » and « Camille », **When** the user chooses **Fusionner avec…** on Cam, picks Camille and confirms (« Les 3 liens de Cam iront vers Camille. »), **Then** all links move to Camille, Cam disappears from lists, and links created to Cam on another offline device show Camille after sync.
3. **Given** two people with the same name (any case or accents), **When** the Personnes list opens, **Then** they are flagged « Doublon possible » with a **Fusionner** shortcut.
4. **Given** a person linked from items and souvenirs, **When** the user deletes them, **Then** an undo toast appears; after it expires, items and souvenirs stay, and their links show « Camille · supprimé » with a remove action.
5. **Given** a link to a person never synced to this device, **When** displayed, **Then** it shows « Élément supprimé » (015 wording) with a remove action.

*Amended by [028](../028-edition-directe/spec.md), 2026-12-23: a person or a place deleted or merged on another device while words are being typed on its page keeps them: « Restaurer » brings it back by itself, with those words. Links already moved by the merge stay on the other one.*

---

### User Story 5 - Find people and places (Priority: P2)

Global search finds people and places by name; Souvenirs lists **Personnes** and **Lieux** alphabetically with what each is linked to (« 3 souvenirs · 5 livres »).

**Why this priority**: Makes the feature discoverable and usable at scale, after the core flows.

**Independent Test**: Search « camille » (or « CAMILLE », « Camille ») → the person appears in a « Personnes » group and opens her page; Souvenirs › Personnes lists her with correct counts.

**Acceptance Scenarios**:

1. **Given** a person « Élodie », **When** the user searches « elodie », **Then** she appears under « Personnes »; tapping opens her page.
2. **Given** Souvenirs, **When** the user taps **Personnes**, **Then** people are listed in French alphabetical order with a search field and a per-person summary with correct plurals.
3. **Given** the LinkPicker, **When** the user types, **Then** people and places are searched locally, offline, alongside items and souvenirs.

---

### Edge Cases

- **Two different people with the same name**: migration groups legacy text by name, so two real « Camille » become one person; the user can rename it and create a second person, then relink. No automatic split.
- **Legacy text naming several people** (« Camille et Léa »): becomes one person with that name; no splitting heuristics (deterministic, no guessing). The user can rename or merge.
- **Legacy text longer than 100 characters**: name = first 100 characters, the full text goes into the person's note.
- **Name made only of spaces**: rejected at creation; in migration, the text is simply cleared.
- **Merge on two devices in opposite directions** (A into B offline here, B into A offline there): the repair pass detects the cycle and keeps the person with the smallest id, restoring it and pointing every reference to it — the same result on every device.
- **Merge chains** (A into B, later B into C): references resolve through up to 5 hops and are rewritten to the survivor.
- **Linked item or souvenir deleted**: its backlink disappears from the person/place page; restoring it brings the backlink back.
- **Shopping items**: cannot be linked to people or places.
- **Auto réalisations** (015): links unchanged; manual réalisations may link people and places. *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: on its page, such a link is a row of « Liés » with a cross.*
- **Older app versions** still open in a tab: they may fail to read items or souvenirs carrying new fields or link kinds until the page reloads (the service worker updates on next load, as for previous schema additions — 020 `code_project`, 021 idea fields). They never lose data: a row they cannot parse is never written back, and their older stamps lose every merge. To narrow the window, the server leaves the three new item keys out of a row while they are null, so an older tab keeps syncing items that carry no person (research R11).
- **Person deleted while another device, offline, links it**: after sync the new link shows « Camille · supprimé ».

## Requirements *(mandatory)*

### Functional Requirements

**Entities**

- **FR-001**: Users MUST be able to create a **Personne** with a required name (1–100 characters, trimmed) and an optional note (≤ 2 000 characters), and a **Lieu** with a required name (1–120) and an optional note (≤ 2 000).
- **FR-002**: Creating a person or place MUST need only a name and MUST be possible in one tap from the LinkPicker and from person fields (« Nouvelle personne « … » », « Nouveau lieu « … » »), and from **Ajouter** on the Personnes / Lieux lists; offline included.
- **FR-003**: People and places MUST sync with per-field latest-write-wins, soft delete with undo, and per-user isolation, like other entities (001).

**Links and backlinks**

- **FR-004**: Souvenirs MUST be able to link people and places (in addition to 015 kinds), shown as chips on the souvenir, in the fil de vie and in Ce jour-là. Max **20** links per souvenir (was 10).
- **FR-005**: Items of every type except shopping and ideas (021 FR-064) MUST be able to link people and places through « Relier à… », max **20** links per item.
- **FR-006**: « Conseillé par » (books, films/séries, artistes, morceaux) and « Prêté à » (books, with the existing loan date) MUST reference a Personne.
- **FR-007**: Picking a person from an item page MUST offer a role: « Lien simple » (default; no label is shown for it afterwards), « T'a conseillé », « Prêté à » (books only, loan date today).
  *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: on a book's, a film's or a series' page, « Relier à… » makes simple links only, without role chips. « T'a conseillé » and « Prêté à » are set on their own line only (028 FR-019). The same day, artists and tracks followed (stage 3): no role is set in the picker any more.*
- **FR-008**: Each link MUST be stored once, on its canonical owner (data-model § Canonical owner), whichever page it was created from.
- **FR-009**: Backlinks MUST be computed locally from stored links (never stored twice) and shown in the « Liés » section of every item, souvenir, person and place detail, grouped and labelled by role.
  *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: on a book's, a film's, a series', an artist's or a track's page, « Liés » leaves out « T'a conseillé » and « Prêté à », which the header and « Rangement » already show (028 FR-019). The person's page still groups by role.*
- **FR-010**: There MUST be no free-text link syntax and no graph view.

**Pages and lists**

- **FR-011**: A person page MUST show an initials tile, the name, the note (Newsreader italic), and Liés grouped as « Souvenirs ensemble », « T'a conseillé », « Prêtés », « Liés », « Réalisations », each with a count, plus « Relier à… ».
- **FR-012**: A place page MUST show the name, the note, and Liés grouped as « Souvenirs ici », « Liés », « Réalisations », plus « Relier à… ».
- **FR-013**: **Personnes** (`/people`) and **Lieux** (`/places`) MUST be listed in Souvenirs, section « Ton carnet » (2 taps), sorted with French collation, with search and a per-entry summary using correct plurals.

**Tidy up**

- **FR-014**: Users MUST be able to rename and edit the note of a person or place.
  *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: both are changed on the page itself, by touching them (« + Un mot » when there is none), with « Annuler ». An emptied name comes back. A name someone else already has is saved: FR-016 then flags both.*
- **FR-015**: Users MUST be able to merge a person into another (and a place into another) after a confirmation stating how many links move; all references are rewritten to the target, the source is soft-deleted with a pointer to the target, and references to the source arriving later resolve to the target. Merge has no undo (explicit confirmation instead).
- **FR-016**: Lists MUST flag people (or places) whose names are equal ignoring case, accents and spaces as « Doublon possible » with a « Fusionner » shortcut.
- **FR-017**: Deleting a person or place MUST be a soft delete with undo; it MUST NOT delete any item or souvenir; existing links MUST display the name followed by « supprimé » (or « Élément supprimé » when the target is unknown) and be removable.

**Migration**

- **FR-018**: Existing non-empty `recommended_by` and `loaned_to` free text MUST be converted into Personnes, and souvenir `place` free text into Lieux, on every device running the new version: **deterministic** (the same name gives the same entity id on every device), **idempotent** (re-running changes nothing), **lossless** (every distinct name is kept; loan dates kept; over-long text kept in the note).
- **FR-019**: Names MUST be grouped ignoring case, accents and repeated spaces; the display name is the most frequent original spelling (ties broken alphabetically).
- **FR-020**: Free text written later by an older app version MUST be converted the same way at the next run.

**Search**

- **FR-021**: Global search MUST return people and places by name (case- and accent-insensitive) in their own groups.
- **FR-022**: The LinkPicker and person fields MUST search people and places locally as the user types, offline.
- **FR-023**: The Livres and Films et séries **Filtres** sheets MUST offer « Conseillé par » filtering by person; the « Prêtés » filter shows the person's name.

**Privacy**

- **FR-024**: People and places MUST stay on the device and the user's own server: never sent to catalogs, the cover proxy or any third party; no contact import, no geocoding, no maps, no sharing.
- **FR-025**: The server MUST scope every read and write to the authenticated user; automated isolation tests MUST prove it.
- **FR-026**: The public wishlist page (018 `/envies/[token]`) MUST NOT show or select any person data.

**Quick add**

- **FR-027**: A souvenir created from quick add MUST be saved by the same single gesture as before; « Avec qui ? » appears only afterwards, under the added row, is optional, and links the picked or created people to that souvenir (owner, 2026-12-13).

### Key Entities

- **Personne**: someone in the user's life — name, optional note; synced, soft-deletable, mergeable (`mergedIntoId`).
- **Lieu**: a place in the user's life — name, optional note; synced, soft-deletable, mergeable.
- **Lien typé**: a `{ kind, id }` reference stored on its canonical owner (a souvenir's or item's `links`), or a role field on an item (`recommendedByPersonId`, `loanedToPersonId`).
- **Backlink** *(derived, never stored)*: for a target, the list of entities referencing it, with the role.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Linking an existing or new person to a souvenir takes **≤ 3 taps** plus typing from the souvenir detail.
- **SC-002**: Migration turns **100 %** of distinct non-empty legacy names into exactly one entity per normalised name, and a second run (or a second device) produces **0** new entities and **0** item or souvenir changes (unit + integration tests).
- **SC-003**: A person page with 200 linked entities renders in **< 500 ms** offline; the backlink index over 3 000 items and 1 000 souvenirs builds in **< 200 ms** (unit benchmark).
- **SC-004**: After a merge and a sync of all devices, **0** stored references to the merged-away entity remain.
- **SC-005**: **0** requests carrying person or place data leave for a third-party host (e2e request guard); isolation tests show user B can neither read nor write user A's people and places.
- **SC-006**: A person is found by any case or accent variant of their name in global search in **< 100 ms** locally.

## Assumptions

- Spec 016 Fondations and US6 (Liés, LinkPicker) and 015 US1 (souvenir links) are implemented first.
- People and places are personal labels, not contacts: no phone, email, birthday, photo or address fields in v1.
- French UI; terms: **Personnes**, **Lieux**, **Liés**, **Relier à…**, **Nouvelle personne**, **Nouveau lieu**, **Fusionner**, **Doublon possible**, **Souvenirs ensemble**, **Souvenirs ici**.

## Out of Scope (v1)

- Graph view; `[[ ]]` mentions in text.
- Contact import, avatars/photos, birthdays and reminders.
- Maps, coordinates, geocoding, place hierarchy (« Paris › Montmartre »).
- Person ↔ place links, item ↔ item links, workout/plant ↔ person links (go through souvenirs).
- Sharing people or places with other users.
- Splitting one person into two automatically.

## References

- [016 Refonte « Aube »](../016-refonte-aube/spec.md) — Liés, LinkPicker, Souvenirs hub, design system
- [015 Souvenirs & progression](../015-memories-growth/spec.md) — souvenir links (R3)
- [Constitution](../../.specify/memory/constitution.md)
