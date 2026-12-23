# Contract: Aube — routes, navigation map, screens

**Applies to**: FR-009–FR-015 (navigation), FR-019–FR-036 (quick-add, lists, detail), FR-041–FR-046 (Aujourd'hui, celebrations). French UI only. Supersedes the shell paragraph of [001 ui-routes](../../001-typed-lists-companion/contracts/ui-routes.md) and the navigation section of [015 ui-routes](../../015-memories-growth/contracts/ui-routes.md).

Source of truth in code: `src/components/nav-config.ts` (`NAV_SLOTS`, `SETTINGS_LINK`, `LIBRARY_SEARCH`, `LIBRARY_ENTRIES`, `LOOK_BACK_ENTRIES`, `PRACTICE_ENTRIES`, `ROUTE_ENTRY_POINTS`) and `src/components/hub-tabs-config.ts` (`SOUVENIRS_TABS`). The reachability unit test (`tests/unit/navigation/route-map.test.ts`) walks every `page.tsx` under `src/app/(app)` and fails if a route is missing from `ROUTE_ENTRY_POINTS`, or if a page lights up anything but exactly one slot.

> **Amendment — 2026-12-10, owner decision.** Sport and music practice were hard to reach under « Plus ». The fifth slot becomes **Pratiques** (`/pratiques`): Sport, Musique and Plantes one tap away, each with a last-activity line read offline from the device. « Plus » is gone and its other entries move to where they belong: **« Regarder en arrière »** (Récap, Statistiques de lecture, Statistiques films et séries) becomes a section of the Souvenirs hub and their routes light up Souvenirs; **Recherche** lives only in Bibliothèque (the search entry atop the hub and atop its sidebar section), which `/search` lights up; **Réglages** becomes a gear on Aujourd'hui (mobile) and a quiet link at the sidebar's foot. `/settings` lights up **Aujourd'hui**: its gear lives there, so the bar shows the way back, and every page keeps exactly one active slot. `/more` stays as a permanent redirect to `/pratiques` (old links, bookmarks, the installed PWA). The sections below are updated in place; the 2026-12-09 version is in git history.

## Bottom bar (mobile, < `md`)

| Slot | Label | Icon | Target | Active when |
|---|---|---|---|---|
| 1 | Aujourd'hui | `Sunrise` | `/` | `/`, `/settings` |
| 2 | Bibliothèque | `LibraryBig` | `/library` | `/library`, `/lists/*`, `/music/*`, `/items/*`, `/search`, `/books`, `/movies` (not their `/insights`) |
| 3 | Ajouter (accessible name; no visible label) | `Plus` in a 48×48 `aube` tile | opens quick-add (preset from route) | — |
| 4 | Souvenirs | `Feather` | `/souvenirs` | `/souvenirs*`, `/progression*`, `/recap`, `/books/insights`, `/movies/insights` |
| 5 | Pratiques | `Sprout` | `/pratiques` | `/pratiques`, `/more` (redirect), `/fitness*`, `/music-practice*`, `/plants*` (020 « Projets » adds its route) |

- Active slot: icon and label in `encre`, label weight 600; inactive: `sourdine`. Labels 11 px Figtree, never truncated at 320 px.
- Hidden on: item edit mode (`?edit=1`), while a Sheet is open, `/sign-in`.
- `data-testid`: `nav-slot-today`, `nav-slot-library`, `nav-quick-add` (kept), `nav-slot-souvenirs`, `nav-slot-pratiques`.
- 017's Personnes and Lieux live in **Souvenirs**, in a « Ton carnet » section of the hub next to « Regarder en arrière »; their routes highlight the Souvenirs slot (owner, 2026-12-10).

> **Amended by [028](../../028-edition-directe/spec.md), 2026-12-23.** The bar is also hidden while a text is being edited where it is read (`/souvenirs/[id]` first): it comes back when the text is left, and its room at the end of the page is kept, so nothing jumps. The other pages keep « Hidden on: item edit mode » until their stage.

> **Amended by [028](../../028-edition-directe/spec.md), 2026-12-23.** Stage 3: no item page has an edit mode left, so on `/items/[id]` the bar is hidden only while a text is typed or a sheet is open.

## Top-level destinations (SC-004: ≤ 2 taps from any main screen)

| # | Destination | Route | Path (mobile) |
|---|---|---|---|
| 1 | Aujourd'hui | `/` | Aujourd'hui |
| 2 | Réglages | `/settings` | Aujourd'hui → gear (desktop: sidebar foot) |
| 3 | Bibliothèque | `/library` | Bibliothèque |
| 4 | Recherche | `/search` | Bibliothèque → search entry |
| 5 | Livres | `/lists/books` | Bibliothèque → Livres |
| 6 | Films et séries | `/lists/movies` | Bibliothèque → Films et séries |
| 7 | Artistes | `/music/artists` | Bibliothèque → Artistes |
| 8 | Morceaux | `/music/tracks` | Bibliothèque → Morceaux |
| 9 | Recettes | `/lists/recipes` | Bibliothèque → Recettes |
| 10 | Courses | `/lists/shopping` | Bibliothèque → Courses |
| 11 | Fil de vie | `/souvenirs` | Souvenirs |
| 12 | Souvenirs (liste) | `/souvenirs/liste` | Souvenirs → tab |
| 13 | Objectifs | `/progression` | Souvenirs → tab |
| 14 | Réalisations | `/progression/realisations` | Souvenirs → tab |
| 15 | Récap | `/recap` | Souvenirs → Regarder en arrière → Récap |
| 16 | Statistiques de lecture | `/books/insights` | Souvenirs → Regarder en arrière → Lecture |
| 17 | Statistiques films et séries | `/movies/insights` | Souvenirs → Regarder en arrière → Films et séries |
| 18 | Pratiques | `/pratiques` | Pratiques |
| 19 | Sport | `/fitness` | Pratiques → Sport |
| 20 | Musique (pratique musicale) | `/music-practice` | Pratiques → Musique |
| 21 | Plantes | `/plants` | Pratiques → Plantes |
| 22 | Projets *(020)* | its own route | Pratiques → Projets |

## Secondary routes and their entry points

| Route | Entry point(s) |
|---|---|
| `/items/[id]` | any list row, search result, Liés row, Aujourd'hui En cours card, fil de vie entry |
| `/books`, `/movies` | redirects (kept) |
| `/more` | permanent redirect to `/pratiques` (amendment 2026-12-10) |
| `/plants/potager`, `/plants/potager/[id]`, `/plants/[id]` | Plantes hub SegmentedTabs **Plantes · Potager** (replaces the text link); rows |
| `/fitness/sessions`, `/fitness/history` | Sport hub links (existing) |
| `/fitness/settings` | **new** gear IconButton « Réglages du sport » in the Sport hub header (route was unlinked) |
| `/fitness/workout/[id]`, `/fitness/exercises/[exerciseId]/progression` | Sport hub / workout screens (existing) |
| `/music-practice/compositions*`, `/dj-sets*`, `/apprentissage*` | Pratique musicale hub tabs (existing) |
| `/fitness/workout/[id]` (in progress) | also the Pratiques Sport row, while its line reads « Séance en cours · Reprendre » |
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
4. Desktop: same content as a page; the sidebar also lists Recherche and the entries.

## Pratiques (`/pratiques`) — amendment 2026-12-10

Title « Pratiques », then one ListRow per practice (`data-testid="practice-entry-{fitness|music-practice|plants}"`), one column on mobile, two on desktop: domain icon tile, label, **last-activity line**, chevron. The line is read from IndexedDB only (works offline), refreshed when a sync run ends, blank until the first read, and falls back to the static hint when there is nothing to tell:

| Row | Line (first that applies) | Fallback hint |
|---|---|---|
| Sport → `/fitness` | workout in progress: « Séance en cours · Reprendre » (the row then leads to `/fitness/workout/[id]`) · else last completed workout: « Dernière séance {when} » | « Séances, programme et historique » |
| Musique → `/music-practice` | latest practice log or composition session (`lastWorkedAt`): « Pratiqué {when} » | « Compositions, DJ sets et apprentissage » |
| Plantes → `/plants` | latest watering across plants: « Dernier arrosage {when} » · else « {n} plante(s) » | « Arrosage, soins et potager » |

`{when}`: « aujourd'hui », « hier », « il y a 3 jours » within the week, then « le 3 déc. » (`formatDaysAgoFr`); days after today (another device's clock) are ignored. Watering has no schedule in 013, so « à arroser » is not offered. Calm wording only: no streak, no « en retard ».

