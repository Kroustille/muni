# Tasks: Idées (021)

**Input**: `/specs/021-idees/`

**Prerequisites**: 016, 011, 014, 015 and the nav rework on `main` (they are). Design docs: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/).

**Task IDs**: **T2101–T2199** (feature 021 band). `[P]` = parallelizable (different files, no dependency). `[USn]` = user story. **Tests come first** and must fail before the task they cover.

**E2E rules**: as 016–020. Run through `scripts/dev/e2e.sh <port> <spec…>` (production build, own database); viewport **390 × 844**; seed with `seedLocal` and `buildItem` (`tests/e2e/today-helpers.ts`); fix time with `page.clock.install` (as `app-update.spec.ts`); go offline with `context.setOffline(true)` and never change route while offline; wait for the write or push signal before reloading or checking a second context. Edits to the shared `tests/e2e/list-helpers.ts` are small and additive (an `addIdea(page, text)` helper).

**Integration rules**: `eval "$(scripts/dev/test-db.sh ideas)"` for an isolated database; a file that fails once is rerun alone before concluding.

---

## Phase 1: Setup and the rename

- [x] T2101 [P] Add the i18n keys in `src/i18n/fr.json` per [contracts/ui-routes.md § Copy](contracts/ui-routes.md#copy-frjson) and [resurfacing-rule.md § Copy](contracts/resurfacing-rule.md#copy), including `date.weeksAgo_*` and `date.monthsAgo_*` (skip any already added by 020), `status.open|realized|archived`, `type.idea`, `list.*` and `library.count.ideas_*`; small additive edits, no reordering; « tu », real plurals
- [x] T2102 [P] Fixtures `tests/unit/ideas/fixtures.ts`: `buildIdea()` in every state (open, null status, realised, archived, deleted, snoozed, resurfaced), the ≥ 20 text fixtures of SC-004 (multi-line, blank lines, CRLF, emoji, 2 000-character single line, 50 001 characters, leading and trailing whitespace), a fixed clock and day keys
- [x] T2103 Tests for the 014 rename (failing first): `tests/unit/today/suggestion-rename.test.ts` asserts `fr.json` has **0** `today.idea.*` keys, `today.suggestion.title` is « Une suggestion », `suggestions.intro` does not contain « idée » (SC-013); update `tests/e2e/today.spec.ts` and `tests/e2e/activity-suggestions.spec.ts` to `today-suggestion`, `today-suggestion-subject` and `fr["today.suggestion.later"]`
- [x] T2104 Rename the 014 block (FR-061): `src/components/today/idea-card.tsx` → `suggestion-card.tsx` (`SuggestionCard`), test ids `today-suggestion` / `today-suggestion-subject`, keys `today.idea.*` → `today.suggestion.*` (values « Une suggestion », « Plus tard »), `suggestions.intro` reworded; no behaviour change; its own commit (depends on T2103)

---

## Phase 2: Foundational (blocks all stories)

- [x] T2105 [P] Unit tests `tests/unit/ideas/idea-text.test.ts`: `normalizeIdeaText`, `ideaTextIssue`, `ideaTitleFromText` on every fixture of T2102 (SC-004): CRLF → LF, ends trimmed, inner blank lines kept, first non-blank line, whitespace collapsed, 120 code points with « … », cut at the last space, no split emoji, `empty` and `too_long`
- [x] T2106 Implement `src/domain/ideas/idea-text.ts` per [data-model § Text rules](data-model.md#text-rules-srcdomainideasidea-textts) (depends on T2105)
- [x] T2107 [P] Unit tests `tests/unit/ideas/idea-item.test.ts` per [ideas-sync-api § Tests](contracts/ideas-sync-api.md#tests): type accepted with non-blank notes; blank, whitespace-only and null notes rejected; every foreign field rejected (loop over `TYPE_SPECIFIC_FIELDS`); `checked: true` rejected; statuses open, realized, archived and null accepted, others rejected; default status `open`; `resurfacedOn` / `snoozedUntil` accepted on ideas and rejected on each other type; wire round trip; absent keys read as null; stored rows without the keys parse
- [x] T2108 Implement the domain changes in `src/domain/item.ts` per [data-model § Domain schema changes](data-model.md#domain-schema-changes-srcdomainitemts) (`ITEM_TYPES`, `STATUSES.idea`, `IdeaStatus`, the two fields, `FIELDS_BY_TYPE.idea`, `TYPE_SPECIFIC_FIELDS`, non-blank notes rule, `SNAKE`, wire keys, coalesce, `newItem`); `src/domain/merge.ts` untouched; fix every compile error with the decided `idea` entry of [research R21](research.md#r21--generic-consumers-of-item-types) or a `TODO(021)` throw-free placeholder covered by a later task (depends on T2107)
- [x] T2109 [P] Merge tests: add an idea fixture to `tests/unit/domain-merge-every-field.test.ts` so `resurfaced_on` and `snoozed_until` are checked by its loop; new property test `tests/unit/ideas/idea-text-merge.test.ts`: two devices edit one idea from a common base in every interleaving; after convergence `title === ideaTitleFromText(notes)` (SC-005) (depends on T2108, T2113)
- [x] T2110 [P] Update `tests/unit/migration-item-type-fields-check.test.ts` to read `0027_idea_items.ts` as the latest items check; assert the `idea` branch (non-blank notes, the three statuses, every other column null, `checked = false`) and `items_idea_fields` (failing first)
- [x] T2111 Integration tests `tests/integration/ideas-sync.test.ts` per [ideas-sync-api § Tests](contracts/ideas-sync-api.md#tests): two-device round trip of a 3-line text, concurrent text and status edits, concurrent text edits (later stamp wins both), claim and snooze against a text edit, 422 on bad rows, database checks on direct inserts, isolation between accounts, migration `up` / `down` / `up` round trip under the schema lock with pre-021 rows untouched (SC-015) (failing first)
- [x] T2112 [P] Unit tests `tests/unit/ideas/idea-use-cases.test.ts` (fake repository and clock): `createIdea` stores normalised notes, derived title, status open, **one stamp** on title and notes; `updateIdeaText` stamps both with one stamp **even when the first line is unchanged**, is a no-op for an unchanged normalised text, refuses empty and too long, never touches status, `createdAt`, `resurfacedOn`, `snoozedUntil`; `setIdeaStatus` writes only status through `updateItem`; `claimResurfacedIdea` writes only `resurfacedOn`; `snoozeIdea` writes D + 30 and `unsnoozeIdea` the previous value; all work with no network port
- [x] T2113 Implement `src/application/ideas/idea-use-cases.ts`; wire it in `src/composition/client.ts` (small additive edit) (depends on T2106, T2108, T2112)
- [x] T2114 Migration `db/migrations/0027_idea_items.ts` (+ `db/migrations/index.ts`) per [data-model § Postgres migration](data-model.md#postgres-migration-0027_idea_items); `IDEA_STATUSES_SQL` in `db/migrations/shared/item-type-status-sql.ts`; regenerate `src/adapters/postgres/db-types.ts` (`yarn db:codegen`); map `resurfaced_on` and `snoozed_until` in `src/adapters/postgres/item-repository.ts` (`toWire`, `toRow`, `doUpdateSet`) (depends on T2108, T2110, T2111)
- [x] T2115 [P] Unit tests in `tests/unit/i18n/format.test.ts` (extend) for `formatLongAgoFr`: 0–6 days delegate to `formatDaysAgoFr`; 21 days « il y a 3 semaines »; 30 Nov → 31 Dec « il y a un mois »; 31 Jan → 28 Feb « il y a 4 semaines »; 31 Jan → 2 Mar « il y a un mois »; 5 months; 11 months; exactly 1 year « il y a 1 an »; 2 years; leap day
- [x] T2116 Implement `formatLongAgoFr` in `src/i18n/format.ts` (depends on T2101, T2115)
- [x] T2117 [P] Unit tests for the generic consumers ([research R21](research.md#r21--generic-consumers-of-item-types)): `link-search` never returns ideas (FR-064); « En cours » (`in-progress.ts`) never selects an idea; `items.counts()` counts ideas; quick-add local matches exclude ideas; `LIST_TYPE_VISUAL.idea` is `Lightbulb` / `plume`; `TYPE_LABEL` and the search `TYPE_LABEL_KEY` read « Idée »
- [x] T2118 Implement the generic entries: `src/application/links/link-search.ts`, `src/application/today/in-progress.ts`, `src/components/list-type-visual.ts`, `src/components/quick-add/quick-add-labels.ts`, `src/components/quick-add/cover-src.ts`, `src/app/(app)/search/page.tsx`, `src/components/lists/list-config.ts`, `src/components/lists/ListEmptyState.tsx`, `src/components/items/item-read-model.ts` and `item-detail-shared.ts` fallbacks (depends on T2108, T2117)

**Checkpoint**: migration 0028 applies; the items channel carries ideas; domain, use-case, merge and integration tests green; the 014 block reads « Une suggestion ».

---

## Phase 3: User Story 1 — Note an idea in a few seconds (P1) MVP

**Goal**: FR-001 to FR-012. **Independent test**: spec US1.

- [x] T2119 [P] [US1] Unit tests `tests/unit/quick-add/quick-add-idea.test.ts`: `QUICK_ADD_CHIPS` order with `idea` second; `manualKindsFor("all")` lists `idea` right after `souvenir`; `manualKindsFor("idea")` = `["idea"]`; no catalog query for the idea chip; `addIdea` passes the **raw** text (no `trimQuery` collapse) to `createIdea`; `returnKeyAction({ chip, key, metaKey, ctrlKey, isComposing })`: idea + Return → newline, idea + ⌘/Ctrl + Return → save, composing → ignore, other chips unchanged; `quickAddChipFromPath("/lists/ideas")` → `idea`; the save row is offered only for non-blank text and hidden above 50 000 characters
- [x] T2120 [US1] Implement in `src/application/quick-add/quick-add.ts`, `quick-add-query.ts` and `quick-add-actions.ts` (chip, `ManualKind`, rows, `addIdea`, `returnKeyAction`, exclusions) and `src/components/quick-add/item-type-from-path.ts` (depends on T2113, T2119)
- [x] T2121 [US1] `src/components/quick-add/quick-add-field.tsx`: one auto-growing `<textarea rows={1}>` for every chip (1 to 6 lines), same test id and label, idea-mode attributes (`autoCorrect`, `spellCheck`, `autoCapitalize`, `enterKeyHint`, placeholder, `aria-describedby` hint), Return handling through `returnKeyAction`, never rewrites its value while typing or composing; other chips keep today's behaviour (FR-003, FR-004) (depends on T2120)
- [x] T2122 [US1] `src/components/quick-add/quick-add-sheet.tsx`: the « Idée » chip, the save row « Noter l'idée » (`quick-add-idea-save`), chaining (clear, keep focus), footer « {n} idée(s) notée(s) : … » (`quick-add-idea-saved`), live region « Idée notée. », too-long line, the « Autre » row « Idée « … » », preset on `/lists/ideas`, no network line on the idea chip, performance marks `muni:idea-capture-*` / `muni:idea-save*` (FR-005 to FR-010) (depends on T2121)
- [x] T2123 [US1] Aujourd'hui shortcut in `src/components/today/capture-field.tsx`: wrapper with `today-capture` (unchanged) and `today-capture-idea` (`Lightbulb` + « Idée », `aria-label` « Noter une idée », ≥ 44 × 44 px) opening quick add on Idée (FR-008) (depends on T2122)
- [x] T2124 [P] [US1] E2E `tests/e2e/ideas-capture.spec.ts` (390 × 844): offline from Aujourd'hui via the shortcut, **2 taps** counted; from Livres via + and the chip, **3 taps**, a text with 5 lines and a blank line; under « Tout », type then choose « Idée »: the text stays; Return adds a line, Ctrl + Return saves; chaining shows « 2 idées notées »; the « Autre » row saves from « Tout »; reload offline: the three texts are in the store exactly (after the trim rule); online: a second context signed in to the same account shows them after one sync (SC-001, SC-003) (depends on T2123)

---

## Phase 4: User Story 2 — My ideas: open first, then réalisées and archivées (P1)

**Goal**: FR-013 to FR-027. **Independent test**: spec US2.

- [x] T2125 [P] [US2] Unit tests `tests/unit/lists/list-view-ideas.test.ts`: `TABS.idea` = open, realized, archived; `defaultListTab("idea")` is `open` even with a remembered tab; `itemsInTab` (null status in « open »); ordering by `createdAt` desc, « realized » by status stamp under `recentlyDone`; `rowMetaParts` « notée … » / « réalisée … » / « archivée … » through `formatDaysAgoFr`; `advanceAction` « Réalisée » in open, « Rouvrir » elsewhere; `statusOptionsFor` the three states; `statusChangePatch` writes status only; `filterItemsForListLocalSearch` matches a word on the fourth line of an idea
- [x] T2126 [US2] Implement `src/application/lists/list-view.ts` (`TABS`, `DONE_STATUSES` + `realized`, default tab, meta, swipe and sheet actions) and `src/domain/list-local-search.ts`; `list.group.recentlyDone.idea` in `groupLabelKey` (depends on T2108, T2125)
- [x] T2127 [US2] Navigation and list screen: update `tests/unit/navigation/route-map.test.ts` first (`/lists/ideas`, `libraryEntryForItemType("idea")`); then `libraryEntry("ideas", …)` and `LibraryEntryKey` in `src/components/nav-config.ts`; `ROUTE_TO_TYPE.ideas` in `src/components/lists/list-page-content.tsx`; `list-bulk.tsx` keeps « Supprimer » only for ideas; `Lightbulb` icon rows with no cover in `list-screen.tsx`; display title everywhere a row shows an idea (FR-018 to FR-024, FR-026) (depends on T2118, T2126)
- [x] T2128 [P] [US2] Unit tests `tests/unit/search/search-ideas.test.ts`: `search.ts` finds an idea by any word of `notes` (normalised, accents ignored), returns the display title, the label « Idée », and the first matching line as meta when the match is not in the title
- [x] T2129 [US2] Implement in `src/application/search.ts` and `src/app/(app)/search/page.tsx` (FR-025) (depends on T2128)
- [x] T2130 [P] [US2] Unit tests `tests/unit/ideas/idea-detail-model.test.ts`: `ideaDisplayTitle` (from notes, fallback to title); page dates « Notée … », « Réalisée … », « Archivée … » from the status stamp; actions per state (open → Réalisée + Archiver; réalisée → Rouvrir + Archiver; archivée → Rouvrir + Réalisée); edit save disabled for empty and too-long texts
- [x] T2131 [US2] `src/components/items/idea-detail.tsx` read view (state chip, Newsreader text with `pre-wrap` and `overflow-wrap: anywhere`, dates, actions with the status toast and « Annuler », quiet « Supprimer » with undo, no « Liés ») and the idea branch in `src/components/items/item-detail-screen.tsx`; back link « ← Idées » (FR-016, FR-017, FR-027, FR-064) (depends on T2113, T2130)
- [x] T2132 [US2] Edit mode of `idea-detail.tsx` (`?edit=1`): one text area (≥ 16 px, autocorrect on, auto-growing, label « Ton idée »), « Enregistrer » → `updateIdeaText`, empty hint « Écris quelque chose, ou supprime l'idée. », too-long line, existing dirty guard and « Modifications enregistrées » (depends on T2131)
- [x] T2133 [P] [US2] E2E `tests/e2e/ideas-list.spec.ts` (390 × 844): Bibliothèque « Idées » with its count; the list opens on « Ouvertes » even after leaving it on « Archivées »; swipe right → « Réalisées », « Annuler » brings it back; archive from the action sheet; reopen from « Archivées »; edit the first line → the row title follows; delete with swipe left, « Annuler » restores the state; global search and list search find a word only on the fourth line; all offline, then a second context shows the result after one sync (SC-006, SC-014) (depends on T2127, T2129, T2132)

**Checkpoint (P1)**: ideas captured offline, listed by state, edited, transitioned, deleted with undo, found by search; CI green.

---

## Phase 5: User Story 3 — An old idea comes back on Aujourd'hui (P2)

**Goal**: FR-033 to FR-043. **Independent test**: spec US3.

- [x] T2134 [P] [US3] Unit tests `tests/unit/ideas/resurfacing.test.ts`: every row of the [decision table](contracts/resurfacing-rule.md#decision-table-unit-tests-at-least-30-cases) (≥ 33 cases), plus `ageDays` and the claim flag
- [x] T2135 [P] [US3] Unit tests `tests/unit/ideas/resurfacing-simulation.test.ts`: the seeded 365-day simulation and the two-device offline convergence of [resurfacing-rule § Simulation](contracts/resurfacing-rule.md#simulation-unit-sc-007) (SC-007)
- [x] T2136 [US3] Implement `src/domain/ideas/resurfacing.ts` (constants, `pickResurfacedIdea`, a private UTC day-number helper) (depends on T2134, T2135)
- [x] T2137 [P] [US3] Unit tests `tests/unit/ideas/resurfacing-use-case.test.ts` (fake repository, fixed clock): candidates built from every idea row including deleted ones (`query({ type: "idea", includeDeleted: true })` or the Aujourd'hui snapshot), `notedOn` in Europe/Paris (an idea noted at 23:30 UTC counts on the next Paris day); a `show` with claim writes `resurfacedOn` once and only then; a second load the same day writes nothing; « Réalisée », « Archiver », « Plus tard » and their undos write exactly one field each; no write when the decision is `none`
- [x] T2138 [US3] Implement `src/application/ideas/resurfacing-use-case.ts`; add `resurfacedIdea` (idea, age phrase inputs) to `TodaySnapshot` in `src/application/today/today-use-cases.ts` from the items already read; wire in `src/composition/client.ts` (depends on T2113, T2136, T2137)
- [x] T2139 [US3] `src/components/today/idea-resurfacing-card.tsx` and its placement in `today-screen.tsx` after « Ta semaine » and before « Une suggestion », inside the first-read gate and `muni:today-ready`: heading from `ideas.resurface.heading` + `formatLongAgoFr` (first letter capitalised), Newsreader text clamped to 4 lines as a link, « Réalisée » (secondary), « Archiver » and « Plus tard » (quiet), toasts with « Annuler », card collapse without moving the blocks above (FR-039 to FR-042) (depends on T2116, T2138)
- [x] T2140 [P] [US3] E2E `tests/e2e/ideas-resurfacing.spec.ts` with `page.clock` (390 × 844): seed ideas aged 10, 35 and 50 days, one realised aged 40 and one deleted aged 60 → the 50-day idea with « Il y a un mois, tu as noté… »; reload → same idea; « Plus tard » → card gone, toast, nothing else that day; +1 and +2 days → no card; +3 days → the 35-day idea; « Réalisée » → celebration, card gone, idea in « Réalisées »; « Annuler » brings the card back; no notification permission is ever requested; update the block order in `tests/e2e/today.spec.ts` (SC-008) (depends on T2139)

---

## Phase 6: User Stories 4 and 5 — Celebrate and count (P3)

**Goal**: FR-046 to FR-051. **Independent tests**: spec US4 and US5.

- [x] T2141 [P] [US4] Unit tests `tests/unit/celebrations/idea-realized.test.ts`: entering `realized` from open or archived celebrates `idea_realized:{id}` with the display title; leaving it retracts; réalisée → ouverte → réalisée in one session shows **1**; a bulk update and a synced change show **0**; the copy « Idée réalisée : {titre}. » (SC-009)
- [x] T2142 [US4] Implement the `idea_realized` kind in `src/application/celebrations/celebration.ts` and `triggers.ts`, the copy in `src/components/celebration/celebration-copy.ts` (depends on T2141)
- [x] T2143 [P] [US4] Unit tests `tests/unit/memories-growth/achievement-ideas.test.ts`: `ideas_realized` thresholds 1, 10, 25, 50, 100; events ordered by status-stamp day; deleted and reopened ideas not counted; earned rows kept when an idea is reopened; deterministic ids; no link; titles « Première idée réalisée » / « {count} idées réalisées »
- [x] T2144 [US4] Implement the rule and its `realizedIdeas` input in `src/application/memories-growth/achievement-rules.ts` and the trigger inputs (`achievement-triggers.ts`) (depends on T2143)
- [x] T2145 [P] [US5] Unit tests `tests/unit/recap/ideas-recap.test.ts`: `summarizeIdeas` per week, month and year; an idea noted in October and realised in November counts in November's realised; deleted ideas excluded; sentence variants « 8 idées notées, 2 réalisées », « 3 idées notées », « 2 idées réalisées », « 1 idée notée, 1 réalisée »; a period with only ideas is not empty; Fil de vie, « Ta semaine » and heatmap inputs unchanged (SC-010)
- [x] T2146 [US5] Implement `src/domain/ideas/ideas-recap.ts`, `RecapSnapshot.ideas` in `src/domain/recap.ts` and the récap builder (depends on T2145)
- [x] T2147 [US5] `src/components/recap/recap-ideas-section.tsx` (`recap-ideas`, sentence, up to 10 lines, « et {n} autres ») in the récap screen (depends on T2146)
- [x] T2148 [P] [US4] [US5] E2E `tests/e2e/ideas-celebrate-recap.spec.ts`: one celebration for réalisée → ouverte → réalisée; « Première idée réalisée » in Réalisations; the récap of a seeded month reads « 8 idées notées, 2 réalisées » with 2 lines; a month without realisations reads « 3 idées notées » (SC-009, SC-010) (depends on T2142, T2144, T2147)

---

## Phase 7: Polish and cross-cutting

- [x] T2149 [P] Tone and copy: extend `tests/unit/memories-growth/tone.test.ts` (or add `tests/unit/ideas/tone.test.ts`) to the `ideas.`, `recap.ideas.`, `quickAdd.idea`, `today.capture.` and `today.suggestion.` keys; the i18n audit passes with no hard-coded string (SC-013)
- [x] T2150 [P] Accessibility (SC-012): axe on the Idées list (each tab), the idea page (read and edit), quick add on « Idée » and Aujourd'hui with the card, light and dark; ≥ 44 px targets; 16 px text areas; keyboard order of the capture wrapper and the card. Use the 016 a11y helpers (`tests/e2e/a11y-helpers.ts`, 016 T1601) if they exist; otherwise add `@axe-core/playwright` as 016 T1601 describes
- [x] T2151 [P] Timing e2e `tests/e2e/ideas-capture-timing.spec.ts`: 10 offline captures at 4× CPU (`Emulation.setCPUThrottlingRate`), p95 of `muni:idea-capture` ≤ 500 ms and of `muni:idea-save` ≤ 150 ms (SC-002)
- [x] T2152 [P] Budget: extend the SC-010 test of `tests/e2e/today.spec.ts` to 1 000 items of which 300 are ideas, with a resurfaced idea, still < 1 s at 4× CPU (SC-011)
- [x] T2153 [P] Edge cases e2e (add to `ideas-list.spec.ts`): a 2 000-character single-line idea wraps with no horizontal scroll at 320 px; 200 % text keeps the card and page readable; a pasted CRLF text is stored with `\n`
- [x] T2154 [P] Docs: « Amended by 021 » notes in 016 `contracts/ui-routes.md` (chips order, capture field, Aujourd'hui block order and test ids), 014 (renamed block), 011 (« Idées » section) and 015 (rule `ideas_realized`); one line in `docs/design-specification.md` § 3.2 (ideas use `plume` and `Lightbulb`); set this spec's Status to « Implemented »; tick tasks
- [x] T2155 Screenshots with `node scripts/dev/shoot.mjs` (server started by `scripts/dev/serve.sh` without `--isolated-db`): `/lists/ideas` (each tab), an idea page (read and edit), Aujourd'hui with the shortcut and the card, quick add on « Idée » with a multi-line text (steps module); look at every image, fix what is broken
- [x] T2156 Run `scripts/integrate-branch.sh --checks-only --base main` and the e2e specs `ideas-capture`, `ideas-list`, `ideas-resurfacing`, `ideas-celebrate-recap`, `ideas-capture-timing`, `today`, `activity-suggestions` through `scripts/dev/e2e.sh` (last run with `--stop`); confirm coverage ≥ 80 % on the new domain, application and adapter files and the architecture test green
- [ ] T2157 Rollout check after the deploy (owner or orchestrator, with the private operations notes; nothing server-specific in the repo): migration 0027 applied; a tab opened before the deploy shows « Une nouvelle version de Muni est prête. » and syncs again after « Recharger »; an idea noted on the phone reaches the computer; no 422 in the sync logs

---

## Dependencies & order

- Phase 1 first: T2104 (rename) lands before any card or copy for ideas, so the word « idée » is free.
- Phase 2 blocks every story. Inside it: T2105 → T2106; T2107 → T2108; T2110 + T2111 → T2114; T2112 → T2113; T2115 → T2116; T2117 → T2118. T2109 needs T2108 and the writer of T2113.
- US1 and US2 are independent once Phase 2 is done (both need T2113); US2's T2127 needs T2118. Ship them together (P1 checkpoint).
- US3 needs T2113 and T2116; its card needs the Aujourd'hui gate from 016 (on `main`).
- US4 and US5 need only Phase 2; the e2e T2148 needs US2's list or page actions to realise an idea.
- **Release**: Phase 2's wire change starts the rollout (older tabs reload, [research R16](research.md#r16--rollout-strict-wire-old-tabs-and-the-deploy-order)); merge Phases 2–4 in one release. Never roll back past 021 once ideas exist.
- Parallel: every `[P]` test; T2105, T2107, T2112, T2115, T2117 together; T2119, T2125, T2128, T2130 together after Phase 2; T2134, T2135, T2137 together; T2141, T2143, T2145 together; Phase 7 `[P]` tasks together.

## MVP

Phases 1–4: ideas noted in two or three taps, offline, with dictation and line breaks, then listed in Bibliothèque by state with undo, edit, delete and search. That is the owner's request; resurfacing, celebration and the récap follow.

## Counts

57 tasks: Setup and rename 4 · Foundational 14 · US1 6 · US2 9 · US3 7 · US4 + US5 8 · Polish 9.
