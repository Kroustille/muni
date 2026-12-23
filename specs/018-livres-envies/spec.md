# Feature Specification: Livres — « Pas encore chez moi », « Conseillé par » and a private gift-list link

**Feature directory**: `specs/018-livres-envies/`

**Feature Branch**: `018-livres-envies`

**Created**: 2026-12-10

**Status**: Implemented **2026-12-11** (every task but T1851, the production check run by the owner around the deploy) — product decisions and answers to all eight open questions from the owner **2026-12-10** (no open question left); [plan](plan.md), [research](research.md), [data model](data-model.md), [contracts](contracts/) and [tasks](tasks.md) **2026-12-10** (T1801–T1899). **Deploy prerequisite**: production needs `SHARE_LINK_SECRET` set before the deploy that enables sharing ([plan § Deploy prerequisite](plan.md#deploy-prerequisite-share_link_secret)).

**Input**: The owner, in their words: « Pour les livres j'aimerais pouvoir indiquer ceux qui m'ont été conseillés mais qui ne sont pas encore dans ma bibliothèque » and « Je veux également pouvoir envoyer un lien privé pour lister ces livres et le donner à quelqu'un pour qu'il sache ce qu'il peut m'acheter ».

**Depends on**: 001 foundation (offline store, sync, per-field LWW, soft delete, undo); 002 books (catalog, ISBN scan, dedupe, loans, « Terminé quand ? »); **016** Aube (quick add, item read and edit views, calm lists with tabs and Filtres, server cover proxy and rule X2, security headers, service worker rules).

**Coexists with**: **017 Personnes & Lieux** (planned). 018 keeps « Conseillé par » as the existing free text `recommendedBy`; when 017 lands, the same places show 017's person field and link, and 017's reconcile converts the text 018 wrote. Either can ship first ([research R4](research.md#r4--coexistence-with-017-personnes--lieux)).

**Amends**: 002 book fields (adds the ownership mention; the recommender becomes visible on books); 002/003/004 label « Recommandé par » becomes **« Conseillé par »** on books, films/séries, artistes and morceaux; 016 Livres tabs (adds « Pas chez moi »), quick add « After add » extras for books, item read view hero, `security-headers.ts`, `sw-runtime-caching.ts`, the server configuration (new optional `SHARE_LINK_SECRET`) and the generic deploy guide.

## Clarifications

### Session 2026-12-10 (the owner — locked)

| Topic | Decision |
|---|---|
| **Ownership** | A **separate mention from the reading status**: a book can be « À lire » (or any status) **and** « Pas encore chez moi ». Not a new status. |
| **Conseillé par** | Books get a **visible « Conseillé par » field**. It already exists in the domain as `recommendedBy` (`src/domain/item.ts`, `item-book.ts`); today the book UI only shows it in edit mode, at the bottom of « Rangement » (label « Recommandé par »), and in « Informations » at the bottom of the read view. |
| **Wishlist** | A **« Pas chez moi » view in Livres** acts as the wishlist, and **one gesture « Je l'ai »** clears the mention when the owner gets the book. |
| **Share** | A **private share link** shows those books to someone (a gift list), **read-only, without an account**. |

### Session 2026-12-10 (the owner — answers to the open questions, locked)

| # | Question | Decision |
|---|---|---|
| 1 | Gift reservation (« Je l'offre ») | **None.** No visitor writes at all: the public page is strictly read-only. The risk that two people buy the same book is accepted. |
| 2 | Buying help (bookshop link per book) | **No link.** The page shows title, author, cover through Muni's proxy, and edition/ISBN only. No outbound link at all. `Referrer-Policy: no-referrer` is kept anyway. |
| 3 | Expiry | **The link expires 3 months after it is created or regenerated.** The owner can revoke or regenerate at any time. An expired link answers exactly like an unknown one (uniform 404). The app shows the expiry date and offers « Générer un nouveau lien ». Time base: server clock, UTC (FR-022). |
| 4 | Scope | **Books only**, with a model designed so films and music can join later without a redesign: the ownership mention lives on items (allowed per type), and the share link is not tied to a type. |
| 5 | Per-book note for the giver | **No.** Nothing beyond the fields above. |
| 6 | One or several links | **A single link** for the whole wishlist, regenerable; regenerating revokes the old one. |

### Session 2026-12-10 (the owner — answers to the two remaining questions, locked)

| # | Question | Decision |
|---|---|---|
| 7 | Can the link be copied from every device, or only from the one that created it? (was OQ-018-1) | **From every one of the owner's signed-in devices.** The server derives the token with an HMAC keyed by a new server secret `SHARE_LINK_SECRET` and recomputes it for the owner's authenticated session only; it still stores only a hash for lookup ([research R9](research.md#r9--copying-the-link-from-every-device-hmac-derived-token), [R26](research.md#r26--the-server-secret-format-fail-closed-rotation-deploy-order)). Without the secret, sharing is disabled and the app says so; rotating it invalidates every link. |
| 8 | « Conseillé par » wording beyond books? (was OQ-018-2) | **« Conseillé par » everywhere**: books, films/séries, artistes and morceaux — the field label (`field.recommendedBy`) and the list meta line (`list.meta.recommendedBy`), all through the shared helpers `recommendedByLabel()` and `recommenderLabel()` and the `RecommenderField` component, which 017 swaps. |

No open question remains.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Note a book someone recommended that I don't have yet (Priority: P1)

At a friend's place, Camille tells the owner about « Veiller sur elle ». The owner opens quick add, types the title (or scans the ISBN on Camille's copy), taps the hit: the book is saved « À lire » as today. Under the added row, the owner taps **Pas encore chez moi** and **Conseillé par…**, types « Cam », picks **Camille** from the names already used. Offline works the same; everything syncs later. On the book's page, the hero now reads « Conseillé par Camille » and carries a « Pas encore chez moi » chip.

**Why this priority**: It is the owner's first request and the data the rest of the feature needs; without it there is no wishlist to show or share.

**Independent Test**: Offline, add a book from a catalog hit and a title-only book, mark both « Pas encore chez moi », set « Conseillé par » to « Camille » on one; reload: both keep the mention and the recommender, their status is unchanged; reconnect: a second device shows the same.

**Acceptance Scenarios**:

1. **Given** a book just added from quick add (catalog hit, ISBN scan or « Livre « … » sans fiche »), **When** the owner taps **Pas encore chez moi** under the row, **Then** the chip shows as pressed, the book carries the mention and its status stays what it was (« À lire » by default).
2. **Given** a book just added, **When** the owner taps **Conseillé par…**, types « cam » and picks « Camille » from the suggestions (or types a new name and confirms), **Then** the book's « Conseillé par » is « Camille ».
3. **Given** a book with status « Lu » or « En cours », **When** the owner turns on « Pas encore chez moi » in the edit form, **Then** the status is unchanged (the mention is independent of the status).
4. **Given** a book carrying the mention and a recommender, **When** the owner opens it, **Then** the hero shows the « Pas encore chez moi » chip and the line « Conseillé par Camille » under the author line.
5. **Given** the edit form of a book, **When** it opens, **Then** « Conseillé par » sits in « L'essentiel » (after the author) and the « Pas encore chez moi » switch sits right after it.
6. **Given** no network, **When** the owner marks a book « Pas encore chez moi », **Then** it is saved locally at once and reaches the server at the next sync; an older app version still open elsewhere never clears the mention by editing another field.

*Amended by [028](../028-edition-directe/spec.md), 2026-12-23: in scenarios 3 and 5, the edit form and its switch are gone. On the book's page, « + Pas encore chez moi » (behind « Autres… ») sets the mention and « Je l'ai » clears it; « Conseillé par » is the line under the author, or « + Conseillé par ».*

---

### User Story 2 - My « Pas chez moi » books, and « Je l'ai » in one gesture (Priority: P1)

Livres has a **Pas chez moi** tab listing every book carrying the mention, whatever its status, each with « Conseillé par Camille » in its meta line. At the bookshop, the owner scans a book's ISBN in quick add: the existing row says « Pas encore chez moi » with a **Je l'ai** button; one tap and the book leaves the wishlist. At home, a swipe right on a row of the tab does the same, with « Annuler » in the toast.

**Why this priority**: The owner asked for a view that acts as the wishlist and for a single gesture to clear it; both make the mention useful day to day, before any sharing.

**Independent Test**: With three books carrying the mention (statuses « À lire », « Lu », « En cours ») and two without, open the « Pas chez moi » tab: exactly the three are listed; swipe one right (« Je l'ai »): it leaves the tab, its status is unchanged, « Annuler » brings it back; scan the ISBN of another: quick add offers « Je l'ai ».

**Acceptance Scenarios**:

1. **Given** books carrying the mention in several statuses, **When** the owner opens Livres › **Pas chez moi**, **Then** exactly those books are listed (deleted ones excluded), with the recommender in the meta line when known.
2. **Given** a row in the « Pas chez moi » tab, **When** the owner swipes it right (or picks « Je l'ai » in its action sheet), **Then** the mention is cleared, the row leaves the tab, a toast « « {titre} » est chez toi. » offers « Annuler », and no other field changes.
3. **Given** a book carrying the mention, **When** the owner opens its page and taps **Je l'ai**, **Then** the chip disappears and the toast offers « Annuler ».
4. **Given** a book carrying the mention, **When** the owner scans its ISBN (or searches it) in quick add, **Then** its row reads « Pas encore chez moi » instead of « Déjà dans ta bibliothèque » and offers **Je l'ai**, which clears the mention in one tap.
5. **Given** no book carries the mention, **When** the owner opens the tab, **Then** a calm empty state explains: « Note ici les livres qu'on t'a conseillés et que tu n'as pas encore. Tu pourras partager la liste à tes proches. »
6. **Given** the row action sheet of any book without the mention, **When** the owner picks **Pas encore chez moi**, **Then** the book joins the tab.

---

### User Story 3 - A private link for the people who want to offer me a book (Priority: P2)

Before Christmas, the owner opens the « Pas chez moi » tab and taps **Partager la liste**. A sheet explains what the link shows and asks for the name to display (« Les envies de lecture de K. »). **Créer le lien** gives the link, valid three months, with **Partager…** (the iPhone share sheet) and **Copier**. The owner sends it to their sister. She opens it on her phone without any account: a calm page lists each book with its cover, title, author, publisher, year and ISBN — nothing else. When the owner taps « Je l'ai » on a book, it is gone from her page at the next sync. A week later, on the computer, the owner opens the same sheet and copies the same link for their brother. The owner can preview the page, regenerate the link or stop sharing at any time; when it expires, the app says so and offers a new one.

**Why this priority**: The owner's second request. It depends on US1–US2 data and carries the security work (token, headers, rate limits, uniform 404, caching rules), so it ships after the wishlist is usable.

**Independent Test**: With two books carrying the mention (one with a recommender, rating, notes, tags and a loan) and one without, create a link; open it in a fresh browser without a session: the page lists the two books with only title, author, cover, publisher, year and ISBN; the HTML contains none of the private values; a second signed-in device shows and copies the same URL; mark one « Je l'ai », sync, reload: one book left; regenerate: the old URL gets the uniform 404 and the new one works; advance the clock past 3 months: the new URL gets the uniform 404 and the app offers « Générer un nouveau lien ». On a server started without `SHARE_LINK_SECRET`, the app says sharing is not enabled and every `/envies/` URL gets the uniform 404.

**Acceptance Scenarios**:

1. **Given** no link yet and the network available, **When** the owner taps **Partager la liste**, keeps or edits the display name (prefilled « Mes envies de lecture ») and taps **Créer le lien**, **Then** the sheet shows the link, « Valable jusqu'au {date} » (3 months later), **Partager…** (Web Share API when available) and **Copier**.
2. **Given** a link, **When** a person without a Muni account opens it, **Then** the page shows the display name, « {n} livre(s) » with real plurals, and for each book: cover (through Muni), title, author, publisher and year, ISBN; and never the recommender, rating, notes, status, dates, tags, loan, quotes, other lists, the owner's email or any identifier.
3. **Given** a link, **When** the owner marks a book « Je l'ai » (or deletes it, or marks a new book) and the device syncs, **Then** the next load of the page reflects it; while every owner device is offline, the page keeps showing the last synced state.
4. **Given** a book carrying the mention, **When** the owner taps **Voir comme tes proches** (with or without a link), **Then** a preview shows exactly the entries the page shows (same fields, same order), offline included, with « Des changements arriveront sur le lien à la prochaine synchronisation. » when local changes are not synced yet.
5. **Given** a link, **When** the owner taps **Nouveau lien** and confirms (« L'ancien lien ne marchera plus. »), **Then** a new link valid 3 months replaces it and the old URL answers the uniform 404 at once.
6. **Given** a link, **When** the owner taps **Arrêter le partage** and confirms, **Then** the URL answers the uniform 404 at once and the sheet offers **Créer un lien** again.
7. **Given** a link created more than 3 months ago, **When** anyone opens it, **Then** it answers the uniform 404; the app shows « Ton lien a expiré le {date}. » with **Générer un nouveau lien**.
8. **Given** a link created on another device (or before a sign-out and sign-in), **When** the owner opens the sheet online on any signed-in device, **Then** it shows the **same URL** with **Partager…** and **Copier**, the display name and the expiry date: the server recomputes the token for the owner's session.
9. **Given** no network, **When** the owner opens the sheet, **Then** showing, creating, regenerating, renaming and stopping the link are disabled with « Il faut être en ligne pour afficher et gérer le lien. »; a URL already on screen before the network dropped stays copyable until the sheet closes; the preview works.
10. **Given** an unknown, malformed, revoked, regenerated-away or expired token, **When** anyone requests it, **Then** the answer is the same 404 page, byte for byte, with the same headers.
11. **Given** a server started without `SHARE_LINK_SECRET` (or with an invalid one), **When** the owner opens the sheet or Réglages › « Liste d'envies », **Then** they read « Le partage par lien n'est pas activé sur ce serveur. » with no create button (only **Arrêter le partage** if a link row exists), everything else in the app works, and every `/envies/` URL answers the uniform 404.
12. **Given** the server secret was rotated, **When** anyone opens a link made before, **Then** it answers the uniform 404; the app shows « Ce lien ne marche plus. » with **Générer un nouveau lien**.

---

### Edge Cases

- **Status and ownership are independent**: « Lu » + « Pas encore chez moi » (read a library copy, would like to own it) is valid; so is « En pause » + mention. The public page shows every book carrying the mention, whatever its status, and never the status itself.
- **Mention plus a loan** (« Prêté à » set on a book « Pas encore chez moi », e.g. after two devices edited different fields offline): both are kept; no rule rejects the merged row, since independently merged fields must never form a cross-field invariant (research R2). The UI shows both; the public page shows the book (it carries the mention) and never the loan.
- **Older clients**: rows written by an app version without the field carry no `not_owned` key and read as « chez moi ». An older version editing another field of a wishlisted book never clears the mention (the stamped side wins in the merge). A tab still running an older bundle may fail to read pulled items carrying the new key until it reloads (same rollout as `finished_on`, migration 0024); the service worker updates on the next load.
- **Catalog dedupe**: scanning or searching a book already in the library merges into it (002 US2) and keeps its mention; quick add then offers « Je l'ai » if the mention is set. A catalog add that restores a deleted book is treated like a new add: the mention stays as stored on the restored row (cleared unless it was set), and the owner can toggle it under the row.
- **Deleted book**: disappears from the tab and the public page; « Annuler » or a restore brings it back with its mention.
- **Duplicate titles**: two editions of the same work both carrying the mention both show on the page with their own ISBN (the giver picks the edition listed).
- **Book without ISBN or cover**: the page shows the title and author with the livre-coloured placeholder; no request is made for a cover that has no catalog key.
- **Display name**: required, 1–60 characters after trimming; it is shown as plain text (HTML-escaped) and is the only owner-chosen text on the page. The app never prefills it from the email.
- **Expiry boundary**: `expires_at` = creation instant + 3 calendar months in UTC, same time of day, day clamped to the month's last day (30 Nov 10:00 UTC → 28 Feb 10:00 UTC; 29 Feb in a leap year when it exists). The link answers while server time < `expires_at`; at `expires_at` exactly and after, it is expired. Renaming never extends it; regenerating starts a new 3-month period.
- **Clock skew**: only the server clock decides validity; the app shows the date the server returned, formatted in the device's time zone (« Expire le 10 mars 2027 »).
- **Revoke or regenerate while offline**: impossible (disabled with a calm line); the owner needs the network, so the link never stays alive after the owner believes it was cut.
- **Sign-out, another account, device wipe**: the link stays active (it is account data on the server); no device ever stores the URL, so there is nothing to wipe. After signing back in, the sheet shows the same URL again.
- **Two devices at once**: both show the same URL (it is recomputed, not stored). Regenerating on one device makes the other device's URL stale: its next status read shows the new URL; a copy made before that hands out the old URL, which answers the uniform 404.
- **Server secret absent or invalid** (`SHARE_LINK_SECRET` unset, empty, too short or not base64/base64url): sharing is **disabled**, never weakened — no link can be created or shown, every `/envies/` route answers the uniform 404, and the app says « Le partage par lien n'est pas activé sur ce serveur. ». The mention, the tab, « Je l'ai », the preview and the rest of Muni work as usual. There is no fallback to random tokens or to a built-in key.
- **Server secret rotated**: every existing link stops at once (the recomputed token no longer matches the stored hash); visitors get the uniform 404; the owner sees « Ce lien ne marche plus. » and regenerates. Restoring the previous secret brings back links that were not regenerated or stopped meanwhile.
- **Account deletion** (not a feature today): the share row is deleted with the user (`ON DELETE CASCADE`).
- **Huge wishlist**: the page lists at most 500 books (personal scale, research R11): the 500 added most recently, shown in title order; beyond that, a last line says « et {n} autres livres ».
- **Order on the page**: by title in French collation, then author, so the giver can scan it; the owner's preview uses the same order.
- **Messaging app link previews**: messengers may fetch the URL to build a preview; it sees only the display name in `<title>`, no image and no description (no Open Graph tags).
- **Visitor shares the link further**: anyone holding it sees the same read-only page until it expires or is regenerated; the sheet says « Toute personne qui a le lien voit ces livres. »
- **Visitor opens `/envies/{token}` on a device where the owner's Muni is installed**: the page is never stored in Cache Storage and does not touch the app's data.
- **Owner opens their own link while signed in**: they see the same anonymous page; the session cookie is ignored by the route.
- **Rate limit reached** (shared Wi-Fi, a messenger preview bot): 429 with `Retry-After: 60`, a calm page « Trop de visites d'un coup. Réessaie dans une minute. », decided before any token lookup.

## Requirements *(mandatory)*

### Functional Requirements

**Ownership mention « Pas encore chez moi »**

- **FR-001**: Books MUST carry an optional ownership mention « Pas encore chez moi », independent of the reading status (allowed with every status). Absent means « chez moi », which is the value of every existing book and of every row from older clients. Adding a book never sets it unless the owner asks.
- **FR-002**: The owner MUST be able to set the mention in one tap under a book just added in quick add (catalog hit, ISBN scan, title-only add), in the edit form, and from the row action sheet; offline included.
  *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: « in the edit form » is now « on the book's page »: « + Pas encore chez moi », behind « Autres… ».*
- **FR-003**: « Je l'ai » MUST clear the mention in one gesture from the « Pas chez moi » tab (swipe right and row action), from the book's read view, and from quick add when a searched or scanned book already carries it; each with an « Annuler » toast restoring the mention.
- **FR-004**: Setting or clearing the mention MUST change no other field (status, finish date, loan, recommender).
- **FR-005**: The mention MUST be shown on the read-view hero (chip), in quick-add rows of existing books (meta « Pas encore chez moi »), as a switch in the edit form, and in the row action sheet.
  *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: no switch in an edit form any more: on the page, the chip says it and « Je l'ai » clears it.*
- **FR-006**: Livres MUST offer a **Pas chez moi** tab listing every non-deleted book carrying the mention, any status, sorted by date added (newest first, the list's sort choices apply), with a calm empty state and the **Partager la liste** entry.
- **FR-007**: The mention MUST sync with per-field LWW like every item field, be optional on the wire, and never be part of a cross-field rule that a merge of independent fields could break.

**« Conseillé par »**

- **FR-008**: Books MUST show « Conseillé par » (the existing `recommendedBy` free text, ≤ 50 000 characters as today) as: a field in « L'essentiel » of the edit form; an optional field under a book just added in quick add (« Conseillé par… »); a line « Conseillé par {nom} » under the author line of the read-view hero. Suggestions come from names already used (existing `recommenders()`).
  *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: the field in « L'essentiel » is gone. On the page, the line « Conseillé par {nom} » is touched to change it (« + Conseillé par » when empty), in the small person sheet of 017. Films and series show the same line.*
- **FR-009**: Rows of the « Pas chez moi » tab MUST show the recommender in their meta line (« Delphine de Vigan · Conseillé par Camille »).
- **FR-010**: Every place that labels or displays the recommender, on every item type, MUST go through one recommender field component (`RecommenderField`) and one display helper (`recommenderLabel()`, with the field label helper beside it), so that 017 swaps them for its person field and person link without changing 018's screens; 018 adds no recommender storage. E2E specs read the wording through the same helpers, never a literal.
- **FR-039**: The recommender MUST read **« Conseillé par »** on every type that has it — books, films/séries, artistes and morceaux: the field label (`field.recommendedBy` « Conseillé par »), the list meta line (`list.meta.recommendedBy` « Conseillé par {name} ») and the read view's « Informations » row. No user-visible string keeps « Recommandé par » (owner answer 8).

**Share link — owner side**

- **FR-011**: The owner MUST be able to create a **single** private link for their « Pas chez moi » books from the tab (« Partager la liste ») and from Réglages › « Liste d'envies », choosing a display name (1–60 characters, prefilled « Mes envies de lecture »).
- **FR-012**: Showing, creating, regenerating, renaming and stopping the link MUST need the network; offline they are disabled with a calm line, and everything else (mention, tab, « Je l'ai », preview) works offline.
- **FR-013**: Whenever a link is active, **every signed-in device of the owner** MUST be able to show its URL and offer **Partager…** (Web Share API where available, as on iPhone) and **Copier**, with « Valable jusqu'au {date} ». The URL comes from the server for the owner's authenticated session (FR-019); the app keeps it in screen state only — never in IndexedDB, local storage, the outbox or synced item data.
- **FR-014**: The owner MUST be able to preview what visitors see (**Voir comme tes proches**), computed from local data with the same projection as the public page, offline included, with a note when local changes are not synced yet.
- **FR-015**: **Nouveau lien** (regenerate) and **Arrêter le partage** (revoke) MUST ask for confirmation stating that the current link stops working, and take effect on the server immediately: the old token answers the uniform 404 from the next request.
- **FR-016**: Every signed-in device MUST offer the same management actions (preview, rename, regenerate, stop) whichever device created the link; there is no « created elsewhere » state (owner answer 7).
- **FR-017**: When the link has expired, the app MUST say so calmly (« Ton lien a expiré le {date}. ») and offer **Générer un nouveau lien**; when it stopped because the server secret changed, the app says « Ce lien ne marche plus. » and offers the same action.

**Share link — token, storage, lifetime (security)**

- **FR-018**: The token MUST be derived on the server as `base64url(HMAC-SHA256(SHARE_LINK_SECRET, "muni/wishlist-share/v1" ‖ user id ‖ share id))` — 256 bits, 43 characters — where the share id is a fresh random UUID drawn from the server's CSPRNG at each create and regenerate. Nobody can compute or predict a token without the secret ([research R9](research.md#r9--copying-the-link-from-every-device-hmac-derived-token)).
- **FR-019**: The server MUST store only the share id and the SHA-256 hash of the token — never the token, a ciphertext of it, or the secret. The token MUST be sent only to the owner's authenticated session, in the answers of `/api/wishlist-share` (`GET` and `POST`, `Cache-Control: no-store`, network-only in the service worker), and MUST never be logged, stored server-side, written to IndexedDB, synced, or put in any URL other than the share URL itself.
- **FR-020**: Lookup MUST validate the token's format (43 base64url characters) before any database access, then hash it and match the hash by equality on a unique index, then recompute the expected token from the row (user id, share id) under the current secret and compare it to the presented one in constant time (`timingSafeEqual`); a mismatch answers the uniform 404. The answer MUST NOT depend on how close a presented token is to a valid one.
- **FR-021**: Regenerating or revoking MUST delete the old hash in the same transaction, so the old token behaves exactly like an unknown one. Only one link per account exists at any time.
- **FR-022**: A link MUST expire 3 calendar months after its creation or regeneration, computed on the server clock in UTC (same time of day, day clamped to the target month's last day). It is valid while server time < `expires_at`; at `expires_at` and after, every share route answers the uniform 404. Renaming never changes `expires_at`.
- **FR-023**: Owner endpoints MUST read and write only the session user's link; automated isolation tests MUST prove another account can neither read, rename, regenerate, revoke nor learn of it.

**Public page `/envies/{token}`**

- **FR-024**: The page MUST be rendered on the server from the owner's synced items in PostgreSQL: every non-deleted item carrying the mention whose type is in the wishlist types (books only in v1), showing per book: cover (through the share cover route), title, author, publisher and publication year, ISBN. The header shows the display name and the count with real plurals.
- **FR-025**: The page MUST NEVER contain the recommender, rating, private notes, status, any date, tags, series, mood, pace, loan, quotes, pages read, other lists or item types, library counts, the owner's email, item or user ids, or any other identifier that links back to the account. The data access MUST select only the allowed columns, and the projection's input type MUST only hold them.
- **FR-026**: The page MUST be strictly read-only: no form, no button that writes, no visitor endpoint that writes (no reservation), no cookie set or read, no script, no outbound link, and no resource from another origin.
- **FR-027**: Every answer under `/envies/` (200, 404, 429, image) MUST carry `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow, noarchive`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=()` and a strict CSP (pages: `default-src 'none'; img-src 'self'; style-src 'sha256-…'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`; images: `default-src 'none'`); HTML answers also carry `<meta name="robots" content="noindex, nofollow, noarchive">` and `<meta name="referrer" content="no-referrer">`.
- **FR-028**: Unknown, malformed, revoked, regenerated-away and expired tokens MUST get one uniform 404 (same status, body and headers) on the page and on the cover route.
- **FR-029**: The page and the cover route MUST be rate-limited per client IP bucket (existing `createRateLimiter` and `ipRateLimitKey`; page 60 requests and covers 600 requests per 15 minutes), checked before any token lookup; over the limit, 429 with `Retry-After: 60` and a uniform body.
- **FR-030**: Covers MUST be served by `/envies/{token}/cover?…` only for cover keys of books currently on that list, resolved by Muni's server through the existing cover resolver (cache first, the owner's miss budget); the visitor's browser never contacts a third party (X2).
- **FR-031**: The page MUST reflect the last synced state: a book marked « Je l'ai », deleted, or newly marked changes the page on the first request after the change reaches the server; the page works while every owner device is offline.
- **FR-032**: No tracking: no analytics, no view counter, no storage of visitor IPs or user agents beyond the in-memory rate-limit window, and the token never written to Muni's logs.
- **FR-033**: `/envies/` MUST be outside the app's session guard, MUST NOT load the Next client runtime (so it never registers the service worker), and `/envies/` and `/api/wishlist-share` MUST be network-only in the service worker (never written to Cache Storage).
- **FR-034**: Copy MUST be French, tutoiement toward the visitor, calm and gender-neutral; empty list: « Cette liste est vide pour l'instant. »; 404: « Cette liste n'existe pas ou n'est plus partagée. »

**Sync, migration, compatibility, scope**

- **FR-035**: The new item field MUST be optional on the items sync wire; rows without it read as « chez moi »; the server merge resolves it per field (merged fields derive from the wire schema).
- **FR-036**: The migration MUST be additive and safe while the previous release serves: a column with a constant default, a check that accepts every row old code writes, and a new table old code ignores; no data migration.
- **FR-037**: Signing out or wiping the device MUST NOT revoke the link; the device holds no copy of the URL, so there is nothing to wipe.
- **FR-038**: v1 covers books only. The mention MUST live on items with an allow-list of types, and the share link MUST NOT store an item type, so that films or music join later by extending the allow-list, the projection and the check, without a new table or a renamed field.

**Server secret `SHARE_LINK_SECRET` (owner answer 7)**

- **FR-040**: The server MUST read an optional environment variable `SHARE_LINK_SECRET`: at least 32 random bytes encoded in base64url or standard base64 (padding optional), i.e. at least 43 characters, decoded to bytes and used as the HMAC key; generated with `openssl rand -base64 32` or `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"` ([research R26](research.md#r26--the-server-secret-format-fail-closed-rotation-deploy-order)). It MUST serve no other purpose.
- **FR-041**: **Fail closed**: when the variable is unset, empty or invalid, sharing MUST be disabled — `GET /api/wishlist-share` answers `available: false` without any URL, `POST` and `PATCH` answer `503 { error: "sharing_unavailable" }` and write nothing, `DELETE` still works, every `/envies/` route answers the uniform 404 without a database lookup, and the app says « Le partage par lien n'est pas activé sur ce serveur. ». The server MUST never fall back to random-only tokens, a default key or any weaker mode. An invalid value MUST NOT stop the rest of the app: the server logs one line naming the variable and the reason, never the value.
- **FR-042**: Rotating the secret MUST invalidate every existing link: the public routes answer the uniform 404 (the recomputed token differs), and the owner status reports the link as no longer working (`state: "invalidated"`, no URL) so the app offers **Générer un nouveau lien**.
- **FR-043**: A deploy without the secret MUST stay green and safe: the production compose file passes `SHARE_LINK_SECRET` with an empty default (never a required-variable form), the app starts with sharing disabled, and `/api/health` is unaffected. The generic deploy guide, `deploy/env.example` and `.env.example` document the variable, its format, how to generate it, the rotation effect, and that it must be set **before** the deploy that enables sharing — with no host or server details.

### Key Entities

- **Mention « Pas encore chez moi »** (`item.notOwned`): a boolean on an item (books in v1), independent of status; true = on the wishlist.
- **Recommender** (`item.recommendedBy`): existing free text, surfaced on books and labelled « Conseillé par » on every type; becomes a Personne link with 017.
- **Lien de partage** (`wishlist_shares` row, server only): one per account — random share id, token hash, display name, creation and expiry instants. Never synced to devices; no device stores the URL; the server recomputes the token from the share id and `SHARE_LINK_SECRET` for the owner's session.
- **Server secret** (`SHARE_LINK_SECRET`, deployment configuration, never in the database): the HMAC key from which every token is derived; absent means sharing is off.
- **Entrée publique** *(derived, never stored)*: the allow-listed projection of a wishlisted item shown on the public page and in the owner's preview.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Marking a book « Pas encore chez moi » takes **1 tap** after its quick add (catalog hit, ISBN scan or title-only); « Je l'ai » takes **1 gesture** from the tab, the read view, or a quick-add scan of a wishlisted book (e2e counts the actions).
- **SC-002**: **100 %** of `/envies/` answers (200, 404, 429, image) carry the exact headers of FR-027 (integration on the route handlers and e2e against the production build).
- **SC-003**: **0** private values on the public page: with a wishlisted book whose every private field holds a distinctive marker, plus other item types and the owner's email in the database, the HTML contains **none** of the markers (integration); the projection's keys equal the allow-list exactly (unit).
- **SC-004**: Loading the public page in a browser makes **0** requests to another origin and sends **0** `Referer` headers carrying the token; the HTML has **0** `<script>`, **0** `<form>` and **0** `<a href>` elements (e2e request log and DOM checks).
- **SC-005**: After revocation, regeneration or expiry, the old token gets the 404 on the **very next** request, and the 404 answers for unknown, malformed, revoked and expired tokens are **byte-identical** in status, headers (except `Date`) and body (integration with an injected clock).
- **SC-006**: Expiry boundary: with the server clock at `expires_at − 1 ms` the page answers 200, at `expires_at` it answers 404; `expires_at` for 30 Nov 10:00 UTC is 28 Feb 10:00 UTC (unit + integration).
- **SC-007**: After visiting the page in a browser where the app's service worker is installed, Cache Storage holds **0** entries whose URL contains `/envies/`; in a fresh browser the page leaves **0** service-worker registrations (e2e).
- **SC-008**: A book marked « Je l'ai » is absent from the public page on the **first** load after the device's push succeeds (e2e waits for the push signal, then reloads).
- **SC-009**: The database, the captured server logs and the owner device's IndexedDB contain the raw token **0** times after create, status reads, view and regenerate (integration searches every `wishlist_shares` column and the captured log lines; e2e dumps every IndexedDB store and `localStorage`); every `/api/wishlist-share` answer carries `Cache-Control: no-store`.
- **SC-010**: The 61st page request (or 601st cover request) from one IP bucket within 15 minutes gets 429, before any database access (integration with an injected clock and a spy repository).
- **SC-011**: Isolation: user B gets no data about user A's link from any owner endpoint, and B's session adds nothing to what an anonymous visitor sees on A's page (integration).
- **SC-012**: With the network cut, marking, « Je l'ai », the tab and the preview work and survive a reload (e2e offline).
- **SC-013**: The page answers in **< 300 ms** server time with 300 wishlisted books, and its HTML weighs **< 60 KB** for 100 books, covers excluded (integration benchmark).
- **SC-014**: A link created on one device is shown and copied on a **second** signed-in device in **0** extra steps beyond opening the sheet, and both devices show the **same** URL (e2e with two contexts of the same account).
- **SC-015**: Fail closed: with `SHARE_LINK_SECRET` unset, empty or invalid, **0** share rows are created (`POST` → 503), **0** URLs are returned, **100 %** of `/envies/` answers are the uniform 404 with **0** database lookups, and the rest of the API answers as usual (integration with a spy repository; unit on config parsing).
- **SC-016**: Rotation: after the server restarts with a new secret, **100 %** of links created before answer the uniform 404 and the owner status reports `invalidated` without a URL; a link generated after the rotation answers 200 (integration with two deriver instances).
- **SC-017**: `fr.json` holds **0** values containing « Recommandé par »; the recommender reads « Conseillé par » on a book, a film, an artist and a track (unit on i18n and the read model; the existing capture e2e reads the label through the shared helper).

## Assumptions

- 016 (quick add, read and edit views, list tabs and Filtres, cover proxy, security headers, service worker rules) is on `main` — it is.
- One owner, a few hundred books on the wishlist at most; one link per account.
- The deployment sits behind one trusted reverse proxy (`TRUST_PROXY`) so per-IP limits see the client address; without it, every visitor shares one bucket.
- Production gets `SHARE_LINK_SECRET` in the stack's `.env` **before** the deploy that enables sharing; until then the feature ships switched off and every deploy stays green ([plan § Deploy prerequisite](plan.md#deploy-prerequisite-share_link_secret)).
- The secret lives only in the deployment configuration, never in the database, so a database dump or a nightly backup alone reveals no link.
- French UI; terms: **Pas encore chez moi**, **Pas chez moi** (tab), **Je l'ai**, **Conseillé par**, **Partager la liste**, **Liste d'envies** (Réglages), **Voir comme tes proches**, **Nouveau lien**, **Générer un nouveau lien**, **Arrêter le partage**.

## Out of Scope (v1)

- Gift reservation or any visitor write (owner decision 1).
- Outbound links to bookshops or any other site (owner decision 2).
- A note per book for the giver (owner decision 5).
- Several links or audiences (owner decision 6).
- Films, séries, music on the wishlist (owner decision 4; the model is ready).
- Notifying the owner of visits, view counts, or the visitors' identity.
- Price, availability or purchase tracking; a « reçu en cadeau » history.
- Sharing anything other than the wishlist (reading lists, souvenirs, stats).
- Graceful secret rotation with several active keys (rotation stops every link; the owner regenerates).

## References

- [002 Books](../002-books-library/spec.md) — catalog, scan, dedupe, loans
- [016 Refonte « Aube »](../016-refonte-aube/spec.md) — quick add, read view, lists, covers (X2), security headers
- [017 Personnes & Lieux](../017-personnes-lieux/spec.md) — the recommender becomes a Personne; its labels follow the « Conseillé par » wording locked here
- [Constitution](../../.specify/memory/constitution.md)
