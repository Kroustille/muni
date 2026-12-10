# Research: Projets de code (020)

**Date**: 2026-12-10 | **Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Data model**: [data-model.md](data-model.md)

Format: **Decision** / **Rationale** / **Alternatives rejected**. The owner's answers (2026-12-10) are locked in the [spec Clarifications](spec.md#clarifications). The decisions below implement them.

---

## Code studied

| Area | Files | What 020 takes from it |
|---|---|---|
| Music practice | `src/domain/practice-log.ts`, `practice-exercise.ts`, `music-practice-dates.ts`, `src/application/music-practice/practice-log.ts` (`markDoneToday`) | a calendar-date log (`practicedAt`), `validateDateNotFuture`, `localCalendarDate`, HLC stamps per field. `markDoneToday` creates a **new random-id log per tap**, so it allows several per day. 020 needs exactly one per day (R3). |
| Learning pieces | `src/domain/learning-piece.ts` (`lastPracticedAt`) | a denormalised « last practised » field, written by the log use case. 020 derives it instead (R6). |
| Plants | `src/domain/plant-care-event.ts` (`waterEventOnDay`, `lastWateredDate`), `record-care-event.ts` | per-day dedupe of watering, but **local only**: two offline devices still create two rows. `lastWateredDate` is derived from events, as 020 does. |
| Goals | `src/domain/goal.ts` (`goal_checkin`), `memories-growth-sync-service.ts` | the closest server shape: a child row with a calendar date and a note, an FK `(user_id, goal_id)`, and an orphan check before the write. |
| Sync | `src/application/sync/remote-rows.ts` (`resolveRemoteWire`, `applyRemoteRows`, `applyPushedRows`, `collectQueuedRows`), `src/adapters/indexeddb/remote-row.ts` (`resolveRemoteRow`, `OUTBOX_OF`), `src/domain/fitness/merge-lww.ts`, `src/application/server/pull-cursor.ts` | the whole client and server sync machinery is reused. A new channel is a sync apply with two `SyncedTable`s, a remote store, an engine, a service and two routes. |
| Deterministic ids | `src/domain/deterministic-uuid.ts` (015 R7, auto réalisations) | UUIDv5 over WebCrypto, the same in browsers and Node. 020 uses it for progress ids. |
| Récap / Aujourd'hui | `src/domain/recap.ts`, `src/application/recap/contributors/*`, `src/application/today/week-sentence.ts`, `today-use-cases.ts` | contributors are the single source for the récap, « Ta semaine », the fil de vie, goals and réalisations (015 R1). |
| Réalisations | `src/application/memories-growth/achievement-rules.ts`, `evaluate-achievements.ts`, `achievement-triggers.ts` | versioned rules, deterministic ids, insert-only, a 7-day celebration window, silent after a pull. |
| Liés | `src/application/links/link-view.ts`, `link-search.ts`, `souvenir-link-actions.ts`, `src/composition/client-links.ts` | a new kind is a new edge source plus a resolver. The projection itself does not change. |
| Navigation | `src/components/nav-config.ts`, `tests/unit/navigation/route-map.test.ts` | hub links, section roots, the route-map rule (dynamic segments are reached from their list). |
| Rule X2 and links | `src/domain/external-url.ts` (`safeExternalUrl`), `src/components/music/external-link-actions.tsx` | outbound links only on a tap, scheme-checked. Nothing is loaded from a third party. |
| Tone | `tests/unit/memories-growth/tone.test.ts` | a deny list per key prefix. |

---

## R1 — A synced domain on its own channel, not an item type

**Decision**: Two new synced entities, `code_project` and `code_progress`, on a new channel `/api/sync/code-projects/{push,pull}`. They live in their own IndexedDB stores, outside `items`.

**Rationale**:
- A project's value is its **child log** (one row per day), like a plant and its care events, or a goal and its check-ins. Items have no child log, and their channel and list UI (statuses, covers, catalogs, quick-add chips, Filtres) would carry concepts that do not apply.
- Constitution III: projects get their own fields and interactions.
- A separate channel keeps a failure isolated: `runSyncEngines` runs every engine even when one fails.

**Alternatives rejected**:
- A new `ItemType` `code_project`: it would need an item type check migration, quick-add rules and list-tab semantics, and it would still need a log table.
- Reusing goals and check-ins (« objectif = projet »): goals have periods and targets, and the owner wants neither.
- Putting projects on the music practice channel: an unrelated domain coupled to another's sync and failures.