Data-driven: each `PRACTICE_ENTRIES` item in `nav-config.ts` carries its route, label, icon, hint and `activity` (`read(context, today)` returning `none | ongoing | last | count`, plus the message keys: `lastKey`, optional `todayKey` for a day-of sentence such as 020's « Avancé aujourd'hui », `ongoing`, `countKey`). 020 adds « Projets » with one entry there (and its route in `PRACTICES_SECTION_ROOTS`); its test id is `practice-entry-{key}`.

## Souvenirs slot

One SegmentedTabs bar (route links, `aria-current="page"`) on the four 015 screens: **Fil de vie** (`/souvenirs`) · **Souvenirs** (`/souvenirs/liste`) · **Objectifs** (`/progression`) · **Réalisations** (`/progression/realisations`). Testids keep 015's (`souvenirs-tab-*`, `progression-tab-*`). On these routes the + presets **Souvenir** (Objectifs/Réalisations keep their own « Nouvel objectif » / « Ajouter une réalisation » buttons).

**« Regarder en arrière »** *(amendment 2026-12-10)*: on the Fil de vie, between the tabs and the filters, a surtitle and one row of three compact tiles (`data-testid="look-back-{recap|books-insights|movies-insights}"`): Récap · Lecture · Films et séries on a phone (icon over label), full labels on desktop; the accessible name is always the full one (« Statistiques de lecture »). `/recap`, `/books/insights` and `/movies/insights` light up the Souvenirs slot.

