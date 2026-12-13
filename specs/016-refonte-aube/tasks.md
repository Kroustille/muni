# Tasks: Refonte « Aube » (016)

**Input**: `/specs/016-refonte-aube/`

**Prerequisites**: 001–015 foundations on `main` (015 Phases 1–2 done). Design docs: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [contracts/](contracts/), identity in [`docs/design-specification.md`](../../docs/design-specification.md).

**Task IDs**: **T1601–T1699** (feature 016 band). `[P]` = parallelizable (different files, no dependency). `[USn]` = user story. Tests come first in every phase and must fail before the implementation task they cover.

**E2E rules**: wait for the write signal before navigating (quick-add row `data-state="added"`, « Modifications enregistrées », sheet closed); never change routes while offline; `test.use({ serviceWorkers: "block" })` only in specs that mock `/api`; label-dependent assertions may be rewritten (owner, 2026-12-09) — rewrite the shared helpers first (research R17).

**Roadmap mapping**: **Fondations** = Phases 2–4 · **Noter** = Phases 5–8 · **Accompagner** = Phases 9–10.

---

## Phase 1: Setup

- [ ] T1601 [P] Add `@axe-core/playwright` (dev dependency) and `tests/e2e/a11y-helpers.ts`: `checkA11y(page, { theme })`, `expectTargetsAtLeast44(page)`, `expectVisibleFocus(page)` (keyboard traversal) — _audit 2026-12-13, partial: `@axe-core/playwright` and `tests/e2e/a11y-helpers.ts` (`expectNoSeriousA11yViolations`, light and dark) exist; missing: page-wide `expectTargetsAtLeast44` and `expectVisibleFocus` helpers (only per-element copies inline in `ideas-a11y.spec.ts` and `code-projects-a11y.spec.ts`)_
- [x] T1602 [P] Add `tests/e2e/measure-helpers.ts`: tap-counting wrapper, `countFullyVisible(page, locator)`, third-party request guard (fails on any request to a non-app origin), CPU throttling helper (verified 2026-12-13: no shared file, the four helpers live inline where they are used — tap counter in `quick-add.spec.ts` and `ideas-capture.spec.ts`, fully visible rows in `lists-calm.spec.ts` (SC-003), `recordForeignRequests` in `covers.spec.ts`, CPU throttling in `today.spec.ts` (SC-010))
- [x] T1603 [P] Add shell i18n keys (`nav.today`, `nav.library`, `nav.more`, `library.*`, `more.*`, `quickAdd.*`, `today.*`, `celebration.*`, `list.tab.*`, `detail.*`) in `src/i18n/fr.json` per [contracts/ui-routes.md](contracts/ui-routes.md) (story keys land with each phase) (verified 2026-12-13: `nav.today`, `nav.library`, `library.*`, `quickAdd.*`, `today.*`, `celebration.*`, `list.tab.*`, `detail.*` in `src/i18n/fr.json`; `nav.more`/`more.*` became `nav.practices`/`practices.*` with the 2026-12-10 Pratiques amendment)

---

## Phase 2: Foundational — tokens, fonts, i18n helpers, components (blocks all stories)