---

## R2 — Minimal fields and a light archive

**Decision**: `name` (1–100) and one optional `url`, plus `links` (typed links, R11) and `archivedAt`. Archive is a nullable timestamp, not a status. Archived projects go to a collapsed « Archivés · {n} » section at the bottom of the list.

**Rationale**:
- Owner answer 1: name and one link; no description, tags, status or start date; « archiving … keep it light ».
- A timestamp is one LWW field, can be toggled, and needs no enum check that older code might violate.
- A collapsed section keeps archived projects one tap away without a new route or a tab bar.

**Alternatives rejected**:
- A status enum (active, paused, finished, abandoned): the owner refused it. « Abandonné » also reads as a failure (009 tone).
- An « Archivés » tab or route: heavier than a disclosure for a handful of rows.
- Hard delete for finished projects: it loses the memory, which is the point of the feature.

---

## R3 — One progress per project per day: deterministic ids

**Decision**: The id of a progress is `deterministicUuid(CODE_PROJECTS_NAMESPACE, "code_progress:" + projectId + ":" + progressOn)`. `project_id` and `progress_on` are immutable. The server checks the id and keeps a `UNIQUE (user_id, project_id, progress_on)` as a safety net.

**Rationale**:
- Owner answer 4: one progress per day per project, and a second tap adds nothing.
- Local dedupe alone (as `waterEventOnDay` does for plants) cannot stop two **offline devices** from creating two rows with random ids. With a derived id, both devices write the same row, and the server's `pushRows` merges them per field. Convergence comes for free from the existing LWW, with no conflict code.
- 015 already uses UUIDv5 for auto réalisations (R7), with the same helper and the same reasoning.
- Undo and re-record target the same row (R4), so the history never accumulates tombstones for one day.

**Alternatives rejected**:
- Random ids plus a unique constraint: the second device's push would fail with a constraint error (500), or need a custom « find by natural key and rewrite the id » path on both sides.
- A per-project `progressDays: string[]` array on the project: whole-value LWW would lose a day recorded on another device at the same time, and notes would not fit.
- A counter (« how many times today »): increments are lost under LWW, and the owner wants one per day.

---

## R4 — Undo, second tap and restore

**Decision**:
- A tap on a day **not recorded** creates the row, or restores a removed one.
- A tap on a day **already recorded** writes nothing and opens the note sheet.
- « Annuler » undoes exactly what the tap did, by soft-deleting the row.
- « Retirer cette avancée » soft-deletes from the date row, with undo.

**Rationale**:
- « A second tap doesn't add a second log, and a note can still be edited » (answer 4).
- A toggle that removed the day on a second tap would turn accidental double taps into data loss. Opening the note matches « + note ».
- Soft delete plus restore on the same id keeps the note and keeps sync simple (one field, `deleted_at`).

**Alternatives rejected**:
- A second tap that toggles the day off: surprising and destructive.
- Hard delete on « Annuler »: tombstones are the sync contract (001), and a hard delete would resurrect from another device.

---

## R5 — Which day a tap belongs to

**Decision**: The device's local calendar day at the time of the tap (`localCalendarDate(now)`, as music practice uses). The client refuses days after today. The server refuses `progress_on > server UTC date + 1 day`.

