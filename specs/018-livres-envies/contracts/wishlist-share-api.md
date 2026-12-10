# Contract: wishlist share link — owner API and public routes

**Applies to**: FR-011–FR-034, FR-037, FR-038, FR-040–FR-043. Owner endpoints follow the existing API rules (session cookie; `isSameOriginRequest` on writes; **no Origin check on GET**, 2026-11-10 incident). Public routes need no session and ignore cookies.

Tokens are derived, never stored: `token = base64url(HMAC-SHA256(SHARE_LINK_SECRET, "muni/wishlist-share/v1" ‖ 0x00 ‖ userId ‖ 0x00 ‖ shareId))` ([research R8–R9](../research.md#r9--copying-the-link-from-every-device-hmac-derived-token)). Without a valid `SHARE_LINK_SECRET`, sharing is **disabled** (fail closed, [R26](../research.md#r26--the-server-secret-format-fail-closed-rotation-deploy-order)).

---

## Owner API — `/api/wishlist-share`

All answers: `Cache-Control: no-store`, `application/json`, no CORS header. Network-only in the service worker (`PRIVATE_API_PREFIXES`). The handler never logs a request or response body.

| Method | Body | Auth | Success | Errors |
|---|---|---|---|---|
| `GET` | — | session | `200 ShareAnswer` | `401` |
| `POST` | `{ displayName: string }` | session + same origin | `201 ShareAnswer` with an `active` share and its `url` — creates, or **regenerates** when a link exists (new share id, old hash deleted in the same transaction) | `401`, `403`, `400` (invalid JSON), `422 { error: "invalid_display_name" }`, `429 { error: "rate_limited" }`, `503 { error: "sharing_unavailable" }` (disabled; nothing written) |
| `PATCH` | `{ displayName: string }` | session + same origin | `200 ShareAnswer` (expiry unchanged) | `401`, `403`, `404 { error: "no_share" }`, `422`, `503 { error: "sharing_unavailable" }` |
| `DELETE` | — | session + same origin | `204` (idempotent: also when no link; **also when disabled**) | `401`, `403` |

```ts
type ShareAnswer = {
  available: boolean;          // false: no valid SHARE_LINK_SECRET on this server
  share: ShareStatus | null;   // null: no link
};

type ShareStatus = {
  displayName: string;
  createdAt: string;           // ISO 8601 UTC, creation or last regeneration
  expiresAt: string;           // ISO 8601 UTC, createdAt + 3 calendar months
  state: "active" | "expired" | "invalidated";
  //  active:      server now < expiresAt and the stored hash matches the recomputed token
  //  expired:     server now ≥ expiresAt
  //  invalidated: the stored hash no longer matches (the secret was rotated); only when available
  url?: string;                // APP_URL + "/envies/" + token; present iff available && state === "active"
};
```

- `url` is the only place a token leaves the server, and only to the owner's session, in the `GET` and `POST` answers. Any signed-in device of the owner gets the same URL (owner answer 7). No endpoint ever returns the hash or the share id.
- Disabled (`available: false`): `share`, if a row exists, carries a date-based `state` (`active` or `expired`, never `invalidated`, since nothing can be recomputed) and **no** `url`.
- `displayName`: trimmed, 1–60 characters (`normalizeDisplayName`), else 422.
- `POST` is limited to **10 per user per hour** (in-memory `createRateLimiter`, key = user id) so a loop cannot churn links.
- Every operation is scoped to the session user; there is no way to address another user's link.
- Why `GET` may carry the token without an Origin check: the session cookie is `HttpOnly; SameSite=Lax` (no session on cross-site fetches), no CORS header lets another origin read the answer, `nosniff` + JSON prevents script inclusion, and `no-store` keeps it out of every cache ([R16](../research.md#r16--token-in-the-path-where-it-can-still-appear)).

## Public page — `GET /envies/{token}`

Route Handler `src/app/envies/[token]/route.ts` (no React page, no client runtime). Order of checks:

1. **Rate limit** (page limiter, 60 / 15 min per `ipRateLimitKey(clientIp)` or the shared `"unknown"` bucket) → `429`.
2. **Sharing enabled** (a `ShareTokenDeriver` exists) → else uniform `404`, no database access.
3. **Format** `isShareTokenFormat` (43 base64url characters) → else uniform `404`, no database access.
4. **Lookup** `findByTokenHash(sha256(token))` → none → uniform `404`.
5. **Recompute** `deriver.matches(token, row.userId, row.id)` (`timingSafeEqual`) → mismatch (secret rotated, forged row) → uniform `404`.
6. **Expiry** server now (UTC) `< expires_at` → else uniform `404`.
7. **Read** `listForShare(userId, WISHLIST_ITEM_TYPES, 500)` (only `WishlistSource` columns) → project, sort, render → `200 text/html; charset=utf-8`.

Other methods: `405` with the same headers. The session cookie is never read; no cookie is set.

### 200 document (structure, French copy in [ui-routes.md](ui-routes.md#public-page-envies-token))

```html
<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow, noarchive">
  <meta name="referrer" content="no-referrer">
  <title>{displayName}</title>
  <style>/* constant stylesheet, hash in the CSP */</style>
</head>
<body>
  <main>
    <h1>{displayName}</h1>
    <p>{n} livres · {intro}</p>
    <ul>
      <li>
        <img src="/envies/{token}/cover?isbn=…&work=…&size=s" alt="" width="56" height="84">
        <h2>{title}</h2> <p>{author}</p> <p>{publisher} · {year}</p> <p>ISBN {isbn}</p>
      </li>
      …
    </ul>
    <p>{footer}</p>
  </main>
</body>
</html>
```

- Every interpolated value is HTML-escaped (`& < > " '`); attribute values are quoted.
- No `<script>`, no `<form>`, no `<a href>`, no `<link>`, no Open Graph tags, no external URL, no inline event handler, no `style` attribute.
- An entry without a cover key renders a livre-coloured placeholder (CSS only) and makes no image request.

## Public cover — `GET /envies/{token}/cover?isbn=…&work=…&size=s|m`

1. Rate limit (cover limiter, 600 / 15 min per bucket) → `429`.
2. Same enabled, format, lookup, recompute and expiry checks as the page → uniform `404`.
3. `parseBookCoverKey(searchParams)`; the key must equal the cover key of an entry currently on this list → else uniform `404`.
4. `resolveCover(key, "share:" + shareId)` (cache first, budget separate from the owner's): `ok` → `200` image bytes; `none` → uniform `404`; `rate_limited` → `429`; `provider_error` → `502` (empty body).

## Headers on every `/envies/*` answer

From `shareSecurityHeaders(kind)` in `src/composition/security-headers.ts`, set by the handlers **and** by a `next.config.ts` `headers()` entry for `/envies/:path*` placed after the global `/:path*` entry (the later entry wins for the same key):

| Header | Page (200, 404, 405, 429) | Image (200, 404, 429, 502) |
|---|---|---|
| `Cache-Control` | `no-store` | `no-store` |
| `Referrer-Policy` | `no-referrer` | `no-referrer` |
| `X-Robots-Tag` | `noindex, nofollow, noarchive` | `noindex, nofollow, noarchive` |
| `Content-Security-Policy` | `default-src 'none'; img-src 'self'; style-src 'sha256-{hash}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` | `default-src 'none'` |
| `X-Frame-Options` | `DENY` | `DENY` |
| `X-Content-Type-Options` | `nosniff` | `nosniff` |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=()` | same |
| `Retry-After` | `60` on 429 only | `60` on 429, `300` on 502 |
| `Set-Cookie` | never | never |

`Strict-Transport-Security` keeps coming from the global entry in production.

## Uniform 404

One constant document and header set for: sharing disabled (no valid secret), malformed token, unknown token, revoked token, regenerated-away token, expired token, token invalidated by a secret rotation, cover key not on the list, cover with no image. Body: the page shell with « Cette liste n'existe pas ou n'est plus partagée. » (`<title>Muni</title>`). Byte-identical across cases (SC-005); only `Date` differs.

## 429

« Trop de visites d'un coup. Réessaie dans une minute. » on pages; empty body on images. Decided before any parsing or lookup.

## Logging

Handlers never log the request path or the token. An unexpected error is logged as `share route error` with the path redacted to `/envies/…` and no query string. The owner API never logs bodies (the `url` field carries the token). At start-up, the composition root logs once `wishlist sharing disabled: SHARE_LINK_SECRET is not set` or `… is invalid (needs at least 32 random bytes, base64 or base64url)` — never the value.

## Tests

- Unit `tests/unit/wishlist/share-domain.test.ts`: token format (43 base64url ok; 42, 44, `+`, `/`, `=` and spaces rejected); `shareTokenMessage` bytes (context, separators, UTF-8; distinct for swapped or concatenation-ambiguous inputs); `addCalendarMonthsUtc` (30 Nov → 28 Feb, 30 Nov 2027 → 29 Feb 2028, 31 Aug → 30 Nov, time of day kept, month and year rollover); `isShareActive` at `expiresAt − 1 ms` true and at `expiresAt` false; display name trim and bounds; projection keys pinned; sort by French collation.
- Unit `tests/unit/wishlist/share-token-deriver.test.ts` (node adapter): RFC 4231 HMAC-SHA256 test vector through the adapter's primitive; output is 43 base64url characters and passes `isShareTokenFormat`; deterministic for the same key, user and share id; differs when any of the three changes; `matches` true for the derived token, false for a one-character change and for another key; never throws on a well-formed foreign token.
- Unit `tests/unit/config.test.ts` (extend): `SHARE_LINK_SECRET` unset and empty → `{ enabled: false, reason: "unset" }`; `randomBytes(32)` as base64url (43) and as standard base64 with `+`, `/`, `=` (44) → enabled with a 32-byte key; 42 characters, 31 decoded bytes, a value stripped by `tr -d '/+='`, spaces, non-base64 characters → `{ enabled: false, reason: "invalid" }` and **no** thrown error; the thrown or returned errors and warnings never contain the value.
- Unit `tests/unit/wishlist/wishlist-share-service.test.ts` (in-memory repository, fake clock, real hash, real deriver with a test key): create stores only the id and the hash and returns the URL; status returns the **same** URL on every call (recomputed); regenerate replaces id, hash, created and expiry in one call and changes the URL; rename keeps expiry and URL; revoke idempotent; status never exposes hash or share id; **disabled** (no deriver): status `available: false` without `url`, create and rename → `sharing_unavailable` with zero repository writes, revoke works, `resolvePublic` null with zero repository calls; **rotation** (a second deriver with another key over the same repository): status `invalidated` without `url`, `resolvePublic` of the old token null, a regenerated link resolves; `resolvePublic` null for malformed (no repository call), unknown, hash-matching row whose recomputed token differs (forged row), expired; cover key outside the list → null.
- Unit `tests/unit/wishlist/render-wishlist-page.test.ts`: escaping of `<script>`, quotes and ampersands in titles, authors and display name; no `<script`, `<form`, `<a `, `<link`, `style=` in the output; plurals « 0 livre », « 1 livre », « 2 livres »; « et {n} autres livres »; the CSP hash constant equals the SHA-256 of the stylesheet.
- Integration `tests/integration/wishlist-share-routes.test.ts` (test database, injected clock, captured logger, injected deriver): owner endpoints (401 without session; 403 cross-origin writes; GET has no Origin check; create → 201 with `url`; GET returns the same `url` from a second session of the same user; GET never returns the hash or the share id; `no-store` on every answer; 10 POST per hour then 429); disabled server (no deriver): GET `available: false` without `url`, POST and PATCH 503 with no row written, DELETE 204, page and cover uniform 404 with zero repository calls (SC-015); rotation: a link created under key A, routes rebuilt with key B → page 404, GET `invalidated` without `url`, POST then works under B (SC-016); isolation (user B cannot read, rename, regenerate or revoke A's link; B's session on A's URL gets the anonymous page); public page 200 with only allowed fields — a book whose recommender, notes, rating, tags, loan, quotes and status hold markers, plus a movie and a shopping item carrying markers and the owner's email: none of the markers in the HTML; « Je l'ai » pushed through `/api/sync/push` removes the book on the next GET; deleted book absent; exact headers on 200/404/429/image; byte-identical 404s for malformed, unknown, revoked, regenerated-away and expired tokens; boundary at `expiresAt − 1 ms` (200) and `expiresAt` (404); cover of a listed book 200, of an unlisted ISBN 404; page rate limit 429 at the 61st request with zero repository calls; raw token absent from every `wishlist_shares` column and from captured logs after create, several GETs, a page view and a regenerate; benchmark 300 books < 300 ms and 100-book HTML < 60 KB.
- Unit `tests/unit/deploy-config.test.ts`: `deploy/docker-compose.yml` passes `SHARE_LINK_SECRET: ${SHARE_LINK_SECRET:-}` to the app service only (not to `migrate`), never the `:?` form; `deploy/env.example` and `.env.example` list `SHARE_LINK_SECRET=` with an empty value and a generation comment.
- E2E: see [tasks.md](../tasks.md) (T1839, T1840).
