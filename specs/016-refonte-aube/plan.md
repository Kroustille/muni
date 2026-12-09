# Implementation Plan: Refonte « Aube »

**Branch**: `016-refonte-aube` | **Date**: 2026-12-09 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/016-refonte-aube/spec.md` and the approved redesign proposal (Valentin, 2026-12-09).

**Depends on**: 001 (shell, quick-add, i18n, theme preference); 002–004 catalog server routes; 011 récap contributors; 014 daily suggestions; 015 souvenir/goal/achievement use cases (screens hosted here). **Followed by**: 017 Personnes & Lieux.

**Task band**: **T1601–T1699** (see [tasks.md](tasks.md)).

## Summary

Replace the ink + teal skin with the **Aube** identity and rebuild the UI around the app's three goals, in three phases that match the approved roadmap:

1. **Fondations** — tokens (light + dark), fonts (Gabarito, Figtree, Newsreader italic), Lucide icon rules, a hand-built component set (Button, IconButton, Chip, Card, Sheet with focus trap, ListRow, Cover, Stars, SegmentedTabs), the five-slot navigation shell with **Bibliothèque** and **Plus** hubs, French date/plural helpers and tutoiement everywhere.
2. **Noter** — unified quick-add « Qu'est-ce que tu veux retenir ? » with inline catalog results and a Souvenir option; calm lists with status tabs, one Filtres sheet and swipe actions; server-proxied covers; a read-first detail page with cover, synopsis, quotes and **Liés**.
3. **Accompagner** — **Aujourd'hui** home (greeting, Ce jour-là, En cours, Ta semaine sentence, one gentle idea) and discreet celebrations.

The "Réparer" step of the roadmap (catalog search fixes, fitness push, récap bugs) is outside this spec.

## Technical Context

**Language/Version**: TypeScript 5.9, Node ≥ 22, Next.js 16 (App Router), React 19, Tailwind CSS v4.

**Primary Dependencies**: existing stack (`lucide-react`, `idb`, `zod`, Kysely, Serwist). Fonts via `next/font/google` (build-time download, served from the app origin). **No new runtime dependency.** Dev-only: `@axe-core/playwright` (research R16).

**Storage**:
- Postgres migration **`0022_cover_cache.ts`** — `cover_cache` (server-side, not per user; [covers-api.md](contracts/covers-api.md)). Regenerate `src/adapters/postgres/db-types.ts` (`yarn db:codegen`).
- No IndexedDB schema change. Device-local preferences (last list tab) in `localStorage` under `muni-list-tab:{type}`.
- Service worker runtime cache `muni-covers`.

**Testing**: Vitest unit (token contrast, nav route map, date/plural formatters, i18n audits (tutoiement, `(s)`, plural pairs), quick-add orchestration, row indicator choice, swipe thresholds, week sentence, celebration queue, cover path, cover key validation and resolution, cover cache policy); Vitest integration (cover routes with fake upstream); Playwright e2e per user story with the helpers rewritten first (research R17), `@axe-core/playwright` on the 8 key screens in light and dark, tap counting (SC-001/SC-002), viewport row count (SC-003), third-party request guard (SC-007). E2E rules from 015 stay: wait for the write signal (now `data-state="added"` or « Modifications enregistrées ») before navigating; no route change while offline; block the service worker only in specs that mock `/api`.

**Target Platform**: mobile-first PWA (390×844 reference, 320 px minimum), desktop sidebar ≥ 768 px.

**Performance Goals**: SC-009 covers (< 300 ms cached offline, < 2 s first fetch), SC-010 Aujourd'hui < 1 s offline with 1 000 items + 200 souvenirs.

**Constraints**: offline-first; X2 (no client call to third parties, fonts included); one aube-filled control per screen; WCAG AA in both themes; 44 px targets; reduced motion; French only with tutoiement.

**Scale/Scope**: ~45 screens restyled; 8 user stories (P1: US1–US4; P2: US5–US7; P3: US8).

## Constitution Check

*GATE: Pass before Phase 0. Re-checked after design — still passing. Detail: [research.md R18](research.md#r18--constitution-check-no-amendment-needed). No amendment needed.*

| Principle | Status | Notes |
|---|---|---|
| I. Offline-first, always instant | Pass | All screens read IndexedDB; catalog and uncached covers are the only network-bound parts and degrade to title-only adds and placeholders |
| II. Capture speed over completeness | Pass | Type + title remain sufficient; book ≤ 3 taps, souvenir/course ≤ 2 taps; + stays in the bottom bar |
| III. Typed lists, not generic notes | Pass | Per-type tabs, rows, detail sections; links are typed references; no `[[ ]]` |
| IV. Simplicity (YAGNI) | Pass | No new runtime dependency, no AI, no image processing; hubs are plain pages |
| V. Privacy by default | Pass | Covers through an authenticated proxy; shared cover cache holds public images only; fonts self-hosted |
| VI. Portable backend | Pass | `cover_cache` in a versioned migration, `CoverStore` port + Postgres adapter |
| VII. Domain-driven, hexagonal | Pass | Quick-add orchestration, week sentence, celebrations, cover path/resolution in application with ports; components render only |

## Project Structure

### Documentation (this feature)

```text
specs/016-refonte-aube/
├── spec.md
├── plan.md            # this file
├── research.md        # R1–R19
├── contracts/
│   ├── ui-routes.md   # navigation map, screens, testids, 015 deltas
│   └── covers-api.md  # server cover proxy
└── tasks.md
```

The identity itself (tokens, type scale, motifs, component rules, tone) lives in [`docs/design-specification.md`](../../docs/design-specification.md).

### Source code (touch map)

```text
src/app/globals.css                       # Aube tokens light/dark, @theme inline, motion, legacy aliases (removed in US2)
src/app/layout.tsx                        # Gabarito, Figtree, Newsreader via next/font
src/app/sw.ts                             # muni-covers runtime cache before defaultCache
src/i18n/fr.json                          # tutoiement rewrite, plural pairs, nav/hub/quick-add/today/celebration keys
src/i18n/index.ts                         # t(key, vars), plural(key, count)
src/i18n/format.ts                        # formatDayShort/Long, formatMonth, relative helpers
src/components/ui/                        # Button, IconButton, Chip, Card, Sheet, ListRow, Cover, Stars, SegmentedTabs, Toast
src/components/nav-config.ts              # NAV_SLOTS, LIBRARY_ENTRIES, MORE_ENTRIES, SOUVENIRS_TABS, ROUTE_ENTRY_POINTS
src/components/BottomNav.tsx  SidebarNav.tsx  AppShell.tsx
src/app/(app)/library/page.tsx            # Bibliothèque hub
src/app/(app)/more/page.tsx               # Plus hub
src/components/memories/hub-tabs.tsx      # four tabs across /souvenirs and /progression
src/application/quick-add/                # query → grouped results (local, catalogs, autre), add actions
src/components/quick-add/                 # QuickAddSheet, result rows, status choice (replaces type picker in quick-add-context.tsx)
src/components/lists/                     # list header, tabs, Filtres sheet, swipe rows (list-page-content.tsx split)
src/components/rows/                      # BookMovieRow, ShoppingRow, MusicArtistRow on ListRow
src/application/lists/row-indicator.ts    # trailing indicator choice
src/components/items/                     # ItemReadView, edit mode wrapper, LinkedSection, LinkPicker
src/application/links/link-view.ts        # Liés projection over 015 links (extended by 017)
src/domain/cover-key.ts                   # key validation + canonical cache key
src/application/covers/                   # cover-path.ts (client), resolve-cover.ts (server)
src/application/ports/cover-store.ts  cover-fetchers.ts
src/adapters/postgres/cover-store.ts
src/adapters/open-library/cover-fetcher.ts  src/adapters/wikidata/poster-fetcher.ts
src/app/api/covers/{book,movie}/route.ts
src/adapters/open-library/open-library-search-mapper.ts   # cover_i → coverKey
src/adapters/wikidata/wikidata-movie-mapper.ts            # wikidataId → coverKey
src/application/today/                    # in-progress.ts, week-sentence.ts, daily-quote.ts
src/app/(app)/page.tsx  src/components/today/
src/application/celebrations/             # session queue + triggers
src/components/celebration/celebration-toast.tsx
src/components/rating-colors.ts           # removed
db/migrations/0022_cover_cache.ts (+ index.ts)
tests/unit/design/  navigation/  i18n/  quick-add/  lists/  covers/  today/  celebrations/
tests/integration/covers-api.test.ts
tests/e2e/helpers (list-helpers.ts, nav-helpers.ts, a11y-helpers.ts) + per-story specs
```

**Structure Decision**: The component set lives in `src/components/ui/` (existing folder); every screen-specific component composes it. Behaviour that is not pure rendering (quick-add grouping, indicators, week sentence, celebrations, cover keys and resolution, link view) lives in `src/domain` or `src/application` so it is unit-tested and respects the dependency rule.

## Phased implementation (ship order)

| Phase (roadmap) | Batch | Stories | Outcome |
|---|---|---|---|
| **Fondations** | 1 — Foundation | — | Tokens + aliases, fonts, i18n `t(vars)`/plural/format, components with unit/a11y tests, e2e helpers rewritten |
| | 2 — Identity | US2 | Every screen on tokens and components, tutoiement, plurals, French dates, stars, no red, legacy names removed |
| | 3 — Navigation | US1 | Five-slot bar, Bibliothèque, Plus, Souvenirs tabs, sidebar, back controls, route-map test |
| **— Fondations checkpoint —** | | | All screens Aube; every route reachable; full CI green. **015 US1 can start on the new components.** |
| **Noter** | 4 — Quick-add | US3 | Unified sheet, inline catalogs, Souvenir row (after 015 T1521), offline manual adds |
| | 5 — Lists | US4 | Tabs, Filtres sheet, compact rows, swipe + accessible alternatives |
| | 6 — Covers | US5 | `cover_cache` migration, proxy routes, SW cache, Cover everywhere |
| | 7 — Detail | US6 | Read view, edit mode, Liés + LinkPicker (serves 015 T1525/T1526) |
| **— P1/Noter checkpoint —** | | | SC-001–SC-004, SC-009, SC-012 green. **017 can start** (after 015 US1). |
| **Accompagner** | 8 — Aujourd'hui | US7 | Home blocks; Ce jour-là slot ready for 015 US4 |
| | 9 — Celebrations | US8 | Shared toast + triggers; ready for 015 US5; daily quote |
| | 10 — Polish | — | axe pass both themes, 320 px pass, performance (SC-010), docs |

### Interleave with 015 and 017

See [spec.md § How 016 and 015 interleave](spec.md#how-016-and-015-interleave). In short: 016 Fondations → 015 US1 → 016 Noter → 015 US2–US3 → 017 → 015 US4 + 016 US7 → 015 US5 + 016 US8 → 015 US6. 015 tasks T1522, T1525, T1526, T1564 and T1580 are fulfilled or superseded by 016 tasks (mapping in [tasks.md](tasks.md#cross-spec-mapping)).

## Decisions

### Locked (Valentin, 2026-12-09)

| ID | Topic | Decision |
|---|---|---|
| OD-016-1 | Identity | Direction A « Aube »; B rejected |
| OD-016-2 | Fonts | Gabarito · Figtree · Newsreader italic for the user's words |
| OD-016-3 | Rules | One action colour per screen; no red except errors; covers where available; French dates; tu; plurals |
| OD-016-4 | Mobile nav | Aujourd'hui · Bibliothèque · + · Souvenirs · Plus; no orphan page |
| OD-016-5 | Covers | Open Library + Wikidata/Commons via own server, cached, own origin |
| OD-016-6 | Links | Typed, backlinks, « Relier à… »; no graph, no `[[ ]]`; people/places → 017 |
| OD-016-7 | E2E | Label-dependent tests may be rewritten |

### Implementation defaults (from [research.md](research.md); change here before Batch 1)

| ID | Topic | Default |
|---|---|---|
| OD-016-8 | Token naming | French identity names + five contrast tokens (`aube-vif`, `aube-texte`, `controle`, `erreur`, `erreur-pale`) (R2) |
| OD-016-9 | Hub routes | `/library`, `/more` pages (R6) |
| OD-016-10 | Récap / Recherche | Récap → Plus; Recherche → Bibliothèque entry + Plus (R6) |
| OD-016-11 | Sheet | Native `<dialog>` + `showModal()` (R5) |
| OD-016-12 | Edit mode | Same route, `?edit=1` (R9) |
| OD-016-13 | Cover storage | Postgres `cover_cache`, shared, 512 MB cap, 90-day refresh (R10) |
| OD-016-14 | Une idée | 014 pair shown one at a time (R13) |
| OD-016-15 | Stars colour | `aube-vif` #E25A24 in light (proposal used #FF7A45, below 3:1) (R2, R15) |

### Open questions (not blocking Batch 1)

| ID | Question | Default until answered |
|---|---|---|
| OQ-016-1 | Film posters: Commons coverage is low for recent films. Accept placeholders, or add a keyed provider (e.g. TMDB) later? | Accept placeholders; revisit after measuring the hit rate on real data |
| OQ-016-2 | Sport and Pratique musicale keep their own creation flows (session builder, compositions). Should quick-add get « Séance » / « Plante » rows later? | No; reachable in 2 taps via Plus |
| OQ-016-3 | Should Aujourd'hui keep a compact entry to Récap besides Ta semaine? | No; Ta semaine links to `/recap` |

## Complexity Tracking

| Addition | Why needed | Simpler alternative rejected because |
|---|---|---|
| Server cover proxy + `cover_cache` table | X2 forbids client calls to Open Library/Wikimedia; covers are an approved requirement | Client `<img>` to providers leaks IP and library; no cache means re-fetching on every device and hitting provider limits |
| Swipe gesture code on `ListRow` | Approved calm-list design removes per-row buttons | A swipe library adds a dependency and weak accessibility; buttons on every row are the problem being fixed |
| Legacy token aliases during migration | Keep CI green while ~45 screens move over | A big-bang restyle PR is unreviewable and blocks 015 work |
