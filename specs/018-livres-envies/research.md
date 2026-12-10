# Research: Livres — envies et lien de partage (018)

**Date**: 2026-12-10 | **Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Data model**: [data-model.md](data-model.md)

Format: **Decision** / **Rationale** / **Alternatives rejected**. Code references are to `main` at the time of writing.

---

## R1 — Ownership is a mention on the item, not a status

**Decision**: A boolean `notOwned` on the item (« Pas encore chez moi » when true), next to `status`, never replacing it.

**Rationale**: The owner's locked decision. Status describes the reading (`to_read`, `reading`, `read`, `paused`) and drives tabs, swipes, finish dates, stats and celebrations (`list-view.ts`, `item-finish.ts`); ownership is orthogonal (« Lu » from a library copy and wanted at home; « En cours » on a borrowed copy). A fifth status would force every status rule to learn about it and lose the reading state of wishlisted books.

**Alternatives rejected**: A new status « À acheter » (mixes two axes, breaks « Lu » + wanted); a tag « envie » (free text, no gesture, no guarantee the share page reads the right tag, tags are visible to the owner as shelving); a separate wishlist entity (duplicates the book, breaks catalog dedupe and the « Je l'ai » transition into the library).

---

## R2 — Field name, default, wire and merge

**Decision**:
- Domain `notOwned: boolean`, default `false` (`z.boolean().default(false)` like `finishDateUnknown`), wire `not_owned`, optional on the wire; Postgres `not_owned boolean NOT NULL DEFAULT false`.
- Allowed only for the **wishlist types** (`WISHLIST_ITEM_TYPES = ["book"]` in v1): `checkCrossType` rejects `notOwned = true` on other types, as it does for `finishDateUnknown`.
- Merged per field by the existing item merge: `MERGED_FIELDS` is derived from `itemWireSchema` keys (`src/domain/merge.ts`), so adding the wire key is enough.
- **No cross-field rule** involving `notOwned` (not with `loanedTo`, not with `status`).

**Rationale**:
- `false` = « chez moi » is the meaning of every existing row and of every row an older client writes (the key is absent), so no backfill and no surprise: nothing reaches the share page without an explicit gesture (privacy by default).
- A positive name (`owned`, default `true`) would make absent keys mean « not owned » unless every reader remembered the default; the negative flag matches the user-facing mention that is set and cleared.
- LWW merges fields independently: if device A sets the mention while device B, offline, sets « Prêté à », the merged row has both. A rule « a book not owned cannot be lent » would make that merged row invalid on every device and quarantine it (`engine.ts` drops rows that fail `itemWireSchema`). So such contradictions are displayed, never rejected.
- Merge behaviour with older clients, checked against `lastWriterWins`: an older client's row has no `not_owned` value and no stamp; the server copy carries a stamp whenever the mention was ever set, and "a stamped side wins", so an older client editing the title never clears the mention. When neither side has a stamp the value is `false` on both sides in effect.

**Alternatives rejected**: A nullable timestamp `wishedSince` (would give « depuis le … », but the HLC stamp in `fields_updated_at` already records when the mention changed, and no screen needs the date); a `book`-only field name (`bookNotOwned`) — owner decision 4 asks for a model films and music can join.

---

## R3 — « Conseillé par » on books

**Decision**: Reuse `recommendedBy` (no new storage). On books, label it **« Conseillé par »** and show it:
1. in the edit form's « L'essentiel » section, after the author (today it is the last field of « Rangement », labelled « Recommandé par »);
2. under a book just added in quick add (« Conseillé par… » quiet button revealing the field);
3. as a line « Conseillé par {nom} » under the author line of the read-view hero (and no longer repeated in « Informations » for books);
4. in the meta line of « Pas chez moi » rows (`rowMetaParts` today only shows it when a row has no other meta, i.e. almost never for books).

**Rationale**: The owner's locked decision and their own word (« conseillés »). The field exists and syncs since 001; it is the UI that hides it. Suggestions keep using `itemUseCases.recommenders(prefix)` through `RecommendedByInput`.

**Alternatives rejected**: Renaming the label for every type now (films, artists and tracks show « Recommandé par » today and 017 will rework those labels as « Te l'a recommandé » — left as OQ-018-2); a new `recommendedTo`/`giftFrom` field (not asked).

---

## R4 — Coexistence with 017 Personnes & Lieux

**Decision**:
- 018 adds **no recommender storage**: it surfaces `recommendedBy` text through one component (`RecommenderField`, wrapping today's `RecommendedByInput`) and one display helper (`recommenderLabel(item)`).
- **If 018 ships first**: 017's T1728 (`PersonField` replaces `RecommendedByInput`) also swaps `RecommenderField` and `recommenderLabel` — two places instead of every screen; 017's reconcile converts any text 018 wrote (books are already in its scope).
- **If 017 ships first**: 018 implements `RecommenderField` with 017's `PersonField` and `recommenderLabel` with the person's name (and a link to the person page in the hero).
- The public page never shows the recommender in either model (FR-025); the server query selects neither `recommended_by` nor `recommended_by_person_id`.
- Migrations: 017 planned `0023_people_places`, but `0023_magic_link_codes` and `0024_item_finish_date` have landed since, so 017 must be renumbered anyway. Numbers follow merge order: whichever of 017 / 018 merges first takes `0025`; an applied migration is never renumbered (017 research R16).
- No IndexedDB version change in 018 (the field rides the item object; the local URL lives in `meta`), so it does not collide with 017's version 11.

**Rationale**: The two features touch the same field but in different ways: 018 makes it visible, 017 changes its type. Funnelling 018's uses through one component and one helper keeps the later swap mechanical and keeps both specs independent.

**Alternatives rejected**: Making 018 wait for 017 (blocks a small, wanted feature behind a large one); adding a `recommendedByPersonId` in 018 (duplicates 017's design).

---

## R5 — The wishlist is a Livres tab

**Decision**: A **« Pas chez moi »** tab in Livres: « En cours · À lire · Lus · Pas chez moi · Tous ». It lists non-deleted books with `notOwned`, any status; it is always present (empty state explains the feature); in this tab, **swipe right means « Je l'ai »** and the row meta shows the recommender. `ListTab` gains an optional predicate (`filter: "notOwned"`) next to `statuses`.

**Rationale**: The owner asked for a filter or view acting as the wishlist; tabs are the list's main navigation (016 FR-027), remembered per device (`list-tab-storage.ts`), and the tab bar already scrolls sideways on narrow phones (`list-tabs.tsx`). A tab gives a natural home to « Partager la liste » and to the « Je l'ai » swipe. The Filtres sheet stays for narrowing within a tab.

**Alternatives rejected**: A chip in the Filtres sheet (hidden two taps deep, nowhere to put « Partager »); a separate `/books/wishlist` screen (a second list UI to maintain; new route-map entry); hiding the tab while empty (the feature would only be discoverable from a book's edit form).

---

## R6 — « Je l'ai » and the bookshop scan

**Decision**: « Je l'ai » is a single patch `{ notOwned: false }` with the existing undo toast (`useUndoDelete().showUndo`, as status changes do). It is offered by: the swipe right and the row action in the « Pas chez moi » tab; a secondary button in the read view's quick actions; and quick add, when a searched or scanned book already exists and carries the mention (its row reads « Pas encore chez moi » with a « Je l'ai » button instead of « Déjà dans ta bibliothèque »).

**Rationale**: The owner wants one gesture. The bookshop is where the owner acquires the book: scanning its ISBN in quick add already finds the existing item (`existingItemId` in quick add, ISBN dedupe in `upsert-from-catalog.ts`), so offering « Je l'ai » right there closes the loop in one tap.

**Alternatives rejected**: Asking for a status at the same time (the reading status is unrelated); a celebration (« Aube means good news » would fit, but a toast is calmer and the owner did not ask for one).

---

## R7 — Share link model: one server-only row per account, no item type

**Decision**: Table `wishlist_shares` (data-model): `user_id`, `id`, `token_hash` (unique), `display_name`, `created_at`, `expires_at`; `UNIQUE (user_id)`. It is **not synced** to devices: it is edited online through `/api/wishlist-share`, the server is authoritative. It stores **no item type**: the page shows every item carrying the mention whose type is in `WISHLIST_ITEM_TYPES`.

**Rationale**: Owner decisions 4 and 6: a single link, regenerable, not hard-wired to books. A share link is a server capability (the public route must find it without any device online), so a per-field LWW synced row would add a sync channel for a value only the server needs and that must change atomically (regenerate = delete old hash + insert new hash). Keeping the type out of the row means films join by extending the allow-list (R22).

**Alternatives rejected**: A synced entity with an outbox (revocation would wait for the next sync, and the raw token would have to travel in a sync payload); one row per type (two links for one wishlist); keeping revoked rows for history (no use, more data).

---

## R8 — Token: generation, storage, lookup

**Decision**:
- Generated on the **server** by the existing `TokenGenerator` port (`src/adapters/node/token-generator.ts`): `randomBytes(32)` → base64url, **256 bits**, 43 characters.
- Stored as **SHA-256 hex** (`TokenGenerator.hash`), like sessions and magic links. The raw token is returned once, in the create/regenerate response (`Cache-Control: no-store`), and is never logged or stored server-side.
- Lookup: reject anything that is not exactly 43 base64url characters **before** touching the database; then hash and select by `token_hash = $1` on the unique index; then check `expires_at > now`.

**Rationale — why this is "constant-time" in the sense that matters**: the classic timing attack compares a secret byte by byte and learns how many leading bytes of a guess are right. Here the database compares **hashes**: the attacker controls the token but not its SHA-256, so learning how many leading hash bytes matched a stored hash says nothing about any valid token (finding a token with a chosen hash prefix is a preimage problem). Every well-formed unknown token runs the same single indexed query. With 2^256 possible tokens and a per-IP limit (R13), guessing is out of reach regardless. No in-process comparison of raw tokens happens anywhere, so `timingSafeEqual` is not needed; if a later change compares raw secrets in memory, it must use it.

**Why server-side generation**: entropy is guaranteed by the server's CSPRNG rather than by whatever client created it; the raw token never sits in a sync payload or outbox; creation and revocation are immediate (R19).

**Alternatives rejected**: Client-generated token registered at the next sync (entropy unverifiable server-side, revocation delayed); storing the raw token (a database dump would hand out every list); short human-friendly codes (too little entropy for a capability URL); uuid v4 (122 bits, below the 128-bit floor's spirit and not URL-compact).

---

## R9 — Showing the link again on other devices (OQ-018-1)

**Decision (recommended default)**: Hash-only storage. The device that created the link keeps the URL in its local `meta` store (wiped at sign-out) and can copy or share it again. Any other device — or the same device after a sign-out — sees that a link is active (display name, expiry) with the preview, rename, regenerate and stop actions, and the line « Ce lien se copie depuis l'appareil où tu l'as créé. Ici, tu peux en créer un nouveau : l'ancien cessera de marcher. »

**Rationale**: Keeps the brief's security baseline (only a hash on the server) with no new secret to manage. The owner creates and sends the link mostly from their phone, where it stays available.

**Alternatives for the owner to choose (OQ-018-1)**:
- **Encrypted copy**: also store the token encrypted with AES-256-GCM under a new server secret (`SHARE_LINK_KEY`), so any signed-in device can fetch the URL. A database dump alone still reveals nothing; a dump plus the server secret reveals the link. Cost: a new required secret in the deployment, a rotation story, an authenticated endpoint that returns the URL.
- **HMAC-derived token**: token = link id + HMAC(server secret, link id, generation); nothing token-like stored; any device can ask the server to recompute it. Cost: a new secret, and rotating it kills every link; it departs from "stored hashed".

---

## R10 — Expiry: 3 calendar months, server clock, UTC

**Decision**:
- `expires_at = addCalendarMonthsUtc(created_at, 3)`: same UTC time of day, day of month clamped to the target month's last day (30 Nov 10:00Z → 28 Feb 10:00Z, or 29 Feb in a leap year; 31 Aug → 30 Nov). Computed by a pure domain function from the server's `now()`, stored as `timestamptz`.
- Valid **iff server now < `expires_at`** (strict). At `expires_at` exactly and after, every share route answers the uniform 404.
- Rename keeps `expires_at`; regenerate sets a new `created_at` and `expires_at`; there is no « prolonger » action (owner decision 3: « Générer un nouveau lien »).
- The expired row is **kept** until the owner regenerates or stops sharing, so the app can say « Ton lien a expiré le {date}. » (one row per account at most, a hash and two dates).
- The app shows the date returned by the server, formatted with `formatTimestampDateFr` in the device's time zone (« Valable jusqu'au 10 mars 2027 », « Ton lien a expiré le 10 mars 2027. »).

**Rationale**: Owner decision 3. Calendar months match how people read « 3 mois »; a fixed 90 days would drift from the date shown. UTC on the server clock gives one answer whatever the visitor's or owner's zone; the strict comparison makes the boundary testable to the millisecond (SC-006). The expiry also bounds the damage of a link forwarded further than intended.

**Alternatives rejected**: 90 days (does not match « 3 mois »); end of day in Paris time (the server would need a zone; the visible date already tells the day); purging expired rows (the app could no longer explain why the link stopped); a reminder before expiry (Muni has no notifications; the date is visible in the sheet).

---

## R11 — The public page is a script-free Route Handler

**Decision**: `GET /envies/[token]` is a **Route Handler** (`src/app/envies/[token]/route.ts`) that returns a complete HTML document built by a pure renderer (`src/app/envies/_lib/render-wishlist-page.ts`) with an inline stylesheet. No React page, no client JavaScript, no fonts from `next/font` (system stacks tuned to the Aube look), light and dark through `prefers-color-scheme`. At most 500 entries (the 500 added most recently, sorted by title).

**Rationale**:
- Any App Router **page** ships the Next client runtime and its inline RSC payload scripts. `@serwist/next` injects its registration entry into `main-app` (`node_modules/@serwist/next/dist/index.mjs`), so every page also **registers Muni's service worker** — on a stranger's phone, precaching the whole app. A route handler loads no runtime: nothing registers.
- With no script at all, the CSP can say `default-src 'none'` with only `img-src 'self'` and the stylesheet's hash. The global CSP needs `'unsafe-inline'` scripts for Next's payload; the share page needs none.
- Full control of headers per response (R12), a tiny payload, and no hydration.
- Rendering on the server from PostgreSQL means the page works while all of the owner's devices are offline (FR-031).

**Alternatives rejected**: A Server Component page in its own root layout (still ships the runtime, registers the service worker, needs `'unsafe-inline'` or nonces through a proxy); a client page fetching JSON with the token (needs scripts; the token would sit in an API URL as well); a static export (cannot reflect « Je l'ai » without a rebuild).

---

## R12 — Response headers, each justified

**Decision**: one function `shareSecurityHeaders(kind: "page" | "image")` in `src/composition/security-headers.ts`, used both by the route handlers and by a **later** `next.config.ts` `headers()` entry for `/envies/:path*`.

| Header | Value | Why |
|---|---|---|
| `Cache-Control` | `no-store` | No browser, proxy or service-worker copy of a page whose URL is a capability; a book marked « Je l'ai » must vanish on the next load. |
| `Referrer-Policy` | `no-referrer` | The token is in the path. The page has no outbound link (owner decision 2), but covers are subrequests and future edits might add one; `no-referrer` also hides the instance's origin. Kept per owner decision 2. Also `<meta name="referrer" content="no-referrer">`. |
| `X-Robots-Tag` | `noindex, nofollow, noarchive` | If the URL ever reaches a crawler; same value as the rest of the app, with the meta tag and `robots.txt` (`disallow: /`). |
| `Content-Security-Policy` (page) | `default-src 'none'; img-src 'self'; style-src 'sha256-…'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` | No script can run even if escaping failed; images only from Muni; no form can post anywhere; no framing. The style hash is a constant checked by a unit test against the stylesheet. |
| `Content-Security-Policy` (image) | `default-src 'none'` | Same as `/api/covers/*` today. |
| `X-Frame-Options` | `DENY` | Legacy twin of `frame-ancestors`. |
| `X-Content-Type-Options` | `nosniff` | As everywhere. |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` | The page needs no device feature (the app allows `camera=(self)` for the scanner). |
| `Set-Cookie` | never | Nothing to remember about a visitor; the route never reads the session cookie either. |

**Precedence**: Next applies the last matching `headers()` entry for a key (`next-config-js/headers.md`, « Header Overriding Behavior »), so the `/envies/:path*` entry placed after `/:path*` overrides CSP, Referrer-Policy and Permissions-Policy; the handler sets the same values from the same function, so whichever layer wins, the result is identical. The e2e suite asserts the final values on the production build; `tests/e2e/security-headers.spec.ts` keeps asserting the global ones elsewhere.

---

## R13 — Rate limiting and the client IP

**Decision**: Two in-memory limiters from the existing `createRateLimiter` (`src/application/auth/rate-limit.ts`): page **60 requests / 15 min** and covers **600 requests / 15 min** per bucket. The bucket is `ipRateLimitKey(clientIp)` (IPv4 as is, IPv6 by /64) when `TRUST_PROXY` gives a client IP (`clientIpFromForwardedFor`), else one shared `"unknown"` bucket. The check runs **first**, before parsing or looking up the token; over the limit: 429, `Retry-After: 60`, uniform body.

**Rationale**: The token makes guessing pointless (R8); the limits protect the database and the cover resolver from loops and scrapers, and make a guessing campaign visibly slow. Counting before the lookup keeps the 429 independent of token validity. Budgets fit real use (a few relatives, a messenger preview fetch, a page of up to a few hundred covers reloaded a few times). Same single-instance trade-off as magic links: a restart forgets the counts.

**Alternatives rejected**: Limiting only failed lookups (the answer would then reveal validity through the 429 timing); a database-backed limiter (unneeded at one instance).

---

## R14 — Covers through a share cover route

**Decision**: Cover `<img>` URLs point to `/envies/{token}/cover?isbn=…&work=…&size=s` (the existing book cover-key parameters). The handler: rate limit → token lookup (uniform 404) → the requested key must be the cover key of a book **currently on that list** (else the same 404) → `resolveCover(key, budgetKey)` with a miss budget keyed `share:{shareId}`, separate from the owner's in-app budget → image bytes with the image headers of R12.

**Rationale**: `/api/covers/*` requires a session (`cover-route.ts` answers 401), and must keep doing so. The share route reuses the resolver and `cover_cache`, so the server (never the visitor's browser) talks to Open Library (X2). Restricting keys to the list's books prevents an open, token-gated proxy for arbitrary ISBNs. A separate budget keeps a visitor from spending the owner's own cover budget. ISBNs and Open Library work ids are public catalog identifiers, so they do not link back to the account.

**Alternatives rejected**: Making `/api/covers/*` public (open proxy for the world); inlining covers as `data:` URIs (pages of several hundred KB to MB); cache-only covers (a book scanned offline and synced might never get its cover on the page).

---

## R15 — Service worker: no registration, network-only, no Cache Storage

**Decision**: The page loads no Next runtime (R11), so it never registers the service worker. In the app, `PRIVATE_API_PREFIXES` in `src/app/sw-runtime-caching.ts` gains `/envies/` and `/api/wishlist-share`, so an installed Muni service worker sends those requests to the network only.

**Rationale**: Serwist's `defaultCache` keeps same-origin navigations and `/api/` GETs (24 h in « pages » / « apis »). Without the rule, the owner opening their own link, or the app reading the link status, would leave a token-bearing page or the status answer in Cache Storage. The local wiper (`local-data-wiper.ts`) deletes runtime caches at sign-out, but nothing should be there in the first place.

---

## R16 — Token in the path: where it can still appear

**Decision**: Accept the token in the URL path (it is a link to give), and close every channel Muni controls: no `Referer` (R12), no Cache Storage (R15), no Muni log line containing it (route handlers never log the path; errors are logged with the path redacted to `/envies/…`), no other URL containing it besides the page and its cover subrequests. Document that reverse-proxy access logs record paths: the generic deploy guide gets a line advising to redact `/envies/*` (no deployment specifics in this repo).

**Remaining, by nature**: the visitor's browser history, the messages the link was sent in, and link-preview fetches by messaging apps (they see only `<title>` = display name; the page has no Open Graph tags).

**Alternatives rejected**: Token in the fragment (`/envies#…`), which the browser never sends: it needs JavaScript and an API taking the token, so the strict no-script CSP goes away, and the URL is still in history and messages.

---

## R17 — Uniform 404 and enumeration

**Decision**: One constant 404 document (« Cette liste n'existe pas ou n'est plus partagée. ») with the R12 headers, for malformed, unknown, revoked, regenerated-away and expired tokens, on the page and on the cover route (the cover route also answers it for a key not on the list).

**Rationale**: A visitor whose link was revoked should not learn that it was revoked rather than mistyped, and nobody should be able to tell expired from never-existing. Timing: malformed tokens skip the database (the format is public anyway); unknown, revoked and regenerated-away tokens run the same query that finds nothing; an expired token finds its row then answers 404 — a difference of one row decode, observable only by someone who already held that token.

---

## R18 — Data minimisation: an allow-listed projection

**Decision**:
- Domain `toWishlistEntry(source: WishlistSource): WishlistEntry` where `WishlistSource = Pick<Item, "type" | "title" | "author" | "publisher" | "publicationYear" | "isbn" | "workId">`; output `{ type: "book", title, author, edition: { publisher, year }, isbn, cover: { isbn, work } | null }`. Sorting: `Intl.Collator("fr")` on title, then author.
- The server adapter selects **only** those columns (plus `created_at` for the 500 cap), never `selectAll`, filtered by `user_id`, `not_owned`, `deleted_at IS NULL`, `type IN WISHLIST_ITEM_TYPES`.
- The owner's preview calls the same function on local items.

**Rationale**: Three independent guards against a leak: the SQL never reads private columns, the type system cannot pass them, and a unit test pins the output keys. Sharing the projection between preview and page guarantees the owner sees exactly what visitors see (FR-014).

---

## R19 — Online-only link management, offline preview

**Decision**: Create, regenerate, rename and stop need the network (disabled offline with « Il faut être en ligne pour gérer le lien. »). The mention, the tab, « Je l'ai », the preview and copying a URL already held on the device all work offline.

**Rationale**: Publishing a link is an act on the server: a link created offline could not be opened by anyone until the next sync, and sending it needs the network anyway. A revocation queued offline would leave the link alive while the owner believes it is cut — a security surprise. This is the same scoped exception the constitution already lives with for sign-in and catalog search; it is recorded in the plan's Constitution Check.

---

## R20 — Migration and compatibility

**Decision**: One additive migration (`0025_item_wishlist.ts`, number by merge order): `items.not_owned boolean NOT NULL DEFAULT false` + check `items_wishlist_types` (`not_owned = false OR type::text IN ('book')`) + table `wishlist_shares`. No data migration. No IndexedDB version change.

**Rationale — safe while the previous release serves**:
- A constant default lets PostgreSQL add the column without rewriting the table; old code inserts rows with the default, which the check accepts.
- Old code's upsert (`item-repository.ts`) names every column it knows in `doUpdateSet` and not `not_owned`, so the value is kept; old code's merge keeps stamps of keys it does not know (the « activity moments » loop in `merge()`), so the `not_owned` stamp survives an old server merging a push.
- Old code never reads `wishlist_shares`.
- **Older clients**: their pushes lack the key (read as « chez moi », lose to any stamped value, R2); a tab running an older bundle fails to parse pulled rows carrying the new key (`itemWireSchema` is strict) until it reloads — the same rollout as `finished_on` (0024); `skipWaiting` + `clientsClaim` update it on the next load.

**Alternatives rejected**: Omitting `not_owned` from pulled rows when false to spare old tabs (a special case in `toWire` for one release, against the established pattern); a server-side backfill (nothing to backfill).

---

## R21 — Sign-out, device wipe, account deletion

**Decision**: The link is account data on the server: sign-out (`session.ts` → `wipeLocalData`), another account signing in on the device, or a manual wipe remove only the device's copy of the URL (in `meta`); the link keeps working until it expires or the owner regenerates or stops it from any signed-in device. Deleting the user row cascades to `wishlist_shares`.

**Rationale**: Signing out of a phone must not break the link family members already have; the owner keeps control from any device (FR-016).

---

## R22 — Ready for films and music, books only now

**Decision**: `notOwned` lives on the base item with an allow-list `WISHLIST_ITEM_TYPES` (domain), mirrored by the database check; the share row stores no type; `WishlistEntry` is a union keyed by `type` with a `book` variant only; the page groups by type with a heading only when more than one type is present.

**Rationale**: Owner decision 4. Adding films later = add `"movie"` to the allow-list, a `movie` entry variant (title, director, year), relax the check in a migration, and show the switch on film pages — no new table, no renamed field, no second link.

---

## R23 — The owner's answers (2026-12-10) and what they simplify

| # | Decision | Consequence in this design |
|---|---|---|
| 1 | No gift reservation, strictly read-only | No visitor endpoint that writes, no form, `form-action 'none'`; duplicate purchases accepted. The page footer says « Cette liste suit les envies du moment : regarde-la juste avant d'acheter. », which helps since « Je l'ai » removes received books. |
| 2 | No buying link | No outbound link at all; `Referrer-Policy: no-referrer` kept; SC-004 asserts zero `<a href>`. The ISBN and edition carry the "right book" job. |
| 3 | Expiry 3 months after creation or regeneration | `expires_at NOT NULL`, R10 boundary rules, « Générer un nouveau lien » in the app, uniform 404 after expiry. |
| 4 | Books only, generic model | R22. |
| 5 | No per-book note | No `gift_note` field; the page shows only title, author, cover, edition, ISBN. |
| 6 | A single link, regenerable | `UNIQUE (user_id)`; regenerate = delete + insert in one transaction. |

---

## R24 — Constitution check: no amendment needed

| Principle | Why 018 complies |
|---|---|
| I. Offline-first | The mention, « Conseillé par », the tab, « Je l'ai » and the preview are local writes and reads. Link management needs the network by nature (R19), like sign-in and catalog search; the public page needs no owner device online. |
| II. Capture speed | Quick add still saves on one tap; the mention and the recommender are optional second taps. |
| III. Typed lists | A book-specific mention with its own view and gesture, not a generic tag. |
| IV. Simplicity | One boolean field, one server table, one no-JS route; reuses the token generator, rate limiter, cover resolver and merge. No new dependency. |
| V. Privacy | Allow-listed projection, hash-only tokens, expiry, revocation, no tracking, no third-party request from the visitor's browser; isolation tests for owner endpoints. Sharing is explicit and opt-in. |
| VI. Portable backend | Versioned migration, repositories behind ports. |
| VII. Hexagonal | Domain (`item.ts`, `wishlist.ts`), use cases (client share use cases, server share service) with ports; adapters for Postgres, HTTP and the browser share sheet; the HTML renderer lives in `src/app` and only formats a view model. |

---

## R25 — Migration numbering

**Decision**: `0025_item_wishlist.ts` at the time of writing (after `0024_item_finish_date`). If 017 merges first, 018 takes the next free number before merge; an applied migration is never renumbered.
