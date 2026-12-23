# Contract: Personnes & Lieux — routes and screens

**Applies to**: FR-001–FR-023. French UI, tutoiement, Aube components ([016 ui-routes](../../016-refonte-aube/contracts/ui-routes.md), [design spec](../../../docs/design-specification.md)).

## Routes

| Route | Screen | Entry points |
|---|---|---|
| `/people` | Personnes list | Souvenirs › « Ton carnet » › Personnes; search group header |
| `/people/[id]` | Person page | person chips, Liés rows, search results, list rows |
| `/places` | Lieux list | Souvenirs › « Ton carnet » › Lieux |
| `/places/[id]` | Place page | place chips, Liés rows, search results, list rows |

Add all four to `ROUTE_ENTRY_POINTS` (016 route-map test) and their roots to `SOUVENIRS_SECTION_ROOTS`. Bottom-bar slot: **Souvenirs** (owner, 2026-12-10: « Plus » became « Pratiques »; « Ton carnet » sits in the Souvenirs hub next to « Regarder en arrière »).

## Personnes / Lieux lists

- Header: title « Personnes » / « Lieux » + count (« 12 personnes »), « Ajouter » (quiet IconButton) → Sheet with a single « Nom » field (« Créer »).
- Search field (« Chercher une personne »), local, accent-insensitive.
- Rows (`ListRow`, `data-testid="person-row"` / `place-row`): initials tile (`plume-pale` ground, `plume` initials in Gabarito) or `MapPin` tile for places; name; summary in `sourdine` with plurals (« 3 souvenirs · 5 livres · 1 prêt »).
- Sorted with `Intl.Collator("fr")`. « Doublon possible » chip on rows whose normalised names are equal, with « Fusionner » in the row's action sheet.
- Swipe left = delete with undo; no swipe right.

## Person page (`/people/[id]`)

1. Top bar: « ← Personnes » · « ⋯ » (Modifier, Fusionner avec…, Supprimer).
2. Header: initials tile 56 px, name (Gabarito 800, 24 px), note (Newsreader italic) or « Ajouter un mot » quiet link.
3. Liés groups (016 `LinkedSection`), each with a count and hidden when empty, newest first:
   - « Souvenirs ensemble » — date (« 8 nov. ») + title + first words in Newsreader italic
   - « T'a conseillé » — cover `s` rows
   - « Prêtés » — cover rows + « depuis le 8 nov. »
   - « Liés » — items linked via `links`
   - « Réalisations » — manual réalisations
4. « + Relier à… » (`plume`) — LinkPicker scoped to items and souvenirs (writes on the owner side, data-model § Canonical owner).
5. Empty state: « Relie {nom} à un souvenir ou à un livre : tout ce que tu as vécu avec cette personne se retrouvera ici. »

`data-testid`: `person-page`, `person-linked-{souvenir|recommended_by|loaned_to|linked|achievement}`, `person-link-picker`, `person-menu`.

> **Amended by [028](../../028-edition-directe/spec.md), 2026-12-23**, for a person and a place. The name and « un mot » are touched where they are read (`data-field` `name`, `note`), and « Ajouter un mot » is the « + Un mot » button. « Modifier » leaves « ⋯ », which keeps « Fusionner avec… » and « Supprimer »; the sheet is left to creation. In « Relier à… », each pick is saved at once, without « Terminé », and one toast with « Annuler » undoes the whole sheet. The page of someone merged leads to the other one, unless words typed there are still waiting: it then says with whom, with « Restaurer » and « Ouvrir la fiche ».

## Place page (`/places/[id]`)

Same layout with a `MapPin` tile; groups « Souvenirs ici », « Liés », « Réalisations »; empty state « Relie ce lieu à un souvenir pour le retrouver ici. ». `data-testid`: `place-page`, `place-linked-*`.

## LinkPicker additions (016 shared picker)

- Kind chips gain **Personnes** and **Lieux**.
- Results: people/places matching the query (exact normalised match first); at the bottom, when no exact match: « Nouvelle personne « {q} » » and « Nouveau lieu « {q} » » (`link-picker-create-person`, `link-picker-create-place`) — one tap creates and selects.
- Selected people/places appear as removable entity Chips (`plume` swatch) at the top of the sheet.
- On an **item** (not shopping, not ideas), selecting a person reveals role chips: « Lien simple » (default) · « T'a conseillé » · « Prêté à » (books) (`link-role-{linked|recommended_by|loaned_to}`); a role is held by one person at a time, so choosing « T'a conseillé » for Camille when Léa holds it moves Léa back to « Lien simple » in the sheet, visibly (research R6, refreshed 2026-12-13).

