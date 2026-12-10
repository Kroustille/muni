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

## R3 — « Conseillé par », on books and everywhere

**Decision**: Reuse `recommendedBy` (no new storage). Label it **« Conseillé par » on every type that has it** — books, films/séries, artistes, morceaux (owner answer 8, 2026-12-10):
- `field.recommendedBy` « Recommandé par » → « Conseillé par » (edit forms of every type, `RecommendedByInput`);
- `list.meta.recommendedBy` « Recommandé par {name} » → « Conseillé par {name} » (row meta of every list, `row-parts.tsx`);
- the read view's « Informations » row (`item-read-model.ts`, which reuses `field.recommendedBy`).

On books, also show it:
1. in the edit form's « L'essentiel » section, after the author (today it is the last field of « Rangement »);
2. under a book just added in quick add (« Conseillé par… » quiet button revealing the field);
3. as a line « Conseillé par {nom} » under the author line of the read-view hero (and no longer repeated in « Informations » for books);
4. in the meta line of « Pas chez moi » rows (`rowMetaParts` today only shows it when a row has no other meta, i.e. almost never for books).

**One place to change the wording**: the label and the line go through two helpers in `src/components/fields/labels.ts` — the existing `recommendedByLabel()` (whose stale literal fallback « Recommandé par » goes away; it reads `t("field.recommendedBy")`) and a new `recommenderLabel(name)` for « Conseillé par {nom} » — plus the `RecommenderField` component. `row-parts.tsx`, the read model, the hero and the quick-add extras call them; so do the e2e specs (`tests/e2e/capture.spec.ts` today reads `t("field.recommendedBy")` directly and switches to `recommendedByLabel()`). The one unit expectation holding the literal (`tests/unit/items/item-read-model.test.ts`, « Recommandé par ») changes to « Conseillé par ». A unit test asserts that no `fr.json` value contains « Recommandé par » (SC-017).

**Rationale**: The owner's word (« conseillés ») and their answer: one label everywhere is more consistent than « Conseillé par » on books next to « Recommandé par » on films. The change is two i18n values; routing every use through the same helpers keeps 017's swap (person field, person link) to the same single places (R4).

**Alternatives rejected**: Books only (two words for the same field across types; the owner chose one word everywhere); new keys per type (`books.recommendedBy`, …) — more keys for one wording, and 017 would have to swap each; a new `recommendedTo`/`giftFrom` field (not asked).

---

## R4 — Coexistence with 017 Personnes & Lieux

