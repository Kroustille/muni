# Research: Refonte « Aube » (016)

**Date**: 2026-12-09 | **Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md)

Each section records a decision taken with the owner on 2026-12-09 or derived while planning. Format: **Decision** / **Rationale** / **Alternatives rejected**.

---

## R1 — Identity: direction A « Aube »

**Evidence**: a first-time-user walkthrough of the local app (105 screenshots, iPhone-sized 390×844 and 1440×900 desktop, 2026-12-09) plus a UI code audit. Five findings, in priority order:

1. Half the app is unreachable on a phone: the bottom bar shows only Accueil, Recherche, Récap, Réglages; Souvenirs, Progression, Plantes, Pratique musicale and the reading/film statistics (`/books/insights`, `/movies/insights`) have no mobile entry point.
2. The home screen counts (« Livres 6, Films 6 ») and lists the 20 latest additions, shopping included; nothing resurfaces a memory.
3. Lists look like dashboards: status select, red→green rating squares, red « Supprimer » on every row; three books per screen; six rows of controls before the first book.
4. Capture takes too many gestures and differs per domain: 5 gestures + a scroll for a book; plants, practice and sport add elsewhere; souvenirs cannot be created.
5. No visual system: ~40 button styles, ~15 card styles, 3 kinds of dialog; missing colours (active filters without background, errors not red); dates « 2026-12-09 », « 7 activité(s) », « vous » and « tu » mixed.

**Decision**: Direction **A « Aube »** — the raven Muninn leaves at dawn and comes back at night to tell what it saw: blue-black ink (`encre`) for structure and **one warm light (`aube`) reserved for actions and happy moments**. When orange appears, something good is happening (an add, a memory resurfacing, a finished book). Exact tokens: [`docs/design-specification.md`](../../docs/design-specification.md) § 3.

**Rationale**: Bright and warm, designed both for the daytime capture moment and the evening remembering moment; both light and dark themes are drawn. Matches goal (2) "feel happy" better than a dim palette.

**Alternatives rejected**: **B « Carnet de nuit »** — dark by default, gold and serif, more intimate and "journal". Beautiful at night but less energetic for fast daytime capture, and a dark-first identity fights the "Système" theme default. Kept on file only.

---

## R2 — Token architecture and naming

**Decision**:
- CSS custom properties in `src/app/globals.css` named after the identity (`--encre`, `--brume`, `--carte`, `--trait`, `--sourdine`, `--aube`, `--aube-pale`, `--plume`, `--plume-pale`, `--sur-aube`, domain tokens `--livre`, `--film`, `--musique`, `--recette`, `--courses`, `--plante`, `--sport`, `--souvenir`), mapped through Tailwind v4 `@theme inline` to utilities (`bg-brume`, `text-encre`, `bg-aube`, `text-plume`, `border-trait`…).
- **Five tokens added** beyond the proposal page, required by contrast checks (ratios computed for this research):

| Token | Light | Dark | Why |
|---|---|---|---|
| `--aube-vif` | #E25A24 | #FF8E5E | Stars, gauges, timeline dots: `aube` #FF7A45 is only 2.59:1 on white (< 3:1 non-text); #E25A24 is 3.67 on `carte`, 3.32 on `brume`, 3.07 on `aube-pale` |
| `--aube-texte` | #B5461A | #FF8E5E | Orange **text** (« Ce jour-là · il y a 1 an »): 5.45 on `carte`, 4.56 on `aube-pale` |
| `--controle` | #8E8AA3 | #6F6C86 | Input borders, empty stars, unchecked boxes: `trait` is 1.29:1 (decorative hairline only); `controle` is ≥ 3.0 on `carte` and `brume` |
| `--erreur` | #B42318 | #FF8A80 | Real errors only: 6.57 / 7.38 on `carte` |
| `--erreur-pale` | #FDECEA | #3A1A1A | Error banner ground (error text on it: 5.75 / 6.85) |