- [x] T1604 [P] Unit test `tests/unit/design/tokens-contrast.test.ts`: parse `src/app/globals.css`, compute WCAG ratios for every declared foreground/background pair in light and dark (pairs from design spec § 3.3) (verified 2026-12-13: `tests/unit/design/tokens-contrast.test.ts` passes, light and dark)
- [x] T1605 Implement Aube tokens in `src/app/globals.css` (light, dark via `.dark` and system media, `@theme inline` utilities, `--aube-vif`, `--aube-texte`, `--controle`, `--erreur`, `--erreur-pale`, domain tokens, motion tokens) with temporary legacy aliases (`background`→`brume`, `surface`→`carte`, `accent`→`aube`…) (depends on T1604) (verified 2026-12-13: `src/app/globals.css` — light, `.dark`, system media, `@theme inline`, `--aube-vif`, `--aube-texte`, `--controle`, `--erreur`, `--erreur-pale`, domain and motion tokens, legacy aliases still present until T1626)
- [x] T1606 Fonts in `src/app/layout.tsx`: Gabarito, Figtree, Newsreader italic via `next/font/google` (`--f-titre`, `--f-texte`, `--f-voix`), base type layer in `globals.css`; remove Fraunces and Source Sans 3 (verified 2026-12-13: `src/app/layout.tsx` loads Gabarito, Figtree and Newsreader italic through `next/font/google`; no Fraunces or Source Sans left in `src`)
- [x] T1607 [P] Unit tests `tests/unit/i18n/format.test.ts`: « 8 nov. », « 1er nov. », « 8 nov. 2025 » (other year), « Mercredi 9 décembre », « novembre 2026 », « il y a 1 an » / « il y a 2 ans », « aujourd'hui » / « hier », Europe/Paris day boundary (verified 2026-12-13: `tests/unit/i18n/format.test.ts` passes)
- [ ] T1608 [P] Unit tests `tests/unit/i18n/plural.test.ts`: `t(key, vars)` interpolation, `plural(key, count)` with 0 and 1 singular, missing `.one`/`.other` fails — _audit 2026-12-13, partial: `tests/unit/i18n-plural.test.ts` covers `tPlural` (0 and 1 singular, `_one`/`_other` pairs); missing: `t(key, vars)` interpolation tests, the API does not exist (see T1609)_
- [ ] T1609 Implement `src/i18n/format.ts` and `t(key, vars)` + `plural(key, count)` in `src/i18n/index.ts` (depends on T1607, T1608) — _audit 2026-12-13, partial: `src/i18n/format.ts` complete, `tPlural(base, count, params)` with `_one`/`_other` keys; missing: `t(key, vars)` — about 80 call sites still use `t(k).replace("{x}", …)` and five local `fill()` helpers_
- [x] T1610 [P] Unit tests for pure UI helpers in `tests/unit/ui/`: swipe intent/commit (`src/components/ui/swipe-gesture.ts`: 8 px intent, 1.5 ratio, 35 % or 0.5 px/ms, 24 px edge guard), Stars toggle (tap current value clears), SegmentedTabs roving index, placeholder text colour per domain and theme (verified 2026-12-13: swipe rules in `src/components/rows/swipe-gesture.ts`, `tests/unit/lists/swipe-gesture.test.ts`; Stars clear, SegmentedTabs roving index and placeholder colour in `tests/unit/ui-kit.test.ts`; all pass)
- [ ] T1611 Button and IconButton (`data-variant="primary|secondary|quiet"`, ≥ 44 px, plume focus ring), Chip (filter, choice, entity with domain swatch), Card in `src/components/ui/` — _audit 2026-12-13, partial: Button/IconButton (`data-variant`, 44 px, plume ring), Card, `FilterChip` and entity `Chip` exist in `src/components/ui/`; missing: a « choice » chip variant in the kit (hand-written in `quick-add-sheet.tsx`)_
- [ ] T1612 Sheet on native `<dialog>` + `showModal()` in `src/components/ui/Sheet.tsx` (initial focus, focus return to opener, Esc, backdrop click, drag-to-dismiss on mobile, centred on desktop, fade-only with reduced motion); migrate `BottomSheet.tsx` callers (depends on T1611) — _audit 2026-12-13, partial: `src/components/ui/Sheet.tsx` is a `div role="dialog" aria-modal` with its own focus trap, initial focus, focus return, Esc, backdrop, desktop centring; missing: native `<dialog>` + `showModal()`, drag-to-dismiss (the grab handle is decorative), fade-only under reduced motion (animation is removed), four callers still import the `BottomSheet` re-export_
- [ ] T1613 SegmentedTabs (tabs pattern and route-link variant), ListRow (leading/title/meta/trailing slots, swipe actions, long-press, focus-revealed Actions button), Stars (read-only, interactive radio group), Cover (2:3, sizes `s`/`m`, placeholder, fade-in; URL wired in T1667) in `src/components/ui/` (depends on T1610) — _audit 2026-12-13, partial: SegmentedTabs (`SegmentedTabs` links + `SegmentedTabList`), ListRow (`src/components/rows/ListRow.tsx`), Stars and Cover all exist and work; missing: interactive Stars is a group of `aria-pressed` buttons named « Note », not the radio group « Ta note » of research R15_
- [x] T1614 Restyle `src/components/ui/Toast.tsx` and `UndoToast.tsx`; domain visual map `src/components/domain-visual.ts` (Lucide icon + token per domain, research R4) replacing `list-type-visual.ts` (verified 2026-12-13: `src/components/ui/Toast.tsx` and `src/components/UndoToast.tsx` on Aube tokens; the domain map (icon + token) stayed in `src/components/list-type-visual.ts` — `DOMAIN_COLOR_TOKEN`, `domainColor` — instead of a new `domain-visual.ts`)
- [ ] T1615 E2E `tests/e2e/ui-foundations.spec.ts`: Sheet traps focus, closes on Esc and returns focus (on the current quick-add); font files served from the app origin; Réglages › Apparence Clair/Sombre switch the Aube palettes — _audit 2026-12-13, partial: theme switch covered by `home-pwa.spec.ts`, Esc and focus return on a Sheet by `code-projects-a11y.spec.ts`; missing: `ui-foundations.spec.ts` itself — Tab trapped inside a sheet, the quick-add case, fonts served from the app origin_

**Checkpoint**: tokens, fonts, helpers and components available; CI green with aliases.

---

## Phase 3: User Story 2 — One visual language in natural French (P1) 🎯 Fondations

**Goal**: FR-001–FR-008, FR-016–FR-018. **Independent test**: spec US2.

