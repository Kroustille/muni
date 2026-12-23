# Feature Specification: Refonte « Aube » (identity, navigation, capture, calm lists, Aujourd'hui)

**Feature directory**: `specs/016-refonte-aube/`

**Feature Branch**: `016-refonte-aube`

**Created**: 2026-12-09

**Status**: Implemented **2026-12-13** (T1690, the CI gate on `main`, follows the merge) — product decisions from the owner **2026-12-09** (approved redesign proposal); [plan](plan.md), [research](research.md), [contracts](contracts/) and [tasks](tasks.md) **2026-12-09** (T1601–T1699).

**Input**: Muni works, but on a phone it reads like a back office: half the app has no entry point, the home screen counts instead of telling, lists look like dashboards (status selects, red delete on every row, red-to-green rating squares), capturing a book takes 5 gestures plus a scroll, and there is no visual system (~40 button styles, ISO dates, « activité(s) », « vous » and « tu » mixed). The owner approved a redesign built around the three goals of the app: **(1) note things so as not to forget them**, **(2) a life partner that helps you feel happy**, **(3) relive memories and be glad you recorded them**. Evidence: a first-time-user walkthrough (105 screenshots, mobile 390×844 and desktop) and a UI code audit, summarised in the approved proposal.

**Depends on**: 001 foundation (offline store, sync, quick-add, i18n, theme preference); 002–004 catalogs (Open Library, Wikidata, MusicBrainz server proxies, rule X2); 005 design system (superseded by this spec); 011 récap contributors (Ta semaine); 014 suggestions (Une idée); 015 souvenirs, Ce jour-là, goals, réalisations (screens restyled and hosted here, see [How 016 and 015 interleave](#how-016-and-015-interleave)).

**Supersedes**: [`docs/design-specification.md`](../../docs/design-specification.md) "ink + teal / Fraunces" (rewritten for Aube) and [005](../005-design-system/spec.md). **Amends**: 001 shell and quick-add contract, 011's locked "Récap in bottom nav" (moves to Plus), 014 presentation (one idea at a time), 015 navigation and copy (see contracts/ui-routes.md § 015 deltas). **Followed by**: [017 Personnes & Lieux](../017-personnes-lieux/spec.md), which plugs people and places into the Liés section and the « Relier à… » picker defined here.

**Amended by**: [018 — Livres envies](../018-livres-envies/spec.md) (2026-12-11) for the Livres tabs (a « Pas chez moi » tab after « Lus », with a share card), quick add (a « Pas encore chez moi » toggle chip and a « Conseillé par » button on book results), the item read and edit views (the chip, « Je l'ai », « Conseillé par » in « L'essentiel »), security headers (`/envies/*` answers carry their own: `no-store`, `no-referrer`, `noindex` and a CSP without scripts) and the service worker rules (`/envies/` and `/api/wishlist-share` are never cached); and by [017 — Personnes & Lieux](../017-personnes-lieux/spec.md) (2026-12-13) for quick add (under a souvenir just added, an optional « Avec qui ? » person field) and the shared picker (« Personnes » and « Lieux » results, « Nouvelle personne » / « Nouveau lieu »).

**Amended by (025)**: [025 — Quantités dans les courses](../025-quantites-courses/spec.md) (2026-12-18) for quick add's « Ajouter aux courses » row (the quantity is read from the text and shown before adding, with − / + and units under « Courses »; an add can merge into or revive a line, with « Annuler »), the shopping row (the quantity at the right, lots, précision on the meta line) and the item read and edit views (a « Quantité » control).

**Amended by (026)**: [026 — Jours de lecture](../026-jours-de-lecture/spec.md) (2026-12-22) for Aujourd'hui (an « En cours » book tile holds a link and a « J'ai lu aujourd'hui » button, US7 and FR-041), « Ta semaine » (« {n} jours de lecture », FR-042) and the book fiche (the same button and a « Jours de lecture » section).

## Clarifications

### Session 2026-12-09 (owner — locked)

| Topic | Decision |
|---|---|
| **Identity** | Direction **A « Aube »**: ink blue-black structure `encre` #171A2F, ground `brume` #F4F3F8, one warm accent `aube` #FF7A45 (#FF8E5E dark) reserved for actions and joyful moments, `plume` #4C42D6 (#A69DFF dark) for selection and links, `sourdine` #67647D for secondary text. Domain colours used only small: livres #C2456B, films #3D6FE0, musique #8B5CF6, recettes #C98A12, courses #13958F, plantes #4E9A2A, sport #D24A8E, souvenirs = aube. Direction B « Carnet de nuit » rejected. |
| **Typography** | **Gabarito** (titles, numbers), **Figtree** (UI), **Newsreader italic** = "the user's own words" (souvenirs, notes, quotes). |
| **Rules** | One action colour per screen; no red except real errors; covers wherever available; French dates (« 8 nov. »); **tu** everywhere; correct plurals. |
| **Mobile navigation** | Bottom bar with 5 slots: **Aujourd'hui · Bibliothèque · Ajouter (+) · Souvenirs · Plus**. Bibliothèque groups livres, films/séries, musique (artistes, morceaux), recettes, courses. Plus groups Plantes, Sport, Pratique musicale, Récap, statistiques, Réglages. **No page left without an entry point.** |
| **Covers** | Yes: book covers (Open Library) and posters (Wikidata/Commons), always fetched and cached by the app's server and served from the app's own origin (X2: the client never calls third parties). |
| **Links** | Typed links with automatic backlinks (« Liés » section on every detail page) and a « Relier à… » picker. **No graph view, no `[[ ]]` syntax.** Personnes and Lieux are specified in **017**. |
| **E2E tests** | Tests that depend on current labels may be rewritten. |

The full token set, type scale, motifs and component rules live in [`docs/design-specification.md`](../../docs/design-specification.md) (rewritten with this spec); this spec states behaviour and acceptance only.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Find every part of Muni on my phone (Priority: P1)

On a phone, the user sees five places at the bottom: **Aujourd'hui**, **Bibliothèque**, a central **+**, **Souvenirs** and **Plus**. Bibliothèque lists everything they collect (livres, films et séries, artistes, morceaux, recettes, courses); Souvenirs holds the fil de vie, souvenirs, objectifs and réalisations; Plus holds plantes, sport, pratique musicale, récap, statistics, recherche and réglages. Nothing requires typing a URL any more.

**Why this priority**: The audit's first finding — Souvenirs, Progression, Plantes, Pratique musicale and the reading/film statistics have no mobile entry point. Every other improvement is invisible if the user cannot reach the screen.

**Independent Test**: On a 390×844 viewport, starting from any main screen, reach each top-level destination of [contracts/ui-routes.md](contracts/ui-routes.md) in at most 2 taps; an automated route-map test finds no route without an entry point.

**Acceptance Scenarios**:

1. **Given** any main screen on mobile, **When** the user taps **Bibliothèque** then **Livres**, **Then** the Livres list opens (2 taps), and the Bibliothèque slot stays highlighted.
2. **Given** any main screen, **When** the user taps **Plus**, **Then** Plantes, Sport, Pratique musicale, Récap, Statistiques de lecture, Statistiques films et séries, Recherche and Réglages are listed, each one tap away.
3. **Given** the Souvenirs slot, **When** opened, **Then** tabs **Fil de vie · Souvenirs · Objectifs · Réalisations** switch between the 015 screens in one tap.
4. **Given** a book detail screen, **When** the user looks at the top bar, **Then** a back control names the list (« ← Livres ») and returns to it.
5. **Given** a desktop browser (≥ 768 px), **When** the app loads, **Then** the sidebar shows the same grouping (Aujourd'hui, Bibliothèque and its lists, Souvenirs, then the Plus entries) and an **Ajouter** button; there is no floating + button.

---

### User Story 2 - One warm, coherent visual language in natural French (Priority: P1)

Every screen wears the Aube identity: ink structure, a pale ground, white cards, a single orange action per screen, violet for selection and links, small domain colours, Gabarito titles, Figtree text and Newsreader italic only for what the user wrote. Dates read « 8 nov. », counts read « 1 livre », « 3 séances », and Muni says « tu » everywhere. Red only appears for a real error.

**Why this priority**: "Pas de système visuel" is the audit's fifth finding and the base every other story builds on; inconsistent language (« vous » / « tu », ISO dates, « (s) ») undermines the companion tone.

**Independent Test**: Unit tests prove every declared token pair meets WCAG AA in light and dark, fr.json contains no « vous/votre/vos » and no « (s) », and no component uses raw colours; an e2e pass over the 8 key screens finds no ISO date, no more than one primary (aube) control, and no axe colour-contrast violation in either theme.

**Acceptance Scenarios**:

1. **Given** the system in dark mode and Réglages › Apparence on **Système**, **When** any screen opens, **Then** it uses the Aube dark palette; choosing **Clair** or **Sombre** overrides it (existing preference kept).
2. **Given** any screen, **When** it renders, **Then** at most one control uses the aube fill; links and selected states use plume; destructive actions (Supprimer) are quiet text, not red.
3. **Given** a souvenir text, an item's notes or a quote, **When** displayed, **Then** it uses Newsreader italic; app-authored copy never does.
4. **Given** a book finished on 1 November, **When** shown in a list or the fil de vie, **Then** the date reads « 1er nov. » (« 1er nov. 2025 » when not in the current year), never « 2025-11-01 ».
5. **Given** 1 activity this week, **When** the récap teaser renders, **Then** it reads « 1 activité cette semaine »; with 0 it reads « 0 activité » or the block is hidden — never « activité(s) ».
6. **Given** a failed save or a validation error, **When** shown, **Then** it uses the error colour with a text message (not colour alone).

---

### User Story 3 - Note anything in two or three gestures (Priority: P1)

From anywhere, the user taps **+** (or the « Qu'est-ce que tu veux retenir ? » field on Aujourd'hui) and types. While they type, Muni shows what they already have, matching books, films and music from the catalogs with covers, and other options: a souvenir with today's date, or the shopping list. One tap adds; a second optional tap picks the status (À lire · En cours · Lu). For courses, the field clears after each add so several items can be chained.

**Why this priority**: Goal (1). Capture speed is constitution principle II; today a book takes 5 gestures plus a scroll and every domain adds differently.

**Independent Test**: From Aujourd'hui, add « Jacaranda » (Gaël Faye) from the catalog as **Lu** in ≤ 3 taps plus typing; add a souvenir and a shopping item in ≤ 2 taps plus typing each; go offline and add a book by title only.

**Acceptance Scenarios**:

1. **Given** Aujourd'hui, **When** the user taps the capture field, types « jacaranda » and taps **+** on the first book result, **Then** the book is saved with status **À lire** and its cover, the row shows « Ajouté », and an inline status choice appears; tapping **Lu** sets it (3 taps total).
2. **Given** the sheet, **When** the user types « lait » and taps **Ajouter aux courses**, **Then** the item is added, the field clears and keeps focus; typing « œufs » and tapping again adds a second item without reopening the sheet.
3. **Given** the sheet, **When** the user types « Concert au Zénith » and taps **Souvenir « Concert au Zénith »**, **Then** a souvenir dated today is saved (015 FR-001) and the row offers **Compléter** (opens the souvenir).
4. **Given** no network, **When** the user types a title, **Then** catalog groups are replaced by a calm « Hors ligne : les catalogues reviendront avec le réseau. » line and title-only rows for every type still add instantly.
5. **Given** a catalog result already in the library, **When** displayed, **Then** it reads « Déjà dans ta bibliothèque » and tapping it opens the existing item instead of adding a duplicate.
6. **Given** the Livres list, **When** the user taps **+**, **Then** the sheet opens with the **Livre** chip selected.
7. **Given** the chip **Livre** on a phone, **When** the user taps the barcode button in the field, **Then** the existing ISBN scanner opens.

---

### User Story 4 - Calm lists I can scan at a glance (Priority: P1)

A list shows its title and count, status tabs (En cours · À lire · Lus · Tous for books), one search field and one **Filtres** button. Rows are compact — cover, title, one line of meta, one indicator (progress, stars, next episode or « Prêté ») — so eight books fit on a phone screen instead of three. Swiping a row changes its status or deletes it with undo.

**Why this priority**: Goal (1) and audit finding 3. Lists are where the user spends most of their time.

**Independent Test**: With 12 read books, the **Lus** tab at 390×844 shows at least 8 full rows; swipe right on an « À lire » row moves it to « En cours »; swipe left deletes with an undo toast; the same two actions work by long-press and by keyboard.

**Acceptance Scenarios**:

1. **Given** the Livres list, **When** it opens, **Then** above the first row there are only: the title with count (« 27 livres »), the tabs, and a row with the search field and **Filtres** — no status select, no sort selects, no per-row buttons.
2. **Given** filters set in the **Filtres** sheet (sort, ambiance, tags, saga…), **When** closed, **Then** the button shows the active filter count (« Filtres · 2 ») and the list applies them.
3. **Given** a row, **When** the user swipes right past the threshold, **Then** the item moves to the next status (À lire → En cours → Lu; À voir → Vu; À écouter → Écouté) and a toast confirms with **Annuler**.
4. **Given** a row, **When** the user swipes left past the threshold, **Then** the item is soft-deleted with the 001 undo toast.
5. **Given** a keyboard or screen-reader user, **When** a row is focused, **Then** an **Actions** button becomes available offering the same status and delete actions; a long-press opens the same action sheet.
6. **Given** the **En cours** tab, **When** some books are paused, **Then** they appear in a second group « En pause » under « En cours ».
7. **Given** bulk selection (007), **When** the user opens the list menu and taps **Sélectionner**, **Then** the existing multi-select flow works with the new rows.

---

### User Story 5 - Covers and posters everywhere (Priority: P2)

Books show their cover and films/series their poster in quick-add results, lists, the detail page, Aujourd'hui and the fil de vie. The images come from Muni's own server; when there is none (or offline before it was ever seen) a typographic placeholder in the domain colour shows the title.

**Why this priority**: Covers make lists recognisable and memories vivid, but every screen works with placeholders, so it follows the P1 structure.

**Independent Test**: Add a book from the catalog; its cover appears from `/api/covers/…` (same origin) within 2 s; reload offline: it still shows; a recipe shows a placeholder; the network log shows no request to a third-party host.

**Acceptance Scenarios**:

1. **Given** a book added from Open Library, **When** any screen shows it, **Then** the cover image is loaded from `/api/covers/book?…` on the app origin.
2. **Given** a film with an IMDb id, **When** shown, **Then** the poster is loaded from `/api/covers/movie?…` when Wikidata/Commons has one, else the placeholder stays.
3. **Given** a cover seen once, **When** the device is offline, **Then** it is shown from the service-worker cache.
4. **Given** a slow network, **When** a list renders, **Then** placeholders hold the exact cover box (2:3) and images fade in without moving the layout.
5. **Given** the user signs out, **When** sign-out completes, **Then** the covers cache on the device is cleared.

---

### User Story 6 - A detail page worth rereading (Priority: P2)

Opening a book shows a reading view: large cover, title, author and year, status (« Lu en nov. 2026 »), stars, the user's own impressions in italic, their quotes, the catalog synopsis, and **Liés** — souvenirs and (with 017) people and places linked to it, with « Relier à… ». Changing status, rating, or pages read happens right there; **Modifier** opens the full form in a separate mode with **Enregistrer** always visible.

**Why this priority**: Goals (2) and (3): the detail page is where a finished book becomes a memory. Today it is a 2 168 px form with no title, no cover and Enregistrer at the bottom.

**Independent Test**: Open a read book with notes, 3 quotes and a linked souvenir: title, cover, status and stars are visible without scrolling at 390×844; tap 4 stars → saved; **Modifier** → change the author → **Enregistrer** → back to the reading view with « Modifications enregistrées ».

**Acceptance Scenarios**:

1. **Given** a book detail, **When** it opens, **Then** it is in read mode with cover, title, author · year, status chip, stars, impressions (Newsreader italic), quotes, synopsis (clamped, « Lire la suite »), Liés, and an Informations block.
2. **Given** read mode, **When** the user taps a star, changes the status, edits « p. 212 sur 580 » or marks the next episode watched, **Then** the single field is saved immediately (offline included) without entering edit mode.
3. **Given** read mode, **When** the user taps **Modifier**, **Then** the URL gains `?edit=1`, the full form appears with a sticky **Annuler / Enregistrer** bar and the bottom nav hidden; **Enregistrer** returns to read mode.
4. **Given** unsaved edits, **When** the user taps back or **Annuler**, **Then** a sheet asks « Abandonner les modifications ? ».
5. **Given** a souvenir linking this book (015), **When** the detail opens, **Then** Liés lists it with its date and first words in italic; **Relier à…** opens the shared picker; **Créer un souvenir** opens a souvenir prefilled with this link.
6. **Given** read mode, **When** the user taps **Supprimer** at the bottom, **Then** the item is soft-deleted with undo, and the control is not red.

*Amended by [028](../028-edition-directe/spec.md), 2026-12-23: books and films first. In scenarios 3 and 4, a book's, a film's or a series' page has no « Modifier », no `?edit=1` form, no Annuler / Enregistrer bar and no « Abandonner les modifications ? »: each thing is changed where it is read and saved at once, with « Annuler », and `?edit=1` opens the page and leaves the address. The same goes for the « Unsaved edit » edge case. Recipes, courses, music and ideas keep « Modifier » until stage 3.*

*Amended by [028](../028-edition-directe/spec.md), 2026-12-23: stage 3: scenarios 3 and 4 and the « Unsaved edit » edge case no longer apply to any item page.*

---

### User Story 7 - Aujourd'hui: a home that keeps me company (Priority: P2)

The home screen becomes **Aujourd'hui**: « Mercredi 9 décembre · Bonsoir », the capture field, a souvenir from this day in a previous year (015 Ce jour-là), what is in progress (book with page progress, series with next episode), « Ta semaine » in one sentence (« 2 films vus, 1 livre terminé et 3 séances de sport. Belle semaine. »), and one gentle idea (014). Each block only appears when it has something to say. *Amended 2026-12-22 by [026](../026-jours-de-lecture/spec.md): each book in progress also has « J'ai lu aujourd'hui » on its tile, one tap, offline, and « Ta semaine » can say « 5 jours de lecture ».*

**Why this priority**: Goal (2), and the entry point for goal (3). The current home (counters + last 20 items, shopping included) "counts instead of telling".

**Independent Test**: With one book in progress, one souvenir backdated exactly one year, and 3 activities this week, Aujourd'hui shows greeting, capture field, Ce jour-là, En cours, Ta semaine and Une idée in that order; with an empty account it shows greeting, capture field and a welcome card only.

**Acceptance Scenarios**:

1. **Given** 18:30 Europe/Paris, **When** Aujourd'hui opens, **Then** it shows the long French date and « Bonsoir » (« Bonjour » from 05:00 to 17:59).
2. **Given** a book with status En cours and pages read, **When** Aujourd'hui opens, **Then** En cours shows its cover, title, « p. 212 sur 580 » and a progress gauge; a series in progress shows « S2 · épisode 3 »; at most 4 cards.
3. **Given** activities this week from récap data, **When** Aujourd'hui opens, **Then** Ta semaine is one sentence naming at most 3 domains with correct plurals; with no activity the block is hidden (no « 0 » sentence, no guilt).
4. **Given** 014's daily pair, **When** Aujourd'hui opens, **Then** one idea shows with **Plus tard**; tapping it dismisses that idea for today and shows the other.
5. **Given** a souvenir from this day last year (015 US4), **When** Aujourd'hui opens, **Then** Ce jour-là shows it with « il y a 1 an », its title, text in italic and its chips; dismissing hides it for the day.
6. **Given** a new account, **When** Aujourd'hui opens, **Then** no counters and no empty blocks appear; a welcome card offers example chips (« Un livre », « Un film », « Un souvenir ») that open quick-add with the matching chip.

---

### User Story 8 - Discreet celebrations and moments that come back (Priority: P3)

When the user marks a book as read, a film as watched, finishes a series or reaches a goal, a small warm message appears for a few seconds (« Bravo, L'Anomalie rejoint tes livres lus. » / « Ton 18e livre de l'année. »). Once a day, Aujourd'hui may also bring back one of their saved quotes.

**Why this priority**: Goals (2) and (3) — small moments of joy — but only valuable once capture and lists are pleasant.

**Independent Test**: Mark a book **Lu** from its detail page: one celebration toast appears, auto-dismisses within 4 s, and does not reappear on reload; marking 5 books read in bulk shows none.

**Acceptance Scenarios**:

1. **Given** the user marks a book as read on this device, **When** the write lands, **Then** one celebration toast appears (polite live region), auto-dismisses after 4 s, and tapping it opens the book.
2. **Given** several celebrations at once, **When** triggered, **Then** they queue and show one at a time.
3. **Given** a status change received through sync or made by a bulk action, **When** applied, **Then** no celebration appears.
4. **Given** `prefers-reduced-motion`, **When** a celebration appears, **Then** it fades without movement; never confetti, sound or modal.
5. **Given** saved book or film quotes, **When** Aujourd'hui opens, **Then** one quote (stable for the day) may appear with its source; with no quotes the block is hidden.

---

### Edge Cases

- **320 px wide phones**: the five bottom-nav labels must fit without truncation (11 px Figtree, « Bibliothèque » is the longest); SegmentedTabs with 4 labels must fit or scroll horizontally with the selected tab kept in view.
- **Large system text (200 %)**: rows grow in height (no clipping); SC-003 is measured at default text size.
- **Swipe conflicts**: swipes starting within 24 px of the screen edge are left to the OS back gesture; vertical scroll wins when the initial movement is mostly vertical.
- **On-screen keyboard**: the quick-add sheet sizes to the visual viewport so the field and first results stay visible.
- **Catalog race**: results for an older query never replace newer ones (existing 002/003/004 race tests keep passing).
- **Double tap on « + »**: the row is in « Ajouté » state after the first tap; a second tap does nothing.
- **Very long titles**: two lines max in rows and cards, full title on the detail page.
- **No cover key** (manual book, film without IMDb id, recipes, music): placeholder only, no request.
- **Cover upstream down or rate-limited**: placeholder; the server retries later (see [covers-api.md](contracts/covers-api.md)).
- **Ta semaine across midnight Sunday**: week boundaries follow récap (011), Monday start, Europe/Paris.
- **Celebration while offline**: still shown (local write); nothing is synced for it.
- **Unsaved edit + navigation by bottom nav**: hidden in edit mode; the browser back gesture triggers the « Abandonner » sheet.

## Requirements *(mandatory)*

### Functional Requirements

**Identity & components**

- **FR-001**: The UI MUST use the Aube token set (light and dark) from [`docs/design-specification.md`](../../docs/design-specification.md) § 3, exposed as CSS custom properties and Tailwind theme colours. No component may use raw hex values or Tailwind palette colours (`zinc-*`, `red-*`, `teal-*`…) outside `src/app/globals.css`.
- **FR-002**: Theme MUST follow the system by default and keep the existing Réglages › Apparence override (Clair · Sombre · Système).
- **FR-003**: `aube` MUST be reserved for primary actions and joyful moments, with at most one aube-filled control per screen; `plume` for selection, links and the focus ring; the error colour only for real errors (validation, failed save/sync), always with text. Delete actions and low ratings are never red.
- **FR-004**: Fonts MUST be Gabarito (titles, numbers), Figtree (UI) and Newsreader italic (user-authored text only: souvenir text, item notes/impressions, quotes, goal reflections), self-hosted through `next/font`. Fraunces and Source Sans 3 are removed.
- **FR-005**: Domain colours MUST be used small only (icon tile, chip swatch, cover placeholder and spine, timeline dot), never as large fills or text colour, and always next to a label.
- **FR-006**: Shared hand-built components MUST exist in `src/components/ui/` and be used by every screen: **Button**, **IconButton**, **Chip**, **Card**, **Sheet** (modal, focus trap, Esc, focus return, drag-to-dismiss on mobile, centred dialog on desktop), **ListRow**, **Cover**, **Stars**, **SegmentedTabs**, and the restyled **Toast**. One-off button/card styles are removed.
- **FR-007**: Personal ratings MUST display as 1–5 stars (read-only and interactive variants); colour-tier rating squares are retired.
- **FR-008**: Icons MUST come from Lucide with one stroke weight; every icon-only control has an accessible French name.

**Navigation**

- **FR-009**: Mobile MUST show a bottom bar with exactly five slots — **Aujourd'hui** (`/`), **Bibliothèque** (`/library`), **Ajouter** (+, opens quick-add), **Souvenirs** (`/souvenirs` and `/progression`), **Plus** (`/more`) — visible on every main screen and hidden in edit mode and while a sheet is open. *Amended 2026-12-10 (owner decision, [contracts/ui-routes.md](contracts/ui-routes.md)): the fifth slot is **Pratiques** (`/pratiques`); `/more` redirects there.*
  *Amended by [028 — Tout se modifie dans la fiche](../028-edition-directe/spec.md), 2026-12-23: on a page edited where it is read (souvenirs first), there is no edit mode; the bar is hidden while a text is being edited, and the page keeps its length. It stays hidden while a sheet is open. Pages still on « Modifier » keep their edit mode.*
- **FR-010**: **Bibliothèque** MUST list Livres, Films et séries, Musique (Artistes, Morceaux as two rows), Recettes and Courses with a short status line each, plus a search entry to `/search`.
- **FR-011**: **Plus** MUST list Plantes, Sport, Pratique musicale, Récap, Statistiques de lecture, Statistiques films et séries, Recherche and Réglages (017 adds Personnes and Lieux). *Amended 2026-12-10: **Pratiques** lists Sport, Musique and Plantes, each with an offline last-activity line; Récap and the statistics move to the Souvenirs hub (« Regarder en arrière »), Recherche stays in Bibliothèque, Réglages becomes a gear on Aujourd'hui (desktop: sidebar foot).*
- **FR-012**: The Souvenirs slot MUST host 015's screens under one set of tabs: **Fil de vie · Souvenirs · Objectifs · Réalisations** (routes unchanged).
- **FR-013**: Every route in [contracts/ui-routes.md](contracts/ui-routes.md) MUST have at least one in-app entry point; each top-level destination MUST be reachable within 2 taps from any main screen on mobile.
- **FR-014**: Desktop (≥ `md`) MUST show a sidebar with the same grouping and an **Ajouter** button; no floating + button.
- **FR-015**: Detail screens MUST show a back control naming the parent screen.

**Language**

- **FR-016**: Dates MUST be formatted by one French formatter: short « 8 nov. » (« 1er nov. »; year appended when not the current year), long « mercredi 9 décembre », month « novembre 2026 », relative « aujourd'hui », « hier », « il y a 2 ans ». No ISO date is shown outside date inputs.
- **FR-017**: All copy MUST use tutoiement; « vous », « votre », « vos » are forbidden in `fr.json`.
- **FR-018**: Counts MUST use French plural rules (0 and 1 singular) through a plural helper; « (s) » is forbidden.

**Quick add (Noter)**

- **FR-019**: One quick-add sheet MUST handle every item type and souvenirs, with a single field « Qu'est-ce que tu veux retenir ? » and type chips **Tout · Livre · Film · Musique · Recette · Courses · Souvenir**.
- **FR-020**: While typing, the sheet MUST show, grouped: local matches (« Déjà chez toi »), catalog results for books, films/series and music (with covers), and « Autre » rows (Souvenir dated today, Ajouter aux courses), plus a title-only add for each type in scope.
- **FR-021**: One tap on a result MUST add it with the type's default status; an inline status choice then allows one more tap to change it.
- **FR-022**: After adding to courses, the field MUST clear and keep focus; the sheet stays open until dismissed. *Amended 2026-12-18 by 025 (FR-012 to FR-020): the text is read for a quantity (« 6 œufs », « 1,5 L lait »), the row shows what was understood, and the footer lists each added line with its quantity.*
- **FR-023**: Offline or on catalog failure, the sheet MUST still offer title-only adds for every type, with neutral (non-red) copy.
- **FR-024**: Opened from a typed list, the sheet MUST preset that chip; from Souvenirs, **Souvenir**; from Aujourd'hui and Bibliothèque, **Tout**.
- **FR-025**: Catalog hits already in the library MUST be marked « Déjà dans ta bibliothèque » and open the existing item.
- **FR-026**: ISBN scan MUST remain reachable from the field on mobile when the chip is Tout or Livre.

**Lists**

- **FR-027**: List screens MUST show title + count, SegmentedTabs for statuses (mapping in contracts/ui-routes.md), a search field and one **Filtres** button opening a sheet with sort, order and the type's filters (discovery, tags, series/saga, lending); the button shows the active-filter count.
- **FR-028**: Rows MUST be compact (≤ 64 px at default text size) with cover or placeholder, title (≤ 2 lines), one meta line and at most one trailing indicator; no per-row delete button or status select.
- **FR-029**: Swipe right MUST advance the status, swipe left MUST delete with undo; the same actions MUST be available through a long-press action sheet, a focus-revealed **Actions** button, and the detail page.
- **FR-030**: Tabs MAY group rows (En cours / En pause; Lus by finish month); the selected tab per list MUST be remembered on the device.
- **FR-031**: Bulk selection (007) MUST stay available from the list header menu.

**Detail page**

- **FR-032**: Item detail MUST open in read mode showing cover, title, creator and year, status, stars, impressions (Newsreader italic), quotes, synopsis, **Liés** and Informations.
  *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: books and films first: the page still opens for reading, and it is now their only mode. « Rangement » (the filled settings) and one line of « + » buttons (the empty fields) are added; « Informations » keeps the catalog facts (028 FR-011, FR-041).*
  *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: stage 3: the same on the pages of recipes, shopping lines, artists, tracks and ideas, so on every item page. A shopping line and an idea show only what their own specs give them (021, 025).*
- **FR-033**: Read mode MUST allow single-field writes without edit mode: status, rating, pages read, next episode, shopping check. *Amended 2026-12-18 by 025 (FR-025): the shopping quantity (« Quantité »: − / number / +, unit chips, précision) is a single-field write in read mode too; the number, unit and précision are one write.*
  *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: on a book's, a film's or a series' page, **every** field the owner can change is written where it is read; the table of 028 FR-040 replaces this list there.*
  *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: stage 3: every item page now. No list of single-field writes is left for items.*
- **FR-034**: **Modifier** MUST switch to an edit mode on the same route (`?edit=1`) with the full field set, a sticky **Annuler / Enregistrer** bar and the existing save status; leaving with unsaved changes MUST ask for confirmation.
  *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: books, films and series first: no « Modifier », no edit mode. Their page is edited where it is read, in the desktop split panel too, where « Ouvrir la fiche » replaces « Modifier ». The other types keep this requirement until stage 3.*
  *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: stage 3: no item type keeps this requirement. The item form, its sticky bar and « Abandonner les modifications ? » are gone, and every `/items/[id]?edit=1` opens the page and leaves the address.*
- **FR-035**: **Liés** MUST list linked entities in both directions (015 souvenirs now; 017 people and places), each opening its detail; **Relier à…** MUST open the shared LinkPicker; **Créer un souvenir** MUST prefill the link. Liés is hidden when empty except for its actions.
- **FR-036**: Delete MUST be available at the bottom of read mode, with undo, in quiet styling.

**Covers**

- **FR-037**: Book covers (Open Library) and film/series posters (Wikidata, Wikimedia Commons) MUST be fetched by the app server, cached server-side and served from the app origin; the client MUST NOT contact any third party (X2).
- **FR-038**: Cover endpoints MUST require a session, accept only validated catalog keys (never arbitrary URLs), enforce size and type limits, and answer 404 when there is no cover ([covers-api.md](contracts/covers-api.md)).
- **FR-039**: The client MUST show a typographic placeholder (domain colour + title) whenever a cover is missing, loading or uncached offline; covers already seen MUST display offline from the service-worker cache; that cache MUST be cleared on sign-out.
- **FR-040**: Cover boxes MUST have a fixed 2:3 ratio so loading causes no layout shift.

**Aujourd'hui (Accompagner)**

- **FR-041**: `/` MUST become **Aujourd'hui**, in this order: greeting + long date, capture field (opens quick-add), celebration slot, **Ce jour-là** (015 US4), **En cours**, **Ta semaine**, **Une idée** (014), **Une citation** (P3). Each block is hidden when empty. The counters grid and « derniers ajouts » list are removed. *Amended 2026-12-22 by [026](../026-jours-de-lecture/spec.md) (FR-006, FR-010): in **En cours**, a book tile is no longer one single link: it holds the link to the fiche and, outside it, a button « J'ai lu aujourd'hui » / « ✓ Lu aujourd'hui ». Marking a book counts as touching it for the order of the tiles, from the next opening. The grid goes to one column when narrower than 19 rem.*
- **FR-042**: **Ta semaine** MUST be one sentence built from récap (011) data for the current week, naming at most 3 domains with correct plurals, never comparing with other weeks; hidden when there is no activity. *Amended 2026-12-22 by [026](../026-jours-de-lecture/spec.md) (FR-016, FR-017): the sentence gains a part « {n} jour(s) de lecture » after the finished books, counting distinct days; it is left out when the only reading days are finish days. The limit of three parts and the absence of comparison stay.*
- **FR-043**: **Une idée** MUST show 014's daily suggestions one at a time; **Plus tard** dismisses the shown one for today (014 FR-012) and reveals the other.
- **FR-044**: A new account MUST see a welcome card with example chips opening quick-add on the matching chip, instead of empty blocks.

**Celebrations**

- **FR-045**: A discreet celebration toast MUST appear when, on this device and through a single-item action, the user finishes a book, watches a film, finishes a series or reaches a goal (015); one at a time, auto-dismissed after 4 s, polite live region, no confetti, sound or modal; never for synced remote changes or bulk actions. 015 réalisation celebrations (FR-023) use the same component.
- **FR-046**: *(P3)* Aujourd'hui MAY show one saved book/film quote per day (stable for the day), hidden when there are none.

**Accessibility, offline, privacy**

- **FR-047**: Text contrast MUST be ≥ 4.5:1 (≥ 3:1 for large text) and non-text UI (control borders, focus ring, stars, gauges) ≥ 3:1, in both themes.
- **FR-048**: Interactive targets MUST be ≥ 44×44 CSS px on mobile; every interactive element MUST show a visible `:focus-visible` ring; sheets MUST trap focus and return it to the opener.
- **FR-049**: Motion MUST respect `prefers-reduced-motion` (fades only).
- **FR-050**: Every redesigned screen MUST work offline (constitution I); only catalog results and never-seen covers need the network.

### Key Entities

No new synced entity. New derived/server-side structures:

- **Cover cache entry** *(server, not per user)*: a cached image (or a "no cover" marker) keyed by a canonical catalog key and size — see [covers-api.md](contracts/covers-api.md).
- **Navigation map** *(code)*: the single source of slots, hubs, routes and entry points, used by the bottom nav, the sidebar, the hubs and the reachability test.
- **Week sentence** *(derived)*: up to three `{domain, count}` parts from récap contributors for the current week.
- **Link view** *(derived)*: the list of entities linked to a detail target, both directions (015 links now, extended by 017).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A book found in the catalog can be added from Aujourd'hui in **≤ 3 taps** plus typing, status included (e2e counts taps).
- **SC-002**: A souvenir or a shopping item can be added from any main screen in **≤ 2 taps** plus typing; three shopping items in a row take **≤ 4 taps** plus typing.
- **SC-003**: On a **390×844** viewport, the Livres **Lus** tab with ≥ 12 books shows **≥ 8 rows** fully visible in the first screen (e2e bounding boxes).
- **SC-004**: Every top-level destination is reachable **within 2 taps** from any main screen on mobile, and **zero** routes lack an in-app entry point (route-map unit test + e2e walk).
- **SC-005**: **100 %** of declared foreground/background token pairs pass WCAG AA in light and dark (unit test), and the 8 key screens have **zero** axe colour-contrast violations in both themes.
- **SC-006**: **100 %** of interactive elements on the 8 key screens are ≥ **44×44 px** at 390 px width and show a visible focus indicator when reached by keyboard.
- **SC-007**: **Zero** client requests to a non-app origin during a full e2e session (fonts, covers, catalogs included).
- **SC-008**: **Zero** « vous/votre/vos » and **zero** « (s) » in `fr.json`; **zero** ISO dates rendered on the 8 key screens.
- **SC-009**: A cover already seen renders offline in **< 300 ms**; a first online cover available upstream renders in **< 2 s** (p95 in e2e with mocked upstream latency of 500 ms); covers cause **zero** layout shift.
- **SC-010**: Aujourd'hui shows all its blocks in **< 1 s** offline with 1 000 items and 200 souvenirs (Playwright, 4× CPU throttling).
- **SC-011**: No key screen renders **more than one** aube-filled control (e2e count of `[data-variant="primary"]`).
- **SC-012**: For a read book with notes, 3 quotes and 3 links, title, cover, status and stars are inside the **first viewport** at 390×844 in read mode.

The **8 key screens** are: Aujourd'hui, Bibliothèque, Plus, Livres list, book detail (read mode), quick-add sheet with results, Souvenirs › Fil de vie, Réglages.

## How 016 and 015 interleave

015 Phases 1–2 (domain, migration 0021, repositories, sync channel, hub shells) are on `main`; its user stories are not. 016 restyles and hosts 015's screens rather than duplicating them: 015 keeps ownership of the souvenir, timeline, goal, réalisation and Ce jour-là **behaviour**; 016 owns the **shell, components, quick-add, lists, detail page and Aujourd'hui** they render in.

| Order | Work | Notes |
|---|---|---|
| 1 | **016 Fondations** — Phase 2 + US2 + US1 | Tokens, fonts, components, nav shell, hubs, dates, tutoiement. 015 hub shells move under the Souvenirs slot. |
| 2 | **015 US1** (souvenirs) built on 016 components | 015 T1522 (quick-add Souvenir) is delivered by 016 US3's « Souvenir » row; 015 T1525 (link picker) is built as 016's shared **LinkPicker**; 015 T1526 (« Souvenirs liés ») is built as 016's **Liés** section. |
| 3 | **016 Noter** — US3, US4, then US5, US6 | Quick-add needs 015 T1521 for the Souvenir row (hidden until present). |
| 4 | **015 US2, US3** (Fil de vie, Objectifs) in Aube | Fil de vie per the approved mockup (month heading, vertical thread, domain dots, moments forts highlighted). |
| 5 | **017 Personnes & Lieux** | Needs LinkPicker, Liés (016 US6) and souvenir links (015 US1). |
| 6 | **015 US4** + **016 US7** | Ce jour-là card lives on Aujourd'hui. |
| 7 | **015 US5** + **016 US8** | One celebration component for réalisations, finished books and goals. |
| 8 | **015 US6**, polish | Moments forts in Récap. |

015 copy written with « vous » (empty states in its ui-routes contract) is rewritten in tutoiement; 015's Accueil « Souvenirs · Progression » row (T1580) and the `FEATURE_NAV` entries are superseded by the Souvenirs slot; OD-015-6 (mobile « Plus » menu) is resolved by FR-011.

## Assumptions

- The catalog search fixes (commits `08ca7d3`, `dd6eec4`, `b052ab9`) and the remaining "Réparer" bugs (fitness push 500, récap bugs) are handled outside this spec, before or alongside Fondations.
- Wikidata/Commons poster coverage is low for recent copyrighted films; placeholders are expected to be common for films (see research R10).
- Week, day and greeting boundaries use `Europe/Paris`, like récap (011).
- French-only UI; terms: **Aujourd'hui**, **Bibliothèque**, **Plus**, **Ajouter**, **Liés**, **Relier à…**, **Ta semaine**, **Une idée**, **Ce jour-là**, **Filtres**.

## Out of Scope

- Album art (Cover Art Archive), recipe photos, souvenir photos (015 OD-015-1).
- Graph view of links, `[[ ]]` wiki-link syntax in text (research R12).
- User-chosen accent colours or themes beyond Clair/Sombre/Système.
- Onboarding tour, notifications, home-screen widgets.
- Personnes and Lieux (spec **017**).
- New catalogs or providers requiring API keys (e.g. TMDB posters).

## References

- [Research](research.md) — R1 summarises the approved proposal and its evidence
- [Design specification (Aube)](../../docs/design-specification.md)
- [015 Souvenirs & progression](../015-memories-growth/spec.md) · [011 Récap](../011-periodic-recap/spec.md) · [014 Suggestions](../014-activity-suggestions/spec.md)
- [017 Personnes & Lieux](../017-personnes-lieux/spec.md)
- [Constitution](../../.specify/memory/constitution.md)
