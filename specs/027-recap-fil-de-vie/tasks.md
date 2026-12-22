# Tasks: Le Récap dans le Fil de vie (027)

**Input**: `/specs/027-recap-fil-de-vie/`

**Prerequisites**: 026 on `main` (`src/application/reading-days/reading-days-query.ts`, the `reading` line in the Fil de vie). Design docs: [spec.md](spec.md), [plan.md](plan.md). If 026 were not there, skip what is marked _(026)_: [plan § With 026](plan.md#with-026) lists it all.

**Task IDs**: **T2701–T2799** (the feature 027 band).
- `[P]` = can run in parallel (different files, no dependency).
- `[USn]` = user story.
- **Tests come first** and must fail before the task they cover (T2703 excepted: it must pass before and after).

**One visible push**: waves 1 and 2 ship code that no page uses. **The page (T2727–T2733) and its entrances (T2734–T2739) go to `main` in one `integrate-branch.sh` call** (T2740). `main` deploys on every green push, so never push one without the other.

**E2E rules**: the same as 020–025.
- Run through `scripts/dev/e2e.sh <port> <spec…>` (production build, its own database), viewport **390 × 844** unless stated.
- Local seeding uses `seedLocal` (`tests/e2e/today-helpers.ts`). Seeding through the sync API needs a `page.reload()` before the device sees the data.
- Days are Europe/Paris days, relative to today (`parisDateKey`), except in a fixed past month.
- Offline steps use `context.setOffline(true)` on a device whose worker is ready (`signInWithWorker`, `tests/e2e/pages-from-device-helpers.ts`).
- Edits to the shared helpers are small and additive.

**Existing test ids stay** where the behaviour stays: `timeline-month`, `timeline-day`, `timeline-entry`, `timeline-entry-kind`, `timeline-entry-link`, `timeline-filters`, `timeline-filter-*`, `timeline-load-earlier`, `timeline-start`, `timeline-back-to-today`, `timeline-jump-sheet`, `memories-timeline-empty`. The new ones are fixed in [Interfaces](#interfaces-fixed-between-areas).

---

## Phase 1: Setup

- [ ] T2701 [P] Write `tests/e2e/fil-de-vie-helpers.ts` (data and small readers, no test):
  - `seedCountedDays`: days with 0, 1, 2, 4 and 8 counted events, plus a day with only a réalisation and a goal reached;
  - `seedMixedMonth`: a fixed past month with every kind (souvenirs with a favourite, a finished book, films, episodes, music, recipes, workouts, plants, code days recorded and held only by ideas, free ideas noted and realised, a finished and a released composition, reading days _(026)_), and `MIXED_MONTH_LINES`, the title of every line today's `/recap` lists for it. Run it once against today's `/recap` to confirm that list (SC-006);
  - `seedFiveYears` for the performance spec, with the shape of 015's fixtures (`fiveYears` in `tests/unit/memories-growth/timeline-perf.test.ts`);
  - `squareCounts(page)` and `dayLineCounts(page)`, which read numbers from the page.
- [ ] T2702 [P] Write the unit fixtures `tests/unit/memories-growth/life-fixtures.ts`: a seeded year with every source, a five-year history (moved out of `timeline-perf.test.ts`, which imports it), a random history generator for the property tests, a fixed clock, and in-memory stores that count their reads.
- [ ] T2703 Write the characterization test `tests/unit/memories-growth/figures-unchanged.test.ts` on the seeded year (SC-008): progress and completion day of one goal per metric and of the year goals, every réalisation earned with its day, and « Ta semaine » for four weeks. Expected values are written as literals. It passes on today's code and must stay green in every later branch. Depends on T2702.
- [ ] T2704 Add the `idea_realized` kind to `TimelineEntry` in `src/application/memories-growth/timeline.ts` ([plan § The life ledger](plan.md#the-life-ledger)), with its visual in `src/components/memories/timeline-format.ts` (`Lightbulb`, `plume`, label « Idée réalisée », link `/items/{id}`, the project's name as meta), its card in `src/components/memories/timeline-entry.tsx`, its rank in a day, the key `memories.timeline.kind.ideaRealized`, and cases in `tests/unit/memories-growth/timeline-format.test.ts`. Nothing produces it yet.

---

## Phase 2: Foundation (wave 1; three agents in parallel, once T2704 is on `main`)

### Ledger and filter

- [ ] T2705 [P] Write `tests/unit/memories-growth/timeline-filter.test.ts` (failing first):
  - `timelineEntryMatches` for every kind: a project's idea under « Code », a free one under « Idées », `reading` under « Livres » _(026)_;
  - a saved filter without `ideas`: everything on → « Tout »; the domain list from before 020 → « Tout »; a partial one → `ideas: false`; garbage → « Tout »;
  - `onlyChip` from « Tout », from another chip, from two chips, and back to « Tout » on the second tap; `isOnlyChip`;
  - the chip rules moved from `timeline-format.test.ts`.
- [ ] T2706 Create `src/application/memories-growth/timeline-filter.ts` ([plan § Filter](plan.md#filter-srcapplicationmemories-growthtimeline-filterts-new)), depending on T2704 and T2705: move the filter type, the parsing, the chips and their logic from `timeline.ts` and `src/components/memories/timeline-filter-logic.ts` (deleted), and update the imports. **The « Idées » chip stays out of `TIMELINE_CHIPS`** until T2732: nothing visible changes.
- [ ] T2707 [P] Write `tests/unit/memories-growth/life-ledger.test.ts` (failing first), covering FR-005, FR-006 and FR-007:
  - what makes a line and what counts, row by row of [plan § What becomes a line, and what counts](plan.md#what-becomes-a-line-and-what-counts);
  - code: recorded day without idea → 1; recorded day with two ideas → 3; one idea, not recorded → 1, no « Avancée » line, and the raw code line kept;
  - a free idea reopened leaves; an idea whose project was deleted is free; deleted souvenirs and items leave;
  - a finished book also read that day → 1 _(026)_;
  - nothing after today; the order inside a day; `timelineEntryKey` unique and stable on the seeded year;
  - each source failing alone: the others stay (D5);
  - **one read**: each item type, workouts and music lists read once per `load()`;
  - goals equal to `listCompleted` without the second argument;
  - `load()` under 250 ms on the five-year history;
  - the SC-001 property: on random histories, `counts` equals the counted lines of every day.
- [ ] T2708 Make the additive changes ([plan § Two small additions to the code lines](plan.md#two-small-additions-to-the-code-lines), [plan § One read](plan.md#one-read)), depending on T2703:
  - `recorded` in `src/application/ports/code-projects-recap-repository.ts` and `src/application/code-projects/code-recap-query.ts`;
  - `codeIdeas` and `codeDayRecorded` in `src/domain/recap.ts` and `src/application/recap/contributors/code-projects-contributor.ts`;
  - the optional `sources` argument of `listCompleted` in `src/application/memories-growth/goal-use-cases.ts`;
  - their cases in `tests/unit/recap/code-projects-contributor.test.ts`, `tests/unit/project-ideas/recap-and-rules.test.ts` and `tests/unit/memories-growth/goal-use-cases.test.ts`.
- [ ] T2709 Implement `src/application/memories-growth/life-ledger.ts`. Depends on T2706, T2707 and T2708.
- [ ] T2710 Wire `getLifeLedger()`: `src/composition/client-memories-resurfacing.ts`, `src/composition/client-code-projects-recap.ts` (optional `items`), `src/composition/client.ts` (additive: the getter, the composition, session and reading day _(026)_ subscriptions). Depends on T2709.

### Period, URL and worker

- [ ] T2711 [P] Write the tests (failing first) in `tests/unit/recap/period.test.ts` and `tests/unit/memories-growth/period-url.test.ts`:
  - `periodHolding`, `isCurrentPeriod`;
  - `changeGranularity`: year 2025 → December 2025; November → 30 November; a week across New Year; never after today;
  - `stepPeriod`: null after the current period, back and forth over months of 28 to 31 days and over a leap year;
  - `readPeriod`: every row of [plan § URL](plan.md#url-srcapplicationmemories-growthperiod-urlts-new);
  - `readPeriod(souvenirsHref(p))` gives back the same bounds, for every granularity (property).
- [ ] T2712 Implement the four functions in `src/application/recap/period.ts` and create `src/application/memories-growth/period-url.ts`. `setPeriodGranularity` stays until T2745. Depends on T2711.
- [ ] T2713 [P] Extend `tests/unit/sw-runtime-caching.test.ts` (failing first): `storedPageUrl` drops `_rsc`, `period`, `date` and `month`, and keeps any other parameter; an RSC navigation to `/souvenirs?month=2026-11` follows the stored-page rule (`"fail"`); `/people/p1?period=week` doesn't; `/?from=sign-in` still goes to the network.
- [ ] T2714 Implement it in `src/app/sw-runtime-caching.ts` and `src/app/sw.ts` ([plan § /recap and the service worker](plan.md#recap-and-the-service-worker)). Check offline on a production build that `/souvenirs?month=2026-03` and `/recap?period=year` open without having been visited, and run `launch-pages-from-device` and `app-update`. Depends on T2713.

### Squares

- [ ] T2715 [P] Write the tests (failing first):
  - `tests/unit/design/tokens-contrast.test.ts`: the five tokens in the three theme blocks, the outline at 3:1 on `brume`, `carte` and `trait`, 1.3:1 between neighbours, darker in light, brighter in dark;
  - `tests/unit/memories-growth/activity-squares.test.ts`: every cell of FR-008's table, a busiest day of 1, 2, 4, 8 and 20, the busiest day outside the window ignored, 84 and 365 days ending today.
- [ ] T2716 Add the tokens to `src/app/globals.css` ([plan § Tokens](plan.md#tokens)) and implement `src/application/memories-growth/activity-squares.ts`. Depends on T2715.
- [ ] T2717 [P] Write the tests (failing first):
  - `tests/unit/memories-growth/activity-squares-logic.test.ts`: seven rows; 12, 13 and 53 columns; `squareAt` in gaps, on the edges and on padding cells; every arrow, Home and End, bounded by the window;
  - `tests/unit/memories-growth/activity-squares-view.test.ts` (as `tests/unit/shopping/quantity-control.test.ts` does): grid, rows and cells, one tab stop, names with their number, « 1 activité », legend words, caption row always present.
- [ ] T2718 Implement `src/components/memories/activity-squares.tsx`, `src/components/memories/activity-squares-logic.ts` and `src/components/memories/use-squares-window.ts` ([plan § The grid](plan.md#the-grid-srccomponentsmemoriesactivity-squarestsx-new)), with the `memories.squares.*` keys (additive). Depends on T2716 and T2717.

---

## Phase 3: Summary and thread (wave 2; two agents in parallel, once T2710, T2712 and T2718 are on `main`)

### Summary

- [ ] T2719 [P] Write `tests/unit/memories-growth/period-summary.test.ts` (failing first), covering FR-016, FR-017 and FR-019:
  - the order: souvenirs, the kinds of « Ta semaine », « jours de lecture » after the books _(026)_, code, ideas; every kind of `WEEK_ACTIVITY_KINDS` has its place;
  - only non-zero parts; each part's chip; none for « idées notées » alone;
  - code days with an idea-only day; « projets avancés » for a day;
  - reading days: 0 when the only days are finish days _(026)_;
  - « Moments forts » for a month and a year only, favourites first; the composition summary;
  - `empty` is false for a week with only a réalisation, a goal reached or a noted idea;
  - the parts add up to the period's counted lines, with the exceptions of the plan (property).
- [ ] T2720 Implement `src/application/memories-growth/period-summary.ts` ([plan § Summary](plan.md#summary)), and let `selectHighlights` return every row (its limit of 10 becomes an option today's callers pass). Depends on T2719.
- [ ] T2721 [P] Write `tests/unit/memories-growth/timeline-summary.test.ts` (failing first): the sentence « 4 souvenirs · 6 films vus · 2 livres terminés · 9 jours de lecture · 12 jours de code, 5 idées réalisées » and its singulars; no « ce mois-ci »; buttons with `aria-pressed`; 5 rows then « et {n} autres dans le fil »; the folded composition, with and without a duration, and with only a release; the calm line.
- [ ] T2722 Implement `src/components/memories/timeline-summary.tsx` and `src/components/memories/timeline-summary-text.ts`, export `activitySegments` from `src/components/today/week-sentence-text.ts`, and add the `memories.summary.*` and `memories.highlights.others_*` keys. Depends on T2720 and T2721.

### Thread

- [ ] T2723 [P] Write `tests/unit/memories-growth/life-thread.test.ts` (failing first), covering FR-020 and FR-022:
  - nothing after the period; the first day is the period's latest with a line, else the latest before it;
  - `earlierFrom` for a day, a week inside a month, a week across two months, a month, a year, and a period without lines;
  - months without lines skipped; `next`; `whole` false for a month cut by the period's end;
  - `hiddenInPeriod` counts réalisations and goals too, and is 0 under « Tout »;
  - under 50 ms on the five-year history, with no read.
- [ ] T2724 Implement `src/application/memories-growth/life-thread.ts` ([plan § Thread](plan.md#thread)). Depends on T2723.
- [ ] T2725 [P] Write `tests/unit/memories-growth/timeline-period-bar.test.ts` and `tests/unit/memories-growth/timeline-thread.test.ts` (failing first): ▶ disabled on the current period; « Aujourd'hui » and « Hier » for a day only; the label's accessible name; the announcement after a change only; « Plus tôt » inside a month and above a month heading; the count only on whole months; `data-counted` on each line; the filter line and the empty filter, never both.
- [ ] T2726 Implement `src/components/memories/timeline-period-bar.tsx`, `src/components/memories/timeline-thread.tsx` (the month section and « Voir {mois} », taken out of `timeline-view.tsx` by copy, the original goes in T2731) and `src/components/memories/use-reading-place.ts`, with the `memories.period.*`, `memories.timeline.earlier` and `memories.timeline.filter.hidden_*` keys. Depends on T2724 and T2725.

---

## Phase 4: User Stories 1, 2 and 3 — the page (P1, wave 3, branch **fil-page**) 🎯

**Independent test**: the four specs of T2727–T2730.

- [ ] T2727 [US1] Write e2e `tests/e2e/fil-de-vie-squares.spec.ts` (failing first), covering US1 scenarios 1–5, SC-001 and SC-002:
  - `seedCountedDays`: each square's `data-count` and `data-shade`; the réalisation and the goal darken nothing; a busiest day of 2 isn't the darkest;
  - every one of the 84 days: square number = counted lines of its day; the same for 365 days at 1280 px on a seeded year;
  - touch: a tap names the day, a horizontal slide changes it, a vertical slide scrolls and selects nothing, nothing moves under the grid; « Voir ce jour » is at least 44 px high, sets `?period=day&date=…`, and shows the day's lines: two taps;
  - keyboard: one stop, arrows, Enter; the cell's name « samedi 19 décembre 2026 : 5 activités »;
  - the filter chips and the period don't change the squares.
- [ ] T2728 [US2] Write e2e `tests/e2e/fil-de-vie-period.spec.ts` (failing first), covering US2 scenarios 1–3, 5 and 6, on three months of history:
  - no parameter → this week, the thread starts today, ▶ disabled;
  - ◀ in each granularity: no later day, « Plus tôt », « Revenir à aujourd'hui »;
  - year 2025 → « Mois » → December 2025;
  - « Aller à… » from the label; scrolling reaches the earlier months;
  - back, forward, reload, and an entry opened then left, all restore the period;
  - an empty period shows the calm line, then what came before; a week with only a réalisation doesn't show that line;
  - a change is announced and focus stays;
  - a souvenir pulled while the owner reads an older day doesn't move that day on screen; so does midnight (`page.clock`).
- [ ] T2729 [US2] Write e2e `tests/e2e/fil-de-vie-summary.spec.ts` (failing first), covering US2 scenario 4, US3 scenario 1, FR-016 to FR-019 and SC-006:
  - the sentence of `seedMixedMonth`, for the month, the year and one day;
  - « {n} films vus » filters the thread, reads as pressed, and a second tap shows everything;
  - « {n} moments masqués par le filtre » and « Tout afficher »;
  - « Moments forts » for a month and a year, 5 rows, « et {n} autres dans le fil »; each row opens its page;
  - the composition line, folded then open;
  - **SC-006**: every title of `MIXED_MONTH_LINES` is in the summary or in the thread.
- [ ] T2730 [US3] Write e2e `tests/e2e/fil-de-vie-counts.spec.ts` (failing first), covering US3 scenarios 1–3:
  - a week with three souvenirs and one realised idea shows them in the squares, the summary and the thread;
  - reopening the idea removes its line and its share of the square;
  - a project idea shows « Idée réalisée » with the project's name and opens the idea; without « Avancé aujourd'hui » the day counts 1, with it 2;
  - a book read and finished the same day counts 1; two books read count 2 _(026)_;
  - a filter saved before 027 with everything on reads as « Tout »; « Idées » shows free ideas only.
- [ ] T2731 [US1] [US2] [US3] Swap the page ([plan § Page composition](plan.md#page-composition)), depending on T2722, T2726 and T2727–T2730:
  - create `src/components/memories/use-life-ledger.ts`;
  - rewrite `src/components/memories/timeline-view.tsx`: squares, period bar, summary, « Regarder en arrière », « Ton carnet », chips, thread; the empty account; the jump sheet;
  - share the loading shell with `src/app/(app)/souvenirs/page.tsx` (`Suspense` kept, squares' height reserved, no date, no data);
  - delete `src/components/memories/use-timeline.ts`.
- [ ] T2732 [US3] Add « Idées » to `TIMELINE_CHIPS` in `src/application/memories-growth/timeline-filter.ts` and to `src/components/memories/timeline-filters.tsx`, with the key `memories.timeline.filter.ideas`. Depends on T2731.
- [ ] T2733 Update the specs that rely on the Fil de vie's layout: `memories-timeline`, `memories-a11y`, `progression-achievements`. Run `memories-hubs`, `progression-goals`, `people-search`, `people-souvenirs`, `quick-add`, `aube-identity`, `safe-area`, `launch-pages-from-device` and `today`, and fix what the new layout breaks. Depends on T2731.

---

## Phase 5: User Story 4 — Old links still work (P2, wave 3, branch **fil-entrances**)

**Independent test**: the spec of T2734.

- [ ] T2734 [US4] Write e2e `tests/e2e/fil-de-vie-links.spec.ts` (failing first), covering US4 scenarios 1–3 and SC-005:
  - the fixed list, **online then offline** without an earlier visit: `/recap`; `/recap?period=` day, week, month and year, with and without `date`; `/recap?period=month&date=2026-02-31`; a future date; `/souvenirs?month=2026-03`; `/souvenirs?month=2999-01`; `/souvenirs?period=month&date=2026-11-30`. Each one ends on `/souvenirs` with the right label;
  - the browser's back button doesn't return to `/recap`;
  - « Ta semaine » opens this week, with its hidden text;
  - two tiles in « Regarder en arrière », no « Récap » in the sidebar at 1280 px.
- [ ] T2735 [US4] Create `src/components/memories/recap-redirect.tsx` and use it in `src/app/(app)/recap/page.tsx` ([plan § /recap and the service worker](plan.md#recap-and-the-service-worker)). `tests/unit/static-app-routes.test.ts` stays as it is. Depends on T2714 and T2734.
- [ ] T2736 [US4] Change the entrances ([plan § Entrances (US4)](plan.md#entrances-us4)), depending on T2734: `src/components/nav-config.ts`, `src/components/hub/LookBackSection.tsx`, `src/components/today/week-card.tsx`, the two texts in `src/i18n/fr.json`, `tests/unit/navigation/route-map.test.ts` and `tests/e2e/navigation.spec.ts`.
- [ ] T2737 [US4] Rewrite the récap parts of `ideas-celebrate-recap`, `project-ideas-recap`, `code-projects-look-back` and `composition-recap`, as [plan § E2E specs that open /recap or rely on the layout](plan.md#e2e-specs-that-open-recap-or-rely-on-the-layout) says. Their other tests don't change.
- [ ] T2738 [US4] Rewrite the récap steps of `finish-date`, `fitness-data-safety` and `code-projects-privacy`, and delete `recap.spec.ts`. Each of its checks must have its replacement in the plan's table first.
- [ ] T2739 [US4] Update `tests/e2e/affected-map.json`: `"recap"` → `["fil-de-vie-*", "*-recap", "*-recap-*", "finish-date"]`, new aliases `"timeline"`, `"squares"` and `"ledger"` → `["fil-de-vie-*", "memories-timeline"]`, and `navigation`, `fil-de-vie-links` for `src/app/(app)/recap/**`. Run `tests/unit/dev-tooling/affected-specs.test.ts`.
- [ ] T2740 Integrate **both branches in one call**: `scripts/integrate-branch.sh <fil-page> <fil-entrances>`, after every e2e spec named in T2727–T2738 is green on the two branches together. Then confirm full CI is green on `main` and look at the page on a production build. Depends on T2733 and T2735–T2739.

---

## Phase 6: Polish and rollout (wave 4)

- [ ] T2741 [P] Write `tests/e2e/fil-de-vie-perf.spec.ts`, tagged `@perf` ([plan § Performance](plan.md#performance)), with `seedFiveYears`:
  - offline at 4× CPU: squares, summary and first day under 1 s; a period change under 300 ms, with no request;
  - page requests held 5 s: from the Souvenirs tab and from « Ta semaine », under 1 s.

  Rerun `pages-perf` and `launch-perf`. Record the measures in the spec's header.
- [ ] T2742 [P] Write `tests/e2e/fil-de-vie-a11y.spec.ts` (SC-007): axe in light and dark on the page (a day selected, « Mois » with « Moments forts », composition open, a filter on, the jump sheet, the empty account); 44 px targets; visible focus; at 320 px and at 200 % text, nothing cut and no sideways scroll except the chips; the grid at 768 px with the sidebar scrolls and opens on today.
- [ ] T2743 Fix what T2741 and T2742 reveal. If nothing, tick this task with « none needed ».
- [ ] T2744 Take and review screenshots (mobile light, mobile dark, desktop): the page on this week, a past month with « Moments forts », a year, a selected day, a filter on, an empty period, the empty account; 320 px and 200 % text. Check by eye that the four shades read as one scale in both themes, and tune the tokens within the contrast test if they don't.
- [ ] T2745 Delete the code nothing uses ([plan § What is deleted](plan.md#what-is-deleted)): `src/components/recap/` (the kept texts move first), `src/components/code-projects/code-recap-summary-line.tsx` keeps only its text, the application, domain and composition parts of the table. Move each rule still true from a deleted test to the ledger, thread or summary test **before** deleting it. The characterization test of T2703 stays green. Depends on T2740.
- [ ] T2746 Delete the `fr.json` keys of the same table, after checking with a search that nothing uses each one. No « récap » is left in the texts. Depends on T2745.
- [ ] T2747 [P] Add a dated amendment note (« Amended by 027 ») to every spec of the « Amends » table in [spec.md](spec.md), beside the item it changes:
  - `specs/011-periodic-recap/`: `spec.md` (US3, US7, FR-001, FR-006, FR-010, FR-016, FR-018 to FR-021, Out of scope), `contracts/recap-activity-heatmap.md`, `contracts/recap-period-controls.md`, `contracts/ui-routes.md`;
  - `specs/015-memories-growth/`: `spec.md` (US2, US6, FR-007, FR-009, FR-024), `contracts/timeline-and-progress.md`;
  - `specs/016-refonte-aube/`: `spec.md` (FR-011, FR-042), `contracts/ui-routes.md`;
  - `specs/017-personnes-lieux/contracts/ui-routes.md`;
  - `specs/020-projets-code/spec.md` (FR-026, FR-027), `specs/021-idees/spec.md` (D13, US5, FR-049 to FR-051, Out of scope), `specs/022-suivi-composition/spec.md` (US6, FR-076), `specs/024-idees-projets/spec.md` (FR-013, FR-021);
  - `specs/023-ouverture-rapide/plan.md`: the three ignored parameters.
- [ ] T2748 [P] Update `docs/design-specification.md` (§ 3.1 the five tokens, § 3.3 their pairs, § 9 hubs and the « Pratiques » row of the decisions table) and the status line of `specs/027-recap-fil-de-vie/spec.md`.
- [ ] T2749 Run `scripts/integrate-branch.sh --checks-only --base main` and the affected e2e, integrate, then confirm full CI (e2e included) is green on `main`, and read the `perf` job's numbers.
- [ ] T2750 Do the rollout check after the deploy (nothing server-specific in the repo):
  - **Server half** (orchestrator, with the private operations notes): the new build serves, no error in the app log, `/recap` and `/souvenirs` answer 200.
  - **Owner half**, on the iPhone, after « Recharger »:
    - the squares read well in light and in dark, and sliding a finger on them feels right;
    - « Voir ce jour » on last Saturday shows what they remember;
    - « Ta semaine » opens this week;
    - in airplane mode, the page and an old `/recap` bookmark open;
    - goals and réalisations read as before.

---

## Dependencies and order

- **026 on `main`** → everything else.
- **Setup**: T2701, T2702 and T2704 at any time; T2702 → T2703. **T2703 merges before T2708.**
- **Wave 1**, once T2704 is on `main`:
  - ledger: T2705 → T2706; T2707, T2708 → T2709 → T2710;
  - period and worker: T2711 → T2712; T2713 → T2714;
  - squares: T2715 → T2716; T2717 → T2718.
- **Wave 2**, once T2710, T2712 and T2718 are on `main`:
  - summary: T2719 → T2720; T2721 → T2722;
  - thread: T2723 → T2724; T2725 → T2726.
- **Wave 3**, once wave 2 is on `main`:
  - fil-page: T2727–T2730 → T2731 → T2732, T2733;
  - fil-entrances: T2734 → T2735, T2736; T2737, T2738, T2739;
  - **T2740 merges both in one push.**
- **Wave 4**, once T2740 is live: T2741, T2742 → T2743 → T2744; T2745 → T2746; T2747, T2748; then T2749 → T2750.

**Never half a page on `main`**: until T2740, `/souvenirs` and `/recap` look exactly as today. The only effects before it are invisible or better: links with a period open offline (T2714), and unused tokens and strings.

## Parallel areas (agents) and fixed interfaces

Each agent owns the files listed, and touches no other file except the shared ones named (`src/i18n/fr.json`, `src/composition/client.ts`), with small additive edits. Signatures are fixed here; an agent that needs a change says so in its report instead of editing another area.

| Wave | Agent | Tasks | Files it owns |
|---|---|---|---|
| 0 | **setup** | T2701–T2704 | `tests/e2e/fil-de-vie-helpers.ts`, `tests/unit/memories-growth/{life-fixtures,figures-unchanged.test,timeline-perf.test}.ts`, and for T2704 `src/application/memories-growth/timeline.ts`, `src/components/memories/{timeline-format.ts,timeline-entry.tsx}` |
| 1 | **ledger** | T2705–T2710 | `src/application/memories-growth/{timeline-filter,life-ledger,timeline,goal-use-cases}.ts`, `src/components/memories/timeline-filter-logic.ts`, `src/components/memories/timeline-filters.tsx` (imports), `src/domain/recap.ts`, `src/application/recap/contributors/code-projects-contributor.ts`, `src/application/code-projects/code-recap-query.ts`, `src/application/ports/code-projects-recap-repository.ts`, `src/composition/{client-memories-resurfacing,client-code-projects-recap}.ts`, their tests |
| 1 | **period-worker** | T2711–T2714 | `src/application/recap/period.ts`, `src/application/memories-growth/period-url.ts`, `src/app/sw.ts`, `src/app/sw-runtime-caching.ts`, their tests |
| 1 | **squares** | T2715–T2718 | `src/app/globals.css`, `src/application/memories-growth/activity-squares.ts`, `src/components/memories/{activity-squares.tsx,activity-squares-logic.ts,use-squares-window.ts}`, their tests |
| 2 | **summary** | T2719–T2722 | `src/application/memories-growth/{period-summary,highlights}.ts`, `src/components/memories/{timeline-summary.tsx,timeline-summary-text.ts}`, `src/components/today/week-sentence-text.ts` (one export), their tests |
| 2 | **thread** | T2723–T2726 | `src/application/memories-growth/life-thread.ts`, `src/components/memories/{timeline-period-bar.tsx,timeline-thread.tsx,use-reading-place.ts}`, their tests |
| 3 | **fil-page** | T2727–T2733 | `src/components/memories/{timeline-view.tsx,use-life-ledger.ts,use-timeline.ts,timeline-filters.tsx}`, `src/application/memories-growth/timeline-filter.ts` (one chip), `src/app/(app)/souvenirs/page.tsx`, e2e `fil-de-vie-{squares,period,summary,counts}`, `memories-timeline`, `memories-a11y`, `progression-achievements`, and the specs T2733 finds broken |
| 3 | **fil-entrances** | T2734–T2739 | `src/app/(app)/recap/page.tsx`, `src/components/memories/recap-redirect.tsx`, `src/components/nav-config.ts`, `src/components/hub/LookBackSection.tsx`, `src/components/today/week-card.tsx`, `tests/unit/navigation/route-map.test.ts`, `tests/e2e/affected-map.json`, e2e `fil-de-vie-links`, `navigation`, `recap` (deleted), `ideas-celebrate-recap`, `project-ideas-recap`, `code-projects-look-back`, `composition-recap`, `finish-date`, `fitness-data-safety`, `code-projects-privacy` |
| 4 | **checks** | T2741–T2744 | e2e `fil-de-vie-perf`, `fil-de-vie-a11y`; small fixes in the 027 components |
| 4 | **cleanup-docs** | T2745–T2748 | the files of the « What is deleted » table, the older specs, `docs/design-specification.md` |

**fil-entrances needs the new page to run its e2e.** It writes code and specs against the test ids below. Once fil-page has committed T2731, it rebases on that branch and runs its specs there. T2740 then merges fil-page first; the commits both branches share are applied once.

### Interfaces fixed between areas

```ts
// 026 → ledger, summary
// src/application/reading-days/reading-days-query.ts
export type ReadingDayLine = { bookId: string; title: string; day: string; page: number | null; finished: boolean };
export type ReadingDaysQuery = {
  list(range: { startDate: string; endDate: string }): Promise<ReadingDayLine[]>;
  subscribe(listener: () => void): () => void;
};
export function countReadingDays(lines: readonly ReadingDayLine[]): number;

// setup → everyone
// src/application/memories-growth/timeline.ts: TimelineEntry gains
//   { kind: "idea_realized"; occurredOn: string; sortInstant: string; ideaId: string; title: string;
//     project: { id: string; name: string } | null }

// ledger → summary, thread, fil-page
// src/application/memories-growth/timeline-filter.ts
export type TimelineFilter = { souvenirs: boolean; achievements: boolean; goals: boolean; ideas: boolean;
  domains: RecapDomainId[] };
export type TimelineChip = "souvenirs" | "achievements" | "ideas" | RecapDomainId;
export const TIMELINE_CHIPS: readonly TimelineChip[];             // « ideas » joins it in T2732
export const ALL_TIMELINE_FILTER: TimelineFilter;
export function isAllTimelineFilter(filter: TimelineFilter): boolean;
export function parseTimelineFilter(value: unknown): TimelineFilter;
export function isTimelineChipSelected(filter: TimelineFilter, chip: TimelineChip): boolean;
export function toggleTimelineChip(filter: TimelineFilter, chip: TimelineChip): TimelineFilter;
export function onlyChip(filter: TimelineFilter, chip: TimelineChip): TimelineFilter;
export function isOnlyChip(filter: TimelineFilter, chip: TimelineChip): boolean;
export function timelineEntryMatches(entry: TimelineEntry, filter: TimelineFilter): boolean;
// src/application/memories-growth/life-ledger.ts
export type LifeLedger = {
  today: string;
  days: readonly TimelineDay[];
  counts: ReadonlyMap<string, number>;
  domainEvents: readonly RecapAchievement[];
  freeIdeas: readonly IdeaRecapEntry[];
  souvenirs: readonly Souvenir[];
  achievements: readonly Achievement[];
  goals: readonly CompletedGoal[];
  compositionSessions: readonly CompositionSessionRecapRow[];
  compositions: readonly MusicCompositionRecapRow[];
  readingDays: readonly ReadingDayLine[];                          // (026)
};
export function isCountedEntry(entry: TimelineEntry): boolean;
export function timelineEntryKey(entry: TimelineEntry): string;
export type LifeLedgerUseCases = { load(): Promise<LifeLedger>; subscribe(listener: () => void): Unsubscribe };
// src/composition/client.ts (loadFilter and saveFilter stay on getTimelineUseCases())
export function getLifeLedger(): Promise<LifeLedgerUseCases>;

// period-worker → summary, thread, fil-page, fil-entrances
// src/application/recap/period.ts
export function periodHolding(day: string, granularity: RecapPeriodGranularity): RecapPeriod;
export function isCurrentPeriod(period: RecapPeriod, today: string): boolean;
export function changeGranularity(period: RecapPeriod, next: RecapPeriodGranularity, today: string): RecapPeriod;
export function stepPeriod(period: RecapPeriod, direction: "prev" | "next", today: string): RecapPeriod | null;
// src/application/memories-growth/period-url.ts
export const THREAD_PARAMS: readonly ["period", "date", "month"];
export function readPeriod(params: { get(name: string): string | null }, today: string): RecapPeriod;
export function souvenirsHref(period: RecapPeriod, today: string): string;
// src/app/sw-runtime-caching.ts
export function storedPageUrl(url: URL): URL;

// squares → fil-page
// src/application/memories-growth/activity-squares.ts
export type SquareShade = 0 | 1 | 2 | 3 | 4;
export type SquaresWindow = 84 | 365;
export type ActivitySquare = { day: string; count: number; shade: SquareShade };
export function squareShade(count: number, busiest: number): SquareShade;
export function activitySquares(counts: ReadonlyMap<string, number>, today: string,
  window: SquaresWindow): ActivitySquare[];
// src/components/memories/activity-squares.tsx
export function ActivitySquares(props: { squares: readonly ActivitySquare[]; periodDay: string | null;
  onOpenDay(day: string): void }): ReactNode;
// src/components/memories/use-squares-window.ts
export function useSquaresWindow(): SquaresWindow;

// summary → fil-page
// src/application/memories-growth/period-summary.ts
export type SummaryPart = { chip: TimelineChip | null } & (
  | { kind: "souvenirs" | "readingDays"; count: number }
  | { kind: "activity"; activity: WeekActivity }
  | { kind: "code"; code: CodeRecapSummary }
  | { kind: "ideas"; noted: number; realized: number });
export type PeriodSummary = { parts: readonly SummaryPart[]; highlights: MemoriesHighlights | null;
  composition: CompositionRecapSummary | null;
  /** No part, and no line of any kind in the period: the calm line shows (D13). */
  empty: boolean };
export function buildPeriodSummary(ledger: LifeLedger, period: RecapPeriodResolved): PeriodSummary;
// src/components/memories/timeline-summary.tsx
export function TimelineSummary(props: { summary: PeriodSummary; today: string; filter: TimelineFilter;
  onFilter(filter: TimelineFilter): void }): ReactNode;

// thread → fil-page
// src/application/memories-growth/life-thread.ts
export type ThreadMonth = TimelineMonthKey & { days: readonly TimelineDay[]; whole: boolean };
export type LifeThread = { months: readonly ThreadMonth[]; next: TimelineMonthKey | null;
  earlierFrom: string | null; hiddenInPeriod: number };
export function buildLifeThread(ledger: LifeLedger, input: { period: RecapPeriodResolved;
  filter: TimelineFilter; monthCount: number }): LifeThread;
// src/components/memories/timeline-period-bar.tsx
export function TimelinePeriodBar(props: { period: RecapPeriod; today: string;
  onChange(next: RecapPeriod): void; onOpenJump(): void }): ReactNode;
// src/components/memories/timeline-thread.tsx
export function TimelineThread(props: { thread: LifeThread; today: string; isAll: boolean;
  onLoadEarlier(): void; onShowAll(): void }): ReactNode;
// src/components/memories/use-reading-place.ts
export function useReadingPlace(container: RefObject<HTMLElement | null>, ledger: LifeLedger | undefined): void;
```

**Test ids and attributes** (squares, summary, thread → fil-page, fil-entrances):

| Element | `data-testid` | Attributes |
|---|---|---|
| Grid, one day | `timeline-squares`, `timeline-square` | `data-date`, `data-count`, `data-shade` on the day |
| Caption, its button, legend | `timeline-squares-caption`, `timeline-squares-open`, `timeline-squares-legend` | — |
| Period bar | `timeline-period`, `timeline-period-granularity`, `timeline-period-prev`, `timeline-period-next`, `timeline-period-label`, `timeline-period-today`, `timeline-period-yesterday` | `data-start`, `data-end` on the bar |
| Summary, one part | `timeline-summary`, `timeline-summary-part` | `data-kind` on the part (`souvenirs`, `movie`, `episode`, `book`, …, `readingDays`, `code`, `ideas`) |
| « Moments forts », one row, the rest | `timeline-highlights`, `timeline-highlight`, `timeline-highlights-more` | `data-kind` on the row |
| Composition | `timeline-composition`, `timeline-composition-stages`, `timeline-composition-outcomes` | — |
| Calm line | `timeline-summary-empty` | — |
| « Plus tôt », hidden lines | `timeline-earlier`, `timeline-hidden` | — |
| A line of the thread | `timeline-entry` (existing) | `data-kind` (existing), `data-counted="true"` or `"false"` |

## Parallel opportunities

- Setup: T2701 alongside T2702 → T2703; T2704 is a short task that merges at once.
- Wave 1: three worktrees. Shared files: `fr.json` (squares) and `client.ts` (ledger), one agent each.
- Wave 2: two worktrees. Both add keys to `fr.json`: a trivial merge.
- Wave 3: two worktrees, one push. Both edit `fr.json`: fil-page adds one key, fil-entrances changes two texts.
- Wave 4: checks and cleanup-docs in two worktrees. If T2743 changes a component, merge it before T2745.