- Theme switching keeps the existing mechanism: `.light` / `.dark` class on `<html>` set by `ThemeProvider` + `prefers-color-scheme` fallback (`@custom-variant dark` unchanged). The proposal page's `data-theme` attribute is a page artefact, not adopted.
- Legacy names (`background`, `foreground`, `surface`, `border`, `muted`, `accent`, `accent-foreground`, `danger`) are aliased to Aube tokens at the start of Fondations, then removed; a unit test forbids them (and raw palette classes) once US2 is done.

**Rationale**: The French names are the vocabulary the owner approved and the one used in the design spec; aliasing gives an incremental migration with CI green at every step.

**Alternatives rejected**: Keeping English semantic names (`accent` would have to mean both aube and plume — the split is the point of the identity); a separate design-tokens package (YAGNI).

---

## R3 — Fonts

**Decision**: `next/font/google` for **Gabarito** (600, 700, 800), **Figtree** (variable, 400–700) and **Newsreader** (italic only, 400 and 500, optical size axis), subset `latin` (covers French including « œ », « € », typographic quotes), `display: swap`, CSS variables `--f-titre`, `--f-texte`, `--f-voix`. Fraunces and Source Sans 3 are removed from `src/app/layout.tsx`.

**Rationale**: `next/font` downloads the files at build time and serves them from the app origin — no runtime request to Google (X2, SC-007), automatic fallback metrics (no layout shift). Three families have distinct jobs (R1); Newsreader italic is the signal "you wrote this".