> **Amended by [028](../../028-edition-directe/spec.md), 2026-12-23.** On a book's, a film's or a series' page, the picker has no role chips and no « Terminé »: each pick is saved at once, every way of closing keeps them, and one toast with « Annuler » undoes the whole sheet. A person who already holds a role there is not offered, and only a simple link can be removed from « Liés ». Artists and tracks followed the same day (stage 3).

## Person field (edit mode)

« Conseillé par » and « Prêté à » become `PersonField` comboboxes (`role="combobox"`, listbox of matches, last option « Nouvelle personne « … » »); the chosen person shows as a token in the field (initials, name, a remove button « Retirer {nom} »), and the input keeps the name as its value (research R17). Text typed without picking is resolved on save (same name → that person, else a new one). « Prêté à » keeps the date field (« depuis le »), defaulting to today when a person is set. 018's `RecommenderField` wraps it (the swap point, 018 FR-010), so quick add's « Conseillé par… » under a book just added uses it too; `src/components/RecommendedByInput.tsx` and the `loanedTo` text field go.

> **Amended by [028](../../028-edition-directe/spec.md), 2026-12-23.** A book, a film, a series, an artist or a track has no edit mode: a person is picked in a small sheet (`person-sheet`: search, names, « Nouvelle personne « … » », « Retirer »). A pick is saved at once; typed text alone creates nobody. A loan's sheet then stays open on « Depuis le » and « Marquer comme rendu ». `PersonField` stays for quick add and for the forms of the other types.

> **Amended by [028](../../028-edition-directe/spec.md), 2026-12-23.** The item forms are gone: `PersonField` is left to quick add.

## Quick add (016) addition — « Avec qui ? » (owner, 2026-12-13)

- The Souvenir row still saves the title in one tap. Once added, the row shows « Avec qui ? » (`quick-add-with-whom-open`, quiet); it opens a person field (`quick-add-with-whom`) whose picks (or « Nouvelle personne « … » ») are linked to the souvenir at once and listed as chips under the row. Skipping it changes nothing.

## Item read view (016) additions

- Liés rows: « Camille · T'a conseillé », « Léa · Prêté depuis le 8 nov. », « Strasbourg » (simple links carry no label).
  *Amended by [028](../../028-edition-directe/spec.md), 2026-12-23: not on a book's, a film's, a series', an artist's or a track's page, whose « Liés » leaves out the two roles.*
- Livres list indicator « Prêté » becomes meta « Prêté à Léa ».
- Filtres sheet: « Conseillé par » person chips (people who recommended at least one item of this type).
- The hero line « Conseillé par Camille » (018) and row meta use the person's name through `recommenderLabel()`.
- The public wishlist page (018 `/envies/[token]`) shows no person, ever (FR-026).

## Souvenir detail (015) additions

- « Avec » row: people chips + « Ajouter quelqu'un » (opens LinkPicker on Personnes).
- « Où » row: place chips + « Ajouter un lieu » (LinkPicker on Lieux). Replaces the free-text « Lieu » field.
- Fil de vie and Ce jour-là cards show people and places chips (max 3 + « +2 »).

> **Amended by [028](../../028-edition-directe/spec.md), 2026-12-23.** On a souvenir, an empty « Avec » or « Où » is a button of the « + » line (« + Avec », « + Lieu »); a filled one is a row of chips that open their page, then « Changer », and « Ajouter quelqu'un » / « Ajouter un lieu » are gone from this page. The picker has no « Terminé »: each pick is saved at once, every way of closing keeps them, and one toast with « Annuler » undoes the whole sheet. A person or place deleted elsewhere can be removed from its chip.

## Merge flow

« Fusionner avec… » → Sheet listing people (search) → pick target → confirmation Sheet: « Fusionner Cam avec Camille ? Les 3 liens de Cam iront vers Camille. La fiche de Cam sera retirée. » · « Fusionner » (primary) / « Annuler ». After merge: navigate to the target page, toast « Fusion faite : tout est maintenant sur Camille. ». Same for places.

## Delete

« Supprimer » → undo toast « Personne supprimée : Camille — Annuler » (« Lieu supprimé : Strasbourg — Annuler »). Dangling chips/rows: « Camille · supprimé » (`sourdine`) with a remove (×) action, or « Élément supprimé » when unknown.

## Global search

Results gain groups « Personnes » and « Lieux » (after items and souvenirs), each row opening the page (`search-result-person`, `search-result-place`).

## Copy (tutoiement, 009 tone)

« Nouvelle personne », « Nouveau lieu », « Souvenirs ensemble », « Souvenirs ici », « T'a conseillé », « Prêtés », « Doublon possible », « Fusionner », « Ajouter quelqu'un », « Ajouter un lieu », « Ajouter un mot ».
