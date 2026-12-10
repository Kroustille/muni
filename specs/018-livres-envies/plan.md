# Implementation Plan: Livres — envies et lien de partage

**Branch**: `018-livres-envies` | **Date**: 2026-12-10 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/018-livres-envies/spec.md`

**Depends on**: 001 (sync, LWW, undo); 002 (book catalog, ISBN scan, dedupe); **016** (quick add, read and edit views, list tabs, cover resolver and `cover_cache`, `security-headers.ts`, `sw-runtime-caching.ts`) — all on `main`. **Coexists with 017** (either order, [research R4](research.md#r4--coexistence-with-017-personnes--lieux)).

**Task band**: **T1801–T1899** (see [tasks.md](tasks.md)).

## Summary

Add one synced boolean on items, **`notOwned`** (« Pas encore chez moi »), allowed for books, independent of the status and merged per field like every item field. Surface the existing **`recommendedBy`** on books as « Conseillé par » (quick add, edit form, read-view hero, wishlist rows) through one component and one helper that 017 can swap. Livres gains a **« Pas chez moi »** tab where a swipe right means **« Je l'ai »**; quick add offers « Je l'ai » when a scanned book is on the wishlist. Sharing adds a server-only **`wishlist_shares`** row per account (SHA-256 token hash, display name, 3-month expiry) managed online through **`/api/wishlist-share`**, and a public, **script-free Route Handler `/envies/{token}`** that renders an allow-listed projection of the owner's synced wishlist from PostgreSQL, with covers through a token-scoped cover route, strict headers, per-IP rate limits and a uniform 404.

## Technical Context

**Language/Version**: TypeScript 5.9, Node ≥ 22, Next.js 16 (App Router, Route Handlers with `RouteContext`), React 19.

**Primary Dependencies**: existing stack only — zod, Kysely, `idb`, the HLC merge (`src/domain/merge.ts`), `TokenGenerator` (`src/adapters/node/token-generator.ts`), `createRateLimiter` / `ipRateLimitKey` / `clientIpFromForwardedFor` (`src/application/auth/`), the cover resolver (`src/application/covers/resolve-cover.ts`). **No new dependency.**

**Storage**:
- Postgres migration **`0025_item_wishlist.ts`**: `items.not_owned` + check; table `wishlist_shares` ([data-model.md](data-model.md)). Regenerate `src/adapters/postgres/db-types.ts`.
- IndexedDB: **no version change** (the field rides item objects; the held URL is a `meta` key).

**Testing**: Vitest unit (item field rules and merge, list tab predicate and row meta, quick-add extras logic, share domain: token format, calendar-month expiry, boundary, display name, projection allow-list and sort; server share service with fakes; HTML renderer escaping and structure; client share use cases with a fake gateway and fake `LinkSharer`); Vitest integration (items sync with the new key, migration round trip, owner endpoints, isolation, public page content and headers, uniform 404 bytes, expiry boundary with an injected clock, rate limits, token absent from the database and logs, benchmark); Playwright e2e per story through `scripts/dev/e2e.sh` (capture and offline, tab and « Je l'ai », share flow, token-leak and caching checks).

**Target Platform**: mobile-first PWA (iPhone primary: Web Share API) and desktop; the public page targets any modern browser without JavaScript.

**Performance Goals**: SC-013 (page < 300 ms server time for 300 books, < 60 KB HTML for 100 books).

**Constraints**: offline-first for every owner action except link management ([research R19](research.md#r19--online-only-link-management-offline-preview)); X2 (the visitor's browser never calls a third party); one aube-filled control per screen; French with tutoiement; repo is public (no deployment specifics in docs).

**Scale/Scope**: one link per account; a few hundred wishlisted books at most; 3 user stories (P1: US1, US2; P2: US3).

## Constitution Check

*GATE: Pass before Phase 0. Re-checked after design — still passing. Detail: [research.md R24](research.md#r24--constitution-check-no-amendment-needed). No amendment needed.*

| Principle | Status | Notes |
|---|---|---|
| I. Offline-first | Pass, with a scoped exception | Mention, « Conseillé par », tab, « Je l'ai », preview: local. Creating, regenerating, renaming and stopping the link need the network by nature (like sign-in and catalog search); justified in Complexity Tracking |
| II. Capture speed | Pass | Quick add unchanged on the first tap; the mention and recommender are optional second taps |
| III. Typed lists | Pass | A book mention with its own view and gesture; no generic tags |
| IV. Simplicity | Pass | One boolean, one table, one no-JS route; reuses token generator, rate limiter, resolver, merge |
| V. Privacy | Pass | Allow-listed projection, hash-only tokens, expiry, revocation, no tracking, isolation tests; sharing is explicit |
| VI. Portable backend | Pass | Versioned migration, ports and adapters |
| VII. Hexagonal | Pass | Domain `wishlist.ts`; use cases with ports; Postgres, HTTP and browser adapters; the renderer only formats a view model |

## Project Structure

### Documentation (this feature)

```text
specs/018-livres-envies/
├── spec.md
├── plan.md            # this file
├── research.md        # R1–R25
├── data-model.md
├── contracts/
│   ├── wishlist-sync-api.md
│   ├── wishlist-share-api.md
│   └── ui-routes.md
└── tasks.md
```

### Source code (touch map)

```text
src/domain/wishlist.ts                                    # WISHLIST_ITEM_TYPES, token format, expiry, display name, projection
src/domain/item.ts  item-book.ts                          # notOwned field, wire key, type rule (merge.ts unchanged)
src/application/lists/list-view.ts                        # tab not_owned (predicate), row meta with recommender, « Je l'ai » swipe
src/application/quick-add/quick-add-actions.ts            # setNotOwned, setRecommendedBy, existing-book « Je l'ai »
src/application/wishlist/wishlist-share-client.ts         # client use cases: status, create, rename, regenerate, revoke, held URL, preview
src/application/ports/wishlist-share-gateway.ts  link-sharer.ts
src/application/ports/wishlist-share-repository.ts  wishlist-reader.ts
src/application/server/wishlist-share-service.ts          # server: status, create/regenerate, rename, revoke, resolvePublic, resolvePublicCover
src/adapters/postgres/wishlist-share-repository.ts  wishlist-reader.ts  item-repository.ts  db-types.ts
src/adapters/http/wishlist-share-gateway.ts
src/adapters/browser/link-sharer.ts
src/composition/server.ts  client.ts  security-headers.ts  # wiring; shareSecurityHeaders()
next.config.ts                                            # headers() entry for /envies/:path*
src/app/sw-runtime-caching.ts                             # /envies/ and /api/wishlist-share network-only
src/app/api/wishlist-share/route.ts                       # GET / POST / PATCH / DELETE
src/app/envies/[token]/route.ts  cover/route.ts           # public page and covers (Route Handlers)
src/app/envies/_lib/render-wishlist-page.ts  escape-html.ts  public-style.ts
src/components/fields/recommender-field.tsx               # wraps RecommendedByInput (017 swaps it)
src/components/fields/book-fields.tsx  items/BookDetailSections.tsx  items/item-read-view.tsx  items/item-read-model.ts
src/components/quick-add/quick-add-sheet.tsx  book-added-extras.tsx
src/components/lists/list-screen.tsx  list-config.ts  row-actions-sheet.tsx  use-list-row-actions.ts
src/components/wishlist/  share-card.tsx  share-sheet.tsx  preview-sheet.tsx  wishlist-settings.tsx
src/app/(app)/settings/page.tsx
src/i18n/fr.json                                          # books.wishlist.*, wishlist.share.*, wishlist.public.*, list.tab.not_owned, settings.wishlist.*
db/migrations/0025_item_wishlist.ts (+ index.ts)
tests/unit/wishlist/*.test.ts  tests/integration/item-wishlist-sync.test.ts  wishlist-share-routes.test.ts
tests/e2e/books-wishlist.spec.ts  books-wishlist-share.spec.ts  wishlist-share-leak.spec.ts
```

**Structure Decision**: The mention is an item field on the existing items channel. The share link is a server capability, not a synced entity: owner endpoints under `/api/wishlist-share`, public Route Handlers under `/envies/`, outside the `(app)` group (no session guard, no React).

## Phased implementation (ship order)

| Batch | Stories | Outcome |
|---|---|---|
| **1 — Foundation** | — | Domain field and type rule, wire, migration 0025, Postgres mapping, items sync tests, `wishlist.ts` domain, i18n keys |
| **2 — Capture** | US1 | Quick-add extras (mention, « Conseillé par »), edit form (« L'essentiel »), read-view hero line and chip, `RecommenderField` |
| **3 — Wishlist** | US2 | « Pas chez moi » tab, row meta, swipe and row action « Je l'ai », read-view « Je l'ai », quick-add « Je l'ai » on existing books |
| **— P1 checkpoint —** | | Wishlist usable offline end to end; CI green |
| **4 — Share server** | US3 | `wishlist_shares` repository, share service, owner API, public page and cover routes, headers, rate limits, SW rules |
| **5 — Share app** | US3 | Gateway, client use cases, `LinkSharer`, share card and sheet, preview, Réglages section |
| **6 — Polish** | — | Token-leak and caching e2e, a11y, deploy-guide line on access logs, docs |

Batches 4 and 5 ship together (revocation and expiry must exist as soon as a link can be created).

## Decisions

### Locked (the owner, 2026-12-10)

| ID | Topic | Decision |
|---|---|---|
| OD-018-1 | Ownership | Separate mention « Pas encore chez moi », independent of status; not a status |
| OD-018-2 | Conseillé par | Visible « Conseillé par » on books, reusing `recommendedBy` |
| OD-018-3 | Wishlist | « Pas chez moi » view in Livres; one gesture « Je l'ai » clears the mention |
| OD-018-4 | Share | Private link, read-only, no account |
| OD-018-5 | Reservation | None; no visitor writes; duplicate purchases accepted |
| OD-018-6 | Buying help | No outbound link; `Referrer-Policy: no-referrer` kept |
| OD-018-7 | Expiry | 3 calendar months after creation or regeneration, server clock UTC; uniform 404 after; app shows the date and « Générer un nouveau lien » |
| OD-018-8 | Scope | Books only; mention generic on items, link not tied to a type |
| OD-018-9 | Note for the giver | None |
| OD-018-10 | Links | A single link, regenerable (regenerating revokes the old one) |

### Implementation defaults (from [research.md](research.md); change here before Batch 1)

| ID | Topic | Default |
|---|---|---|
| OD-018-11 | Field | `notOwned` boolean, default false, optional on the wire (R2) |
| OD-018-12 | View | Tab « Pas chez moi » between « Lus » and « Tous »; swipe right = « Je l'ai » there (R5) |
| OD-018-13 | Label | « Conseillé par » on books only (R3, OQ-018-2) |
| OD-018-14 | Token | Server CSPRNG, 256 bits, SHA-256 hash stored, format check before lookup (R8) |
| OD-018-15 | Page | Script-free Route Handler `/envies/{token}`, max 500 entries, title order (R11) |
| OD-018-16 | Limits | Page 60 and covers 600 per 15 min per IP bucket; POST 10 per user per hour (R13) |
| OD-018-17 | Covers | Token-scoped cover route, list keys only, separate miss budget (R14) |
| OD-018-18 | Held URL | Kept on the creating device only (R9, OQ-018-1) |

### Open questions (not blocking Batch 1)

| ID | Question | Recommended default | Trade-offs |
|---|---|---|---|
| OQ-018-1 | Can the link be copied from **every** signed-in device, or only from the one that created it? | **Only the creating device** (hash-only storage); other devices see the status and can regenerate, rename or stop | Every device would need the raw token recoverable on the server: an encrypted copy under a new server secret (`SHARE_LINK_KEY`, AES-256-GCM) or an HMAC-derived token. Both add a secret to deploy and rotate; a database dump plus that secret would reveal the link. Default keeps the server holding only a hash, at the cost of regenerating when sharing from another device ([R9](research.md#r9--showing-the-link-again-on-other-devices-oq-018-1)) |
| OQ-018-2 | Should films, artists and tracks also say « Conseillé par » instead of « Recommandé par »? | **Not in 018**: books only; 017 reworks these labels (« Te l'a recommandé ») | One word everywhere is more consistent and is a one-line i18n change, but touches films and music e2e selectors outside this feature |

## Complexity Tracking

| Addition | Why needed | Simpler alternative rejected because |
|---|---|---|
| Server-only `wishlist_shares` table and owner API | A link must be found by the server with no owner device online, and must change atomically (hash replace) and immediately (revocation) | A synced entity would delay revocation to the next sync and put the raw token in a sync payload |
| Online-only link management (exception to principle I) | Publishing, revoking and regenerating are server acts; a link made or cut offline would be misleading | Queuing them offline would leave a link alive while the owner believes it is cut |
| Script-free Route Handler with its own HTML and stylesheet | Any App Router page ships the client runtime and registers the service worker on the visitor's phone, and needs `'unsafe-inline'` scripts | A React page cannot meet `script-src` none or the no-registration requirement without a proxy and nonces |
| Token-scoped cover route | `/api/covers/*` requires a session, and must not become an open proxy | Inlined `data:` covers make heavy pages; a public cover route would proxy any ISBN for anyone |
