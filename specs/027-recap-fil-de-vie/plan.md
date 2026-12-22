# Implementation Plan: Le Récap dans le Fil de vie (027)

**Spec**: [spec.md](spec.md) · **Tasks**: [tasks.md](tasks.md) · **Created**: 2026-12-22

## Summary

`/souvenirs` becomes one page: squares, period, summary, thread. All of it derives from **one read of the device's history**, the **life ledger**:

- the ledger holds every dated line up to today, grouped by day;
- a square's number is the count of its day's counted lines;
- the summary counts the same lines over the period;
- the thread shows the same lines, from the period into the past.

Nothing is counted twice, so the numbers can't disagree (FR-007, SC-001). Changing the period reads nothing from the device (SC-003).

The period lives in the URL. `/recap` stays a prerendered, stored page whose only job is to go to `/souvenirs` with the same query. The service worker learns that `period`, `date` and `month` don't make another page, so these links open offline.

**No migration, no IndexedDB version change, no new synced data, no server change.**

The visible change ships in **one push** ([Merge order](#merge-order)). Before it, only code that nothing calls reaches `main`.

## Technical context

Checked in the code on 2026-12-22 (main 9df67bd).

- **Récap**: `src/components/recap/recap-page.tsx` calls `buildRecapSnapshot` (`src/application/recap/build-recap-snapshot.ts`) at each period change. It holds the period in React state and only reads the URL once, when it opens.
- **Fil de vie**: `src/components/memories/timeline-view.tsx` + `use-timeline.ts` call `listTimelineMonth` (`src/application/memories-growth/timeline.ts`) once per month shown.
- **Contributors**: `src/application/recap/contributors/*` give `RecapAchievement` lines (`src/domain/recap.ts`). Most read their whole store, then filter by range in memory.
- **Code days** (024): `createCodeProjectsRecapQuery` (`src/application/code-projects/code-recap-query.ts`) gives one row per project day, recorded **or** held only by realised ideas. The row says which ideas, but not whether the day was recorded. The contributor keeps only the number of ideas (`codeIdeasRealized`).
- **Free ideas** (021): `ideaRecapEntry` and `collectIdeasRecap` (`src/application/ideas/ideas-recap-query.ts`). They date a realised idea by its status stamp.
- **« Moments forts »**: `selectHighlights` (`src/application/memories-growth/highlights.ts`) is pure. Rows come from `highlightRows` (`src/components/recap/recap-highlights-rows.ts`).
- **Period**: `src/application/recap/period.ts`. `setPeriodGranularity` jumps to today for a week or a month, and to 1 January for a year. `navigatePeriod` has no upper limit.
- **Service worker**: `src/app/sw.ts`, `src/app/sw-runtime-caching.ts`. The precache matches exact URLs, minus `utm_*` and `fbclid` (Serwist's default). `/souvenirs?month=2026-03` is therefore **not** a stored page today: offline, it only opens if that exact URL was visited before.
- **Static pages**: `src/composition/static-app-routes.ts` lists both `/souvenirs` and `/recap`. `tests/unit/static-app-routes.test.ts` refuses request-time APIs in them.
- **Next.js** (`node_modules/next/dist/docs/app/getting-started/linking-and-navigating.md` § Native History API): `window.history.pushState` updates `useSearchParams` without any request. The hook updates in a React transition.
- **Tokens**: `src/app/globals.css` has three blocks (`:root`, `.dark`, system dark) and `@theme inline`. The contrast test is `tests/unit/design/tokens-contrast.test.ts`.
- **Day rollover**: `useTodayGreeting()` (`src/components/today/use-today-greeting.ts`) re-reads the Paris day every minute and on return to the app. It is null while prerendered.

### How often the history is read

| Page today | Reads of the history |
|---|---|
| `/recap`, at opening **and at each period change** | All contributors **twice** (the period, then the squares' window), plus the ideas and the composition summary. A month or a year adds « Moments forts »: souvenirs, réalisations, and the goals, which run the contributors of their metrics a **third** time. |
| `/souvenirs`, **per month shown** | All contributors once, from 0001-01-01 to the month's end, plus the goals' own run. The 600 px loading margin often asks for a second month at once. |
| `/souvenirs`, at each change or sync | The same, for **every** month already shown. |

Simply stacking the two pages would read the history at least four times at opening. The merged page reads it **once** at opening and once per (grouped) change. Period, filter and « Voir {mois} » read nothing.

## Decisions

| # | Decision | Rationale |
|---|---|---|
| D1 | **One ledger, in memory**, built by one `load()`. Squares, summary and thread are pure functions of it. | FR-005 to FR-007 hold by construction. Period changes cost no read (SC-003). |
| D2 | **« Counted » is a property of a thread line** (`isCountedEntry`), not a second query. | A square and its day can't disagree. |
| D3 | **Ideas are not a récap domain.** `RECAP_DOMAIN_IDS` and `RECAP_CONTRIBUTORS` don't change. A realised idea is a new kind of `TimelineEntry`, built by the ledger only. | FR-023: goals, réalisations and « Ta semaine » read the contributors, so they can't see ideas or reading days. |
| D4 | **A code day held only by ideas gives no « Avancée » line**, but still counts in « {n} jours de code ». The ledger keeps the raw code lines for that sentence. | FR-006, FR-021, and 024 FR-021 unchanged. |
| D5 | **Each source fails alone**: its lines are missing, the error is logged, the rest shows. | Spec edge case. Today one failing contributor fails the whole page (`Promise.all`), so « as today » is not quite true. |
| D6 | **The period is read from the URL and written with `window.history.pushState`.** No in-app link to the Fil de vie carries a query. | Back, forward and reload restore it. No RSC request, so no wait on 4G (SC-004). |
| D7 | **The current period needs no `date`**, and this week needs no parameter: `/souvenirs`, `/souvenirs?period=month`, `/souvenirs?period=month&date=2026-11-30`. `date` is the period's last day. | It follows midnight. The date is always a real day, which a 29 February anchor moved by a year is not. |
| D8 | **`/recap` is a client page that calls `window.location.replace`.** | A server redirect fails offline, and a prerendered one would lose the query. A full navigation is answered by the stored page; `router.replace` would first wait up to 2 s for a payload. |
| D9 | **The worker ignores `period`, `date` and `month`** when it looks for a stored page. Any other query still goes to the network (023's rule, tested). | FR-003, SC-005. No stored page reads its query on the server. |
| D10 | **The squares are a `role="grid"`** with seven rows (weekdays), one roving tab stop and one pointer surface. | FR-011, FR-024, FR-026. A gridcell carries each day's name. |
| D11 | **Summary order**: souvenirs, then the kinds of « Ta semaine » in their order with « jours de lecture » right after « livres terminés » (as 026 FR-017 places it), code, ideas. | FR-016. US2's example puts books before films; the requirement wins. |
| D12 | **No « ce mois-ci »** after « {n} jours de code » in the summary. | The period's label is just above. FR-016 writes the sentence without it. |
| D13 | **The calm line shows only when the period has no summary part and no thread line.** | A week holding only a réalisation or a goal reached would otherwise read « Rien de particulier » above a line that says the opposite. |
| D14 | **« {n} idées notées » alone is plain text**, not a button. | Noted ideas have no thread line (FR-005): its chip would show nothing. |
| D15 | **« Voir ce jour » scrolls the period block to the top** (no focus move). Summary buttons don't scroll. | On a phone the thread sits below the squares: without it the second tap would show no visible change. A summary button is tapped twice in place (US2-4). |
| D16 | **`TimelineFilter` gains `ideas: boolean`** in the foundation, but the « Idées » chip appears with the page. | The page swap stays the only visible change. |

## With 026

This plan assumes 026 is on `main`. It uses this contract, and nothing else:

```ts
// src/application/reading-days/reading-days-query.ts
export type ReadingDayLine = { bookId: string; title: string; day: string; page: number | null; finished: boolean };
export type ReadingDaysQuery = {
  list(range: { startDate: string; endDate: string }): Promise<ReadingDayLine[]>;
  subscribe(listener: () => void): () => void;
};
export function countReadingDays(lines: readonly ReadingDayLine[]): number;
```

026 also adds `TimelineEntry` kind `"reading"` (`bookId`, `title`, `page`), its card and its place under « Livres ».

| 027 item | If 026 were **not** on `main` |
|---|---|
| Ledger: `readingDays` source, `reading` entries (left out when `finished`) | Skip |
| Summary: « {n} jours de lecture » part | Skip |
| `timelineEntryMatches`: `reading` under « Livres » | Skip |
| Tests and fixtures marked _(026)_ | Skip |

Nothing else changes. 026's own code in `listTimelineMonth` goes with that function at the swap.

## The life ledger

`src/application/memories-growth/life-ledger.ts` (new). It is the single source of FR-005 to FR-007.

```ts
export type LifeLedger = {
  today: string;                                   // Europe/Paris
  /** Every line up to today: newest day first, each day in reading order. */
  days: readonly TimelineDay[];
  /** Counted lines per day; days without any are absent. */
  counts: ReadonlyMap<string, number>;
  // What the summary also needs, already read, up to today:
  domainEvents: readonly RecapAchievement[];       // raw: idea-only code days included (D4)
  freeIdeas: readonly IdeaRecapEntry[];            // noted and realised, live
  souvenirs: readonly Souvenir[];
  achievements: readonly Achievement[];
  goals: readonly CompletedGoal[];
  compositionSessions: readonly CompositionSessionRecapRow[];
  compositions: readonly MusicCompositionRecapRow[];
  readingDays: readonly ReadingDayLine[];          // (026) finish days included
};
export function isCountedEntry(entry: TimelineEntry): boolean;
export function timelineEntryKey(entry: TimelineEntry): string;   // stable: React key, scroll anchor
```

### What becomes a line, and what counts

| Source | Line (`TimelineEntry` kind) | Counted |
|---|---|---|
| Contributors, except idea-only code days | `domain` | yes |
| Live souvenirs | `souvenir` | yes |
| Free ideas, realised (021's day) | `idea_realized`, `project: null` | yes |
| Ideas of live projects, realised (024's day) | `idea_realized`, with the project | yes |
| Reading days not `finished` _(026)_ | `reading` | yes |
| Réalisations | `achievement` | **no** |
| Goals reached | `goal_completed` | **no** |

- New kind: `{ kind: "idea_realized"; occurredOn; sortInstant; ideaId; title; project: { id: string; name: string } | null }`.
- A finished book gives one `domain` line. Its reading line is left out, so it counts once.
- Order in a day: souvenirs, réalisations, goals, domain lines, realised ideas, reading (026 FR-015: after the others).

### Two small additions to the code lines

- `CodeProgressRecapRow` gains `recorded: boolean` (`row !== undefined` in `code-recap-query.ts`).
- `RecapAchievement` gains two optional fields, set by the code contributor only: `codeIdeas?: readonly { id: string; title: string }[]` and `codeDayRecorded?: false` (present only when nobody recorded the day).

No line is added or removed by the contributor. `codeIdeasRealized` stays.

### One read

`load()` builds its dependencies **per call**, with a memo that runs each list once:

- `sharedItems(items)` answers `query({ type })` once per type, for the contributors, the code days and the free ideas. It also gives the item behind each line (cover, rating), which replaces `attachItems`.
- Workouts and music practice lists go through the same kind of memo. The small project and plant tables may be read twice.
- Contributors run through `createDomainEventsQuery`, **one call per domain**, each with its own `catch` (D5).
- Goals: `GoalUseCases.listCompleted(range, sources?)` gains an optional second argument `{ domainEvents?, souvenirs? }`. The ledger passes the events it already holds. Without it, nothing changes for the other callers.

```ts
export type LifeLedgerDeps = {
  recap: (items: Pick<ItemRepository, "query">) => RecapDeps;   // built per load, on the shared items
  items: Pick<ItemRepository, "query">;
  souvenirs: Pick<SouvenirStore, "list" | "subscribe">;
  achievements: Pick<AchievementStore, "list" | "subscribe">;
  completedGoals: (range: DayRange, sources: CompletedGoalSources) => Promise<CompletedGoal[]>;
  readingDays?: (items: Pick<ItemRepository, "query">) => ReadingDaysQuery;  // (026), on the same items
  subscriptions?: readonly ((listener: () => void) => Unsubscribe)[];
  now: () => number;
};
export type LifeLedgerUseCases = { load(): Promise<LifeLedger>; subscribe(listener: () => void): Unsubscribe };
```

- Wired in `src/composition/client-memories-resurfacing.ts`, exposed as `getLifeLedger()` in `client.ts`.
- `createClientCodeProjectsRecap(db, items?)` takes the shared items.
- Subscriptions: today's (items, souvenirs, réalisations, goals, check-ins, plants, projects, progress), plus compositions and composition sessions, which the Fil de vie misses today, plus reading days _(026)_.

### Who else reads the contributors (FR-023, SC-008)

| Consumer | Path | Change |
|---|---|---|
| « Ta semaine » | `loadWeekSentence` in `src/application/today/week-sentence.ts`, called by `today-use-cases.ts` | none |
| Goals, goal pages, goal celebrations, year goals (002, 003) | `createDomainEventsQuery` in `src/composition/client-goals.ts` → `goal-use-cases.ts`, `goal-progress.ts`, `goal-reached-events.ts`, `virtual-goals.ts` | the optional argument of `listCompleted` |
| Réalisations | the same query from `client-memories-resurfacing.ts`, passed to `wireClientAchievements` in `client.ts` → `evaluate-achievements.ts`, `achievement-rules.ts` | none |
| Fil de vie | `listTimelineMonth` | replaced by the ledger |
| Récap | `buildRecapSnapshot` | deleted |

A **characterization test** freezes the first three on a seeded year before any change (T2703) and stays green to the end.

## Period and URL

### Period rules (`src/application/recap/period.ts`)

```ts
export function periodHolding(day: string, granularity: RecapPeriodGranularity): RecapPeriod;
export function isCurrentPeriod(period: RecapPeriod, today: string): boolean;
export function changeGranularity(period: RecapPeriod, next: RecapPeriodGranularity, today: string): RecapPeriod;
export function stepPeriod(period: RecapPeriod, direction: "prev" | "next", today: string): RecapPeriod | null;
```

- `changeGranularity`: the period holding `min(last day of the old one, today)` (FR-014). Year 2025 → « Mois » gives December 2025.
- `stepPeriod("next")` is null on the current period (▶ disabled).
- `setPeriodGranularity` goes at the cleanup, with its last caller.

### URL (`src/application/memories-growth/period-url.ts`, new)

```ts
export const THREAD_PARAMS = ["period", "date", "month"] as const;
export function readPeriod(params: { get(name: string): string | null }, today: string): RecapPeriod;
export function souvenirsHref(period: RecapPeriod, today: string): string;
```

| Parameters | Period |
|---|---|
| none | this week |
| `period=month` | the current month |
| `period=month&date=2026-11-15` | November 2026 |
| `date=2026-11-15` | the week of 15 November |
| `month=2026-03` | March 2026 (`period` wins when both are given) |
| unknown period, impossible day (`2026-02-31`), future period | this week |

« Future » means that the period **starts** after today. This month with `date=2026-12-31` is fine.

### `/recap` and the service worker

- `src/app/(app)/recap/page.tsx` renders `RecapRedirect` (client). It shows the Fil de vie's loading shell and calls `window.location.replace("/souvenirs" + window.location.search)` in an effect.
- It stays static, in the stored list, with `/recap` in `static-app-routes.test.ts`.
- `src/app/sw-runtime-caching.ts` gains `storedPageUrl(url)`: the URL without `_rsc` and without `THREAD_PARAMS`. It replaces `pageUrlOfRscRequest`.
- `src/app/sw.ts`:
  - `precacheOptions.ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^period$/, /^date$/, /^month$/]`. Setting the option replaces Serwist's default, so the first two are repeated;
  - `isStoredPage` and `newerBuildFirst`'s `storedPage` look up `storedPageUrl(url)`. `getPrecacheKeyForUrl` and `matchPrecache` compare exact URLs and ignore the option above.
- Effect: `/recap?period=month&date=…` offline → stored `/recap` → full navigation to `/souvenirs?period=month&date=…` → stored `/souvenirs`, which reads its query in the browser.
- `/?from=…` still goes to the network, as `launch-pages-from-device.spec.ts` checks.

The worker change is safe on `main` before the page: it only makes today's `/souvenirs?month=` and `/recap?period=` open offline.

## Squares

### Shades (`src/application/memories-growth/activity-squares.ts`, new, pure)

```ts
export type SquareShade = 0 | 1 | 2 | 3 | 4;
export type SquaresWindow = 84 | 365;
export type ActivitySquare = { day: string; count: number; shade: SquareShade };
export function squareShade(count: number, busiest: number): SquareShade; // 0 → 0, else ceil(count × 4 / max(4, busiest))
export function activitySquares(counts: ReadonlyMap<string, number>, today: string, window: SquaresWindow): ActivitySquare[];
```

`busiest` is the highest count among the days of the window. It takes `counts`, not the ledger, so it can be built in parallel.

### Tokens

Candidate values, with their computed WCAG contrast. The build may tune them if the screenshots ask for it, as long as the test stays green.

| Token | Light | Dark |
|---|---|---|
| `--carre-1` | `#ffc2a3` | `#6b3823` |
| `--carre-2` | `#ff9361` | `#a4532f` |
| `--carre-3` | `#e25a24` | `#e0733f` |
| `--carre-4` | `#a83d12` | `#ffa67f` |
| `--carre-bord` (outline of every active square) | `#c94f1e` | `#d9744a` |
| empty square: `--trait` (existing) | `#e3e1ec` | `#2c2e43` |

| Pair | Needed | Light | Dark |
|---|---|---|---|
| `carre-bord` on `brume` (ground) | 3 | 4.12 | 5.80 |
| `carre-bord` on `trait` (empty) | 3 | 3.52 | 4.15 |
| `carre-bord` on `carte` | 3 | 4.54 | 5.25 |
| `carre-1` / `carre-2` | 1.3 | 1.41 | 1.74 |
| `carre-2` / `carre-3` | 1.3 | 1.68 | 1.74 |
| `carre-3` / `carre-4` | 1.3 | 1.71 | 1.65 |
| For information: `carre-1` on `trait` (fill alone) | — | 1.20 | 1.40 |

The pale fills don't reach 3:1 alone: the 1 px outline carries it, as FR-025 allows. `tokens-contrast.test.ts` gains the five tokens in `PALETTE`, the outline pairs in `CONTRAST_PAIRS`, a test that each shade differs from the next by 1.3, and one that the scale goes darker in light and brighter in dark.

### The grid (`src/components/memories/activity-squares.tsx`, new)

```ts
export function ActivitySquares(props: {
  squares: readonly ActivitySquare[];
  /** The day of a « Jour » period, selected when it is in the window. */
  periodDay: string | null;
  onOpenDay(day: string): void;
}): ReactNode;
export function useSquaresWindow(): SquaresWindow;   // moved from use-recap-heatmap-viewport-window.ts
```

- **Layout**: seven rows (Monday first), one column per week. 84 days take 12 or 13 columns, 365 days take 53.
  - Phone: columns `1fr`, gap 4 px, square cells. At 320 px a cell is about 18 px, so nothing scrolls.
  - From 768 px: cells of at least 11 px, gap 2 px. 53 columns need 687 px and fit the 736 px column. When the sidebar leaves less, the grid scrolls and opens on today.
- **Pointer** (one surface): `squareAt(point, box, layout)` in `activity-squares-logic.ts` is pure and returns the nearest day of the window, never a padding cell.
  - `touch-action: pan-y`: a horizontal slide selects, a vertical one scrolls the page. When the grid itself scrolls, `pan-x pan-y`, and only a tap selects.
  - A touch selects on `click` or on a horizontal move, not on `pointerdown`, so scrolling past the grid selects nothing.
- **Caption**: a row of at least 44 px, always there, so nothing moves. It shows « samedi 19 décembre · 5 activités » and the « Voir ce jour » button once a day is selected.
- **Keyboard**: one cell has `tabIndex=0` (the selected day, else today). ←/→ move by a week, ↑/↓ by a day, Home/End go to the ends, Enter opens the day. Focus selects.
- **Names**: « samedi 19 décembre 2026 : 5 activités » on each cell, `aria-selected`. The caption isn't a live region, because the focused cell already reads.
- **Legend**: « moins » ▢▢▢▢▢ « plus », words visible, squares `aria-hidden`.
- **Selection** resets when the period changes, unless the new period is a day in the window.

## Summary

`src/application/memories-growth/period-summary.ts` (new, pure):

```ts
export type SummaryPart = { chip: TimelineChip | null } & (
  | { kind: "souvenirs" | "readingDays"; count: number }
  | { kind: "activity"; activity: WeekActivity }          // « Ta semaine » kinds, code excepted
  | { kind: "code"; code: CodeRecapSummary }
  | { kind: "ideas"; noted: number; realized: number }
);
export type PeriodSummary = {
  parts: readonly SummaryPart[];
  highlights: MemoriesHighlights | null;                  // month and year only
  composition: CompositionRecapSummary | null;
  /** No part, and no line of any kind in the period: the calm line shows (D13). */
  empty: boolean;
};
export function buildPeriodSummary(ledger: LifeLedger, period: RecapPeriodResolved): PeriodSummary;
```

- **Counts** come from the ledger's lines of the period, sorted with `weekActivityKind`. The order is `WEEK_ACTIVITY_KINDS` (D11). A test fails if a kind of « Ta semaine » is missing here.
- **Reading days** _(026)_: `countReadingDays` on the period's lines, finish days included. At 0, no part. It stands for the kind 026 adds to « Ta semaine », so that kind makes no second part.
- **Code**: `codeRecapSummary` on the raw code lines, unchanged. It gives « {n} projets avancés » for a day. The text drops the period phrase (D12).
- **Ideas**: `summarizeIdeas` on `freeIdeas`. Its text is `ideasRecapSentence`.
- **« Moments forts »**: `selectHighlights`, without its own limit of 10. `highlightRows` gives one flat list (souvenirs with favourites first, then réalisations, then goals). The page shows 5, then « et {n} autres dans le fil ».
- **Composition**: `compositionRecapSummary`, unchanged.

`src/components/memories/timeline-summary.tsx` (new):

- One flowing line, parts separated by « · ». Counts are bold, with the `today.week.*` strings and `activitySegments` (exported from `week-sentence-text.ts`), so plurals stay in one place.
- A part with a chip is a button with `aria-pressed`, 44 px high, that wraps with the text. It applies `onlyChip`: only that chip, or « Tout » when it is already the only one.
- Films and episodes are two parts with the same chip. Both show pressed.
- Composition: a folded `<details>`, « Composition : 11 séances · 14 h 20 », which opens on the time per stage and the outcomes (today's `RecapCompositionSection` content). With only a release, the line reads « Composition : 1 morceau sorti : Nuit claire ».
- `empty` (D13): « Rien de particulier sur cette période — et c'est très bien. »

## Thread

`src/application/memories-growth/life-thread.ts` (new, pure):

```ts
export type ThreadMonth = TimelineMonthKey & { days: readonly TimelineDay[]; /** Not cut by the period's end. */ whole: boolean };
export type LifeThread = {
  months: readonly ThreadMonth[];          // the first `monthCount` months with lines, newest first
  next: TimelineMonthKey | null;           // what « Voir {mois} » loads
  /** The first day shown before the period: « Plus tôt » goes above it. */
  earlierFrom: string | null;
  /** Lines of the period the filter hides. */
  hiddenInPeriod: number;
};
export function buildLifeThread(ledger: LifeLedger, input: {
  period: RecapPeriodResolved; filter: TimelineFilter; monthCount: number;
}): LifeThread;
```

- The thread shows the filtered lines dated on or before the period's last day.
- **Loading earlier**: same button, same 600 px margin, same skipping of empty months. It now raises `monthCount` instead of reading. The count resets when the period or the filter changes, not on a sync.
- **« Plus tôt »** sits above `earlierFrom`: inside the month when the period starts mid-month, above the month's heading when that day is the month's first one shown. It shows for the current period too.
- **Month heading**: « 2026 · 12 moments » only when `whole`. A month cut by the period's end would give a wrong total.
- **Filter messages**: nothing left in the whole thread → today's « Rien pour ce filtre pour l'instant. » + « Tout afficher ». Else, `hiddenInPeriod > 0` → « {n} moments masqués par le filtre » + « Tout afficher ». Never both.
- **« Revenir à aujourd'hui »** shows when the period isn't the current one, and leads to `/souvenirs`.

### Filter (`src/application/memories-growth/timeline-filter.ts`, new)

The filter type, `parseTimelineFilter`, `isAllTimelineFilter`, the chips and their logic move here from `timeline.ts` and `src/components/memories/timeline-filter-logic.ts`, so the summary can name a chip. `timeline.ts` re-exports what others import.

```ts
export type TimelineFilter = { souvenirs: boolean; achievements: boolean; goals: boolean; ideas: boolean; domains: RecapDomainId[] };
export type TimelineChip = "souvenirs" | "achievements" | "ideas" | RecapDomainId;
export function timelineEntryMatches(entry: TimelineEntry, filter: TimelineFilter): boolean;
export function onlyChip(filter: TimelineFilter, chip: TimelineChip): TimelineFilter;   // toggles back to « Tout »
export function isOnlyChip(filter: TimelineFilter, chip: TimelineChip): boolean;
```

- A project's idea matches « Code », a free idea « Idées », a reading day « Livres » _(026)_.
- **Saved filters** (device store `timeline_filter`), without `ideas`: everything else on, or an earlier full domain list → « Tout ». Otherwise `ideas: false`.
- An open tab on the older build ignores the new key. If it saves, the key is lost and the rule above applies. A filter on « Idées » alone shows that tab its empty message with « Tout afficher ».

### Reading place (`src/components/memories/use-reading-place.ts`, new)

On a refresh (sync, midnight), the hook notes the first visible `[data-date]` and its position before the commit, then corrects the scroll by the difference in a layout effect. The thread sets `overflow-anchor: none`, so Chrome doesn't correct twice (Safari may have no scroll anchoring). It does nothing when the thread isn't on screen, nor on a period change.

## Page composition

`src/components/memories/timeline-view.tsx` is rewritten around one hook:

```ts
// src/components/memories/use-life-ledger.ts
export function useLifeLedger(today: string | null): LifeLedger | undefined;  // load, 120 ms grouped refresh, latest load wins
```

1. **Order** (FR-001): squares → period bar → summary → `LookBackSection` and `CarnetSection` → chips → thread.
2. **Period bar** (`src/components/memories/timeline-period-bar.tsx`): the `<select>`, ◀, the label, ▶, and « Aujourd'hui » / « Hier » for a day.
   - The label is a button (« Novembre 2026 », accessible name « Novembre 2026, aller à… ») that opens `TimelineJumpSheet`. Picking a month chooses « Mois ».
   - Changes go through `window.history.pushState(null, "", souvenirsHref(next, today))`.
   - A hidden `role="status"` says « Période : novembre 2026 » after a change, never at opening. Focus doesn't move.
3. **Prerendered HTML**: `page.tsx` keeps its `Suspense`. The fallback and the loading state share one shell with the squares' height reserved, so nothing jumps. It holds no date and no data: same for every account (FR-027).
4. **Brand-new account** (no line, no noted idea): the existing empty message, with « Regarder en arrière » and « Ton carnet », without squares, period, summary or chips.
5. **Midnight**: `today` comes from `useTodayGreeting()?.dateKey`. A new day reloads the ledger.

### Entrances (US4)

| Place | Change |
|---|---|
| `src/components/nav-config.ts` | the `recap` entry leaves `LOOK_BACK_ENTRIES` (tile and sidebar). `/recap` stays in `LOOK_BACK_ROUTES` (the right tab lights during the hop) and joins `ROUTE_ENTRY_POINTS` → `/souvenirs`, like `/more` |
| `src/components/hub/LookBackSection.tsx` | two columns |
| `src/components/today/week-card.tsx` | `href="/souvenirs"` |
| `fr.json` | `today.week.link` = « Voir ta semaine dans le fil de vie »; `progression.goals.metric.movies.hint` = « Films et épisodes, comme dans ton fil de vie. » (the word « récap » leaves the app) |

## French strings

New keys, all under `memories.` so that `tone.test.ts` covers them:

| Key | Text |
|---|---|
| `memories.squares.title` / `.titleNarrow` | Activité des 12 derniers mois / Activité des 12 dernières semaines |
| `memories.squares.less` / `.more` | moins / plus |
| `memories.squares.count_one` / `_other` | {count} activité / {count} activités |
| `memories.squares.caption` | {day} · {count} |
| `memories.squares.dayLabel` | {day} : {count} |
| `memories.squares.open` | Voir ce jour |
| `memories.period.jump` | {label}, aller à… |
| `memories.period.announce` | Période : {label} |
| `memories.summary.title` (visually hidden heading) | Résumé de la période |
| `memories.summary.souvenirs_one` / `_other` | \*\*{count} souvenir\*\* / \*\*{count} souvenirs\*\* |
| `memories.summary.readingDays_one` / `_other` _(026)_ | \*\*{count} jour\*\* de lecture / \*\*{count} jours\*\* de lecture (reuse 026's « Ta semaine » key if it reads the same) |
| `memories.summary.composition` | Composition : {text} |
| `memories.highlights.others_one` / `_other` | et {count} autre dans le fil / et {count} autres dans le fil |
| `memories.timeline.earlier` | Plus tôt |
| `memories.timeline.filter.ideas` | Idées |
| `memories.timeline.filter.hidden_one` / `_other` | {count} moment masqué par le filtre / {count} moments masqués par le filtre |
| `memories.timeline.kind.ideaRealized` | Idée réalisée |

Kept as they are: `recap.empty`, `recap.prev`, `recap.next`, `recap.period.granularity.*`, `recap.period.dayToday`, `recap.period.dayYesterday`, `recap.music.line.*`, `recap.code.*` except the period phrases, `recap.composition.*`, `recap.ideas.noted*`, `.realized*` and `.both`.

## What is deleted

After the swap, in one cleanup (T2745, T2746). Nothing imports it any more.

| Kind | What |
|---|---|
| Components (`src/components/recap/`) | `recap-page`, `recap-activity-heatmap`, `recap-domain-accents`, `recap-domain-sections`, `recap-heatmap-week-columns`, `recap-highlights-section`, `recap-ideas-section`, `recap-period-controls`, `use-recap-heatmap-viewport-window`; `recapLineSubtitle` in `recap-line-subtitle.ts` |
| Moved, then the folder goes | `compositionSessionParts` → `timeline-format.ts`; `highlightRows`, `ideasRecapSentence` and the composition texts → `src/components/memories/timeline-summary-text.ts`; `codeRecapSummaryText` stays in `src/components/code-projects/` without `CodeRecapSummaryLine` |
| Application | `build-recap-snapshot.ts`, `recap-activity-days.ts`, `recap-use-cases.ts`; `setPeriodGranularity`, `defaultRecapPeriod`, `monthLabelForAchievement`; `listTimelineMonth`; `createMemoriesHighlightsQuery`, `highlightsTimelineHref`; `RecapDeps.highlights`; `collectIdeasRecap`, `collectCompositionRecap` |
| Domain (`src/domain/recap.ts`) | `RecapSection`, `RecapActivityDay`, `RecapActivityViewportWindow`, `RecapSnapshot`, `RECAP_SECTION_LABEL_FR`, `compareAchievements`, `orderDomainsPresent`. `recapAchievementKey` stays (`timelineEntryKey` uses it) |
| Composition | `getRecapUseCases` and its dependencies in `client-recap.ts`; `recordRecipeCookedOnClient` stays there (`recipe-cooked-actions.tsx` uses it). `getMemoriesHighlightsQuery` in `client.ts` |
| `fr.json` | `recap.nav`, `recap.title`, `recap.intro`, `recap.period.week`, `.month`, `.day`, `.year`, `recap.section.*` (`timeline-format.ts` falls back on `recap.section.plants`: use `memories.timeline.filter.plants`), `recap.ideas.title`, `recap.ideas.more_*`, `recap.code.period.*`, `recap.heatmap.*`, `memories.highlights.timeline`, `memories.highlights.more_*`, `memories.timeline.jump.open` |
| Unit tests | `recap/activity-days`, `build-recap-snapshot`, `heatmap-segments`, `heatmap-week-columns`, `recap-line-subtitle`; the parts of `ideas-recap`, `composition-recap-summary`, `composition-session-lines`, `code-recap-summary`, `code-projects-contributor`, `project-ideas/recap-and-rules`, `highlights`, `timeline`, `timeline-perf` that test deleted code. Their rules move to the ledger, thread and summary tests first |

### E2E specs that open `/recap` or rely on the layout

| Spec | What replaces it |
|---|---|
| `recap.spec.ts` | **deleted**. Squares → `fil-de-vie-squares`; period → `fil-de-vie-period`; « Moments forts » → `fil-de-vie-summary`; `/recap` → `fil-de-vie-links` |
| `ideas-celebrate-recap.spec.ts` | the récap test reads the summary (« 8 idées notées, 2 réalisées ») and the two « Idée réalisée » lines; an empty month keeps `recap.empty` |
| `project-ideas-recap.spec.ts` | « 4 jours de code, 4 idées réalisées » and « 2 idées notées, 1 réalisée » in the summary; no « Avancée » on an idea-only day |
| `code-projects-look-back.spec.ts` | 12 days in the summary, 15 « Avancée » lines under « Code », 12 after the project is deleted |
| `composition-recap.spec.ts` | the folded composition line, opened; 11 session lines in the thread |
| `finish-date.spec.ts` | `expectNotThisWeek` and `expectInRecapYear` read the thread. The page also shows earlier days, so « not this week » checks the lines above « Plus tôt » |
| `fitness-data-safety.spec.ts` | the workout link in the thread, `timeline-period-prev` as the « page is ready » sign |
| `code-projects-privacy.spec.ts` | `/recap` waits for `/souvenirs` |
| `memories-a11y.spec.ts` | axe on the merged page, « Mois » included |
| `memories-timeline.spec.ts` | the jump opens from the label; URL `?period=month&date=…`; « Plus tôt » |
| `progression-achievements.spec.ts` | `?month=` still works; checks the period too |
| `navigation.spec.ts` | the « Récap » destination, tile and sidebar entry go; two tiles |

Rerun without expected edits: `memories-hubs`, `progression-goals`, `people-search`, `people-souvenirs`, `quick-add`, `aube-identity` (44 px targets, visible focus), `safe-area` (sticky month heading), `app-update`, `launch-pages-from-device`, `pages-perf`, `today`.

## Performance

| Budget | How it is held | Where it is checked |
|---|---|---|
| SC-003: first view under 1 s, offline, 4× CPU, 5 years | one read; only the first month is rendered | `fil-de-vie-perf.spec.ts` (`@perf`); unit budget of 250 ms for `load()` on 015's five-year fixtures |
| SC-003: period change under 300 ms | pure functions, no read, no request | the same spec, from the tap to the new label and first day; unit budget of 50 ms |
| SC-004: under 1 s with page requests held 5 s | the tab's prefetch is stored (023); links carry no query; period changes send no request | the same spec, from the Souvenirs tab and from « Ta semaine » |
| One read | — | a unit test counts the calls: each item type, workouts and music lists once per `load()`; none for a period, a filter or « Voir {mois} » |

If the first load misses its budget, load the ledger in two steps (the squares' window, then the past). That is a fallback, not part of the build: it would let the thread grow after opening.

## Testing strategy

- **Unit**: every pure module above, written first. Two property tests on random histories:
  - SC-001: for every day, `counts` = counted lines of the unfiltered thread = the square, and the shade follows FR-008's table;
  - the summary's parts add up to the counted lines of the period, except code (days, not lines), reading (days, not books) and noted ideas.
- **Characterization** (SC-008): goals, réalisations and « Ta semaine » on a seeded year, frozen before the first change.
- **Component** (as `tests/unit/shopping/quantity-control.test.ts` does): grid roles, names and tab stop; period bar; summary buttons.
- **E2E** (390 × 844 unless stated): `fil-de-vie-squares`, `fil-de-vie-period`, `fil-de-vie-summary`, `fil-de-vie-counts`, `fil-de-vie-links`, `fil-de-vie-a11y`, `fil-de-vie-perf`.

## Risks

| Risk | Mitigation |
|---|---|
| A goal, réalisation or « Ta semaine » figure moves | D3; the characterization test, written first |
| Half a page reaches production | waves 1 and 2 ship code nobody calls; the page and its entrances go in one `integrate-branch.sh` call |
| The whole history in memory is slow on the phone | today's page already reads it per month; budgets in unit and e2e; two-step fallback |
| Touch selection fights with scrolling | `touch-action`, selection on click or horizontal move; tested with a real touch drag; the owner tries it on the iPhone |
| Links with a query open the wrong stored page | only three named parameters are ignored; `launch-pages-from-device` keeps « a query still asks the network » |
| 026 and 027 both change `timeline.ts` and the Fil de vie components | 027 starts after 026 is on `main` |
| The page jumps on a sync (Safari) | `use-reading-place.ts`, tested with a line added above the reading place |
| A rewritten e2e loses what the old one proved | the table above says, spec by spec, what replaces what; SC-006 gets its own test |

## Merge order

1. **026 on `main`.**
2. **Wave 1**: ledger and filter, period and worker, squares. Each branch may merge alone. Visible effect: links with a period open offline. Nothing else.
3. **Wave 2**: summary, thread. Mounted nowhere.
4. **Wave 3, one batch**: `scripts/integrate-branch.sh <fil-page> <fil-entrances>`. The script merges both, checks once and pushes **once**. Never push one without the other: the page alone leaves two récaps, the entrances alone send `/recap` to the old Fil de vie.
5. **Wave 4**: cleanup, performance, accessibility, docs, rollout check.

To go back after the swap, revert the batch's commits: no stored data changed. Do it before the cleanup merges, or revert that first.