## Desktop sidebar (≥ `md`)

Top: **Ajouter** button (primary, `data-testid="sidebar-quick-add"`). Then the bar's tree: Aujourd'hui · **Bibliothèque** (nested: Recherche, Livres, Films et séries, Artistes, Morceaux, Recettes, Courses) · **Souvenirs** (nested: Récap, Statistiques de lecture, Statistiques films et séries) · **Pratiques** (nested: Sport, Musique, Plantes). The most specific link is the current one: a nested entry on its route, else the section heading (e.g. `/souvenirs/liste`). Foot: **Réglages**, a quiet `sourdine` link (`data-testid="sidebar-settings"`, current on `/settings` instead of Aujourd'hui), then the sync status line. No floating +.

## Quick-add sheet

> **Amended by [021 — Idées](../../021-idees/spec.md) (2026-12-11).** A chip **Idée** (`Lightbulb`, `plume`) comes second, after « Tout »; under « Tout » the « Autre » rows gain « Idée « … » ». The field is a one-line text area that grows with its text, so an idea keeps its line breaks (« Noter l'idée », `quick-add-idea-save`). See [021 ui-routes](../../021-idees/contracts/ui-routes.md).

| Element | Contract |
|---|---|
| Open from | + slot (preset from route: typed list → its chip; `/souvenirs*` and `/progression*` → Souvenir *(owner, 2026-12-13)*; else Tout), Aujourd'hui capture field (Tout), list header « Ajouter », sidebar « Ajouter », welcome-card chips |
| Sheet | `Sheet` (native `<dialog>`), `data-testid="quick-add-sheet"`, autofocus on the field |
| Field | placeholder « Qu'est-ce que tu veux retenir ? », `data-testid="quick-add-input"`, barcode IconButton « Scanner un ISBN » (mobile, chips Tout/Livre) |
| Chips | **Tout · Livre · Film · Musique · Recette · Courses · Souvenir** (`quick-add-chip-{all|book|movie|music|recipe|shopping|souvenir}`), single choice, horizontal scroll |
| Groups (Tout) | « Déjà chez toi » (≤ 3, local, from 2 chars) → « Livres » (≤ 3) → « Films et séries » (≤ 3) → « Musique » (≤ 2 artistes + ≤ 2 morceaux) → « Autre » |
| « Autre » rows | « Souvenir « {q} » — Avec la date d'aujourd'hui » · « Ajouter aux courses » · « Livre « {q} » sans fiche » · « Film « {q} » sans fiche » · « Recette « {q} » » · « Artiste « {q} » » · « Morceau « {q} » » (scoped chips show only their own manual row) |
| Result row | `quick-add-result`, cover `s` or icon tile, title, meta (« Gaël Faye · 2024 · Grasset »), trailing « + » IconButton (`aube` for the first catalog row, `brume` for others); states `data-state="idle|adding|added|exists"` |
| After add | row shows « Ajouté » + inline status SegmentedTabs (books À lire · En cours · Lu; films/séries À voir · En cours (series only) · Vu; morceaux À écouter · Écouté); souvenir row shows « Compléter » → `/souvenirs/[id]`; screen reader announcement « Ajouté à tes livres » |
| Courses chaining | field clears and keeps focus; « Ajoutés : lait, œufs » chips line at the bottom. *Amended 2026-12-18 by [025](../../025-quantites-courses/spec.md): each footer chip shows its quantity (« 6 œufs », « 1,5 L lait »); when an add merged into a line or revived a checked one, the footer carries the message and « Annuler » while the sheet is open (the sheet is a modal dialog, the app toast behind it cannot be reached), and the same « Annuler » moves to the app's undo toast when the sheet closes with it unused* |
| « Ajouter aux courses » row (025) | the text is read for a quantity; the row shows the understood name and quantity before adding. Under the « Courses » chip it offers − / + and the put-forward units (the others behind « Autre unité »); the quantity pins once the owner touches it. The added line is data (`{ name, quantity }`) formatted by the components |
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
| Row | `ListRow`, `data-testid="list-row"`, ≤ 64 px: cover `s` 34×51 (or icon tile / checkbox for courses), title (Figtree 600, 15 px, ≤ 2 lines), meta (13 px `sourdine`), trailing indicator (one of: progress pill « 36 % », « S2E4 », « Prêté », read-only Stars). *Amended 2026-12-18 by [025](../../025-quantites-courses/spec.md): a courses row shows its quantity at the right in a column aligned across rows (tabular figures, nothing at the default), the lots (« 2 boîtes de 6 ») for a lot product, the précision on the meta line, and « quantité : » in its accessible name; it has no − / + (the quantity is edited on the fiche)* |
| Swipe | right → next status (`plume` background, « Commencer » / « Terminé » / « Vu » / « Écouté »); left → « Supprimer » (`sourdine` background) + undo toast; courses: right → check |
| Alternatives | long-press or context-menu key → action Sheet; focus-revealed « Actions » IconButton (`list-row-actions`) |
| Empty | existing `ListEmptyState`, restyled, tutoiement copy |

## Item detail (`/items/[id]`)

**Read mode** (default), top to bottom:

1. Top bar: « ← {Livres|Films et séries|…} » (`detail-back`) · « Modifier » (`detail-edit`, `plume` text).
2. Hero: Cover `m` (92×138) · title (Gabarito 800, 24 px) · creator · year · status chip (domain tint, e.g. « Lu en nov. 2026 », « En cours · p. 212 ») · Stars (interactive, `detail-stars`).
3. Quick actions: status SegmentedTabs (`detail-status`); books en cours: « p. {n} sur {total} » stepper + gauge; series: « Marquer S2E3 vu »; courses: check. *Amended 2026-12-18 by 025: courses also show « Quantité » (− / number / +, unit chips then « Autre unité », « Précision »), with the lots line « 2 boîtes de 6 » under the whole quantity control; in the edit form an invalid number keeps the last good one with a calm message, and a précision over 80 characters blocks saving unless it is an unchanged pre-025 one.* *Amended 2026-12-22 by [026](../../026-jours-de-lecture/spec.md): a book shows « J'ai lu aujourd'hui » (`read-today`) under its page stepper, for every status. On « À lire » or « En pause », marking today also moves it to « En cours », undone by the same « Annuler ». Saving a new non-empty page records today silently; emptying the page field clears the page instead of saving 0, and leaving an empty field saves nothing. After the citations, « Jours de lecture » (`reading-days-section`): the count, « Hier » and « Autre jour… » (no future day; picking today behaves like the button), then the days by month, newest first, 10 then « Voir plus » by 30, each removable with « Annuler » except the finish day (« Terminé »). Without any day, only the two buttons show.*
4. « Tes impressions » / « Tes notes de cuisine » (Newsreader italic, left rule in domain colour) — hidden when empty, with « Ajouter tes impressions » quiet link.
5. Citations (books, films): Newsreader italic blocks, « Ajouter une citation ».
6. **Liés** card (`detail-linked`): rows (icon tile or cover, title, one line of context in `sourdine` or Newsreader for souvenir text); actions « + Relier à… » (`detail-link-picker`, `plume`) and « Créer un souvenir ».
7. Résumé (catalog synopsis, clamped to 4 lines, « Lire la suite »).
8. Informations (definition list: éditeur, pages, ISBN, genres, tags, série/saga, plateformes, réalisateur, distribution…).
9. « Supprimer » (quiet text, `detail-delete`) → undo toast.

**Edit mode** (`?edit=1`): the full field set (current `ItemDetailForm` fields, grouped under section labels), sticky bar « Annuler » (secondary) / « Enregistrer » (primary); bottom bar hidden; save keeps « Modifications enregistrées » (`role="status"`); dirty + back/Annuler → Sheet « Abandonner les modifications ? » (« Abandonner » / « Continuer à modifier »).

> **Amended by [028](../../028-edition-directe/spec.md), 2026-12-23.** Books, films and series first.
> **Read mode** is their only mode, top to bottom: « ← {Livres|Films et séries} », without « Modifier »; cover, title, author · year, « Conseillé par », chips, stars; once, on the first pages, « Touche un texte pour le modifier. »; the quick actions (status, « Terminé quand ? » / « Vu quand ? » right after « Lu » / « Vu » only, « Je l'ai », page, « J'ai lu aujourd'hui » until « Lu », next episode); « Tes impressions »; **« Rangement »**, one line for each filled setting (tags, série or saga, ambiance, rythme, prêté à, rappel); the **« + » line** of the empty fields, four then « Autres… » (028 FR-040); citations; jours de lecture, épisodes, éditions; « Liés »; « Résumé »; « Informations », catalog facts only, nothing to touch; « Supprimer ». « Ajouter tes impressions » is « + Impressions » there, and tags, série and saga leave « Informations ».
> **Edit mode** is gone for them: `?edit=1` opens the page and leaves the address, offline too. In the split panel, « Ouvrir la fiche » (`detail-open-page`) replaces « Modifier ». The other types keep both modes until stage 3.

> **Amended by [028](../../028-edition-directe/spec.md), 2026-12-23.** Stage 3: every item type now, not books, films and series only. No item page has « Modifier », a form, a sticky bar or « Abandonner les modifications ? »; `?edit=1` opens the page and leaves the address; the split panel offers « Ouvrir la fiche ».
> - **Recette**: cover, title, chip; « Fait aujourd'hui » actions; « Ingrédients », « Étapes », « Tes notes de cuisine », edited line by line; « Rangement » (ouvrage and page); the « + » line (Ingrédients · Étapes · Notes de cuisine · Ouvrage); « Liés »; « Supprimer ».
> - **Courses**: name, chip; « Quantité » and its units; « Précision » (« + Précision » when empty); « Dans le panier »; « Supprimer ».
> - **Artiste, morceau**: cover, title, the track's artist, « Conseillé par », chip, stars; status (morceau); « Tes impressions »; « Rangement » (album and année of a track, then the links: « Ouvrir », « Changer »); the « + » line, four then « Autres… »; « Liés »; « Supprimer ».
> - **Idée**: see [021 ui-routes](../../021-idees/contracts/ui-routes.md).

## LinkPicker (« Relier à… ») — shared with 015 and 017

Sheet with a search field « Chercher dans tout Muni » and kind chips (Tout · Livres · Films · Musique · Recettes · Souvenirs · Séances · Plantes; 017 adds Personnes · Lieux). Results grouped by kind; selected targets show as removable Chips at the top; « Terminé » applies. Which side stores the link is defined by 015 (souvenir side) and 017 (canonical owner table). On an item before 017, only souvenirs (and « Créer un souvenir ») are offered. Dangling targets render « Élément supprimé » (015 edge case).

> **Amended by [028](../../028-edition-directe/spec.md), 2026-12-23.** On an item page, each pick is saved at once: no « Terminé » and no role chips (028 FR-019).

## Aujourd'hui (`/`)

Order and visibility per research R13. Testids: `today-greeting`, `today-capture`, `today-celebration`, `on-this-day-card` (015), `today-in-progress`, `today-week`, `today-idea`, `today-quote`, `today-welcome`.

> **Amended by [022 — Suivi de composition](../../022-suivi-composition/contracts/ui-routes.md#aujourdhui-amends-016) (2026-12-13).** Order: greeting · capture · welcome · Ce jour-là · En cours (the composition focus tile `today-composition-focus` first, full width, above the grid) · projets (020) · Ta semaine · `today-idea-resurfacing` · `today-composition-stall` · `today-suggestion` · citation. The stall card « Une composition au repos » offers « Reprendre », « Mettre en pause » and « Plus tard ». The three gentle nudges show **at most two** at a time, in that order (`src/application/today/gentle-nudges.ts`).

> **Amended by [021 — Idées](../../021-idees/spec.md) (2026-12-11).** The capture field gains an **Idée** shortcut at its trailing edge (`today-capture-idea`), opening quick add on « Idée ». A new block « Il y a un mois, tu as noté… » (`today-idea-resurfacing`) sits between « Ta semaine » and the 014 block. The 014 block « Une idée » becomes **« Une suggestion »** (`today-suggestion`, keys `today.suggestion.*`), so « idée » only ever means the owner's own ideas. Order: greeting → capture (→ welcome) → Ce jour-là → En cours → Ta semaine → `today-idea-resurfacing` → `today-suggestion` → quote. `<main>` carries `data-today-ready` once the blocks are read (the `muni:today-ready` mark is not visible under a faked clock).

- Réglages *(amendment 2026-12-10)*: a quiet gear IconButton link at the top right of the greeting header, accessible name « Réglages », 44×44 target, inside `pt-safe` like the rest of the screen (`data-testid="today-settings"`); mobile only, desktop has the sidebar's foot link.

- Capture field: a button styled as a field, `+` in an `aube-pale` tile, text « Qu'est-ce que tu veux retenir ? ».
- Ce jour-là card: `aube-pale` → `carte` gradient, surtitle « Ce jour-là · il y a 1 an » in `aube-texte`, title (Gabarito 700), text (Newsreader italic), chips (mood in `aube` fill; people/places from 017), « Masquer pour aujourd'hui ».
- En cours: 2-column cards (cover `s`, title, « p. 212 sur 580 » / « S2 · épisode 3 », gauge in the domain colour). *Amended 2026-12-22 by [026](../../026-jours-de-lecture/spec.md): a book tile holds the link and, under it, the button (`read-today`, `aria-pressed`, at least 44 × 44 px, named « J'ai lu aujourd'hui : {titre} »). A first tap records today with a toast and « Annuler »; a tap on « ✓ Lu aujourd'hui » opens the sheet « Où en es-tu ? » (`where-are-you`: an optional page, « Retirer ce jour »). Series and workout tiles do not change. Tiles keep the order shown at this opening of the screen, and the grid goes to one column when narrower than 19 rem.*
- Ta semaine: Card titled « Ta semaine », sentence with counts in weight 600 (« **2 films** vus, **1 livre** terminé et **3 séances** de sport. Belle semaine. »), tap → `/recap` (week). *Amended 2026-12-22 by [026](../../026-jours-de-lecture/spec.md): a part « **{n} jours** de lecture » follows the finished books (distinct days; left out when the only ones are finish days), within the same three parts.*
- Une idée: one 014 suggestion with « Plus tard » (`brume`/`plume-pale` quiet button) and the suggestion's own action.
- Welcome (new account): « Note un livre, un film, un souvenir… Muni s'en souvient pour toi. » + chips « Un livre » · « Un film » · « Un souvenir » · « Des courses ».

## Celebration toast

> **Amended by [021 — Idées](../../021-idees/spec.md) (2026-12-11).** A realised idea celebrates « Idée réalisée : {titre}. » (kind `idea_realized`, no second line, tap → the idea).

Bottom, above the bottom bar (desktop: bottom-right); *(amendment 2026-12-10)* on a screen with its own sticky bar (edit mode, goal form: `data-action-bar`), above that bar on desktop too, never over « Enregistrer » — the same for the undo toast and « Nouvelle version »; `aube-pale` ground, `Feather` icon, title + optional line; `role="status"`, `aria-live="polite"`; 4 s; tap → source; one at a time. Copy examples: « Bravo, « L'Anomalie » rejoint tes livres lus. » · « Ton 18e livre de l'année. » · « Série terminée : Dix pour cent. » · « Objectif atteint : 20 livres en 2026. » Forbidden: points, levels, streak loss, comparisons (009).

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
