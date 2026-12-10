# Muni

**Muni** is an offline-first life companion PWA — a mobile-first second brain for what you read, watch, listen to, cook, practise, grow and live, synced across phone and desktop. The name comes from **Muninn**, Odin's raven of memory.

Capture in a few taps, browse and update everything offline, and changes sync when you're back online. The UI is **French** (i18n message catalog); this README is in English.

## Getting started

- [docs/GETTING-STARTED.md](docs/GETTING-STARTED.md) — run locally (Docker Postgres, Mailpit sign-in, migrations)
- [docs/dev-tooling.md](docs/dev-tooling.md) — deterministic scripts for serving, e2e runs, screenshots, branch integration and scaffolding
- [Spec Kit workflow](.github/CONTRIBUTING.md) — new features

## What's inside

**Aujourd'hui** — the home screen: what's in progress, your week in one sentence, an idea for today, a quote you kept, and « Ce jour-là » (a souvenir from the same day in past years).

**Bibliothèque** — typed lists with quick capture, search, ratings and bulk actions:

| Area | Highlights | Spec |
| ---- | ---------- | ---- |
| Books | Reading status and pages, quotes, lending, barcode scan, Open Library catalog | [002](specs/002-books-library/spec.md) |
| Films & TV | Watch status, episodes, quotes, streaming availability, Wikidata / IMDb catalog | [003](specs/003-films-tv-library/spec.md) |
| Music | Artists and tracks, MusicBrainz search, Spotify / SoundCloud links | [004](specs/004-music-artists-tracks/spec.md) |
| Recipes | Ingredients, steps, cookbook citations, « cooked » history | [010](specs/010-recipe-source-book/spec.md) |
| Shopping | Fast capture, check-off | [001](specs/001-typed-lists-companion/spec.md) |

**Practice and growth** — fitness sessions and progression ([008](specs/008-fitness-training/spec.md)), music practice: compositions, DJ sets and instruments ([012](specs/012-music-practice/spec.md)), plants and garden ([013](specs/013-plants-garden/spec.md)).

**Souvenirs & progression** — souvenirs linked to anything, a life timeline (« Fil de vie »), goals with progress, earned réalisations and quiet celebrations ([015](specs/015-memories-growth/spec.md)); periodic recaps ([011](specs/011-periodic-recap/spec.md)) and forward-looking suggestions ([014](specs/014-activity-suggestions/spec.md)).

**Design** — the « Aube » identity and navigation ([016](specs/016-refonte-aube/spec.md)). Planned next: people and places with backlinks ([017](specs/017-personnes-lieux/spec.md)).

Covers come from the catalogs through the server, which caches them, so your device never talks to third parties.

## Install as an app

Muni is a PWA: on Android or desktop Chrome use « Installer l'application », on iPhone Safari's Share → « Sur l'écran d'accueil ». After the first sign-in it works fully offline; an expired session never blocks local data. It updates itself on each launch, and a « Nouvelle version » bar offers a reload when a new version lands while it is open.

## Privacy and security

- **Your data, your server** — IndexedDB on the device is the source of truth for the UI, synced to a self-hosted PostgreSQL. No BaaS, no analytics, no tracking (checked in CI).
- **Sign-in** — email magic link (SMTP) or Google. Account creation can be limited to a list of addresses (`ALLOWED_EMAILS`); link requests are rate-limited; the emailed link opens a confirmation page, so mail scanners can't use it up and you see which account you're entering. The same email carries a six-digit code to type on the sign-in screen, so the app installed on an iPhone home screen (which keeps its cookies apart from Safari, where links open) signs in without leaving it; 5 wrong codes kill both.
- **Per-user isolation** — every row is keyed by user, every route checks the session and the request origin.
- **Browser hardening** — strict Content-Security-Policy, HSTS, no framing, `noindex` everywhere (header, meta tag, `robots.txt`).
- **Shared devices** — signing out wipes the device's data and caches, after pushing pending changes (or asking before discarding them).

## Stack

Single **Next.js 16** app (App Router, webpack, standalone output): React UI and API route handlers in one deployable.

- **Architecture** — domain-driven design, **hexagonal** (ports & adapters): pure `domain`, `application` use cases, adapters for IndexedDB, PostgreSQL (Kysely), SMTP, OIDC and browser APIs; an architecture test keeps the layers apart
- **Client** — IndexedDB as source of truth, background sync with per-store outboxes, **Serwist** service worker
- **Server** — Node route handlers, sessions in PostgreSQL

Details: [`specs/001-typed-lists-companion/plan.md`](specs/001-typed-lists-companion/plan.md) and [`.specify/memory/constitution.md`](.specify/memory/constitution.md).

## Deployment

The production image is built and published to GHCR by CI on every green push to `main`.

- [deploy/README.md](deploy/README.md) — continuous deployment to a single server (Docker Compose behind a reverse proxy, nightly backups)
- [docs/deploy.md](docs/deploy.md) — manual self-hosted setup

## Local development

**Checks:** `yarn typecheck`, `yarn lint`, `yarn test`, `yarn test:e2e`. The integration script runs them all (in local time and UTC) before merging a branch: `scripts/integrate-branch.sh --checks-only`. Manual scenarios live in each spec's `quickstart.md`.

## Specifications

Features are specified under [`specs/`](specs/) using [GitHub Spec Kit](https://github.com/github/spec-kit) (constitution, spec, plan, tasks). Start with [`specs/001-typed-lists-companion/spec.md`](specs/001-typed-lists-companion/spec.md).

## Commits

[Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/) — e.g. `feat: add quick add bar`, `docs: update readme`. See the constitution for project conventions.