- [ ] T1616 [P] [US2] Copy audit `tests/unit/i18n/copy-audit.test.ts`: no « vous|votre|vos », no « (s) », every plural key has `.one` and `.other`, no ISO date literal in `fr.json` — _audit 2026-12-13, partial: `tests/unit/i18n-plural.test.ts` checks plural pairs and « (s) » in `{count}` messages; per-area tone tests check « vous »; missing: one audit over the whole catalogue (vous/votre/vos, any « (s) », ISO dates) — it would catch `recipe.source.page` « Page(s) »_
- [ ] T1617 [P] [US2] Style audit `tests/unit/design/no-raw-colors.test.ts`: no hex values or Tailwind palette colour classes outside `globals.css`; no legacy token classes (`bg-accent`, `text-muted`, `bg-surface`, `border-border`, `bg-background`, `text-foreground`, `text-danger`); no `font-serif` — _audit 2026-12-13, missing: no style audit test; today it would fail (palette classes in `rating-colors.ts`, `font-serif` in plants, about 240 legacy token classes in 50 files)_
- [ ] T1618 [P] [US2] E2E `tests/e2e/aube-identity.spec.ts` on the 8 key screens, light and dark: zero axe colour-contrast violations, ≤ 1 `[data-variant="primary"]`, no `\d{4}-\d{2}-\d{2}` text, Newsreader only on user-authored text — _audit 2026-12-13, missing: no `aube-identity.spec.ts`; axe runs only on 018–021 screens_
- [x] T1619 [US2] Rewrite `src/i18n/fr.json` in tutoiement (including 015 `memories.*` / `progression.*` per [contracts/ui-routes.md § 015 deltas](contracts/ui-routes.md#015-deltas-applied-when-015-stories-are-implemented)) and convert counts to plural pairs (depends on T1609) (verified 2026-12-13: no « vous/votre/vos » in `fr.json`, 146 `_one`/`_other` keys, 015 empty states match the contract's « 015 deltas »)
- [x] T1620 [US2] French dates in the UI: replace display uses of `en-CA` formatting in `src/components/items/item-detail-shared.ts`, `src/components/fields/movie-fields.tsx`, `src/components/movies/movie-episodes-section.tsx`, `src/components/recap/`, `src/app/(app)/books/insights/page.tsx`, `src/app/(app)/movies/insights/page.tsx` with `src/i18n/format.ts` (calendar-key computations keep `en-CA`) (verified 2026-12-13: displayed dates go through `src/i18n/format.ts`; remaining `en-CA` uses compute calendar keys; `movie-episodes-section.tsx` no longer exists)
- [ ] T1621 [US2] Replace « (s) » call sites (`fitness.homeCard.*`, `recap.homeTeaser.count`, `recap.heatmap.eventCount`, `recipe.source.page`) with `plural()` — _audit 2026-12-13, partial: `recap.heatmap.eventCount` is a plural pair; `fitness.homeCard.*` and `recap.homeTeaser.*` left with the old home (T1678); missing: `recipe.source.page` still reads « Page(s) » (a label: reword it)_
- [ ] T1622 [US2] Stars everywhere: replace rating tier squares in rows, detail and forms with `Stars`; delete `src/components/rating-colors.ts` (depends on T1613) — _audit 2026-12-13, partial: `Stars` in rows, detail and forms, `ratingBadgeClass` unused; missing: delete the dead `src/components/rating-colors.ts` and `tests/unit/rating-colors.test.ts`_
- [ ] T1623 [US2] Errors and destructive actions: `--erreur` only in `TextField` errors, failed save/sync (`src/components/SyncStatus.tsx`) and auth errors; every « Supprimer » becomes the quiet variant — _audit 2026-12-13, partial: `--erreur` only on alerts and invalid fields, most « Supprimer » quiet; missing: plant detail « Supprimer » is a filled red `variant="danger"`, composition and DJ-set « Supprimer » (and the DJ set « Annuler ») in `text-danger`, unused danger `DeleteWithUndoButton`_
- [ ] T1624 [P] [US2] Restyle on tokens and components: sign-in, Réglages (Apparence), Recherche, Récap (legend and heatmap use Aube domain tokens), books/movies insights — _audit 2026-12-13, partial: Réglages/Apparence clean, récap legend and heatmap on Aube domain tokens; missing: legacy classes in `sign-in-form.tsx`, `search/page.tsx` (hand-built cards, raw input), récap components and books/movies insights_
- [ ] T1625 [P] [US2] Restyle on tokens and components: `src/components/fitness/`, `src/components/music-practice/`, `src/components/plants/`, `src/components/memories/` hub shells — _audit 2026-12-13, partial: `fitness/` nearly clean, `memories/` clean but one class; missing: `plants/` (about 60 legacy classes, `font-serif`, raw inputs) and `music-practice/` (about 60, hand-built buttons)_
- [ ] T1626 [US2] Mechanical token migration (class renames only) for lists, rows, item detail, quick-add and home, then remove the legacy aliases from `globals.css` (depends on T1619–T1625; T1617 green) — _audit 2026-12-13, partial: lists, rows, quick-add, today and home are clean; missing: about 240 legacy class uses in 50 files (fields, books, movies, ui/TextField, Select…) and the alias removal in `globals.css`_
- [x] T1627 [US2] Update e2e specs broken by the copy rewrite and by stars replacing rating buttons (books-*, movies-*, recap, fitness-*) (verified 2026-12-13: helpers use the Stars group (`ratingGroup`/`ratingStar` in `list-helpers.ts`), specs read copy through `t()`; CI e2e green on `main` at bcef668)

---

## Phase 4: User Story 1 — Find every part of Muni on my phone (P1) 🎯 Fondations

**Goal**: FR-009–FR-015. **Independent test**: spec US1.

- [x] T1628 [P] [US1] Unit test `tests/unit/navigation/route-map.test.ts`: every `page.tsx` under `src/app/(app)` is in `ROUTE_ENTRY_POINTS`; every top-level destination has a path ≤ 2 taps; slot `match` functions per [contracts/ui-routes.md](contracts/ui-routes.md) (verified 2026-12-13: `tests/unit/navigation/route-map.test.ts` passes, extended by T1691)
- [ ] T1629 [P] [US1] Unit test `tests/unit/navigation/library-overview.test.ts`: per-list counts and status lines (books total + en cours, series en cours, morceaux à écouter, courses à acheter) — _audit 2026-12-13, missing: no test and no `library-overview` read model (see T1633)_
- [ ] T1630 [P] [US1] E2E `tests/e2e/navigation.spec.ts`: at 390×844, from Aujourd'hui, Livres and a book detail, reach the 21 destinations within 2 taps; active slot; back control names the list; labels untruncated at 320 px; desktop sidebar grouping and no floating + — _audit 2026-12-13, partial: `tests/e2e/navigation.spec.ts` (rewritten by T1696) covers slots, Pratiques, look-back, search, gear, `/more`, sidebar; missing: starting from Livres and from a book detail, a sweep of every destination (Artistes, Morceaux, Recettes, Courses, Souvenirs liste, Réalisations), untruncated labels at 320 px, no floating + on desktop_
- [x] T1631 [US1] `src/components/nav-config.ts`: `NAV_SLOTS`, `LIBRARY_ENTRIES`, `MORE_ENTRIES`, `SOUVENIRS_TABS`, `ROUTE_ENTRY_POINTS` replacing `PRIMARY_NAV`, `FEATURE_NAV`, `LIST_NAV` (depends on T1628) (verified 2026-12-13: `src/components/nav-config.ts` — `NAV_SLOTS`, `LIBRARY_ENTRIES`, `ROUTE_ENTRY_POINTS`; `MORE_ENTRIES` became `PRACTICE_ENTRIES`/`LOOK_BACK_ENTRIES` (T1693); `SOUVENIRS_TABS` in `hub-tabs-config.ts`; no `PRIMARY_NAV`/`FEATURE_NAV`/`LIST_NAV` left)
- [x] T1632 [US1] `src/components/BottomNav.tsx` five slots (+ in an aube tile; hidden in edit mode and while a sheet is open); `SidebarNav.tsx` and `AppShell.tsx` regrouped with « Ajouter » (depends on T1631) (verified 2026-12-13: `BottomNav.tsx` slots + aube `nav-quick-add` tile, hidden in edit mode via `useHideBottomNav`; while a sheet is open the sheet overlay covers it; `SidebarNav.tsx` « Ajouter » and grouped tree)
- [ ] T1633 [US1] `src/application/library/library-overview.ts` and Bibliothèque page `src/app/(app)/library/page.tsx` (search entry, entries, status lines) (depends on T1629) — _audit 2026-12-13, partial: `src/app/(app)/library/page.tsx` has the search entry and the entries; missing: the status lines (« 27 livres · 2 en cours », « 1 série en cours », « 4 à écouter », « 5 à acheter ») — each line is only a total count — and the `library-overview` read model_
- [x] T1634 [P] [US1] Plus page `src/app/(app)/more/page.tsx` (groups per contract) (superseded: T1694 — the Pratiques amendment of 2026-12-10 replaced the Plus page; `/more` is a permanent redirect to `/pratiques`)
- [ ] T1635 [US1] Souvenirs slot: four tabs in `src/components/memories/hub-tabs.tsx` across `/souvenirs` and `/progression`; quick-add preset Souvenir on those routes in `src/components/quick-add/item-type-from-path.ts` — _audit 2026-12-13, partial: the four tabs (`SOUVENIRS_TABS`, `HubTabs`) work across `/souvenirs` and `/progression`; quick-add presets Souvenir on `/souvenirs*` only (`quickAddChipFromPath`); missing: the preset on `/progression*` — the contract's quick-add table lists only `/souvenirs*`, so the owner should say which holds. Owner 2026-12-13: preset Souvenir on `/progression*` too (contract updated)_
- [ ] T1636 [P] [US1] `src/components/DetailBackLink.tsx` on item, souvenir, plant, vegetable culture, workout, composition and DJ-set detail pages — _audit 2026-12-13, partial: `DetailBackLink` on item, souvenir, workout, goal, réalisation, session, exercise and project pages; missing: plant, vegetable culture, composition and DJ-set details still use a small `← …` text link (no 44 px target, no « Retour à … » name)_
- [x] T1637 [P] [US1] Missing entry points: Sport header « Réglages du sport » → `/fitness/settings`; Plantes hub SegmentedTabs Plantes · Potager; list « ⋯ » menu → Statistiques (verified 2026-12-13: « Réglages du sport » gear in `fitness-home.tsx` → `/fitness/settings`; `PLANTS_TABS` Plantes · Potager; `list-menu-stats` in the list « ⋯ » menu)
- [x] T1638 [US1] Rewrite e2e navigation helpers (`openList` and home/search/settings/récap navigation in `tests/e2e/list-helpers.ts`, `search-helpers.ts`) and fix specs using old bottom-nav names (memories-hubs, recap, search, home-pwa, plants-garden, music-practice-*) (verified 2026-12-13: `openList` and search helpers rewritten in `list-helpers.ts` / `search-helpers.ts`; no old bar names left in e2e; CI green on `main`)

**Checkpoint — Fondations**: every screen in Aube, every route reachable, CI green. 015 US1 may start on the new components.

### Amendment 2026-12-10 — Pratiques replaces Plus (owner decision, [contracts/ui-routes.md](contracts/ui-routes.md))

- [x] T1691 [US1] Unit tests: `tests/unit/navigation/route-map.test.ts` (new slots, one active slot per page incl. `/settings` → Aujourd'hui and `/more` → Pratiques, hub entries), `tests/unit/practices/practice-activity.test.ts`, `tests/unit/navigation/practice-rows.test.ts`, `formatDaysAgoFr` in `tests/unit/i18n/format.test.ts`
- [x] T1692 [US1] `src/application/practices/practice-activity.ts`: offline last-activity read models (Sport: in progress, last session; Musique: last log or composition session; Plantes: last watering, else plant count)
- [x] T1693 [US1] `src/components/nav-config.ts`: `PRACTICES_NAV` slot, `PRACTICE_ENTRIES` (data-driven, each with its activity source), `LOOK_BACK_ENTRIES`, `LIBRARY_SEARCH`, `SETTINGS_LINK`; `/more` in `ROUTE_ENTRY_POINTS`
- [x] T1694 [US1] Pratiques hub `src/app/(app)/pratiques/page.tsx`; `/more` permanent redirect (supersedes T1634's Plus page)
- [x] T1695 [US1] « Regarder en arrière » tiles on the Fil de vie (`src/components/hub/LookBackSection.tsx`); Réglages gear in the Aujourd'hui header; `SidebarNav.tsx` mirrors the tree with Réglages at its foot
- [x] T1696 [US1] E2E: `navigation.spec.ts` (one tap per practice, activity lines, look-back, search, gear, `/more`, active slots, desktop sidebar), `safe-area.spec.ts` (gear below the status bar), `sync-status.spec.ts` (line clears Réglages), `music-practice-sync.spec.ts`; docs (contract amendment, design spec § 9 and decision 10)

---

## Phase 5: User Story 3 — Note anything in two or three gestures (P1) 🎯 Noter

**Goal**: FR-019–FR-026. **Independent test**: spec US3.

- [x] T1639 [P] [US3] Unit tests `tests/unit/quick-add/quick-add-query.test.ts`: group order and limits (Tout vs scoped chips), thresholds (2 chars local, 3 catalog), local matches including souvenirs, « exists » by `workId`/`isbn`/`imdbId`/MusicBrainz ids, offline or provider error → manual rows only, ISBN detection, stale responses discarded
- [x] T1640 [P] [US3] Unit tests `tests/unit/quick-add/quick-add-actions.test.ts`: catalog add with default status then one status write, courses chaining, souvenir via the 015 use case with today's date, title-only add per type
- [x] T1641 [P] [US3] E2E `tests/e2e/quick-add.spec.ts`: SC-001 (catalog book from Aujourd'hui in 3 taps, catalog mocked), SC-002 (souvenir in 2 taps; 3 courses in ≤ 4 taps), offline title-only add, « Déjà dans ta bibliothèque » opens the item, Livres presets the chip, scanner button on mobile
- [x] T1642 [US3] `src/application/quick-add/quick-add-query.ts` and `quick-add-actions.ts` over the existing catalog fetchers and item/souvenir use cases; wire in `src/composition/client.ts` (depends on T1639, T1640)
- [x] T1643 [US3] `src/components/quick-add/quick-add-sheet.tsx`, `result-row.tsx`, `status-choice.tsx`; replace the type picker in `quick-add-context.tsx` keeping `openQuickAdd(preset)` (depends on T1612, T1642)
- [x] T1644 [US3] Souvenir chip and row wired to 015 `src/application/memories-growth/souvenir-use-cases.ts` (015 T1521; hidden until present); ISBN scan entry in the field (`book-scan-entry.tsx`, `book-isbn-lookup.tsx`)
- [x] T1645 [US3] Openers: `src/components/today/capture-field.tsx` (on the current home until US7), list header « Ajouter », sidebar « Ajouter », welcome-chip API (`openQuickAdd(preset, { query })`)
- [x] T1646 [US3] Rewrite e2e helpers `openQuickAddType`, `addItem`, `submitQuickAdd` (wait on `data-state="added"`); fix capture, quick-add-nested-forms (recipe ingredients now via « Compléter » → edit mode), catalog-multi-add-*, *-catalog-search*, *-catalog-empty-manual, books-lookup-failure specs

---

## Phase 6: User Story 4 — Calm lists (P1) 🎯 Noter

**Goal**: FR-027–FR-031. **Independent test**: spec US4.

- [x] T1647 [P] [US4] Unit tests `tests/unit/lists/list-view.test.ts`: tabs per type, groups (En cours / En pause, Récemment lus by finish month, Dans le panier), trailing indicator priority (progress > next episode > loan > stars), next status per type, default tab
- [x] T1648 [P] [US4] E2E `tests/e2e/lists-calm.spec.ts`: SC-003 (12 read books → ≥ 8 fully visible rows at 390×844), only title/tabs/tools above rows, « Filtres · n », swipe right + undo, swipe left + undo, long-press sheet, keyboard Actions button, tab remembered after reload
- [x] T1649 [US4] `src/application/lists/list-view.ts` (depends on T1647)
- [x] T1650 [US4] Split `src/components/lists/list-page-content.tsx` into `list-header.tsx` (title, count, « ⋯ » with Sélectionner/Statistiques), `list-tabs.tsx`, `list-tools.tsx`; remember the tab in `localStorage` (`muni-list-tab:{type}`, guarded)
- [x] T1651 [US4] `src/components/lists/filters-sheet.tsx` (sort/order, discovery filters, tags, séries/sagas, Prêtés), absorbing `ListSortFilter.tsx`, `StatusFilter.tsx` and the book/movie discovery sheets
- [x] T1652 [US4] Rows on `ListRow`: `src/components/rows/BookMovieRow.tsx`, `MusicArtistRow.tsx`, `ShoppingRow.tsx` and a generic row (recipes, tracks) with Cover `s`, indicator, swipe / long-press / Actions (depends on T1613, T1649)
- [x] T1653 [US4] Courses « Dans le panier » group with « Vider »; bulk selection (007) from the header menu, `ListSelectionBar.tsx` restyled
- [x] T1654 [US4] Fix e2e specs relying on status selects, sort selects or row delete buttons: lists, library-row-delete, library-list-local-search, library-bulk-*, books/movies-discovery-filters, movies-status-pause, books-pause-lending, books-work-grouping

**Checkpoint — P1**: US1–US4 demoable; SC-001–SC-004 green.

---

## Phase 7: User Story 5 — Covers and posters (P2) Noter

**Goal**: FR-037–FR-040. **Independent test**: spec US5. Contract: [covers-api.md](contracts/covers-api.md).

- [x] T1655 [P] [US5] Unit tests `tests/unit/covers/cover-key.test.ts` (validation, canonical key, parameter order) and `cover-path.test.ts` (items: work + isbn, imdb, none; hits: `coverKey`) (verified 2026-12-13: `tests/unit/covers/cover-key.test.ts`, `cover-path.test.ts` pass)
- [x] T1656 [P] [US5] Unit tests `tests/unit/covers/resolve-cover.test.ts` with fake fetchers (olcover → isbn → work; P3383 → P18; none) and `image-guard.test.ts` (magic bytes, 2 MB cap, SVG/GIF refused, redirect host allowlist) (verified 2026-12-13: `tests/unit/covers/resolve-cover.test.ts`, `image-guard.test.ts` pass)
- [x] T1657 [P] [US5] Unit tests `tests/unit/covers/cover-cache-policy.test.ts`: fresh ≤ 90 days, stale refresh with fallback, `none` expiry 7 days, failures not cached, eviction to 90 % of cap, per-user miss budget (verified 2026-12-13: `tests/unit/covers/cover-cache-policy.test.ts` passes)
- [x] T1658 [P] [US5] Integration tests `tests/integration/covers-api.test.ts`: 401, 400, 200 + ETag, 304, 404 with cached `none`, 429, `cover_cache` has no `user_id` (verified 2026-12-13: `tests/integration/covers-api.test.ts` passes)
- [ ] T1659 [P] [US5] E2E `tests/e2e/covers.spec.ts` (server fixture fetcher via `COVER_FETCHER=fixture`): catalog-added book shows its cover from `/api/covers/book`; offline reload shows it; recipe shows a placeholder; no layout shift; SC-007 request guard — _audit 2026-12-13, partial: `tests/e2e/covers.spec.ts` covers the routes (401/400/200 + ETag/304/404), the offline `muni-covers` cache, sign-out and the SC-007 guard, on an `<img>` it injects; missing: a catalog-added book showing its cover in its row or hero, a recipe placeholder, a no-layout-shift check_
- [x] T1660 [US5] Migration `db/migrations/0022_cover_cache.ts` + register in `db/migrations/index.ts`; regenerate `src/adapters/postgres/db-types.ts` with `yarn db:codegen` (verified 2026-12-13: `db/migrations/0022_cover_cache.ts` registered, `cover_cache` in `db-types.ts`)
- [x] T1661 [US5] `src/domain/cover-key.ts` and `src/application/covers/cover-path.ts` (depends on T1655) (verified 2026-12-13: `src/domain/cover-key.ts`, `src/application/covers/cover-path.ts`)
- [x] T1662 [US5] Ports `src/application/ports/cover-store.ts`, `cover-fetchers.ts`; `src/application/covers/resolve-cover.ts` with cache policy and miss budget (depends on T1656, T1657) (verified 2026-12-13: `src/application/ports/cover-store.ts`, `cover-fetchers.ts`, `src/application/covers/resolve-cover.ts`, `miss-budget.ts`)
- [x] T1663 [P] [US5] `src/adapters/postgres/cover-store.ts` (depends on T1660) (verified 2026-12-13: `src/adapters/postgres/cover-store.ts`, `tests/integration/postgres-cover-store.test.ts` passes)
- [x] T1664 [P] [US5] Fetchers `src/adapters/open-library/cover-fetcher.ts`, `src/adapters/wikidata/poster-fetcher.ts` (allowlist, size/type limits, timeout, semaphore, in-flight dedupe) and a fixture fetcher for e2e (verified 2026-12-13: `src/adapters/open-library/cover-fetcher.ts`, `src/adapters/wikidata/poster-fetcher.ts`, guards in `src/adapters/cover-http/guarded-fetch.ts`, fixture fetcher in `src/adapters/cover-fixture/`)
- [x] T1665 [US5] Routes `src/app/api/covers/book/route.ts`, `src/app/api/covers/movie/route.ts`; wiring in `src/app/api/_lib/server-container.ts` (depends on T1658, T1662–T1664) (verified 2026-12-13: `src/app/api/covers/{book,movie}/route.ts` through `_lib/cover-route.ts`, wired in `src/composition/server.ts`)
- [x] T1666 [US5] Catalog hits carry `coverKey`: `open-library-search-mapper.ts` requests `cover_i`, `wikidata-movie-mapper.ts` passes `wikidataId`; update mapper unit tests (verified 2026-12-13: `open-library-search-mapper.ts` maps `cover_i`, `wikidata-movie-mapper.ts` sets `coverKey`; mapper tests pass)
- [x] T1667 [US5] `src/app/sw.ts` `muni-covers` CacheFirst route before `defaultCache`; delete the cache on sign-out; `Cover` uses `coverPathFor` in rows, quick-add results, detail hero and En cours (depends on T1661, T1665) (verified 2026-12-13: `muni-covers` CacheFirst before `defaultCache` in `sw-runtime-caching.ts` (test passes), deleted on sign-out, `coverPathFor` in rows, quick-add, detail hero and En cours)

---

## Phase 8: User Story 6 — A detail page worth rereading (P2) Noter

**Goal**: FR-032–FR-036. **Independent test**: spec US6.

- [x] T1668 [P] [US6] Unit tests `tests/unit/links/link-view.test.ts`: Liés projection over 015 links (souvenir → item/workout/plant backlinks, souvenir outgoing links), dangling « Élément supprimé », newest first, grouped by kind (verified 2026-12-13: `tests/unit/links/link-view.test.ts` passes)
- [x] T1669 [P] [US6] E2E `tests/e2e/item-detail.spec.ts`: SC-012 first viewport; star tap saves; status and pages stepper in read mode; Modifier → `?edit=1` → Enregistrer → read mode with « Modifications enregistrées »; dirty back → « Abandonner les modifications ? »; Supprimer + undo; Liés lists a linked souvenir; Relier à… links a souvenir; Créer un souvenir prefilled (verified 2026-12-13: `tests/e2e/item-detail.spec.ts` covers every listed step; CI green)
- [x] T1670 [US6] `src/application/links/link-view.ts` with kinds open for 017 (depends on T1668) (verified 2026-12-13: `src/application/links/link-view.ts`, kinds open for 017)
- [x] T1671 [US6] `src/components/items/item-read-view.tsx`: hero (Cover `m`, title, creator · year, status chip, Stars), quick actions, impressions, quotes, synopsis clamp, Informations, quiet Supprimer (verified 2026-12-13: `src/components/items/item-read-view.tsx`)
- [x] T1672 [US6] Edit mode: `?edit=1` wrapper with sticky Annuler/Enregistrer, hidden bottom bar, dirty-guard sheet; regroup `src/components/items/ItemDetailForm.tsx` sections; `ItemDetailPanel.tsx` (desktop split) renders the read view (verified 2026-12-13: `src/components/items/item-detail-screen.tsx` — `?edit=1`, `detail-edit-bar`, discard sheet; `ItemDetailPanel.tsx` renders the read view)
- [x] T1673 [US6] `src/components/links/linked-section.tsx` and `link-picker.tsx` (shared; fulfils 015 T1525/T1526) on item detail, with « Créer un souvenir » (depends on T1670) (verified 2026-12-13: `src/components/links/linked-section.tsx`, `link-picker.tsx`, `souvenir-link-picker.tsx`, used by `item-read-view.tsx`)
- [x] T1674 [US6] Rewrite `openItem` / `saveItem` helpers; fix books-quotes, movies-quotes, movies-episodes, books-tags-series, movies-tags-franchise, recipe-source, global-search-metadata specs (verified 2026-12-13: `openItem`/`editItem`/`saveItem` rewritten in `list-helpers.ts`; listed specs updated; CI green)

**Checkpoint — Noter**: SC-009, SC-012 green. 017 may start (after 015 US1).

---

## Phase 9: User Story 7 — Aujourd'hui (P2) Accompagner

**Goal**: FR-041–FR-044. **Independent test**: spec US7.

- [x] T1675 [P] [US7] Unit tests `tests/unit/today/`: greeting by hour (Europe/Paris), in-progress selection (books reading with pages, series in progress, ≤ 4, most recent first), week sentence (top 3, counts, closing « Belle semaine. » when total ≥ 3, empty → null, Monday start)
- [x] T1676 [P] [US7] E2E `tests/e2e/today.spec.ts`: block order with fixtures; new account → welcome card, chips open quick-add on the matching chip; Ta semaine hidden when empty; Une idée « Plus tard » reveals the other; SC-010 (1 000 items, 200 souvenirs, 4× CPU, < 1 s)
- [x] T1677 [US7] `src/application/today/greeting.ts`, `in-progress.ts`, `week-sentence.ts` over 011 contributors (depends on T1675)
- [x] T1678 [US7] Rewrite `src/app/(app)/page.tsx` with `src/components/today/` (greeting, capture field, En cours cards, week card, idea card showing 014's pair one at a time, welcome card); remove counters, recent list, fitness card and récap teaser
- [x] T1679 [US7] Ce jour-là slot renders 015's `on-this-day-card.tsx` when 015 US4 is present, styled per contract
- [x] T1680 [US7] Fix home-pwa, activity-suggestions and fitness-companion specs (home card removed)

---

## Phase 10: User Story 8 — Discreet celebrations and moments that come back (P3) Accompagner

**Goal**: FR-045–FR-046. **Independent test**: spec US8.

- [x] T1681 [P] [US8] Unit tests `tests/unit/celebrations/`: queue (one at a time, 4 s, session dedupe), triggers (local single-item → read, watched, series finished, goal reached; none for sync pulls or bulk), year-goal line « Ton 18e livre de l'année. »
- [x] T1682 [P] [US8] Unit tests `tests/unit/today/daily-quote.test.ts`: stable for a calendar day, rotates across days, no quotes → null
- [x] T1683 [P] [US8] E2E `tests/e2e/celebrations.spec.ts`: mark read → one toast, gone after 4 s, not shown again after reload; bulk mark → none; reduced motion → no transform; daily quote shown _(daily quote checked with T1686 in the Aujourd'hui spec; the UI has no bulk status action, so « bulk → none » is unit-tested and the e2e checks a status pulled through sync instead)_
- [x] T1684 [US8] `src/application/celebrations/celebration-queue.ts` and `triggers.ts`; emit from item status/episode use cases and 015 goal progress when present (depends on T1681) _(item use cases wrapped at the composition root; 015 goal progress behind the `GoalProgressEvents` port, unwired until 015 US3)_
- [x] T1685 [US8] `src/components/celebration/celebration-toast.tsx` mounted in `src/components/AppShell.tsx` (shared with 015 T1564)
- [x] T1686 [US8] `src/application/today/daily-quote.ts` and the Une citation block (depends on T1682)

---

## Phase 11: Polish & cross-cutting

- [ ] T1687 [P] axe pass on the 8 key screens in light and dark; fix findings (SC-005, SC-006) — _audit 2026-12-13, partial: axe runs on Aujourd'hui, Livres, a book detail and the Idée quick-add through 018–021 specs; missing: Bibliothèque, Pratiques, Fil de vie, Réglages, quick-add with catalog results, and the SC-006 target/focus checks on the 8 screens_
- [ ] T1688 [P] 320 px, 200 % text and reduced-motion passes (edge cases, FR-049) — _audit 2026-12-13, partial: global reduced-motion rule, celebration toast tested; 320 px and 200 % text tested on 018/020/021 screens only; missing: 320 px bar labels and 4-tab SegmentedTabs, 200 % text on 016 rows/lists/detail, reduced motion for sheets and swipes_
- [ ] T1689 [P] Docs: mark [005](../005-design-system/spec.md) superseded, update 001 and 015 ui-routes cross-references, tick the design-spec rollout checklist, set this spec's Status to « Implemented » — _audit 2026-12-13, partial: 005 marked superseded, 015 ui-routes amended; missing: 001 ui-routes shell paragraph, design-spec § 12 rollout boxes, this spec's Status line_
- [ ] T1690 Run `yarn verify:ci` locally and confirm full CI (including e2e) green on `main` — _audit 2026-12-13: CI green on `main` at bcef668, but this gate closes the spec, after T1687–T1689_

---

## Dependencies & order

- Phase 2 blocks everything. US2 (Phase 3) and US1 (Phase 4) can run in parallel after Phase 2, except T1626 (alias removal) which waits for every restyle task.
- US3 needs T1612 (Sheet); its Souvenir row needs 015 T1521. US4 needs T1613. US5 is independent of US3/US4 for the server part (T1655–T1666); T1667 touches rows and quick-add. US6 needs T1613 and benefits from US5 covers. US7 needs US3's capture field and 015 US4 for Ce jour-là (block hidden until then). US8 needs T1614 and 015 US3/US5 for goal and réalisation triggers (others work alone).
- Parallel opportunities: all `[P]` test tasks within a phase; T1624/T1625; T1633/T1634/T1636/T1637; server cover work (T1660–T1666) alongside US4.

## Cross-spec mapping

| 015 task | Fulfilled or superseded by |
|---|---|
| T1522 quick-add Souvenir option | T1643, T1644 |
| T1525 link picker sheet | T1673 (shared LinkPicker) |
| T1526 « Souvenirs liés » section | T1673 (Liés section) |
| T1534 Fil de vie UI | built by 015 with 016 components (Phase 2) per the approved mockup |
| T1552 Ce jour-là card placement | T1679 (Aujourd'hui block) |
| T1564 celebration toast | T1685 |
| T1580 Accueil « Souvenirs · Progression » row | dropped — T1632 (Souvenirs slot) |
| T1581 accessibility pass | shared with T1687 |

017 depends on T1670 (link view) and T1673 (LinkedSection, LinkPicker).

## MVP

Phases 1–6 (Fondations + quick-add + calm lists) = « je trouve tout et je note en deux gestes ». Ship, then covers and detail (Noter), then Aujourd'hui and celebrations (Accompagner).

## Counts

96 tasks: Setup 3 · Foundational 12 · US2 12 · US1 11 (+ 6 in the 2026-12-10 amendment) · US3 8 · US4 8 · US5 13 · US6 7 · US7 6 · US8 6 · Polish 4.
