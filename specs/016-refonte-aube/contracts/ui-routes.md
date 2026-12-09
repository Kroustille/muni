# Contract: Aube — routes, navigation map, screens

**Applies to**: FR-009–FR-015 (navigation), FR-019–FR-036 (quick-add, lists, detail), FR-041–FR-046 (Aujourd'hui, celebrations). French UI only. Supersedes the shell paragraph of [001 ui-routes](../../001-typed-lists-companion/contracts/ui-routes.md) and the navigation section of [015 ui-routes](../../015-memories-growth/contracts/ui-routes.md).

Source of truth in code: `src/components/nav-config.ts` (`NAV_SLOTS`, `LIBRARY_ENTRIES`, `MORE_ENTRIES`, `SOUVENIRS_TABS`, `ROUTE_ENTRY_POINTS`). The reachability unit test (`tests/unit/navigation/route-map.test.ts`) walks every `page.tsx` under `src/app/(app)` and fails if a route is missing from `ROUTE_ENTRY_POINTS`.

## Bottom bar (mobile, < `md`)

| Slot | Label | Icon | Target | Active when |
|---|---|---|---|---|
| 1 | Aujourd'hui | `Sunrise` | `/` | `/` |
| 2 | Bibliothèque | `LibraryBig` | `/library` | `/library`, `/lists/*`, `/music/*`, `/items/*`, `/search` |
| 3 | Ajouter (accessible name; no visible label) | `Plus` in a 48×48 `aube` tile | opens quick-add (preset from route) | — |
| 4 | Souvenirs | `Feather` | `/souvenirs` | `/souvenirs*`, `/progression*` |
| 5 | Plus | `Ellipsis` | `/more` | `/more`, `/plants*`, `/fitness*`, `/music-practice*`, `/recap`, `/books/insights`, `/movies/insights`, `/settings` (017: `/people*`, `/places*`) |

- Active slot: icon and label in `encre`, label weight 600; inactive: `sourdine`. Labels 11 px Figtree, never truncated at 320 px.
- Hidden on: item edit mode (`?edit=1`), while a Sheet is open, `/sign-in`.
- `data-testid`: `nav-slot-today`, `nav-slot-library`, `nav-quick-add` (kept), `nav-slot-souvenirs`, `nav-slot-more`.

## Top-level destinations (SC-004: ≤ 2 taps from any main screen)

| # | Destination | Route | Path (mobile) |
|---|---|---|---|
| 1 | Aujourd'hui | `/` | Aujourd'hui |
| 2 | Bibliothèque | `/library` | Bibliothèque |
| 3 | Livres | `/lists/books` | Bibliothèque → Livres |
| 4 | Films et séries | `/lists/movies` | Bibliothèque → Films et séries |
| 5 | Artistes | `/music/artists` | Bibliothèque → Artistes |
| 6 | Morceaux | `/music/tracks` | Bibliothèque → Morceaux |
| 7 | Recettes | `/lists/recipes` | Bibliothèque → Recettes |
| 8 | Courses | `/lists/shopping` | Bibliothèque → Courses |
| 9 | Recherche | `/search` | Bibliothèque → search entry (or Plus → Recherche) |
| 10 | Fil de vie | `/souvenirs` | Souvenirs |
| 11 | Souvenirs (liste) | `/souvenirs/liste` | Souvenirs → tab |
| 12 | Objectifs | `/progression` | Souvenirs → tab |
| 13 | Réalisations | `/progression/realisations` | Souvenirs → tab |
| 14 | Plus | `/more` | Plus |
| 15 | Plantes | `/plants` | Plus → Plantes |
| 16 | Sport | `/fitness` | Plus → Sport |
| 17 | Pratique musicale | `/music-practice` | Plus → Pratique musicale |
| 18 | Récap | `/recap` | Plus → Récap |
| 19 | Statistiques de lecture | `/books/insights` | Plus → Statistiques de lecture |
| 20 | Statistiques films et séries | `/movies/insights` | Plus → Statistiques films et séries |
| 21 | Réglages | `/settings` | Plus → Réglages |
| 22 | Personnes *(017)* | `/people` | Plus → Personnes |
| 23 | Lieux *(017)* | `/places` | Plus → Lieux |

## Secondary routes and their entry points

| Route | Entry point(s) |
|---|---|
| `/items/[id]` | any list row, search result, Liés row, Aujourd'hui En cours card, fil de vie entry |
| `/books`, `/movies` | redirects (kept) |
| `/plants/potager`, `/plants/potager/[id]`, `/plants/[id]` | Plantes hub SegmentedTabs **Plantes · Potager** (replaces the text link); rows |
| `/fitness/sessions`, `/fitness/history` | Sport hub links (existing) |
| `/fitness/settings` | **new** gear IconButton « Réglages du sport » in the Sport hub header (route was unlinked) |
| `/fitness/workout/[id]`, `/fitness/exercises/[exerciseId]/progression` | Sport hub / workout screens (existing) |
| `/music-practice/compositions*`, `/dj-sets*`, `/apprentissage*` | Pratique musicale hub tabs (existing) |
| `/souvenirs/[id]`, `/progression/objectifs/*`, `/progression/realisations/[id]` | 015 screens (rows, + buttons) |
| `/people/[id]`, `/places/[id]` *(017)* | chips and Liés rows anywhere; hub rows |

## Bibliothèque (`/library`)

1. Title « Bibliothèque » (H1, Gabarito 800, 26 px).
2. Search entry styled as a field « Chercher dans ta bibliothèque » → `/search` with focus (`data-testid="library-search"`).
3. ListRows (`data-testid="library-entry-{books|movies|artists|tracks|recipes|shopping}"`), each: domain icon tile, label, status line, chevron.
   - Livres — « 27 livres · 2 en cours »
   - Films et séries — « 14 · 1 série en cours »
   - group heading « Musique »: Artistes — « 9 artistes »; Morceaux — « 4 à écouter »
   - Recettes — « 12 recettes »
   - Courses — « 5 à acheter » (or « Liste vide »)
4. Desktop: same content as a page; the sidebar also lists the entries.

## Plus (`/more`)

Grouped ListRows (`data-testid="more-entry-{key}"`):

- **Au quotidien**: Plantes · Sport · Pratique musicale
- **Regarder en arrière**: Récap · Statistiques de lecture · Statistiques films et séries
- **Ton carnet** *(017)*: Personnes · Lieux
- **Muni**: Recherche · Réglages

## Souvenirs slot

One SegmentedTabs bar (route links, `aria-current="page"`) on the four 015 screens: **Fil de vie** (`/souvenirs`) · **Souvenirs** (`/souvenirs/liste`) · **Objectifs** (`/progression`) · **Réalisations** (`/progression/realisations`). Testids keep 015's (`souvenirs-tab-*`, `progression-tab-*`). On these routes the + presets **Souvenir** (Objectifs/Réalisations keep their own « Nouvel objectif » / « Ajouter une réalisation » buttons).

## Desktop sidebar (≥ `md`)

Top: **Ajouter** button (primary, `data-testid="sidebar-quick-add"`). Then: Aujourd'hui · Bibliothèque (nested: Livres, Films et séries, Artistes, Morceaux, Recettes, Courses) · Souvenirs · then the Plus groups flattened (Plantes, Sport, Pratique musicale, Récap, Statistiques ×2, Personnes, Lieux) · Recherche · Réglages. No floating +.

## Quick-add sheet

| Element | Contract |
|---|---|
| Open from | + slot (preset from route: typed list → its chip; `/souvenirs*` → Souvenir; else Tout), Aujourd'hui capture field (Tout), list header « Ajouter », sidebar « Ajouter », welcome-card chips |
| Sheet | `Sheet` (native `<dialog>`), `data-testid="quick-add-sheet"`, autofocus on the field |
| Field | placeholder « Qu'est-ce que tu veux retenir ? », `data-testid="quick-add-input"`, barcode IconButton « Scanner un ISBN » (mobile, chips Tout/Livre) |
| Chips | **Tout · Livre · Film · Musique · Recette · Courses · Souvenir** (`quick-add-chip-{all|book|movie|music|recipe|shopping|souvenir}`), single choice, horizontal scroll |
| Groups (Tout) | « Déjà chez toi » (≤ 3, local, from 2 chars) → « Livres » (≤ 3) → « Films et séries » (≤ 3) → « Musique » (≤ 2 artistes + ≤ 2 morceaux) → « Autre » |
| « Autre » rows | « Souvenir « {q} » — Avec la date d'aujourd'hui » · « Ajouter aux courses » · « Livre « {q} » sans fiche » · « Film « {q} » sans fiche » · « Recette « {q} » » · « Artiste « {q} » » · « Morceau « {q} » » (scoped chips show only their own manual row) |
| Result row | `quick-add-result`, cover `s` or icon tile, title, meta (« Gaël Faye · 2024 · Grasset »), trailing « + » IconButton (`aube` for the first catalog row, `brume` for others); states `data-state="idle|adding|added|exists"` |
| After add | row shows « Ajouté » + inline status SegmentedTabs (books À lire · En cours · Lu; films/séries À voir · En cours (series only) · Vu; morceaux À écouter · Écouté); souvenir row shows « Compléter » → `/souvenirs/[id]`; screen reader announcement « Ajouté à tes livres » |
| Courses chaining | field clears and keeps focus; « Ajoutés : lait, œufs » chips line at the bottom |
| Existing item | « Déjà dans ta bibliothèque » (state `exists`); tap opens `/items/[id]` and closes the sheet |
| Offline / provider error | catalog groups replaced by one `sourdine` line: « Hors ligne : les catalogues reviendront avec le réseau. » / « Recherche indisponible pour le moment. »; manual rows stay |
| Close | swipe down, Esc, tap on backdrop, « Fermer » IconButton; returns focus to the opener |

## List screens

| Element | Contract |
|---|---|
| Header | Title (Gabarito 800, 26 px) + count with plural (« 27 livres »); trailing « Ajouter » IconButton (mobile, quiet — the + tile stays the screen's primary) / secondary Button (desktop); « ⋯ » menu: Sélectionner (007), Statistiques (books, films) |
| Tabs | SegmentedTabs (`list-tab-{status}`): Livres **En cours · À lire · Lus · Tous**; Films et séries **En cours · À voir · Vus · Tous**; Morceaux **À écouter · Écoutés · Tous**; Artistes, Recettes, Courses: none. Default: last used on this device, else the first non-empty tab |
| Tools row | search field (« Chercher un livre ou un auteur », existing local search) + **Filtres** button (`list-filters`, label « Filtres » or « Filtres · 2 ») |
| Filtres sheet | Trier par + Ordre (SegmentedTabs), the type's discovery filters (ambiance, rythme), tags, séries/sagas, « Prêtés » (books), « Recommandé par » (017: people); « Réinitialiser » + « Voir les résultats » |
| Groups | En cours tab: « En cours · n » then « En pause · n »; Lus/Vus: « Récemment lus » sorted by finish date with month meta; Courses: unchecked, then « Dans le panier » with « Vider » |
| Row | `ListRow`, `data-testid="list-row"`, ≤ 64 px: cover `s` 34×51 (or icon tile / checkbox for courses), title (Figtree 600, 15 px, ≤ 2 lines), meta (13 px `sourdine`), trailing indicator (one of: progress pill « 36 % », « S2E4 », « Prêté », read-only Stars) |
| Swipe | right → next status (`plume` background, « Commencer » / « Terminé » / « Vu » / « Écouté »); left → « Supprimer » (`sourdine` background) + undo toast; courses: right → check |
| Alternatives | long-press or context-menu key → action Sheet; focus-revealed « Actions » IconButton (`list-row-actions`) |
| Empty | existing `ListEmptyState`, restyled, tutoiement copy |

## Item detail (`/items/[id]`)

**Read mode** (default), top to bottom:

1. Top bar: « ← {Livres|Films et séries|…} » (`detail-back`) · « Modifier » (`detail-edit`, `plume` text).
2. Hero: Cover `m` (92×138) · title (Gabarito 800, 24 px) · creator · year · status chip (domain tint, e.g. « Lu en nov. 2026 », « En cours · p. 212 ») · Stars (interactive, `detail-stars`).
3. Quick actions: status SegmentedTabs (`detail-status`); books en cours: « p. {n} sur {total} » stepper + gauge; series: « Marquer S2E3 vu »; courses: check.
4. « Tes impressions » / « Tes notes de cuisine » (Newsreader italic, left rule in domain colour) — hidden when empty, with « Ajouter tes impressions » quiet link.
5. Citations (books, films): Newsreader italic blocks, « Ajouter une citation ».
6. **Liés** card (`detail-linked`): rows (icon tile or cover, title, one line of context in `sourdine` or Newsreader for souvenir text); actions « + Relier à… » (`detail-link-picker`, `plume`) and « Créer un souvenir ».
7. Résumé (catalog synopsis, clamped to 4 lines, « Lire la suite »).
8. Informations (definition list: éditeur, pages, ISBN, genres, tags, série/saga, plateformes, réalisateur, distribution…).
9. « Supprimer » (quiet text, `detail-delete`) → undo toast.

**Edit mode** (`?edit=1`): the full field set (current `ItemDetailForm` fields, grouped under section labels), sticky bar « Annuler » (secondary) / « Enregistrer » (primary); bottom bar hidden; save keeps « Modifications enregistrées » (`role="status"`); dirty + back/Annuler → Sheet « Abandonner les modifications ? » (« Abandonner » / « Continuer à modifier »).

## LinkPicker (« Relier à… ») — shared with 015 and 017

Sheet with a search field « Chercher dans tout Muni » and kind chips (Tout · Livres · Films · Musique · Recettes · Souvenirs · Séances · Plantes; 017 adds Personnes · Lieux). Results grouped by kind; selected targets show as removable Chips at the top; « Terminé » applies. Which side stores the link is defined by 015 (souvenir side) and 017 (canonical owner table). On an item before 017, only souvenirs (and « Créer un souvenir ») are offered. Dangling targets render « Élément supprimé » (015 edge case).

## Aujourd'hui (`/`)

Order and visibility per research R13. Testids: `today-greeting`, `today-capture`, `today-celebration`, `on-this-day-card` (015), `today-in-progress`, `today-week`, `today-idea`, `today-quote`, `today-welcome`.

- Capture field: a button styled as a field, `+` in an `aube-pale` tile, text « Qu'est-ce que tu veux retenir ? ».
- Ce jour-là card: `aube-pale` → `carte` gradient, surtitle « Ce jour-là · il y a 1 an » in `aube-texte`, title (Gabarito 700), text (Newsreader italic), chips (mood in `aube` fill; people/places from 017), « Masquer pour aujourd'hui ».
- En cours: 2-column cards (cover `s`, title, « p. 212 sur 580 » / « S2 · épisode 3 », gauge in the domain colour).
- Ta semaine: Card titled « Ta semaine », sentence with counts in weight 600 (« **2 films** vus, **1 livre** terminé et **3 séances** de sport. Belle semaine. »), tap → `/recap` (week).
- Une idée: one 014 suggestion with « Plus tard » (`brume`/`plume-pale` quiet button) and the suggestion's own action.
- Welcome (new account): « Note un livre, un film, un souvenir… Muni s'en souvient pour toi. » + chips « Un livre » · « Un film » · « Un souvenir » · « Des courses ».

## Celebration toast

Bottom, above the bottom bar (desktop: bottom-right); `aube-pale` ground, `Feather` icon, title + optional line; `role="status"`, `aria-live="polite"`; 4 s; tap → source; one at a time. Copy examples: « Bravo, « L'Anomalie » rejoint tes livres lus. » · « Ton 18e livre de l'année. » · « Série terminée : Dix pour cent. » · « Objectif atteint : 20 livres en 2026. » Forbidden: points, levels, streak loss, comparisons (009).

## 015 deltas (applied when 015 stories are implemented)

| 015 contract item | Becomes |
|---|---|
| `FEATURE_NAV` Souvenirs / Progression entries | Souvenirs bottom slot + sidebar entry; Progression has no own entry (tabs) |
| Accueil row « Souvenirs · Progression » (T1580) | Dropped |
| Quick-add picker gains « Souvenir » (T1522) | Unified quick-add « Souvenir » chip and « Autre » row |
| Link picker sheet (T1525) | Shared LinkPicker above |
| « Souvenirs liés » section (T1526) | Liés section (souvenirs are one kind among others) |
| Celebration toast (T1564) | Shared Celebration toast |
| Empty-state copy in « vous » | Tutoiement: « Ton fil de vie se remplit au fil de ce que tu vis et notes ici. » · « Un titre et une date suffisent pour garder un bon moment. » · « Fixe-toi une intention, à ton rythme. » · « Tes réalisations apparaîtront ici au fil du temps. » |
| Accueil « Ce jour-là » card above suggestions | Aujourd'hui block 4 (below capture field) |
