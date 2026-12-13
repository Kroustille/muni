# Tasks: Suivi de composition (022)

**Input**: `/specs/022-suivi-composition/`

**Prerequisites**: 012, 016, 011, 014, 015 and the Pratiques hub on `main` (they are). Design docs: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/).

**Task IDs**: **T2201–T2299** (feature 022 band). `[P]` = parallelizable (different files, no dependency). `[USn]` = user story. **Tests come first** and must fail before the task they cover.

**E2E rules**: as 016–021. Run through `scripts/dev/e2e.sh <port> <spec…>` (production build, own database); viewport **390 × 844**; seed compositions and sessions in IndexedDB with a new helper file `tests/e2e/composition-helpers.ts` (`seedCompositions`, `seedSessions`, `openComposition`); fix time with `page.clock.install` and move it with `page.clock.fastForward` / `setSystemTime` (as `app-update.spec.ts`); go offline with `context.setOffline(true)` and never change route while offline; use a second browser context as the second device and wait for the push signal before checking it.

**Integration rules**: `eval "$(scripts/dev/test-db.sh composition)"` for an isolated database; a file that fails once is rerun alone before concluding.

**Release gate**: Phase 2 (release 1) must be merged and **live in production** before any task of Phase 3 or later merges ([research R17](research.md#r17--rollout-tolerant-readers-first-then-writers)). Production deploys automatically after green CI on `main`, so Phase 2 is its own merge.

---

## Phase 1: Setup

- [x] T2201 [P] Add the i18n keys of [contracts/ui-routes.md § Copy](contracts/ui-routes.md#copy-frjson) to `src/i18n/fr.json` (small additive edits, no reordering; skip any key another branch already added) and change `musicPractice.status.composition.finished` / `.archived` to « Terminée » / « Archivée » and `musicPractice.empty.compositions`; « tu », real plurals
- [x] T2202 [P] Fixtures in `tests/unit/music-practice/fixtures.ts` (extend): `buildComposition()` in every state (legacy `idea` without stage, legacy `in_progress` / `paused` / `finished` / `archived` without stage, each stage, released, pinned, reminded, snoozed, deleted, with old `sessionNotes` including duplicates), `buildSession()` (running, left running, ended, manual, with approach, deleted, of a deleted composition), a fixed clock and Paris day keys including 23:40 → 00:50, the last Sunday of March and of October

---

## Phase 2: Release 1 — tolerant readers, paging, the Paris day, a strict body (blocks Phase 3)

- [x] T2203 [P] Move `knownFieldStamps` from `src/domain/fitness/wire-tolerance.ts` to `src/domain/wire-tolerance.ts`; add `tests/unit/wire-tolerance.test.ts` (unknown stamps dropped, known kept, empty map); update the fitness imports; no behaviour change
- [x] T2204 [P] Unit tests `tests/unit/music-practice/wire-tolerance.test.ts` (failing first): for each of the seven pull readers of [composition-sync-api § 1a](contracts/composition-sync-api.md#1a-client-pull-readers), a wire row with an extra top-level key and an extra stamp is read without both; a nested `session_notes`, plan item or log entry with an extra key is kept without it; a known field with a bad value still fails; the write schemas stay strict; `applyRemote` ignores an unknown payload key `compositionSessions`
- [x] T2205 Implement the tolerant readers in `src/domain/{music-composition,dj-set,practice-instrument,practice-exercise,practice-plan,practice-log,learning-piece}.ts` (`z.object` on the pull path, `knownFieldStamps`, `z.looseObject` for nested entries) (depends on T2203, T2204)
- [x] T2206 [P] Unit tests (failing first): `tests/unit/music-practice/sync-service.test.ts` (extend) — the pull returns `cursor` and `hasMore` from `pullCursor` when one table fills its page; `validatePushMusicPractice` with an injected `now` accepts `last_worked_at` = Paris today at 23:30 UTC the day before, refuses Paris today + 2; `tests/unit/music-practice/sync-engine.test.ts` (extend) — the engine pulls while `hasMore`, at most 20 pages, stores the cursor after each page, and treats a missing `hasMore` as false
- [x] T2207 Integration tests `tests/integration/music-practice-pull-pages.test.ts`, cases 1–4 of [composition-sync-api § Integration tests](contracts/composition-sync-api.md#integration-tests-vitest-postgresql-through-the-routes): tolerant read (SC-007, release-1 part), paging (SC-008, release-1 part), the Paris day, the strict body (failing first)
- [x] T2208 Implement paging and the Paris day: `src/application/server/music-practice-sync-service.ts` (`pullCursor`, `hasMore`, `today = parisDay(now) + 1` passed to `validatePushMusicPractice`; `localCalendarDate()` no longer used on the server), `src/application/ports/music-practice-remote-store.ts`, `src/adapters/http/music-practice-remote-store.ts`, `src/application/sync/music-practice-sync-engine.ts` (`MAX_PULL_PAGES = 20`) (depends on T2206, T2207)
- [x] T2209 Strict push body: a route test (unit, with the container faked, or in T2207) that an unknown top-level key answers 400 and that the engine keeps its outbox after a 400; then `z.strictObject` in `src/app/api/sync/music-practice/push/route.ts` (depends on T2207)
- [x] T2210 Release 1 wrap-up: « Amended by 022 (release 1) » note in `specs/012-music-practice/contracts/music-practice-sync-api.md` (paging, the Paris day, strict body); `scripts/integrate-branch.sh --checks-only --base main` green; `tests/e2e/music-practice-sync.spec.ts` green through `scripts/dev/e2e.sh`; **merge Phase 2 alone**
- [x] T2211 **Release gate** (owner or orchestrator): release 1 deployed and serving in production; the owner's devices reloaded once. Record the date here before Phase 3 merges — **passed 2026-12-13**: release 1 (192d653) deployed and serving (server checks: every music-practice row has its server time, no ties, no 4xx/5xx), the owner reloaded both devices on 2026-12-13

---

## Phase 3: Foundation (blocks all user stories)

- [x] T2212 [P] Unit tests `tests/unit/music-practice/composition-stage.test.ts`: stage order and rank; scheduled release (FR-007a): `releasedOn` today + 1 reads « Sortie prévue », the same row on that day reads « Sorti » with no write, `finishedAt` = the earlier of the release date and today, today + 365 accepted, today + 366 refused (client), today + 367 refused (server); `nextStage` (`development` → `arrangement`, `sound_design` → `arrangement`, `arrangement` → `mixing`, `mastering` → null, null → `idea`); `compositionState` on every row of [data-model § Effective read](data-model.md#effective-read-never-stored); `started`
- [x] T2213 Implement `src/domain/music-practice/composition-stage.ts` (depends on T2212)
- [x] T2214 [P] Unit tests: `tests/unit/music-practice/composition-day.test.ts` — `compositionDayKey` at 23:40 and 00:50 Paris in winter and summer, across both DST changes, and at UTC midnight; `tests/unit/i18n/format.test.ts` (extend) — `formatDurationFr` (1, 45, 60, 65, 90, 120, 860, 720 → « 1 min », « 45 min », « 1 h », « 1 h 05 », « 1 h 30 », « 2 h », « 14 h 20 », « 12 h ») and `formatClockTimeFr` (« 21 h 10 », « 9 h 05 », « 0 h 40 »)
- [x] T2215 Implement `src/domain/music-practice/composition-day.ts` and the two helpers in `src/i18n/format.ts`, reusing 019's equivalents if they are on `main` (depends on T2201, T2214)
- [x] T2216 [P] Unit tests `tests/unit/music-practice/composition-checklist.test.ts`: catalog sizes 3, 5, 3, 4, 4, 4, 0 and a snapshot of the 23 keys; toggle; own items (5 per stage, label trimmed 1–80, unknown stage and `released` refused, duplicate id refused); removing an own item drops it from `done`; progress « {done} sur {total} » counts defaults and own items; unknown keys in `done` kept and not counted; extra top-level keys kept on rewrite
- [x] T2217 Implement `src/domain/music-practice/composition-checklist.ts` (depends on T2216)
- [x] T2218 [P] Unit tests `tests/unit/music-practice/domain-wires.test.ts` (extend): the seven new fields on the schema and the wire; absent keys on a pushed wire row stay absent (no value, no stamp); stored rows without the keys read as null and the empty checklist; `MERGED_COMPOSITION_FIELDS` includes them; validation of [data-model § Validation](data-model.md#validation-validatemusiccomposition-extended); status `idea` still accepted; the `SNAKE` map
- [x] T2219 Implement the composition changes in `src/domain/music-composition.ts` (depends on T2213, T2217, T2218)
- [x] T2220 [P] Unit tests `tests/unit/music-practice/composition-session.test.ts`: schema and wire round trip; cross-field rules; running; elapsed clamped at 0; left running at 240 (no) and 241 (yes); proposed duration rounding and the 1–720 clamp; the 90-minute line from 90 to 240; history order; old notes: deterministic ids stable across runs, two identical notes get two ids, notes whose id is stored (live or deleted) are hidden, the 40-note fixture yields each note once (SC-006, unit part)
- [x] T2221 Implement `src/domain/music-practice/composition-session.ts` (schema, wire, validation, timer math, `oldNotesAsSessions`, `COMPOSITION_SESSION_NAMESPACE`) and the approach list in `src/domain/music-practice/composition-approaches.ts` (depends on T2213, T2220)
- [x] T2222 [P] Merge property tests `tests/unit/music-practice/composition-merge.test.ts`: two devices stop the same session from a common base in every interleaving; after convergence `durationMinutes` is the one written with the merged `endedAt` (SC-004); the `stage` + `releasedOn` pair converges to one device's values; `note` and `objectiveReached` written on different devices are both kept; the checklist converges to the later write (depends on T2219, T2221)
- [x] T2223 Integration tests `tests/integration/composition-sync.test.ts`, cases 5–18 of [composition-sync-api § Integration tests](contracts/composition-sync-api.md#integration-tests-vitest-postgresql-through-the-routes): compatibility with release-1 rows and pre-022 rows (SC-007, cases 6–7), paging over eight tables (SC-008, case 14), the midnight push (SC-012, case 17), the migration round trip with the previous release's writes (SC-015, case 18) (failing first)
- [x] T2224 Migration `db/migrations/0030_composition_tracking.ts` (+ `db/migrations/index.ts`) per [data-model § Postgres migration](data-model.md#postgres-migration-0030_composition_tracking) (renumbered from 0029: 017 merged first); regenerate `src/adapters/postgres/db-types.ts` (`yarn db:codegen`); map the seven columns in `src/adapters/postgres/music-practice-composition-repository.ts`; new `src/adapters/postgres/music-practice-composition-session-repository.ts` (depends on T2219, T2221, T2223)
- [x] T2225 Server: `compositionSessions` in `src/application/server/music-practice-sync-service.ts` (validation after merge, parallel push, per-table paging) and in the push route's body schema and `PUSH_MAX` total; server container wiring (depends on T2224)
- [x] T2226 [P] Unit tests (fake-indexeddb, failing first): `tests/unit/music-practice/composition-session-idb.test.ts` — upgrade from the previous version creates both stores and the `compositionId` index without touching existing stores; `OUTBOX_OF` pair; `tests/unit/music-practice/sync-apply.test.ts` (extend) — the eighth table is collected, applied from remote with `resolveRemoteWire`, and acknowledged by `applyPushedRows`
- [x] T2227 Implement `src/adapters/indexeddb/db.ts` (`DB_VERSION` 13, after 017's 12), `src/adapters/indexeddb/remote-row.ts`, `src/adapters/indexeddb/music-practice-composition-session-repository.ts`, `src/application/ports/music-practice-composition-session-repository.ts`, the eighth table in `src/application/music-practice-sync.ts` and `src/composition/client-music-practice-sync.ts` (additive) (depends on T2221, T2226)
- [x] T2228 [P] Unit tests `tests/unit/music-practice/composition-use-cases.test.ts` (fake repositories and clock): every row of [data-model § Use cases](data-model.md#use-cases-srcapplicationmusic-practicecompositionts-extended) — one stamp for each listed group; `setStage` normalises a legacy `idea` status; `release` finishes with `finishedAt = releasedOn` when not finished and keeps `finishedAt` otherwise; leaving `released` keeps the status; `setStatus` clears the pin unless `in_progress`; `pin` clears other pins; undo writes the previous values; no network port is needed; `appendSessionNote` no longer exists, and `tests/unit/music-practice/composition-session-notes.test.ts` is rewritten for the read path (old notes stay readable and are never appended to)
- [x] T2229 Implement the composition use cases in `src/application/music-practice/composition.ts` and wire them in `src/composition/client-music-practice-sync.ts` (depends on T2219, T2228)
- [x] T2230 [P] Unit tests `tests/unit/music-practice/composition-session-use-cases.test.ts`: `startSession` (every field under one stamp, Paris day, clears `nextObjective`, refuses while a session runs); `endSession` (pair under one stamp, `lastWorkedAt` = max, `startedAt` set when null, `nextObjective` written, refuses without a duration); `logSession`; `updateSession` (pair together); `recordApproach`; delete and restore; `convertOldNote` (session with the deterministic id, then `sessionNotes` without the entry); 23:40 → 00:50 is dated the start day with 70 minutes (SC-012, unit part)
- [x] T2231 Implement `src/application/music-practice/composition-session.ts` and wire it (depends on T2227, T2229, T2230)

---

## Phase 4: User Story 1 — Stages and checklists (P1) 🎯 MVP

**Goal**: every composition has a stage, a checklist and a clear status, offline and on two devices.

**Independent Test**: [spec US1](spec.md#user-story-1---see-where-each-track-is-stages-and-checklists-priority-p1).

- [x] T2232 [P] [US1] Unit tests `tests/unit/music-practice/composition-list-view.test.ts`: tab filters (legacy `idea` under « En cours »), stage groups in order with « Étape à choisir » last and empty groups left out, row meta per tab, order inside a group, title search
- [x] T2233 [US1] Implement `src/application/music-practice/composition-list-view.ts` (depends on T2232)
- [x] T2234 [P] [US1] E2E `tests/e2e/composition-stages.spec.ts` (failing first): the US1 independent test offline with a second context; 1 tap per stage change and per tick, 2 taps for « Sorti » (SC-001); undo on a stage change; « Sorti » finishes an unfinished composition and refuses a future date; legacy rows read « Idée · En cours » and « Étape à choisir »
- [x] T2235 [US1] Rebuild `src/components/music-practice/composition-list.tsx` per [ui-routes § Compositions list](contracts/ui-routes.md#compositions-list-music-practicecompositions): title-only quick add, `SegmentedTabs`, stage groups, rows, empty states; feminine labels in `status-labels.ts`; remove the status select and « Afficher supprimés » (depends on T2229, T2233)
- [x] T2236 [US1] Rebuild the top of `src/components/music-practice/composition-detail.tsx` per [ui-routes § Composition page](contracts/ui-routes.md#composition-page-music-practicecompositionsid): header, new `composition-stepper.tsx` and `composition-checklist.tsx`, « Étape suivante », « Toutes les étapes », « Détails » (existing fields), « ⋯ » menu with pin, status, rename and delete, the release and own-item sheets, undo toasts (depends on T2229)
- [x] T2237 [US1] Update `tests/e2e/music-practice-composition.spec.ts` to the title-only quick add and the « ⋯ » menu (depends on T2235, T2236)

---

## Phase 5: User Story 2 — Sessions (P1)

**Goal**: sessions with an objective, a timer that survives closing, manual sessions, old notes kept.

**Independent Test**: [spec US2](spec.md#user-story-2---work-in-sessions-with-one-objective-priority-p1).

- [x] T2238 [P] [US2] E2E `tests/e2e/composition-sessions.spec.ts` (failing first): start with the prefilled objective, close the page, +47 min, reopen « Séance en cours · 47 min », end with the defaults (SC-003); ≤ 2 taps to start and ≤ 2 to end (SC-002, page part); the 90-minute line; +6 h left running asks the duration; manual session; edit and delete with « Annuler »; the busy sheet; three old notes shown once and converted on edit; 23:40 → 00:50 (SC-012)
- [x] T2239 [P] [US2] E2E `tests/e2e/composition-two-devices.spec.ts` (failing first): start in context A, sync, end in context B, sync both: identical ended session (SC-004, e2e part); a note written on A and the objective answer on B are both kept
- [x] T2240 [US2] Implement the session UI: `src/components/music-practice/composition-sessions.tsx` (running card, history, « Prochaine séance ») and `composition-sheets.tsx` (start, end, log, edit, busy, next objective), the `?session=start|end` deep links, the elapsed time refreshed each minute without a live region; remove the old note form and the `musicPractice.sessionNotes.*` keys (depends on T2231, T2236)
- [x] T2241 [P] [US2] Unit tests `tests/unit/practices/practice-activity.test.ts` (extend): a running composition session yields `{ kind: "ongoing" }` with its composition; « Pratiqué {when} » still follows `lastWorkedAt` and logs
- [x] T2242 [US2] Implement the hub's ongoing composition session in `src/application/practices/practice-activity.ts` and its row label `practices.musicPractice.ongoing` (depends on T2231, T2241)

---

## Phase 6: User Story 3 — Focus on Aujourd'hui (P2)

**Goal**: one composition, its stage and its next objective, one tap from Aujourd'hui.

**Independent Test**: [spec US3](spec.md#user-story-3---one-composition-in-focus-on-aujourdhui-priority-p2).

- [x] T2243 [P] [US3] Unit tests `tests/unit/music-practice/composition-focus.test.ts`: the 28 cases of the [focus decision table](contracts/focus-and-stall-rules.md#focus-decision-table) (SC-005, focus part) and `lastActivityDay` (sessions, old notes, `lastWorkedAt`, each counted stamp, the four ignored stamps, deleted sessions)
- [x] T2244 [US3] Implement `lastActivityDay` and `pickFocusComposition` in `src/domain/music-practice/composition-rules.ts` with the constants (depends on T2213, T2221, T2243)
- [x] T2245 [P] [US3] Unit tests `tests/unit/today/today-composition.test.ts`: the today snapshot carries the focus decision read from local stores; « En cours » is shown with only the tile; the tile joins the first-read gate
- [x] T2246 [US3] Implement `src/application/music-practice/composition-focus.ts`, the snapshot field in `src/application/today/today-use-cases.ts` and `src/composition/client-today.ts`, `src/components/today/composition-focus-tile.tsx`, and its place in `in-progress-section.tsx` / `today-screen.tsx` per [ui-routes § Aujourd'hui](contracts/ui-routes.md#aujourdhui-amends-016) (depends on T2240, T2244, T2245)
- [x] T2247 [P] [US3] E2E `tests/e2e/composition-focus.spec.ts`: the US3 independent test; from Aujourd'hui, a session starts in ≤ 3 taps (SC-002, Aujourd'hui part); « Terminer » on the tile opens the end sheet; the tile follows a pin and its removal (depends on T2246)

---

## Phase 7: User Story 4 — « Je bloque » (P2)

**Goal**: one approach at a time, tried in a session or noted.

**Independent Test**: [spec US4](spec.md#user-story-4---je-bloque-one-approach-at-a-time-priority-p2).

- [x] T2248 [P] [US4] Unit tests `tests/unit/music-practice/composition-approaches.test.ts`: the 7 cases of the [approach order](contracts/focus-and-stall-rules.md#approach-order); `nextApproachIndex` wraps; every approach has a name, text and (except `take_break`) an objective key in `fr.json`
- [x] T2249 [US4] Implement `firstApproachIndex` / `nextApproachIndex` and `src/components/music-practice/stuck-sheet.tsx` (J'essaie with and without a running session, `take_break` toast, Autre approche, Noter un essai), and the « Approche » line in the end sheet and the history (depends on T2240, T2248)
- [x] T2250 [P] [US4] E2E `tests/e2e/composition-stuck.spec.ts`: the US4 independent test (depends on T2249)

---

## Phase 8: User Story 5 — Stall reminder and the nudge cap (P3)

**Goal**: a rare, kind word about a composition at rest; never more than two gentle nudges.

**Independent Test**: [spec US5](spec.md#user-story-5---a-discreet-word-when-a-composition-rests-priority-p3).

- [x] T2251 [P] [US5] Unit tests `tests/unit/music-practice/composition-stall.test.ts`: the 39 cases of the [stall decision table](contracts/focus-and-stall-rules.md#stall-decision-table) (SC-005, stall part)
- [x] T2252 [P] [US5] Unit test `tests/unit/music-practice/composition-stall-simulation.test.ts`: the seeded [365-day simulation](contracts/focus-and-stall-rules.md#365-day-simulation-unit-test-seeded) with two devices and every assertion of SC-005
- [x] T2253 [US5] Implement `pickStallReminder` in `src/domain/music-practice/composition-rules.ts` (depends on T2244, T2251, T2252)
- [x] T2254 [P] [US5] Unit tests `tests/unit/today/gentle-nudges.test.ts`: the 8 combinations of the [cap](contracts/focus-and-stall-rules.md#gentle-nudge-cap) (SC-009, unit part); the today use case claims only a shown stall card, writes nothing for a yielded nudge, and calls the cap without the 021 card when 021 is not merged
- [x] T2255 [US5] Implement `src/application/today/gentle-nudges.ts`, the stall decision and claim in `composition-focus.ts`, `src/components/today/composition-stall-card.tsx` (Reprendre, Mettre en pause, Plus tard, undo toasts), its place in `today-screen.tsx` for every merge order of 019, 020 and 021, and the cap around the 014 block (depends on T2246, T2253, T2254)
- [x] T2256 [P] [US5] Unit tests `tests/unit/suggestions/music-practice-stale-contributor.test.ts` (extend): no composition ever yields a candidate; `advance_composition` stays in the kind union and in `fr.json` (FR-068)
- [x] T2257 [US5] Remove the composition branch from `src/application/suggestions/contributors/music-practice-stale-contributor.ts` and `listCompositions` from its ports (depends on T2256)
- [x] T2258 [P] [US5] E2E `tests/e2e/composition-stall.spec.ts`: the US5 independent test with `page.clock` over 8 days; with the stall card, the 014 block and (when merged) 021's card all available, only two show (SC-009, e2e part) (depends on T2255)

---

## Phase 9: User Story 6 — Récap, réalisations, celebrations (P3)

**Goal**: sessions, time per stage, finished and released pieces counted and gently celebrated.

**Independent Test**: [spec US6](spec.md#user-story-6---counted-and-celebrated-priority-p3).

- [x] T2259 [P] [US6] Unit tests (failing first): `tests/unit/recap/music-practice-contributor.test.ts` (extend) — `composition_session` lines for ended sessions and old notes of live compositions only, subtitle parts, deep link; `tests/unit/recap/composition-recap-summary.test.ts` — the SC-010 month (« 11 séances · 14 h 20 », times per stage with « Sans étape », 2 finished, 1 released); `week-sentence` maps the kind to `compositionSession` after `composition`; `goal-progress` counts it; `practice_sessions` does not; `timeline-format` and `recap-line-subtitle` label it
- [x] T2260 [US6] Implement the line kind and `sourceCompositionSessionId` in `src/domain/recap.ts`, `CompositionRecapSummary`, `listCompositionSessions` in `src/application/ports/music-practice-recap-repository.ts` and `src/composition/client-music-practice-recap.ts`, the contributor, `week-sentence.ts`, `goal-progress.ts`, `src/components/memories/timeline-format.ts`, `src/components/recap/recap-line-subtitle.ts` (depends on T2231, T2259)
- [x] T2261 [US6] `src/components/recap/recap-composition-section.tsx` (`recap-composition`, text `<dl>`, `aria-hidden` bars) in the récap's Musique part (depends on T2260)
- [x] T2262 [P] [US6] Unit tests `tests/unit/memories-growth/achievement-compositions.test.ts`: the three rules' thresholds and events (one per session, per finished composition, per released composition), deterministic ids, no link, titles, silent backfill outside the 7-day window, never revoked
- [x] T2263 [US6] Implement the rules and the `releasedCompositions` input in `src/application/memories-growth/achievement-rules.ts` and `achievement-triggers.ts`, titles in `src/composition/achievement-titles.ts` (depends on T2262)
- [x] T2264 [P] [US6] Unit tests `tests/unit/celebrations/composition-celebrations.test.ts`: finish → 1; finish → reopen → finish → 1; « Sorti » on an unfinished composition → only `composition_released`; a future release date (FR-007a) → nothing now, exactly one on the first start-up on or after the date, none when the date is more than 7 days past; undo retracts; synced changes → 0 (SC-011)
- [x] T2265 [US6] Implement the two kinds in `src/application/celebrations/celebration.ts`, `src/application/celebrations/composition-celebrations.ts` (wrapper around the composition use cases), `src/components/celebration/celebration-copy.ts`, wiring in `src/composition/client-celebrations.ts` (depends on T2229, T2264)
- [x] T2266 [P] [US6] E2E `tests/e2e/composition-recap.spec.ts`: the seeded month's summary and 11 lines (SC-010); one toast for a finished composition; « Morceau sorti » once; « Premier morceau sorti » in Réalisations (depends on T2261, T2263, T2265)

---

## Phase 10: Polish and cross-cutting

- [x] T2267 [P] Tone and copy: extend `tests/unit/memories-growth/tone.test.ts` to the `musicPractice.stage.`, `musicPractice.checklist.`, `musicPractice.session.`, `musicPractice.stuck.`, `musicPractice.approach.`, `musicPractice.composition.`, `today.composition.`, `recap.composition.`, `celebration.composition` and `progression.achievement.rule.composition` keys; a test that approach texts contain no URL, no « livre », « site », « selon » or « méthode de » (SC-016); the i18n audit passes
- [x] T2268 [P] Accessibility `tests/e2e/composition-a11y.spec.ts` (SC-013): axe on the list (each tab), the page with each sheet open and the running card, Aujourd'hui with the tile and the stall card, light and dark; ≥ 44 px targets; 16 px inputs; stepper names and `aria-current`; checklist `aria-pressed`; no live region on the elapsed time
- [x] T2269 [P] Performance (SC-014): a unit benchmark of focus + stall over 200 compositions and 2 000 sessions (< 20 ms); extend the Aujourd'hui budget e2e of `tests/e2e/today.spec.ts` with that data (< 1 s at 4× CPU)
- [x] T2270 [P] Docs: « Amended by 022 » notes in 012 (`spec.md`, `data-model.md`, both contracts), 014 (`advance_composition` retired), 016 `contracts/ui-routes.md` (Aujourd'hui order, focus tile, stall card, nudge cap), 011 (session lines, summary) and 015 (three rules); set this spec's Status to « Implemented »; tick tasks
- [x] T2271 Screenshots with `node scripts/dev/shoot.mjs` (server started by `scripts/dev/serve.sh` without `--isolated-db`): the list (each tab), a composition page (stepper and checklist, running card, start, end, « Je bloque » and release sheets through a steps module), Aujourd'hui with the tile and the stall card, the récap summary; look at every image and fix what is broken
- [x] T2272 Run `scripts/integrate-branch.sh --checks-only --base main` and the e2e specs `composition-stages`, `composition-sessions`, `composition-two-devices`, `composition-focus`, `composition-stuck`, `composition-stall`, `composition-recap`, `composition-a11y`, `music-practice-composition`, `music-practice-sync`, `today` through `scripts/dev/e2e.sh` (last run with `--stop`); coverage ≥ 80 % on the new domain, application and adapter files; architecture test green
- [ ] T2273 Rollout check after the release-2 deploy (owner or orchestrator, with the private operations notes; nothing server-specific in the repo): migration applied; a session started on the phone is stopped on the computer; old notes still visible; no 422 or 400 in the music-practice sync logs

---

## Dependencies & order

- **Phase 1** first (keys and fixtures).
- **Phase 2 is release 1** and merges alone. T2203 → T2205 (with T2204); T2206 + T2207 → T2208; T2207 → T2209; then T2210 and the **release gate** T2211. Nothing from Phase 3 on merges before T2211.
- **Phase 3** blocks every story. Inside it: T2212 → T2213; T2214 → T2215; T2216 → T2217; T2218 → T2219; T2220 → T2221; T2222 needs T2219 and T2221; T2223 → T2224 → T2225; T2226 → T2227; T2228 → T2229; T2230 → T2231.
- **US1** (Phase 4) and **US2** (Phase 5) need Phase 3; T2240 needs T2236 (the page it extends). Ship Phases 3–5 in one release (P1 checkpoint).
- **US3** needs US2's UI (T2240) for its deep links. **US4** needs T2240. **US5** needs US3 (the focus is an input of the stall rule). **US6** needs only Phase 3 for its logic and T2240 for its e2e.
- After release 2 is live, never roll back past it ([R17](research.md#r17--rollout-tolerant-readers-first-then-writers)).
- Parallel: every `[P]` test; T2212, T2214, T2216, T2218, T2220 together; T2226, T2228, T2230 together; US3 and US4 in parallel after T2240; T2251, T2252, T2254, T2256 together; T2259, T2262, T2264 together; Phase 10 `[P]` tasks together.

## MVP

Phases 1–5: release 1, then stages with their checklists and sessions with their timer, offline and on two devices, with old notes kept. That answers « où en est chaque morceau, et qu'est-ce que j'ai fait à chaque séance ». The focus, « Je bloque », the stall card and the counters follow.

## Counts

73 tasks: Setup 2 · Release 1 9 · Foundation 20 · US1 6 · US2 5 · US3 5 · US4 3 · US5 8 · US6 8 · Polish 7.
