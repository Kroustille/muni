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
   - « Te l'a recommandé » — cover `s` rows
   - « Prêtés » — cover rows + « depuis le 8 nov. »
   - « Liés » — items linked via `links`
   - « Réalisations » — manual réalisations
4. « + Relier à… » (`plume`) — LinkPicker scoped to items and souvenirs (writes on the owner side, data-model § Canonical owner).
5. Empty state: « Relie {nom} à un souvenir ou à un livre : tout ce que tu as vécu avec cette personne se retrouvera ici. »

`data-testid`: `person-page`, `person-linked-{souvenir|recommended_by|loaned_to|linked|achievement}`, `person-link-picker`, `person-menu`.

## Place page (`/places/[id]`)

Same layout with a `MapPin` tile; groups « Souvenirs ici », « Liés », « Réalisations »; empty state « Relie ce lieu à un souvenir pour le retrouver ici. ». `data-testid`: `place-page`, `place-linked-*`.

## LinkPicker additions (016 shared picker)

- Kind chips gain **Personnes** and **Lieux**.
- Results: people/places matching the query (exact normalised match first); at the bottom, when no exact match: « Nouvelle personne « {q} » » and « Nouveau lieu « {q} » » (`link-picker-create-person`, `link-picker-create-place`) — one tap creates and selects.
- Selected people/places appear as removable entity Chips (`plume` swatch) at the top of the sheet.
- On an **item**, selecting a person reveals role chips: « Lien simple » (default) · « Te l'a recommandé » · « Prêté à » (books) (`link-role-{linked|recommended_by|loaned_to}`); choosing « Te l'a recommandé » when a recommender exists asks « Remplacer Léa par Camille ? ».

## Person field (edit mode)

« Recommandé par » and « Prêté à » become `PersonField` comboboxes (`role="combobox"`, listbox of matches, last option « Nouvelle personne « … » »); the value renders as a removable chip. « Prêté à » keeps the date field (« depuis le »), defaulting to today when a person is set. Replaces `src/components/RecommendedByInput.tsx` and the `loanedTo` text field.

## Item read view (016) additions

- Liés rows: « Camille · Te l'a recommandé », « Léa · Prêté depuis le 8 nov. », « Strasbourg » (simple links carry no label).
- Livres list indicator « Prêté » becomes meta « Prêté à Léa ».
- Filtres sheet: « Recommandé par » person chips (people who recommended at least one item of this type).

## Souvenir detail (015) additions

- « Avec » row: people chips + « Ajouter quelqu'un » (opens LinkPicker on Personnes).
- « Où » row: place chips + « Ajouter un lieu » (LinkPicker on Lieux). Replaces the free-text « Lieu » field.
- Fil de vie and Ce jour-là cards show people and places chips (max 3 + « +2 »).

## Merge flow

« Fusionner avec… » → Sheet listing people (search) → pick target → confirmation Sheet: « Fusionner Cam avec Camille ? Les 3 liens de Cam iront vers Camille. La fiche de Cam sera retirée. » · « Fusionner » (primary) / « Annuler ». After merge: navigate to the target page, toast « Fusion faite : tout est maintenant sur Camille. ». Same for places.

## Delete

« Supprimer » → undo toast « Personne supprimée : Camille — Annuler » (« Lieu supprimé : Strasbourg — Annuler »). Dangling chips/rows: « Camille · supprimé » (`sourdine`) with a remove (×) action, or « Élément supprimé » when unknown.

## Global search

Results gain groups « Personnes » and « Lieux » (after items and souvenirs), each row opening the page (`search-result-person`, `search-result-place`).

## Copy (tutoiement, 009 tone)

« Nouvelle personne », « Nouveau lieu », « Souvenirs ensemble », « Souvenirs ici », « Te l'a recommandé », « Prêtés », « Doublon possible », « Fusionner », « Ajouter quelqu'un », « Ajouter un lieu », « Ajouter un mot ».
