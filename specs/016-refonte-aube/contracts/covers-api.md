# Contract: Covers API (server cover proxy)

**Applies to**: FR-037–FR-040, SC-007, SC-009. Decision record: [research.md R10](../research.md#r10--covers-server-proxy-server-cache-client-placeholder). Privacy rule **X2**: the client never calls a third party; only the app server talks to Open Library and Wikimedia.

## Routes

| Method | Path | Query | Auth |
|---|---|---|---|
| GET | `/api/covers/book` | at least one of `olcover`, `isbn`, `work`; `size=s\|m` (default `s`) | session cookie (401 otherwise); no Origin check on GET (2026-11-10 incident) |
| GET | `/api/covers/movie` | at least one of `qid`, `imdb`; `size=s\|m` (default `s`) | session cookie |

**Key validation** (400 `{ "error": "invalid_key" }` when no valid key remains):

| Param | Format | Example |
|---|---|---|
| `olcover` | positive integer (Open Library cover id) | `olcover=12547191` |
| `isbn` | ISBN-10 or ISBN-13, hyphens stripped, checksum valid (`src/domain/isbn.ts`) | `isbn=9782246831457` |
| `work` | `^OL\d+W$` | `work=OL20893680W` |
| `qid` | `^Q\d+$` | `qid=Q96060370` |
| `imdb` | `^tt\d{7,9}$` (`src/domain/imdb.ts`) | `imdb=tt17009710` |

Unknown parameters are ignored. URLs, hostnames or file names are **never** accepted from the client.

**Client URL builder** (pure, `src/application/covers/cover-path.ts`): items → books `work` + `isbn` when present, films/series `imdb`; catalog hits → `coverKey` (`olcover:{cover_i}` for books, `qid:{wikidataId}` for films). Parameters are emitted in a fixed order so equal keys give equal URLs (cache hits).

## Responses

| Status | When | Body | Headers |
|---|---|---|---|
| 200 | cover found (cached or fetched) | image bytes | `Content-Type: image/jpeg\|png\|webp`, `Cache-Control: private, max-age=604800, stale-while-revalidate=2592000`, `ETag` (SHA-256 of bytes), `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'` |
| 304 | `If-None-Match` matches | — | same caching headers |
| 404 | provider has no cover for the key | `{ "error": "no_cover" }` | `Cache-Control: private, max-age=86400` |
| 400 | no valid key | `{ "error": "invalid_key" }` | `no-store` |
| 401 | no session | — | `no-store` |
| 429 | per-user miss budget exceeded (cache misses only; hits are never limited) | `{ "error": "rate_limited" }` | `Retry-After: 60`, `no-store` |
| 502 | upstream error, timeout, oversize or invalid image | `{ "error": "provider_error" }` | `Retry-After: 300`, `no-store` |

The client treats every non-200 the same way: keep the placeholder. Only 200 responses are cached by the service worker.

## Sizes

| `size` | Use | Open Library | Commons |
|---|---|---|---|
| `s` | rows, quick-add results, En cours cards (34–60 px wide at up to 3×) | `-M.jpg` (~180 px wide) | `Special:FilePath/{file}?width=180` |
| `m` | detail hero (92 px at up to 3×) | `-L.jpg` | `Special:FilePath/{file}?width=360` |

## Resolution (server, `src/application/covers/resolve-cover.ts`)

**Book** — first match wins:
1. `olcover` → image `https://covers.openlibrary.org/b/id/{olcover}-{M|L}.jpg?default=false`.
2. `isbn` → `https://openlibrary.org/isbn/{isbn}.json` → first of `covers[]` (positive ids only) → step 1.
3. `work` → `https://openlibrary.org/works/{work}.json` → first of `covers[]` → step 1.
4. none → `none`.

Cover-id image URLs are used rather than `/b/isbn/…` image URLs because Open Library rate-limits non-id cover URLs per IP. JSON lookups (steps 2–3) are cached in `catalog_cache` (provider `openlibrary-cover`, TTL 30 days; empty results 7 days).

**Movie** — first match wins:
1. `qid` → entity via the existing Wikidata adapter (`wbgetentities`, cached) → claim **P3383** (film poster), else **P18** (image) → Commons file name.
2. `imdb` → `https://www.wikidata.org/w/api.php?action=query&list=search&srsearch=haswbstatement:P345={imdb}` → first QID → step 1.
3. file → `https://commons.wikimedia.org/wiki/Special:FilePath/{encoded file}?width={180|360}` (redirects to `upload.wikimedia.org`).
4. none → `none`.

## Upstream fetching rules

- Host allowlist: `covers.openlibrary.org`, `openlibrary.org`, `archive.org` and `*.archive.org` (cover redirects), `www.wikidata.org`, `commons.wikimedia.org`, `upload.wikimedia.org`. A redirect to any other host aborts (502).
- At most 3 redirects; 5 s timeout per request; at most 4 concurrent upstream fetches per provider (in-process semaphore); concurrent requests for the same canonical key share one fetch (in-flight map).
- Response body limit **2 MB** (stream aborted beyond); accepted types JPEG, PNG, WebP verified by magic bytes, not only `Content-Type`; SVG, GIF and anything else refused.
- No cookies, no user identifier, no referrer; `User-Agent` is the generic app identifier already used by the catalog adapters.
- Per-user miss budget: 120 upstream resolutions per user per 10 minutes (in-memory token bucket; self-hosted single instance).

## Server cache (`cover_cache`, migration `0022_cover_cache.ts`)

| Column | Type | Notes |
|---|---|---|
| `cache_key` | text PK | canonical: `book\|olcover=…\|isbn=…\|work=…\|s` (absent params omitted) |
| `status` | text | `ok` \| `none` (CHECK) |
| `content_type` | text null | required when `ok` |
| `bytes` | bytea null | required when `ok`; ≤ 2 MB (CHECK on `octet_length`) |
| `byte_size` | integer | 0 for `none` |
| `etag` | text null | SHA-256 hex of bytes |
| `fetched_at` | timestamptz | |
| `last_access_at` | timestamptz | updated at most once per hour per key |

Indexes: `last_access_at` (eviction). **Not per user**: rows hold public catalog images keyed by public identifiers; no `user_id`, no link to any user row.

Policy:
- `ok` rows are served while younger than **90 days**; older rows are refreshed on access (stale row served if the refresh fails).
- `none` rows expire after **7 days**; upstream failures (502) are **not** cached.
- Size cap **512 MB** (config `COVER_CACHE_MAX_BYTES`): after an insert that exceeds it, delete least-recently-accessed rows until below 90 % of the cap.

Port: `src/application/ports/cover-store.ts` (`get(key)`, `put(entry)`, `touch(key)`, `evictToFit(maxBytes)`); adapter `src/adapters/postgres/cover-store.ts`; fetchers `src/adapters/open-library/cover-fetcher.ts`, `src/adapters/wikidata/poster-fetcher.ts`.

## Client caching and placeholder

- Service worker (`src/app/sw.ts`): a runtime route for same-origin `GET /api/covers/*`, **CacheFirst**, cache `muni-covers`, `maxEntries: 1500`, `maxAgeSeconds: 90 days`, cacheable statuses `[200]`, registered **before** `defaultCache`.
- Sign-out deletes the `muni-covers` cache (`caches.delete`) before redirecting to `/sign-in`.
- `Cover` component: fixed 2:3 box; renders the placeholder immediately; sets `<img loading="lazy" decoding="async" alt="">` (the title is always next to it) and fades it in on `load`; on `error` keeps the placeholder. No request when `coverPathFor` returns `null`.
- Placeholder: domain colour fill, inset spine shadow, title in Gabarito 700 (2–4 lines, clipped), text colour per [design spec § 3.4](../../../docs/design-specification.md); `aria-hidden="true"`.

## Tests

- Unit: key validation and canonicalisation; `coverPathFor` for items and hits; resolution order with fake fetchers (olcover → isbn → work; P3383 → P18); magic-byte check; size limit; redirect allowlist; cache policy (fresh, stale refresh, `none` expiry, eviction).
- Integration: route 401 without session; 400 on invalid key; 200 + ETag + 304; 404 cached `none`; no `user_id` stored.
- E2E: catalog-added book shows its cover from `/api/covers/book` (upstream mocked at the server boundary); offline reload shows it from cache; request log contains only the app origin (SC-007).