**Alternatives rejected**: Google Fonts `<link>` (third-party request from the client, breaks X2); system fonts only (no identity); keeping Fraunces for titles (approved identity uses Gabarito; Fraunces' contrast reads "editorial", not warm and round).

---

## R4 — Icons

**Decision**: Keep **Lucide** (`lucide-react`, already a dependency), stroke 1.75, 24 px in navigation, 20 px inline. Navigation: `Sunrise` (Aujourd'hui), `LibraryBig` (Bibliothèque), `Plus` (Ajouter), `Feather` (Souvenirs — the raven's feather), `Ellipsis` (Plus). Domain icons: `BookOpen`, `Clapperboard`, `Music`, `CookingPot`, `ShoppingBasket`, `Leaf`, `Dumbbell`, `Feather`.

**Alternatives rejected**: `Sparkles` for Souvenirs (now widely read as "AI feature", against the design spec's "not an AI app"); a custom icon set (cost, no gain).

---

## R5 — Components: hand-built, native `<dialog>` for sheets

**Decision**: Build the component set by hand with Tailwind, per the constitution's technology constraint ("hand-built components and no component library"): Button, IconButton, Chip, Card, Sheet, ListRow, Cover, Stars, SegmentedTabs, Toast. **Sheet** uses the native `<dialog>` element opened with `showModal()`: the browser provides the top layer, `inert` background, focus containment and Esc; Muni adds initial focus (first field or title), focus return to the opener, drag-to-dismiss on mobile, a centred layout on desktop, and `@starting-style` enter transitions (fade-only under reduced motion). SegmentedTabs implement the ARIA tabs pattern when they switch panels and `aria-current="page"` links when they switch routes.

**Rationale**: Constitution compliance, small bundle, and native dialog semantics are more robust than a hand-rolled focus trap. All target browsers (installable PWA on current iOS/Android/desktop) support `showModal()`.

**Alternatives rejected**: Radix UI, Headless UI, shadcn/ui, React Aria (component libraries — constitution); hand-rolled focus trap on a `div` (the current `BottomSheet` has `role="dialog"` but no trap — reinventing what `<dialog>` gives).

---

## R6 — Navigation model

**Decision**:
- **Five-slot bottom bar** (Aujourd'hui · Bibliothèque · + · Souvenirs · Plus), one source of truth `src/components/nav-config.ts` (`NAV_SLOTS`, `LIBRARY_ENTRIES`, `MORE_ENTRIES`, `SOUVENIRS_TABS`) used by the bottom bar, the sidebar, both hubs and the reachability test.
- **Bibliothèque** (`/library`) and **Plus** (`/more`) are **pages**, not sheets: linkable, testable, and identical on desktop. Route segments stay English like most routes (`/lists/*`, `/plants`, `/recap`); labels are French. 015's French segments (`/souvenirs`, `/progression`) are kept as they are.
- **Récap** moves from the bottom bar to Plus (supersedes 011's locked placement, by the owner's 2026-12-09 decision). **Recherche** moves to the Bibliothèque search entry and to Plus.
- The **Souvenirs** slot is active for `/souvenirs*` and `/progression*`; one SegmentedTabs bar (Fil de vie · Souvenirs · Objectifs · Réalisations) links the four existing 015 routes — no URL churn, and Réalisations stays at 2 taps.
- Musique appears as **two rows** (Artistes, Morceaux) in Bibliothèque so each list is at 2 taps; the two lists also share a SegmentedTabs switcher.
- Desktop: the sidebar mirrors the same tree; split list/detail (005 Phase F) is kept.

**Alternatives rejected**: Four slots + hamburger (hides half the app again); a sheet for Plus (not linkable, two patterns for one job); keeping Recherche in the bar (only five slots; search is a library activity); a separate Progression slot or Plus entry (duplicates the Souvenirs hub; the approved mockup places Objectifs under Souvenirs).

---

## R7 — Unified quick-add

**Decision**: One sheet, one field, type chips (Tout · Livre · Film · Musique · Recette · Courses · Souvenir). Orchestration in a pure application module `src/application/quick-add/` (query → grouped results), UI in `src/components/quick-add/`:
- **Local matches** (items and souvenirs, `normalizeText`) from 2 characters, instantly, offline.
- **Catalog groups** from 3 characters, debounced 350 ms, through the existing server routes (`/api/books/search`, `/api/movies/search`, `/api/music/artists/search`, `/api/music/tracks/search`) in parallel, each cancellable (AbortController) and guarded by a query sequence number (keeps the existing race fixes). In **Tout**: ≤ 3 books, ≤ 3 films/séries, ≤ 2 artists + ≤ 2 tracks; scoped chips show up to 8.
- **Autre**: « Souvenir « … » » (015 souvenir use case, today's date), « Ajouter aux courses », and per-type title-only rows (« Livre « … » sans fiche »…).
- Adding uses the existing use cases (`upsertBookFromCatalog`, `upsertMovieFromCatalog`, `upsertMusic*FromCatalog`, `create`), so 002/003 manual-merge and dedupe rules apply. The added row switches to `data-state="added"` (e2e waits on it instead of on the sheet closing).
- Offline (`useOnline`) or provider error: catalog groups collapse to one neutral line; manual rows remain.
- ISBN: a 10/13-digit query triggers the existing ISBN lookup; the scanner button stays in the field on mobile.

**Rationale**: Meets SC-001/SC-002 and constitution II (type + title only), keeps all catalog calls server-side (X2), reuses tested use cases.

**Alternatives rejected**: Type picker first (current flow, 5 gestures); separate add sheets per domain; natural-language parsing or "smart" type guessing (constitution IV: no AI; also unpredictable); searching catalogs from 1–2 characters (noise and load on providers).

---

## R8 — Calm lists and swipe actions

**Decision**: Rows ≤ 64 px (cover 34×51 within 8 px padding); one trailing indicator chosen by a pure function (`progress` > `nextEpisode` > `loan` > `stars` > none). Swipe implemented with Pointer Events on `ListRow` (no dependency): horizontal intent detected after 8 px if |dx| > 1.5·|dy|; commit at 35 % of row width or velocity > 0.5 px/ms; ignored when starting within 24 px of a screen edge; background reveals the action label and icon (status in `plume`, delete in `sourdine` — not red). Non-gesture equivalents (WCAG 2.5.1): long-press (500 ms) and the context-menu key open an action Sheet; an **Actions** IconButton is visually hidden until focused; the detail page has the same actions.

Status tab mapping: Livres En cours (reading + paused groups) · À lire · Lus · Tous; Films et séries En cours (series in progress + paused) · À voir · Vus · Tous; Morceaux À écouter · Écoutés · Tous; Artistes, Recettes, Courses: no tabs. All sort and filter controls (002/003/007 discovery filters, tags, series/saga, lending, sort/order) move into the **Filtres** sheet.

**Alternatives rejected**: A swipe library (dependency, weak accessibility); always-visible delete buttons (current — noisy, red); status select in rows (current — dashboard feel).

---

## R9 — Detail page: read mode first, edit mode on the same route

**Decision**: `/items/[id]` renders a read view; `?edit=1` renders the full form (existing `ItemDetailForm` restyled and regrouped) with a sticky Annuler/Enregistrer bar; the browser back gesture leaves edit mode (asking « Abandonner les modifications ? » when dirty). Single-field writes (status, rating, pages read, next episode, shopping check) happen in read mode through existing use cases. The desktop split panel renders the same read view. The save status (`role="status"`, « Modifications enregistrées ») is kept so e2e helpers keep a stable signal.

Notes copy: the rating label is « Ta note » (as today); written notes are titled per type to avoid the « note » ambiguity: « Tes impressions » (books, films, music), « Tes notes de cuisine » (recipes), « Notes » (shopping).

**Alternatives rejected**: Edit-in-place everywhere (current — a 2 168 px form); a separate `/items/[id]/edit` route (duplicates data loading and split-panel wiring for no gain); autosave on every keystroke in edit mode (surprising for multi-field edits, conflicts with the explicit save status users and tests rely on).

> **Amended by [028 — Tout se modifie dans la fiche](../028-edition-directe/spec.md), 2026-12-23.** Editing where one reads is no longer rejected, and comes page by page (souvenirs first). An empty field takes no room (one « + » line holds them all), a filled one looks like text, one text is open at a time and is saved when left, not at each key; the save status becomes a toast (`role="status"`) with « Annuler ». [Why](../028-edition-directe/spec.md#why-016-said-no-and-what-changed).

---

## R10 — Covers: server proxy, server cache, client placeholder

**Decision** (contract: [covers-api.md](contracts/covers-api.md)):
- `GET /api/covers/book` and `GET /api/covers/movie`, session required, keys validated (ISBN-10/13, Open Library work `OL…W`, Open Library cover id, IMDb `tt…`, Wikidata `Q…`), sizes `s` (thumbnails) and `m` (detail).
- Resolution: books → Open Library cover **id** (from the search hit's `cover_i`, or via `/isbn/{isbn}.json` then `/works/{id}.json` `covers[0]`), image from `covers.openlibrary.org/b/id/{id}-M|L.jpg` (cover-id URLs are not subject to the per-IP rate limit that applies to ISBN cover URLs). Films/series → Wikidata entity (by QID, or by `haswbstatement:P345=tt…`), file from **P3383 (film poster)** then **P18 (image)**, image from `commons.wikimedia.org/wiki/Special:FilePath/{file}?width=…`. Intermediate lookups cached in `catalog_cache`.
- Server cache: new table **`cover_cache`** (migration **`0022_cover_cache.ts`**) holding image bytes or a "none" marker per canonical key; not per user (public catalog data, same as `catalog_cache`); behind a `CoverStore` port (constitution VI).
- Client: a pure `coverPathFor(item | hit, size)` builds same-origin URLs from fields that already exist (`workId`, `isbn`, `imdbId`; hits carry `coverKey`) — **no new item column**. The service worker caches `/api/covers/*` cache-first (`muni-covers`, 1 500 entries, 90 days, 200 responses only), registered before Serwist's `defaultCache`; the cache is deleted on sign-out. `Cover` renders the typographic placeholder first and fades the image in.
- Limits: 2 MB per upstream image, JPEG/PNG/WebP only (magic bytes checked; SVG refused), 5 s timeout, host allowlist, ≤ 3 redirects, 4 concurrent upstream fetches per provider, per-user miss budget.

**Rationale**: X2 — the phone never reveals the user's IP or library to Open Library or Wikimedia. Upstream services resize for us (OL M/L sizes, Commons `width`), so no image library is needed. Storing in Postgres keeps backups and self-hosting simple (one stateful service).

**Accepted limits**: Commons rarely hosts posters of recent copyrighted films — placeholders will be frequent for films (open question in the plan). A shared cache could reveal, through timing, that someone on the same server viewed a cover; acceptable for a self-hosted household instance and identical to `catalog_cache`.

**Alternatives rejected**: **Client-side cover loading** (`<img src="https://covers.openlibrary.org/…">`) — violates X2, leaks reading habits and IP to third parties, breaks offline-first predictability; a `cover_ref` column on items (schema change for data derivable from existing keys; may be revisited if resolution proves slow); server-side resizing with `sharp` (native dependency, CPU on the server, unnecessary given upstream sizes); filesystem or object storage (another stateful volume to back up; Postgres is already backed up); per-user cache (duplicates bytes without protecting anything personal); TMDB posters (API key, attribution and ToS — out of scope).

---

## R11 — French dates and plurals

**Decision**: `src/i18n/format.ts` (i18n folder → in the 80 % coverage scope):
- `formatDayShort("2026-11-08")` → « 8 nov. »; day 1 → « 1er nov. »; other year → « 8 nov. 2025 ». Built on `Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" })` plus the « 1er » rule.
- `formatDayLong` → « mercredi 9 décembre » (sentence case when leading: « Mercredi 9 décembre »), `formatMonth` → « novembre 2026 », `formatRelativeYears` → « il y a 1 an », « il y a 2 ans », `formatRelativeDay` → « aujourd'hui », « hier ».
- `t(key, vars?)` gains `{name}` interpolation; plural messages use `key.one` / `key.other` resolved by `plural(key, count)` with `Intl.PluralRules("fr-FR")` (0 and 1 → `one`). An audit test forbids « (s) » and requires both forms for every plural key.

**Alternatives rejected**: next-intl / ICU MessageFormat libraries (French-only v1, constitution IV); hand-written month tables (Intl is exact and tested).

---

## R12 — Links: typed and bidirectional; no graph view, no wiki-links

**Decision**: Links stay **typed** `{ kind, id }` references (015 `SouvenirLink`, extended by 017), created through a **« Relier à… »** picker and shown in a **Liés** section on every detail page, which merges outgoing links and **backlinks computed locally**. 016 builds the shared `LinkedSection` and `LinkPicker` components (covering 015 T1525/T1526); 017 adds people and places and the item-side link storage.

**Rationale**: Goal (3): opening a book, an artist or a person brings back the moments lived with it, without filing effort. The audit found the data model already supports up to 10 typed links per souvenir; the missing parts were the UI and the way back.

**Alternatives rejected**:
- **Graph view** — spectacular but unreadable on a phone and poor for finding a specific moment.
- **`[[wiki-link]]` syntax in text** — slows capture (which must stay sacred, constitution II) and turns typed entities into free notes (constitution III).
- **Links from everything to everything at once** — start with souvenir ↔ item and person/place ↔ item/souvenir (017), widen if usage asks.

---

## R13 — Aujourd'hui composition and data sources

**Decision**: Blocks and sources, all local and offline:

| Block | Source | Hidden when |
|---|---|---|
| Greeting + date | clock, `Europe/Paris`; « Bonjour » 05:00–17:59, « Bonsoir » otherwise | never |
| Capture field | opens quick-add (Tout) | never |
| Celebration slot | R14 queue | nothing pending |
| Ce jour-là | 015 `listOnThisDay` (US4) | none, dismissed today, or disabled |
| En cours | books `reading` (pages read / page count), series `in_progress` (next episode); 003 forbids En cours on films; ≤ 4, most recently touched first | none |
| Ta semaine | 011 récap contributors for the current week → `{domain, count}[]`, top 3, sentence template; closing « Belle semaine. » when total ≥ 3 | no activity |
| Une idée | 014 daily snapshot, one shown at a time | none or block dismissed |
| Une citation (P3) | book + film quotes, one per day chosen by a stable hash of the date | no quotes |

The counters grid, the « Ajouts récents » list, the fitness home card and the récap teaser leave the home screen (fitness lives in Plus › Sport; récap in Plus and via Ta semaine → `/recap`).

**Alternatives rejected**: Keeping counters (audit finding 2); showing both 014 ideas at once (heavier screen; one-at-a-time keeps 014's per-suggestion dismissal semantics); a server-computed digest (offline-first).

---

## R14 — Celebrations

**Decision**: One `Celebration` toast component (ground `aube-pale`, `Feather` icon, Gabarito title, optional detail line), fed by a session-scoped queue in `src/application/celebrations/`. Triggers are emitted by use cases on **local, single-item** transitions: book → `read`, film → `watched`, last episode of a series watched, goal target reached (015 goal progress), réalisation earned (015 US5 sets `celebratedAt`). Not triggered by sync pulls or bulk actions (007). Auto-dismiss 4 s, `aria-live="polite"`, one visible at a time, fade-only under reduced motion. Extra line when a year goal exists: « Ton 18e livre de l'année. » (002/003 year goals). Copy follows the 009 tone checklist.

**Alternatives rejected**: Confetti or modal (design spec: calm; 009: not gamified); persisting book/film celebrations across devices (they belong to the moment of the action).

---

## R15 — Ratings as stars

**Decision**: `Stars` component (1–5, integer, 002/003 semantics unchanged): read-only (filled `aube-vif`, empty outline `controle`), interactive as a radio group (« Ta note : 4 sur 5 »; tapping the current value clears it). `src/components/rating-colors.ts` and the tier colours are removed.

**Alternatives rejected**: Keeping tier colours (the "school report" look the audit flagged; red for a low rating contradicts FR-003).

---

## R16 — Verifying accessibility

**Decision**: (1) a unit test computing WCAG contrast for every declared token pair, both themes (`tests/unit/design/tokens-contrast.test.ts`); (2) `@axe-core/playwright` as a **dev-only** dependency, run on the 8 key screens in light and dark; (3) e2e helpers asserting 44×44 targets and a visible focus ring during keyboard traversal.

**Alternatives rejected**: Manual audit only (regressions return silently); Lighthouse in CI (slow, coarse).

---

## R17 — E2E migration strategy

**Finding**: 57 of 62 e2e specs select by role/label; most flows go through helpers in `tests/e2e/list-helpers.ts` (`openQuickAddType`, `addItem`, `submitQuickAdd`, `openList`, `openItem`, `saveItem`).

**Decision**: Rewrite the helpers first for each phase (new quick-add, new nav, read/edit detail), then fix remaining specs in the same PR as the UI change, so CI stays green per phase. New components carry stable `data-testid`s (listed in [ui-routes.md](contracts/ui-routes.md)); accessible names stay French. Label-dependent assertions (« Statut » select, rating buttons « 1 »…« 5 ») are replaced, as authorised by the owner.

---

## R18 — Constitution check: no amendment needed

**Decision**: No amendment to [`.specify/memory/constitution.md`](../../.specify/memory/constitution.md) (v1.4.0).

| Principle / constraint | Why 016 complies |
|---|---|
| I. Offline-first | All screens read IndexedDB; only catalog results and never-seen covers need the network; covers seen are cached by the service worker. |
| II. Capture speed | Quick-add still needs only a type (chip or result row) and a title; fewer gestures than today; the + stays in thumb reach in the bottom bar (the Aujourd'hui field is an additional entry). |
| III. Typed lists | Every list keeps its own fields and interactions; links are typed references, no free-form notes or `[[ ]]` syntax. |
| IV. Simplicity | No CRDT, no AI, no new runtime dependency (fonts through `next/font`); one dev-only test dependency. |
| V. Privacy | Covers and catalogs go through authenticated server routes; no third-party request from the client; the shared cover cache holds public catalog images only, never user data. |
| VI. Portable backend | Cover cache in a versioned Postgres migration behind a `CoverStore` port. |
| VII. Hexagonal | Quick-add orchestration, week sentence, celebrations, cover path and cover resolution live in application/domain with ports; UI only renders. |
| Tech: Tailwind + hand-built components | R5. |
| Tech: light/dark following the system | Kept (R2), with the existing user override. |

The ink + teal palette and Fraunces were defined in `docs/design-specification.md`, not in the constitution, so replacing them needs no amendment.

---

## R19 — Ordering with 015 and 017, migration numbering

**Decision**: The interleave table in [spec.md](spec.md#how-016-and-015-interleave). Migration **0022** is reserved for 016's `cover_cache` (US5) and **0023** for 017's people/places tables. Numbers follow merge order: if 017 merges first, the two files swap numbers before merge — a migration already applied in production is never renumbered.