**Rationale**:
- The owner thinks in their own days (« aujourd'hui », « hier »).
- Music practice, the closest feature, already uses the device's local day. Using the same rule keeps « Avancé aujourd'hui » and « Pratiqué aujourd'hui » consistent.
- The +1 day tolerance on the server accepts any time zone up to UTC+14 without trusting a device clock for far-future days.

**Alternatives rejected**:
- Europe/Paris for everything (as the récap's default time zone): a tap at 00:30 in Lisbon would land on the next Paris day. The récap only reads the stored calendar date, so the two never disagree.
- Storing an instant and deriving the day: then the day moves with the viewer's time zone, and the id (R3) could not be derived.

---

## R6 — « Dernière avancée » is derived, not stored

**Decision**: `lastProgressOn`, `recordedToday` and the day counts are computed from live progress rows (IndexedDB index on `projectId`). Nothing is denormalised on the project.

**Rationale**:
- A stored `lastProgressOn` (like learning pieces' `lastPracticedAt`) has its own LWW stamp and can drift: undoing the latest day would need a recomputation that another device might overwrite.
- Personal scale: 50 projects and 5 000 rows group in memory well under SC-006's 300 ms.

**Alternatives rejected**: the denormalised field (drift, extra writes on every tap and undo); a server-computed summary (breaks offline).

---

## R7 — A plain link, never fetched

**Decision**:
- One `url` per project: `http`/`https` only, ≤ 2 048 characters.
- It renders through `safeExternalUrl` as an `<a target="_blank" rel="noopener noreferrer">`.
- The app never loads a favicon, preview or metadata, and the server never calls a forge.
- The name proposal parses the URL on the device.

**Rationale**:
- Owner answer 2.
- Rule X2: the browser never calls third parties by itself; a navigation the owner taps is their own action, as for the existing music external links.
- No token or secret is ever needed.

**Alternatives rejected**:
- Server-side forge metadata (stars, last commit, language): refused by the owner. It would also bring rate limits (an unauthenticated forge API allows about 60 calls an hour per IP), tokens for private repositories (a secret on the server), stale data offline, and a second notion of « activity » competing with the owner's own signal.
- Several links: refused (one link).
- `https` only: `http` intranet or local forges are legitimate. Both schemes are safe after `safeExternalUrl`.

---

## R8 — Consistency with Pratiqué aujourd'hui, and what to share

**Decision**:
- **Wording and behaviour are aligned** (spec § Consistency): one tap; a pressed state; an undo toast; « Dernière {pratique | avancée} : il y a 3 jours »; a list of dates.
- **Share the relative-day helper**: `formatDaysAgoFr(dateKey, todayKey)` in `src/i18n/format.ts`, with the thresholds of FR-013 and `date.daysAgo`, `date.weeksAgo` and `date.monthsAgo` plural keys next to the existing `date.yearsAgo`. Whichever branch lands first adds it, and the other reuses it. If the music branch ships different thresholds first, 020 follows them and FR-013 is updated: one helper, one behaviour.
- **Share a small presentational button**, `DoneTodayButton` (label, done label, `pressed`, `onPress`, optional accessible name; secondary style; `aria-pressed`). It goes in `src/components/progress/done-today-button.tsx`, not in the UI kit, so it does not touch the shared `src/components/ui`. If the music branch's button is on `main` when 020 starts, 020 generalises it to these props (task T2021). Otherwise 020 creates it and music can adopt it later.
- **Do not share a domain entity.** Music logs carry instruments, exercises, durations and several entries per day. 020's progress is one row per project-day with a derived id. Only the date helpers are common: `localCalendarDate` and `validateDateNotFuture` (existing in `src/domain/music-practice-dates.ts`), and `formatDaysAgoFr`.

**Rationale**: one wording and one relative-date rule across « done today » features is what the owner will notice. The data models are genuinely different, so a shared « mark » entity would be a premature abstraction (constitution IV).

**Alternatives rejected**:
- A generic `daily_mark` table for every « done today »: it would couple music practice, projects and future features to one schema and one channel.
- Copy-pasted relative-date code: the two would drift.

**Note for music practice**: if « Pratiqué aujourd'hui » wants strictly one entry per day across devices, the same derived-id technique applies (R3).

---

## R9 — Integrations through one récap contributor

**Decision**: A `code` récap domain with **one line per live progress**. The counting rules are explicit:

| Consumer | Counts |
|---|---|
| Récap section summary | distinct **days** (« 12 jours de code ce mois-ci ») |
| Récap lines | one per progress, linking to the project |
| « Ta semaine » | distinct **projects** this week (« 2 projets avancés »), as the owner asked |
| Fil de vie | one line per progress (filterable « Code ») |
| `code_progress_days` réalisation | distinct days |

**Rationale**:
- 015 R1: the récap, fil de vie, goals and réalisations read the same contributors, so they always agree.
- One line per progress keeps the source ids (`sourceCodeProgressId`, `sourceCodeProjectId`), which link to the right project and show the note.
- Days and projects are each derived with one `Set`. The two counting exceptions are small, tested functions (`codeRecapSummary`, the `codeProject` case in `buildWeekSentence`).

**Alternatives rejected**:
- One line per day listing every project: it would lose the per-project link and the note, and make « 2 projets » harder to count.
- A separate Projets stats page: refused (answer 5, list only).

**Consequence stated in the spec**: like every récap domain, code progress shows in the fil de vie and in the existing récap heatmap. That heatmap is not a Projets view, and answer 5 concerns the Projets screens. A stored timeline filter from before 020 that listed every domain is read as « Tout », so code lines are not hidden by accident.

---

## R10 — Réalisations: two rules, no spam

**Decision**:
- `code_projects_added` with threshold `[1]`: « Premier projet de code noté ».
- `code_progress_days` with thresholds `[10, 50, 100, 250, 500]`: « {n} jours de code ».
- Both use version 1 and carry **no link**.
- They follow 015's triggers and the 7-day window: only this device's local writes celebrate, one toast at a time, and pulled rows stay silent.
- An ordinary tap never celebrates.

**Rationale**:
- « Discreet celebrations, for example the first project or the 10th day of progress, following the existing rules and with no spam » (answer 6).
- There is no `1` threshold on days, so the first day does not celebrate twice next to the first project.
- The spacing matches the other rules (workouts 1, 10, 50, 100, 250).
- No link: a réalisation row with a `code_project` link would hit older tabs' parse (R12) at the very moment of earning. The réalisation already names the domain.
- `rule_id` is free text on the wire (`achievement.rule_id` is `varchar(100)`), so older clients accept rows with new rule ids.

**Alternatives rejected**:
- A rule per project (« 10 jours sur Carnet »): it multiplies toasts with the number of projects.
- Streak rules: they break the 009 tone (no streak loss).
- A celebration on every tap: that is spam.

---

## R11 — Links: where each link lives and how it fits 017

**Decision**:
- Use 015/017's `{ kind, id }` reference.
- Souvenir and réalisation links gain the kind `code_project` and are stored on the souvenir or réalisation.
- A project stores its own outgoing links in `code_project.links`: `item` in v1, plus `person` and `place` with 017.
- An item never stores a link to a project.
- Backlinks are computed locally (016 link view, or 017's LinkIndex when on `main`) from two edge sources: souvenirs and projects.

**Rationale**:
- Every link has one home (017 R5), so conflicts stay single-row LWW.
- Storing item ↔ project on the project avoids changing the items channel and the item wire, which every older client reads. 017 only gives items `links` for people and places.
- With 017, « tout ce que j'ai fait avec Léa » can include a project linked to Léa, using the same index and the same « Liés » UI.

**Alternatives rejected**:
- Adding `code_project` to 017's `item.links`: it changes the item wire for older clients and splits project links across two owners.
- A join table: rejected by 015 R3 and 017 R3 for the same reasons (extra entity, per-row merge nobody needs).
- Project ↔ project links: no clear use. A souvenir can hold both.

---

## R12 — Rollout safety: migration, IndexedDB, older tabs

**Decision**:
- **Migration `0027_code_projects.ts`**: two new tables, no change to existing tables. 0025 (018) and 0026 (019) are reserved, and the final number follows merge order (as 017, 018 and 019 note).
- **IndexedDB**: the next free version (11 today; 12 if 017 lands first). It is an additive `upgrade` step that creates four stores, and the version is fixed at merge time.
- **No release gate** is needed:
  - the previous release never reads the new tables;
  - the new channel is called only by the new bundle;
  - the items channel is unchanged.
- **Souvenir and réalisation link kinds**: the server accepts `code_project` from the deploy that ships it. A tab still on the previous bundle that pulls such a souvenir fails its memories pull until it reloads (the service worker updates on the next load). That is the same accepted rollout as 017's new kinds. It cannot lose data: it never parses the row, so it cannot write a filtered `links` back, and its older stamp on `links` loses any merge.

**Rationale**: Production deploys automatically after green CI on `main`. Each merge must be safe on its own while the previous release still serves (019 R13 states the rule for nested keys). Here, nothing older code reads changes shape, except the link kinds above, and those fail closed without loss.

**Alternatives rejected**:
- A tolerant link reader shipped first (as 019 did for nested keys): justified only if older clients could drop data, which they cannot here. If 017 ships one first, 020 benefits from it for free.
- Adding columns to `items`: unnecessary (R1, R11).

---

## R13 — Domain colour and icon

**Decision**:
- A new domain token, **`--code`** (« ardoise »): about `#5B6B8C` in light and `#9AAED0` in dark. They are first estimates at roughly 5.3:1 on `carte` and 4.8:1 on `brume` in light, and about 7.5:1 on dark `carte`. The tokens-contrast test confirms the final values.
- Lucide **`FolderCode`**.
- New entries: `DomainId` `"code"`, `FEATURE_VISUAL.code`, the récap accent, and a row in design spec § 3.2.

**Rationale**:
- The récap heatmap, the fil de vie dots and the hub tile need a domain colour, and the hues already taken are pink, blue, violet, amber, teal, green, orange and red (red is for errors only).
- A desaturated slate reads « tool / terminal » and stays distinct from `film` (saturated blue) and `plume` (indigo).
- Domain colours are used small and always next to a label (design spec § 3.2), so slate's similarity to blue is tolerable.

**Alternatives rejected**:
- `plume` (as 017 uses for people): it would merge with links and selection, and the récap legend needs a distinct swatch.
- `Code` or `SquareTerminal`: `FolderCode` says « project » rather than « code snippet ».

---

## R14 — Navigation: one entry in the Pratiques hub

**Decision**: Owner decision 2026-12-10: « Plus » becomes « Pratiques », built by another branch. 020 adds one `PROJECTS_HUB_ENTRY` in `nav-config.ts`, appended to the Pratiques group and its section roots, and one activity-line provider. Everything else references that constant.

**Rationale**:
- The owner found sport and music practice hard to reach under « Plus ». Projects belong with the other practices, one tap from the bar, with their last activity visible.
- One constant makes 020 independent of the nav branch's final API: only that constant and the provider registration adapt.

**Alternatives rejected**: a sixth bottom-bar slot (the five-slot bar is a 016 decision); a section inside Bibliothèque (typed lists only).

---

## R15 — Search

**Decision**: Global search returns projects by `normalizeText(name)` in a « Projets » group. If 017's `SearchHit` union is on `main`, 020 adds one variant. Otherwise 020 introduces a minimal union (`item`, `code_project`) that 017 extends. The LinkPicker indexes projects in `link-search.ts`.

**Rationale**: finding a project by name from anywhere is cheap and expected once projects are linkable.

**Alternatives rejected**: searching notes (private words; the dates list already shows them on the page); a separate project search field (the list is short).

---

## R16 — Constitution check (no amendment needed)

| Principle | Status | Notes |
|---|---|---|
| I. Offline-first | Pass | Every write is local first; sync runs in the background on its own channel |
| II. Capture speed | Pass | A name alone creates a project; one tap records a day; the note is never asked |
| III. Typed lists | Pass | A dedicated entity with its own interactions; no generic note |
| IV. Simplicity | Pass | Two tables, existing LWW and sync helpers, derived values, no new dependency |
| V. Privacy | Pass | Per-user tables, FK scoped by user, isolation tests, nothing fetched or sent to third parties |
| VI. Portable backend | Pass | Versioned migration, ports and adapters |
| VII. Hexagonal | Pass | Domain (`code-project.ts`, `code-progress.ts`) and use cases with ports; UI only renders; architecture test unchanged |

---

## R17 — Testing strategy

- **Unit (Vitest)**:
  - domain: bounds, URL rule, links rules, wire round trip, merge, progress id vectors;
  - use cases with in-memory repositories: create, record today/yesterday/day, second tap, undo, restore with note, remove, note edit, archive, delete/restore, list sort, derived values, the Aujourd'hui selection, the hub line;
  - `formatDaysAgoFr`; the récap contributor and summary; « Ta semaine » distinct projects; the réalisation rules (thresholds, back-dated order, deleted projects excluded); the link view, link search and link actions; search hits;
  - tone, i18n audit and architecture tests;
  - benchmarks for SC-006.
- **Integration (Vitest + PostgreSQL)**: [contract § Tests](contracts/code-projects-sync-api.md#tests-integration-testsintegrationcode-projects-synctestts) through the route handlers, plus IndexedDB remote rows with fake-indexeddb.
- **E2E (Playwright, 390 × 844, touch)** through `scripts/dev/e2e.sh`:
  - wait for the local write signal before navigating;
  - never change routes offline;
  - seed long histories through the sync push API, not UI loops;
  - a request guard asserts that no third-party host is contacted;
  - a two-context test covers the same day recorded on two devices.
