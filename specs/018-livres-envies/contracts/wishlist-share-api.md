# Contract: wishlist share link — owner API and public routes

**Applies to**: FR-011–FR-034, FR-037, FR-038. Owner endpoints follow the existing API rules (session cookie; `isSameOriginRequest` on writes; **no Origin check on GET**, 2026-11-10 incident). Public routes need no session and ignore cookies.

---

## Owner API — `/api/wishlist-share`

All answers: `Cache-Control: no-store`, JSON. Network-only in the service worker (`PRIVATE_API_PREFIXES`).

| Method | Body | Auth | Success | Errors |
|---|---|---|---|---|
| `GET` | — | session | `200 { share: ShareStatus \| null }` | `401` |
| `POST` | `{ displayName: string }` | session + same origin | `201 { share: ShareStatus, url: string }` — creates, or **regenerates** when a link exists (old hash deleted in the same transaction) | `401`, `403`, `400` (invalid JSON), `422 { error: "invalid_display_name" }`, `429 { error: "rate_limited" }` |
| `PATCH` | `{ displayName: string }` | session + same origin | `200 { share: ShareStatus }` (expiry unchanged) | `401`, `403`, `404 { error: "no_share" }`, `422` |
| `DELETE` | — | session + same origin | `204` (idempotent: also when no link) | `401`, `403` |

```ts
type ShareStatus = {
  displayName: string;
  createdAt: string;   // ISO 8601 UTC, creation or last regeneration
  expiresAt: string;   // ISO 8601 UTC, createdAt + 3 calendar months
  active: boolean;     // server now < expiresAt
};
```

- `url` = `APP_URL` + `/envies/` + token; it appears **only** in the `POST` answer. No endpoint ever returns the token, the hash or the share id afterwards.
- `displayName`: trimmed, 1–60 characters (`normalizeDisplayName`), else 422.
- `POST` is limited to **10 per user per hour** (in-memory `createRateLimiter`, key = user id) so a loop cannot churn links.
- Every operation is scoped to the session user; there is no way to address another user's link.

## Public page — `GET /envies/{token}`

Route Handler `src/app/envies/[token]/route.ts` (no React page, no client runtime). Order of checks:

1. **Rate limit** (page limiter, 60 / 15 min per `ipRateLimitKey(clientIp)` or the shared `"unknown"` bucket) → `429`.
2. **Format** `isShareTokenFormat` (43 base64url characters) → else uniform `404`, no database access.
3. **Lookup** `findByTokenHash(sha256(token))` → none → uniform `404`.
4. **Expiry** server now (UTC) `< expires_at` → else uniform `404`.
5. **Read** `listForShare(userId, WISHLIST_ITEM_TYPES, 500)` (only `WishlistSource` columns) → project, sort, render → `200 text/html; charset=utf-8`.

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
2. Same format, lookup and expiry checks as the page → uniform `404`.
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

One constant document and header set for: malformed token, unknown token, revoked token, regenerated-away token, expired token, cover key not on the list, cover with no image. Body: the page shell with « Cette liste n'existe pas ou n'est plus partagée. » (`<title>Muni</title>`). Byte-identical across cases (SC-005); only `Date` differs.

## 429

« Trop de visites d'un coup. Réessaie dans une minute. » on pages; empty body on images. Decided before any parsing or lookup.

## Logging

Handlers never log the request path or the token. An unexpected error is logged as `share route error` with the path redacted to `/envies/…` and no query string.

## Tests

- Unit `tests/unit/wishlist/share-domain.test.ts`: token format (43 base64url ok; 42, 44, `+`, `/`, `=` and spaces rejected); `addCalendarMonthsUtc` (30 Nov → 28 Feb, 30 Nov 2027 → 29 Feb 2028, 31 Aug → 30 Nov, time of day kept, month and year rollover); `isShareActive` at `expiresAt − 1 ms` true and at `expiresAt` false; display name trim and bounds; projection keys pinned; sort by French collation.
- Unit `tests/unit/wishlist/wishlist-share-service.test.ts` (in-memory repository, fake clock, fake token generator): create stores only the hash; regenerate replaces hash, id, created and expiry in one call; rename keeps expiry; revoke idempotent; `resolvePublic` null for malformed (no repository call), unknown, expired; cover key outside the list → null; status never exposes hash or token.
- Unit `tests/unit/wishlist/render-wishlist-page.test.ts`: escaping of `<script>`, quotes and ampersands in titles, authors and display name; no `<script`, `<form`, `<a `, `<link`, `style=` in the output; plurals « 0 livre », « 1 livre », « 2 livres »; « et {n} autres livres »; the CSP hash constant equals the SHA-256 of the stylesheet.
- Integration `tests/integration/wishlist-share-routes.test.ts` (test database, injected clock, captured logger): owner endpoints (401 without session; 403 cross-origin writes; GET has no Origin check; create → 201 with `url`; GET never returns url or hash; 10 POST per hour then 429); isolation (user B cannot read, rename, regenerate or revoke A's link; B's session on A's URL gets the anonymous page); public page 200 with only allowed fields — a book whose recommender, notes, rating, tags, loan, quotes and status hold markers, plus a movie and a shopping item carrying markers and the owner's email: none of the markers in the HTML; « Je l'ai » pushed through `/api/sync/push` removes the book on the next GET; deleted book absent; exact headers on 200/404/429/image; byte-identical 404s for malformed, unknown, revoked, regenerated-away and expired tokens; boundary at `expiresAt − 1 ms` (200) and `expiresAt` (404); cover of a listed book 200, of an unlisted ISBN 404; page rate limit 429 at the 61st request with zero repository calls; raw token absent from every `wishlist_shares` column and from captured logs; benchmark 300 books < 300 ms and 100-book HTML < 60 KB.
- E2E: see [tasks.md](../tasks.md) (T1839, T1840).
