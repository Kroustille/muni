# Contract: Screens and routes

| Route | Purpose | Key behaviors |
|-------|---------|--------------|
| `/sign-in` | Magic link, sign-in code and Google sign-in | Email field, Google button, no password; offline message explaining one-time connection need; expired/used link message. After « Recevoir un lien de connexion », a code step on the same screen: the address it went to, a six-digit field (`inputmode="numeric"`, `autocomplete="one-time-code"`, pasted « 482 913 » accepted), « Se connecter » (fetch to `/api/auth/magic-link/code`, then a full load of `/`, so an installed PWA never leaves the app), « Renvoyer un code », « Utiliser une autre adresse »; « J'ai déjà reçu un code » while a code sent from this device is still valid |
| `/auth/verify` | Magic link return (page) | Shows the email and a « Continuer » button that posts the token to `/auth/verify/confirm` (consumes it, sets the session, redirects to `/`); expired or used link redirects to `/sign-in` with an error |
| `/auth/callback` | Google return (route handler) | Completes Google sign-in (state, code exchange, verified email), sets the session, redirects to `/` |
| `/api/auth/*`, `/api/sync/*`, `/api/health` | Backend endpoints (not screens) | See auth-api.md and remote-store.md |
| `/` | Home | Card per list with count and recent items (each row shows French type label + title, like search); search entry; empty state on first launch |
| `/lists/[type]` | List view (`shopping`, `books`, `movies`, `recipes`) | Status filter where applicable; **Trier par** + **Ordre** on every list (Note where ratings exist); check-off for shopping; personal rating color-coded when set; **list quick-add**; **Rechercher par titre** on books (all devices; scan mobile-only); movie catalog search |
| `/music/artists`, `/music/tracks` | Music lists (004) | Catalog **Rechercher**; artist **note** anytime; track **note** when `listened`; **Trier par** Date/Note + **Ordre** |
| `/items/[id]` | Detail and edit | Type-specific fields; recipe ingredients (quantity and name) and ordered steps; delete with Undo toast |
| `/search` | Cross-list search | Results show type; empty state; query runs **1s after typing stops** (submit still immediate) |
| `/settings` | Settings | Sign out |

> **Amended by [028](../../028-edition-directe/spec.md), 2026-12-23.** `/items/[id]` has no edit form: every type is edited where it is read. A recipe's ingredients and steps are changed one line at a time (Return opens the next line; several pasted lines make several lines). Each list is still stored as one field, so the rule for concurrent edits stays.

> **Superseded by [016 — Aube](../../016-refonte-aube/contracts/ui-routes.md) (2026-12-13).** The shell is now the five-slot bar Aujourd'hui · Bibliothèque · **+** · Souvenirs · Pratiques on phones and a sidebar on desktop; the **+** opens one quick-add sheet (search field, type chips preset from the route, catalog and « sans fiche » rows) instead of the type picker and per-type forms, and lists no longer carry their own **Ajouter**. The paragraph below is kept as history.

Shared shell (001, historical): bottom navigation includes a centered **+** control (`nav.quickAdd` accessible name) on all main app screens. From home or search it opens the type picker, then type-specific fields; closing the sheet **without saving** resets the picker (next generic open starts at type choice again). From a typed list (including `/music/artists` and `/music/tracks`) the same control opens quick-add **directly** for that list’s type. Each typed list screen also exposes an **Ajouter** control in the list header for the same one-step form. Only title/name required; reachable within 2 taps plus title from a list (SC-002). All strings come from `src/i18n/fr.json`. Theme follows system.

PWA: `manifest.webmanifest` (standalone display, icons, French name "Muni"); service worker precaches shell.
