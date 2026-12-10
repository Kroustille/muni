# Tasks: Livres — envies et lien de partage (018)

**Input**: `/specs/018-livres-envies/`

**Prerequisites**: 016 on `main` (quick add, read and edit views, list tabs, cover resolver, security headers, service worker rules). 017 is **not** required ([research R4](research.md#r4--coexistence-with-017-personnes--lieux)). Design docs: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/).

**Task IDs**: **T1801–T1899** (feature 018 band). `[P]` = parallelizable (different files, no dependency). `[USn]` = user story. Tests come first and must fail before the task they cover.

**E2E rules**: as 015/016/017 — run through `scripts/dev/e2e.sh <port> <spec…>` (production build, own database, fixture covers with `COVER_FETCHER=fixture`); wait for the write or push signal before navigating; no route change while offline; block the service worker only in specs that mock `/api`. Public-page checks use a **fresh browser context without a session**. Edits to the shared `tests/e2e/list-helpers.ts` are small and additive.

---

## Phase 1: Setup

- [ ] T1801 [P] Add i18n keys in `src/i18n/fr.json` per [contracts/ui-routes.md](contracts/ui-routes.md#copy-tutoiement-calm): `books.recommendedBy` (« Conseillé par »), `books.recommendedByLine`, `books.wishlist.*` (mention, « Je l'ai », toast, empty state, edit hint), `list.tab.not_owned`, `wishlist.share.*` (sheet states, confirmations, offline and error lines, « Lien copié. »), `wishlist.preview.*`, `wishlist.public.*` (title count plural pair, intro, footer, empty, 404, 429, « et {n} autres livres » plural pair), `settings.wishlist.*`; tutoiement, real plurals
- [ ] T1802 [P] Fixture builders `tests/unit/wishlist/fixtures.ts`: books with and without the mention in every status, a wishlisted book whose private fields (recommender, notes, rating, tags, loan, series, mood, pace) hold distinctive markers, movies and shopping items, share rows (active, expired), a fake clock and a fake token generator

---

## Phase 2: Foundational (blocks all stories)

- [ ] T1803 [P] Unit tests `tests/unit/wishlist/item-not-owned.test.ts` per [contracts/wishlist-sync-api.md](contracts/wishlist-sync-api.md#tests): default false (new item, stored item without the key, wire row without the key); `true` accepted on books in every status; rejected on movie, recipe, shopping, music types; wire round trip; merge takes the later stamp; a stamped `true` survives a remote row without the key; `true` with `loanedTo` set is valid (no cross-field rule)
- [ ] T1804 [P] Unit tests `tests/unit/wishlist/share-domain.test.ts` per [contracts/wishlist-share-api.md](contracts/wishlist-share-api.md#tests): `isShareTokenFormat`; `addCalendarMonthsUtc` (30 Nov → 28 Feb, 30 Nov 2027 → 29 Feb 2028, 31 Aug → 30 Nov, 15 Oct 23:30Z → 15 Jan 23:30Z, year rollover); `isShareActive` at `expiresAt − 1 ms` / `expiresAt` (SC-006); `normalizeDisplayName` bounds; `isOnWishlist`; `toWishlistEntry` output keys pinned to the allow-list (SC-003); `sortWishlistEntries` French collation (« Éloge » before « Fable »), then author
- [ ] T1805 Implement the item field in `src/domain/item.ts` and `src/domain/item-book.ts` (`notOwned`, `SNAKE`, wire key, coalesce, `BOOK_ITEM_FIELD_KEYS`, type rule against `WISHLIST_ITEM_TYPES`) per [data-model.md](data-model.md#item-ownership-mention-synced); `src/domain/merge.ts` untouched (depends on T1803, T1806 for the constant)
- [ ] T1806 Implement `src/domain/wishlist.ts` (constants, token format, expiry, display name, `WishlistSource`, `WishlistEntry`, projection, sort) (depends on T1804)
- [ ] T1807 Integration tests `tests/integration/item-wishlist-sync.test.ts` per [contracts/wishlist-sync-api.md](contracts/wishlist-sync-api.md#tests): two-device round trip, « Je l'ai » wins over an older stamp, older-client push keeps `true`, movie with `not_owned: true` → 422, database check rejects a direct non-book insert, migration up/down round trip under the schema lock
- [ ] T1808 Migration `db/migrations/0025_item_wishlist.ts` (+ `db/migrations/index.ts`): `items.not_owned` with constant default, check `items_wishlist_types`, table `wishlist_shares` with its constraints; regenerate `src/adapters/postgres/db-types.ts`; map `not_owned` in `src/adapters/postgres/item-repository.ts` (`toWire`, `toRow`, `doUpdateSet`) (depends on T1805, T1807)
- [ ] T1809 [P] Unit tests `tests/unit/lists/list-view-wishlist.test.ts`: `listTabsFor("book")` order « reading, to_read, read, not_owned, all »; `itemsInTab` for `not_owned` (any status, mention only); `defaultListTab` unchanged for remembered tabs; `rowMetaParts` in the `not_owned` tab adds « Conseillé par » after the author; `advanceAction(item, "not_owned")` = « Je l'ai » (`{ kind: "notOwned", value: false }`); other tabs unchanged; `gotItPatch` / undo pair
- [ ] T1810 Implement in `src/application/lists/list-view.ts`: `ListTab.filter` predicate, the `not_owned` tab, row meta, tab-aware `advanceAction`, `gotItPatch`; `LIST_TAB_KEY` in `src/components/lists/list-config.ts` (depends on T1805, T1809)
- [ ] T1811 [P] `src/components/fields/recommender-field.tsx` (wraps `RecommendedByInput`, label from props: « Conseillé par » on books) and `recommenderLabel(item)` in `src/components/items/item-read-model.ts`: the only two places 017 swaps (FR-010)

**Checkpoint**: migration applies, items sync carries `not_owned`, domain and list-view tests green.

---

## Phase 3: User Story 1 — Note a book someone recommended that I don't have yet (P1) 🎯 MVP

**Goal**: FR-001, FR-002, FR-004, FR-005 (hero, edit), FR-008, FR-010. **Independent test**: spec US1.

- [ ] T1812 [P] [US1] Unit tests `tests/unit/quick-add/quick-add-wishlist.test.ts`: `setNotOwned(entry, true|false)` writes only `notOwned` (status unchanged); `setRecommendedBy(entry, "Camille")` trims and writes only `recommendedBy`; both refuse non-book entries; `AddedItem` carries `notOwned` and `recommendedBy`; works with the repository offline (no network port touched)
- [ ] T1813 [P] [US1] Unit tests `tests/unit/items/item-read-model-wishlist.test.ts`: `recommenderLabel` (« Conseillé par Camille » for books, null when empty); `informationRows` no longer lists « Conseillé par » for books, still lists « Recommandé par » for films; mention chip visibility helper
- [ ] T1814 [P] [US1] E2E `tests/e2e/books-wishlist.spec.ts` (capture part): quick add catalog hit (fixture) → « Pas encore chez moi » in 1 tap (SC-001) → « Conseillé par… » « cam » → « Camille » suggestion; title-only book marked offline; reload: both kept, status « À lire » unchanged; detail hero shows the chip and « Conseillé par Camille »; edit form: « Conseillé par » in « L'essentiel », switch on a « Lu » book keeps « Lu »; a second context signed in as the same account sees the mention after sync
- [ ] T1815 [US1] Implement `setNotOwned` and `setRecommendedBy` in `src/application/quick-add/quick-add-actions.ts`; extend `AddedItem` (depends on T1805, T1812)
- [ ] T1816 [US1] `src/components/quick-add/book-added-extras.tsx` (toggle chip, « Conseillé par… » with `RecommenderField`) rendered from `rowExtras` in `src/components/quick-add/quick-add-sheet.tsx` for book entries (depends on T1811, T1815)
- [ ] T1817 [US1] Edit form: `RecommenderField` and the `role="switch"` « Pas encore chez moi » in « L'essentiel » of `src/components/items/BookDetailSections.tsx` (removed from « Rangement »), `notOwned` in `BookFieldValues` (`src/components/fields/book-fields.tsx`) and in the values ↔ patch mapping (`src/components/items/item-detail-shared.ts`) (depends on T1811)
- [ ] T1818 [US1] Read view: « Conseillé par {nom} » line and « Pas encore chez moi » chip in the hero of `src/components/items/item-read-view.tsx`; `informationRows` change in `item-read-model.ts` (depends on T1813)

---

## Phase 4: User Story 2 — My « Pas chez moi » books, and « Je l'ai » in one gesture (P1)

**Goal**: FR-003, FR-005 (rows, quick add), FR-006, FR-009. **Independent test**: spec US2.

- [ ] T1819 [P] [US2] Unit tests `tests/unit/quick-add/quick-add-existing-wishlist.test.ts`: the local index returns the existing item (not only its id) for a catalog hit deduped by ISBN; `gotIt(itemId)` clears only the mention; existing-row meta key « Pas encore chez moi » vs « Déjà dans ta bibliothèque »
- [ ] T1820 [P] [US2] E2E `tests/e2e/books-wishlist.spec.ts` (wishlist part): three wishlisted books (« À lire », « Lu », « En cours ») and two others → the tab lists exactly three with « Conseillé par » meta; swipe right « Je l'ai » → row leaves, toast « Annuler » brings it back, status unchanged; detail « Je l'ai »; quick add search of a wishlisted book's ISBN → row « Pas encore chez moi » + « Je l'ai » in 1 tap; empty state; row action sheet « Pas encore chez moi » on another book; all of it offline then synced (SC-012)
- [ ] T1821 [US2] Livres tab and gesture in `src/components/lists/list-screen.tsx` (tab-aware swipe label « Je l'ai » and `PackageCheck` icon) and `src/components/lists/use-list-row-actions.ts` (`setNotOwned` with the undo toast « « {titre} » est chez toi. »); tab empty state in `ListEmptyState` (depends on T1810)
- [ ] T1822 [US2] Row action sheet entries « Pas encore chez moi » / « Je l'ai » for books in `src/components/lists/row-actions-sheet.tsx` (depends on T1821)
- [ ] T1823 [US2] Read view quick action « Je l'ai » in `src/components/items/item-read-view.tsx`, with the undo toast (depends on T1818)
- [ ] T1824 [US2] Quick add existing rows: meta « Pas encore chez moi » and the « Je l'ai » button in `quick-add-sheet.tsx` / `result-row.tsx`; `gotIt` in `quick-add-actions.ts` (depends on T1819)

**P1 checkpoint**: wishlist usable offline end to end; `scripts/integrate-branch.sh --checks-only` green.

---

## Phase 5: User Story 3 — Share link, server side (P2)

**Goal**: FR-015 (server), FR-018–FR-033. **Independent test**: spec US3 (server half).

- [ ] T1825 [P] [US3] Unit tests `tests/unit/wishlist/wishlist-share-service.test.ts` per [contracts/wishlist-share-api.md](contracts/wishlist-share-api.md#tests) (in-memory repository and reader, fake clock and token generator): create stores only the hash and returns the URL once; regenerate replaces id, hash, created and expiry; rename keeps expiry; revoke idempotent; status never exposes hash or token; `resolvePublic` → null for malformed (zero repository calls), unknown, expired, and entries for active; cover key not on the list → null; budget key `share:{id}`
- [ ] T1826 [P] [US3] Unit tests `tests/unit/wishlist/render-wishlist-page.test.ts`: escaping of `<`, `>`, `&`, `"`, `'` in title, author and display name; output has no `<script`, `<form`, `<a `, `<link`, `style=`, `og:`; plurals « 0 livre », « 1 livre », « 2 livres »; « et 3 autres livres »; placeholder without cover key; empty list copy; 404 and 429 documents constant; CSP style hash constant equals SHA-256 of the stylesheet
- [ ] T1827 [P] [US3] Unit tests: `shareSecurityHeaders("page" | "image")` exact values (extend `tests/unit/security-headers.test.ts`); `isPrivateApiRequest` true for `/envies/…` and `/api/wishlist-share` (extend `tests/unit/sw-runtime-caching.test.ts`)
- [ ] T1828 [US3] Ports `src/application/ports/wishlist-share-repository.ts`, `wishlist-reader.ts`; service `src/application/server/wishlist-share-service.ts` (depends on T1806, T1825)
- [ ] T1829 [US3] Postgres adapters `src/adapters/postgres/wishlist-share-repository.ts` (transactional `replaceForUser`) and `src/adapters/postgres/wishlist-reader.ts` (explicit column list, never `selectAll`; filters `user_id`, `not_owned`, `deleted_at IS NULL`, wishlist types; newest 500 + total); wiring in `src/composition/server.ts` (token generator, id generator, page/cover/POST rate limiters, resolver with the share budget key) (depends on T1808, T1828)
- [ ] T1830 [US3] Integration tests `tests/integration/wishlist-share-routes.test.ts` per [contracts/wishlist-share-api.md](contracts/wishlist-share-api.md#tests): owner endpoints, isolation (SC-011), allow-listed content with markers (SC-003), « Je l'ai » via `/api/sync/push` then GET (FR-031), exact headers (SC-002), byte-identical 404s (SC-005), expiry boundary (SC-006), cover membership, rate limits before lookup (SC-010), raw token absent from the database and captured logs (SC-009), benchmark (SC-013)
- [ ] T1831 [US3] Owner API `src/app/api/wishlist-share/route.ts` (GET session only; POST/PATCH/DELETE session + `isSameOriginRequest`; `no-store`; POST limit) (depends on T1829, T1830)
- [ ] T1832 [US3] Public routes `src/app/envies/[token]/route.ts` and `src/app/envies/[token]/cover/route.ts` (`RouteContext`, check order of the contract, never read cookies, try/catch logging `share route error` with a redacted path) and renderer `src/app/envies/_lib/render-wishlist-page.ts`, `escape-html.ts`, `public-style.ts` (depends on T1826, T1829, T1830)
- [ ] T1833 [US3] `shareSecurityHeaders` in `src/composition/security-headers.ts`, the `/envies/:path*` entry after `/:path*` in `next.config.ts`, and `/envies/`, `/api/wishlist-share` in `PRIVATE_API_PREFIXES` (`src/app/sw-runtime-caching.ts`) (depends on T1827)

---

## Phase 6: User Story 3 — Share link, in the app (P2)

**Goal**: FR-011–FR-017, FR-037. **Independent test**: spec US3 (owner half).

- [ ] T1834 [P] [US3] Unit tests `tests/unit/wishlist/wishlist-share-client.test.ts` (fake gateway, fake `LinkSharer`, fake meta store, fake connectivity): status states (none, active here, active elsewhere, expired); held URL kept only when its `shareCreatedAt` matches the status, dropped otherwise; create/regenerate store the URL; revoke clears it; offline → actions refused without a gateway call; share falls back to copy when `canShare()` is false; dismissed share is not an error; preview = projection of local items + pending flag from the outbox
- [ ] T1835 [US3] Ports `src/application/ports/wishlist-share-gateway.ts` and `link-sharer.ts`; use cases `src/application/wishlist/wishlist-share-client.ts`; adapters `src/adapters/http/wishlist-share-gateway.ts` and `src/adapters/browser/link-sharer.ts`; wiring in `src/composition/client.ts` (small additive edit) (depends on T1831, T1834)
- [ ] T1836 [US3] Share card on the « Pas chez moi » tab and `src/components/wishlist/share-sheet.tsx` with every state and confirmation of [ui-routes § Share sheet](contracts/ui-routes.md#share-sheet-wishlist-share-sheet); dates with `formatTimestampDateFr` (depends on T1835)
- [ ] T1837 [US3] `src/components/wishlist/preview-sheet.tsx` (same projection and order as the page; app covers; pending note) (depends on T1835)
- [ ] T1838 [US3] Réglages section `src/components/wishlist/wishlist-settings.tsx` in `src/app/(app)/settings/page.tsx` (depends on T1836)
- [ ] T1839 [P] [US3] E2E `tests/e2e/books-wishlist-share.spec.ts`: create a link from the tab (display name), copy it (clipboard permission); open it in a fresh context without session → display name, count, only title/author/edition/ISBN, none of the private markers; « Je l'ai » on the owner device, wait for the push, reload → gone (SC-008); preview equals the page entries; regenerate → old URL uniform 404, new URL 200; stop → 404 and « Créer le lien » again; second owner context → « créé sur un autre appareil » state; offline → management disabled, copy and preview work; expired state rendered from a mocked `/api/wishlist-share` status (service worker blocked in that test only)
- [ ] T1840 [P] [US3] E2E `tests/e2e/wishlist-share-leak.spec.ts` (token-leak and caching): headers of the 200, 404 and image answers on the production build (SC-002); request log of the public page: every request same-origin, no `Referer` header on any subrequest, the token in no URL other than the page and its covers (SC-004); DOM: zero `script`, `form`, `a[href]`, `link`; in a context where the owner's app service worker is installed, visit the link, then `caches.keys()` / `cache.keys()` hold no URL containing `/envies/` (SC-007); in a fresh context, `navigator.serviceWorker.getRegistrations()` is empty after the visit; unknown and malformed tokens return byte-identical bodies

---

## Phase 7: Polish & cross-cutting

- [ ] T1841 [P] Accessibility: axe on the « Pas chez moi » tab, the share sheet and the public page in both themes; switch and toggle-chip semantics; focus order in the share sheet and its confirmations; public page at 320px and 200 % text
- [ ] T1842 [P] Tone: extend the copy-tone unit test (or add `tests/unit/wishlist/tone.test.ts`) to the `books.wishlist.`, `wishlist.` and `settings.wishlist.` keys (no « retard », « échec », « raté », « perdu »; no « vous »)
- [ ] T1843 [P] Docs: one generic line in `deploy/README.md` advising to keep `/envies/*` paths out of reverse-proxy access logs (no deployment specifics); « Amended by 018 » lines in 002 (book fields) and 016 (Livres tabs, quick add, security headers); a note in 017 `tasks.md` T1728 that `RecommenderField` and `recommenderLabel` are the 018 places to swap; set this spec's Status to « Implemented »; tick tasks
- [ ] T1844 Run `scripts/integrate-branch.sh --checks-only --base main` and the three e2e specs through `scripts/dev/e2e.sh`; confirm full CI (including e2e) green on `main`

---

## Dependencies & order

- Phase 2 blocks every story. T1805 needs the constant from T1806 (write T1806 first or together).
- US1 → US2 is soft (US2 needs the field and the list-view tab, not US1's screens; T1823 builds on T1818).
- US3 needs Phase 2 only for its server half (T1825–T1833); its app half (T1834–T1840) needs T1810 (tab) for the share card. Phases 5 and 6 ship together: no link without revoke, regenerate and expiry.
- Parallel: all `[P]` tests; T1811 alongside T1803–T1806; T1825–T1827 together; T1839 and T1840 together once T1838 lands.

## MVP

Phases 1–4: books marked « Pas encore chez moi » with « Conseillé par », the « Pas chez moi » tab and « Je l'ai », offline — the owner's first request.

## Counts

44 tasks: Setup 2 · Foundational 9 · US1 7 · US2 6 · US3 server 9 · US3 app 7 · Polish 4.