**Decision**:
- 018 adds **no recommender storage**: it surfaces `recommendedBy` text through one component (`RecommenderField`, wrapping today's `RecommendedByInput`) and the label helpers of R3 (`recommendedByLabel()`, `recommenderLabel(name)`), used on every type.
- **If 018 ships first**: 017's T1728 (`PersonField` replaces `RecommendedByInput`) also swaps `RecommenderField` and `recommenderLabel` — the same places for books, films and music instead of every screen; 017's reconcile converts any text 018 wrote (books are already in its scope).
- **If 017 ships first**: 018 implements `RecommenderField` with 017's `PersonField` and `recommenderLabel` with the person's name (and a link to the person page in the hero).
- **Wording handed to 017**: the owner locked « Conseillé par » for every type (R3). 017's planned labels — the Filtres filter « Recommandé par » and the role chip / item-page label « Te l'a recommandé » — should follow it (« Conseillé par », « T'a conseillé… ») when 017 is implemented; 018 does not edit 017's documents (noted for the orchestrator).
- The public page never shows the recommender in either model (FR-025); the server query selects neither `recommended_by` nor `recommended_by_person_id`.
- Migrations: 017 planned `0023_people_places`, but `0023_magic_link_codes` and `0024_item_finish_date` have landed since, so 017 must be renumbered anyway. Numbers follow merge order: whichever of 017 / 018 merges first takes `0025`; an applied migration is never renumbered (017 research R16).
- No IndexedDB version change in 018 (the field rides the item object; no device stores the share URL), so it does not collide with 017's version 11.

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

**Decision** (updated 2026-12-10 for owner answer 7, see R9):
- **Derived on the server**: `token = base64url(HMAC-SHA256(key, "muni/wishlist-share/v1" ‖ 0x00 ‖ userId ‖ 0x00 ‖ shareId))` — **256 bits**, 43 characters, the same format as before. `key` = the decoded `SHARE_LINK_SECRET` (≥ 32 random bytes, R26); `shareId` = a fresh random UUID from the server's CSPRNG (`IdGenerator`, `crypto.randomUUID`) at each create and regenerate. The message is built by a pure domain function (`shareTokenMessage`); the HMAC runs in a node adapter behind a port (`ShareTokenDeriver`), the only place that sees the key.
- **Stored**: the share id and the token's **SHA-256 hex** (`TokenGenerator.hash`, like sessions and magic links) — never the token, never a ciphertext, never the key.
- **Returned** to the owner's authenticated session only, in `GET` and `POST /api/wishlist-share` (`Cache-Control: no-store`, network-only in the service worker); never logged.
- **Lookup** (public routes): reject anything that is not exactly 43 base64url characters **before** touching the database; hash and select by `token_hash = $1` on the unique index; **recompute** `derive(row.userId, row.id)` and compare it with the presented token by `crypto.timingSafeEqual` (equal lengths are guaranteed by the format check); then check `expires_at > now`. Any failure is the uniform 404 (R17).

**Rationale — why this is constant-time in the sense that matters**: the classic timing attack compares a secret byte by byte and learns how many leading bytes of a guess are right. The database compares **hashes**: the attacker controls the token but not its SHA-256, so learning how many leading hash bytes matched says nothing about any valid token (finding a token with a chosen hash prefix is a preimage problem). The one in-process comparison of raw tokens — the recomputation check — uses `timingSafeEqual`, and it only runs for a token whose hash already matched a row. Every well-formed unknown token runs the same single indexed query. With 2^256 possible outputs, an HMAC key of ≥ 256 bits and a per-IP limit (R13), guessing is out of reach.

**Why the recomputation check after the hash lookup**: it makes the secret, not the database, the authority. A secret rotation revokes every link at once (owner rule, R26) even though the stored hashes still match the old tokens; and someone able to **write** the database (a stolen admin credential, a SQL injection) still cannot mint a working link by inserting the hash of a token they chose.

**Why server-side derivation**: unpredictability rests on the server's key and CSPRNG, not on whatever client asked; the token never sits in a sync payload or outbox; creation and revocation are immediate (R19).

**Alternatives rejected**: Random token, hash only (the first design: no device but the creating one could show the link — superseded by owner answer 7); client-generated token registered at the next sync (entropy unverifiable server-side, revocation delayed); storing the raw token (a database dump would hand out every list); short human-friendly codes (too little entropy for a capability URL); putting the share id in the URL next to an HMAC tag (a second token format and a visible identifier for no gain, since the hash index already finds the row).

---

## R9 — Copying the link from every device: HMAC-derived token

**Owner answer 7 (2026-12-10)**: the link can be copied from **every** signed-in device of the owner. The server must therefore be able to give the URL again to the owner's session, while a database leak alone still reveals nothing and the lookup stays hash-based with the uniform 404.

**Decision**: **(a) HMAC-derived token** (R8): the server recomputes `token = HMAC-SHA256(SHARE_LINK_SECRET, context ‖ userId ‖ shareId)` whenever the owner's session asks (`GET /api/wishlist-share`), and stores only the share id and `sha256(token)` for lookup. No device stores the URL: the share sheet and the Réglages card read it from the server when they open (online) and keep it in component state while it is on screen.

**Comparison** — (a) HMAC-derived token vs (b) random token plus an AES-256-GCM copy of it at rest (`token_ciphertext`, 96-bit nonce, tag) under a server key:

| Criterion | (a) HMAC-derived | (b) AES-GCM copy at rest |
|---|---|---|
| Stored per link | share id (already there) + token hash | + ciphertext, nonce and tag (new columns, encoding to version) |
| Database leak alone (dump, nightly backup, read-only SQL injection) | Nothing usable: the hash is preimage-resistant; the id is useless without the key | Nothing usable either: ciphertext without the key |
| Secret leak alone (`.env`, process environment) | Nothing: the attacker also needs the share id, which lives only in the database | Nothing: the attacker also needs the ciphertext |
| Database **and** secret | Every live token can be recomputed | Every live token can be decrypted — same |
| Database **write** access | Cannot mint a link: the public route recomputes the token from the row and compares (R8) | A forged row carrying the hash of a chosen token works, unless the route also decrypts and compares — a second check to remember |
| Rotating the secret | Revokes every link by construction (the recomputed token differs): exactly the owner's rule | Does **not** revoke anything: old tokens still match their stored hashes; the server can merely no longer show them. Revocation needs re-encryption or deleting rows — a dangerous gap between "rotated" and "revoked" |
| Crypto handled by our code | One primitive (`createHmac`) + `timingSafeEqual`; deterministic, nothing to keep unique | Nonce uniqueness, tag verification, key length, ciphertext format and versioning — more ways to get it wrong |
| Migration | None beyond the planned table | Three more columns and their checks |
| Cost per status read | One HMAC (microseconds) | One decryption (microseconds) |
| Token quality | Pseudorandom under a ≥ 256-bit key (HMAC as a PRF); unpredictable without the key | Truly random; the key only protects the stored copy |

**Rationale**: Both options need the same new secret and resist a database leak alone equally, so that property does not separate them; the deciding merits are elsewhere. (a) stores nothing token-like, has no nonce to manage, makes rotation a true global revocation — which the owner explicitly wants — and lets the secret, not the database, decide validity, so database write access cannot forge a link. (b)'s only advantage, a token independent of any key, matters little: in both designs, whoever holds the database and the key holds the live links.

**Consequences**:
- `SHARE_LINK_SECRET` becomes a deployment requirement **for sharing only**; without it the feature is off (fail closed, R26).
- Regenerating draws a new share id, hence a new token; the old hash is deleted in the same transaction (FR-021).
- The owner status can tell a link killed by a rotation (stored hash ≠ hash of the recomputed token) and says « Ce lien ne marche plus. » with « Générer un nouveau lien » (FR-042).
- The first design's local copy of the URL (`meta.wishlistShareUrl`) and the « created on another device » sheet state are dropped.
- Offline, no URL can be shown (the server computes it); a URL already on screen stays copyable until the sheet closes. Sending a link needs the network anyway (R19).

**Alternatives rejected**: (b) AES-GCM copy at rest (above); keeping the URL on the creating device only (the first default; the owner chose every device); storing the URL in IndexedDB on every device after a status read (a token at rest on every device, in backups of the device and in the local wipe's scope, for a convenience that still needs the network to send the link); several keys with key ids for graceful rotation (out of scope: one owner, and regenerating takes a tap).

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

**The owner channel** (owner answer 7): the token also travels in the **JSON body** of `GET` and `POST /api/wishlist-share` — never in that endpoint's URL, so proxy access logs do not see it there. The endpoint needs the session cookie (`HttpOnly`, `SameSite=Lax`, so cross-site fetches carry no session), sends no CORS header (another origin cannot read the answer), answers `application/json` with `nosniff` (no script inclusion) and `Cache-Control: no-store`, and is network-only in the service worker (R15). Following the house rule since the 2026-11-10 incident, `GET` does not check `Origin`; the protections above make that check unnecessary for reading. The handler and its error path never log the response body or the URL. In the app, the URL lives in the share sheet's component state only: not IndexedDB, not `localStorage`, not the outbox, not synced item data, not the error reporter.

**Remaining, by nature**: the visitor's browser history, the messages the link was sent in, and link-preview fetches by messaging apps (they see only `<title>` = display name; the page has no Open Graph tags).

**Alternatives rejected**: Token in the fragment (`/envies#…`), which the browser never sends: it needs JavaScript and an API taking the token, so the strict no-script CSP goes away, and the URL is still in history and messages.

---

## R17 — Uniform 404 and enumeration

**Decision**: One constant 404 document (« Cette liste n'existe pas ou n'est plus partagée. ») with the R12 headers, for malformed, unknown, revoked, regenerated-away, expired and rotation-invalidated tokens, and for every token while sharing is disabled (no secret, R26), on the page and on the cover route (the cover route also answers it for a key not on the list).

**Rationale**: A visitor whose link was revoked should not learn that it was revoked rather than mistyped, and nobody should be able to tell expired from never-existing. Timing: malformed tokens and a disabled server skip the database (the format is public anyway, and "disabled" is server-wide, not per link); unknown, revoked and regenerated-away tokens run the same query that finds nothing; an expired or rotation-invalidated token finds its row then answers 404 — a difference of one row decode and one HMAC, observable only by someone who already held that token.

---

## R18 — Data minimisation: an allow-listed projection

**Decision**:
- Domain `toWishlistEntry(source: WishlistSource): WishlistEntry` where `WishlistSource = Pick<Item, "type" | "title" | "author" | "publisher" | "publicationYear" | "isbn" | "workId">`; output `{ type: "book", title, author, edition: { publisher, year }, isbn, cover: { isbn, work } | null }`. Sorting: `Intl.Collator("fr")` on title, then author.
- The server adapter selects **only** those columns (plus `created_at` for the 500 cap), never `selectAll`, filtered by `user_id`, `not_owned`, `deleted_at IS NULL`, `type IN WISHLIST_ITEM_TYPES`.
- The owner's preview calls the same function on local items.

**Rationale**: Three independent guards against a leak: the SQL never reads private columns, the type system cannot pass them, and a unit test pins the output keys. Sharing the projection between preview and page guarantees the owner sees exactly what visitors see (FR-014).

---

## R19 — Online-only link management, offline preview

**Decision**: Showing the URL, create, regenerate, rename and stop need the network (disabled offline with « Il faut être en ligne pour afficher et gérer le lien. »). The mention, the tab, « Je l'ai » and the preview work offline; a URL already on screen when the network drops stays copyable until the sheet closes.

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

**Decision**: The link is account data on the server: sign-out (`session.ts` → `wipeLocalData`), another account signing in on the device, or a manual wipe change nothing about it, and no device holds a copy of the URL to wipe (R9). The link keeps working until it expires, the owner regenerates or stops it from any signed-in device, or the server secret rotates. Deleting the user row cascades to `wishlist_shares`.

**Rationale**: Signing out of a phone must not break the link family members already have; the owner keeps control, and the URL, on every device (FR-013, FR-016).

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
| 7 | Copy the link from every signed-in device | HMAC-derived token under `SHARE_LINK_SECRET`, recomputed for the owner's session; hash-only lookup kept; no local copy of the URL; fail closed without the secret; rotation revokes every link (R8, R9, R26). |
| 8 | « Conseillé par » everywhere | Two i18n values change (`field.recommendedBy`, `list.meta.recommendedBy`); every use goes through `recommendedByLabel()` / `recommenderLabel()` / `RecommenderField`, e2e included (R3). |

---

## R24 — Constitution check: no amendment needed

| Principle | Why 018 complies |
|---|---|
| I. Offline-first | The mention, « Conseillé par », the tab, « Je l'ai » and the preview are local writes and reads. Link management needs the network by nature (R19), like sign-in and catalog search; the public page needs no owner device online. |
| II. Capture speed | Quick add still saves on one tap; the mention and the recommender are optional second taps. |
| III. Typed lists | A book-specific mention with its own view and gesture, not a generic tag. |
| IV. Simplicity | One boolean field, one server table, one no-JS route, one optional secret; reuses the hash function, id generator, rate limiter, cover resolver and merge; the HMAC comes from `node:crypto`. No new dependency. |
| V. Privacy | Allow-listed projection, hash-only lookup, tokens derivable only with a secret kept out of the database, no token at rest anywhere (server or devices), expiry, revocation, fail-closed sharing, no tracking, no third-party request from the visitor's browser; isolation tests for owner endpoints. Sharing is explicit and opt-in. |
| VI. Portable backend | Versioned migration, repositories behind ports. |
| VII. Hexagonal | Domain (`item.ts`, `wishlist.ts`), use cases (client share use cases, server share service) with ports; adapters for Postgres, HTTP and the browser share sheet; the HTML renderer lives in `src/app` and only formats a view model. |

---

## R25 — Migration numbering

**Decision**: `0025_item_wishlist.ts` at the time of writing (after `0024_item_finish_date`). If 017 merges first, 018 takes the next free number before merge; an applied migration is never renumbered.

---

## R26 — The server secret: format, fail closed, rotation, deploy order

**Decision**:
- **Name**: `SHARE_LINK_SECRET`. Used for one purpose only — the HMAC key of wishlist share tokens (R8); the versioned context string `muni/wishlist-share/v1` keeps it separate from any later derivation.
- **Format and length**: at least **32 random bytes**, written as base64url (`A–Z a–z 0–9 - _`) or standard base64 (`+ /`, optional `=` padding), so at least **43 characters**. Config parsing normalises standard base64 to base64url, decodes it, and requires ≥ 32 decoded bytes; the decoded bytes are the key.
- **Generation** (either):
  - `openssl rand -base64 32`
  - `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`

  Never strip characters from the output (as `tr -d '/+='` does for the database password): it shortens the value below 32 bytes and sharing stays off.
- **Configuration** (`src/composition/config.ts`): an optional variable, parsed into `ServerConfig.sharing`:
  - `{ enabled: true, key: Uint8Array }` when valid;
  - `{ enabled: false, reason: "unset" }` when unset or empty;
  - `{ enabled: false, reason: "invalid" }` when it does not decode to ≥ 32 bytes.

  The value is never echoed in an error message or a log line.
- **Fail closed**: without a valid key the composition root builds **no** `ShareTokenDeriver`, and the share service runs in disabled mode:
  - `GET /api/wishlist-share` → `{ available: false, share }` (date-based state, never a URL);
  - `POST` / `PATCH` → `503 { error: "sharing_unavailable" }`, nothing written;
  - `DELETE` → works, so the owner can still remove a row;
  - `/envies/*` → the uniform 404 before any database access;
  - the app shows « Le partage par lien n'est pas activé sur ce serveur. ».

  There is no code path that issues a token without the key: no random-only fallback, no built-in default key, no "dev mode" bypass.
- **Invalid ≠ crash**: an invalid value disables sharing and logs **one** line at start-up — `wishlist sharing disabled: SHARE_LINK_SECRET is invalid (needs at least 32 random bytes, base64 or base64url)` — and the rest of Muni runs. An unset value logs `wishlist sharing disabled: SHARE_LINK_SECRET is not set` once. Neither line contains the value.
- **Rotation**: replace the value in the stack's `.env` and recreate the app container (`docker compose up -d app`). Every existing link stops at once (R8's recomputation check); the owner sees « Ce lien ne marche plus. » and taps « Générer un nouveau lien ». Rotate when the server's environment or a copy of it may have leaked. Database backups do not contain the secret, so a stolen backup alone needs no rotation.
- **Deploy order** (keeps green auto-deploys safe):
  1. The production compose file passes `SHARE_LINK_SECRET: ${SHARE_LINK_SECRET:-}` — an **empty default, never the `:?` required form** — so a deploy without the secret starts normally with sharing off.
  2. `/api/health` does not depend on it.
  3. The owner sets the secret in the stack's `.env` **before** merging the batch that enables sharing. Today's release ignores the variable: its compose file does not pass it.
  4. If it was forgotten, the deploy is still green and sharing simply says it is not enabled; setting it and recreating the app container turns sharing on.
  5. A unit test pins the empty-default form in `deploy/docker-compose.yml` and the documented entries in `deploy/env.example` and `.env.example`.
  6. A deploy-check task verifies production after the enabling deploy.
- **Tests and local runs**:
  - Unit and integration tests build the deriver with in-test keys (two keys for the rotation test).
  - `scripts/dev/e2e.sh` and the Playwright web server pass a fixed, clearly test-only value (never used in production), so the server signature stays stable across runs.
  - The compose smoke test (`scripts/smoke-compose.sh`) keeps running **without** the secret and proves the stack starts green with sharing off.

**Rationale — why an invalid value does not stop the server**: the repo's config fails fast on invalid values, but config is loaded lazily, on the first API request; `/api/health` does not load it. A fail-fast secret would deploy green and then break sync and sign-in on every request — for a typo in an optional feature's setting. Disabling sharing is closed (nothing weaker is ever served), visible to the owner in the app and in the start-up log, and keeps the rest of the app available.

**Alternatives rejected**:
- **Required variable** (`:?` in compose, fail-fast parsing): a deploy before the secret is set would fail or break the app — the opposite of "keep auto-deploys safe".
- **A key generated at start-up when missing**: links would die on every restart, and it hides the misconfiguration.
- **A key derived from another secret** (database password, Google client secret): couples rotations and leaks across purposes.
- **Storing the key in the database**: defeats the "database leak alone reveals nothing" property.
