# Contract: Focus, stall reminder, gentle-nudge cap and approach order (022)

**Spec**: [../spec.md](../spec.md) (US3, US4, US5, FR-045–FR-072) | **Research**: [R10](../research.md#r10--the-focus-composition), [R11](../research.md#r11--the-stall-reminder), [R13](../research.md#r13--aujourdhui-placement-and-the-gentle-nudge-cap), [R14](../research.md#r14--je-bloque-five-approaches-one-at-a-time)

Four pure functions in `src/domain/music-practice/`. They read rows and a day, use no clock, no randomness and no device-local state, and return a decision. The use cases in `src/application/music-practice/` (focus and stall) and `src/application/today/` (cap) read IndexedDB, call them, and write the stall claim. Every rule is unit-tested by the decision tables below.

## Shared definitions

| Name | Definition |
|---|---|
| `D` | Today, the Europe/Paris day of `now` (`YYYY-MM-DD`) |
| `days(a, b)` | Whole calendar days from day `a` to day `b` (`days("2026-12-01", "2026-12-11") = 10`) |
| Live composition | `deletedAt` is null |
| Status, stage | The effective values of [data-model § Effective read](../data-model.md#effective-read-never-stored) (`idea` status → `in_progress`) |
| Stage rank | `idea` 0, `development` 1, `sound_design` 2, `arrangement` 3, `mixing` 4, `mastering` 5, `released` 6, none −1 |
| Sessions of a composition | Its live stored sessions plus its old notes read as sessions ([data-model § Old session notes](../data-model.md#old-session-notes-read-never-migrated)) |
| Running session | A live stored session with `startedAt` and no `endedAt` |
| Started | Has a session, or its stage is none or not `idea` |
| Last activity `A(c)` | The latest of: its sessions' `date`; `lastWorkedAt`; the Paris day of the stamps of `title`, `status`, `stage`, `checklist`, `nextObjective`. Null when none exists. The stamps of `focusPinnedAt`, `stallRemindedOn`, `stallSnoozedUntil` and `deletedAt` never count |
| French order | `a.localeCompare(b, "fr", { sensitivity: "base" })` on trimmed titles |

*Amended by [028](../../028-edition-directe/spec.md), 2026-12-23: the stamp of an undone change counts at the instant the field had before that change ([data-model](../data-model.md)), so « Annuler » on the composition page is no activity.*

Constants (`src/domain/music-practice/composition-rules.ts`):

```ts
export const FOCUS_WINDOW_DAYS = 21;   // automatic focus: activity within the last 21 days (days(A, D) ≤ 20)
export const STALL_AFTER_DAYS = 21;    // stall: days(A, D) ≥ 21
export const STALL_REST_DAYS = 7;      // no new reminder within 7 days of the last one
export const STALL_SNOOZE_DAYS = 30;   // « Plus tard »
export const TIMER_LEFT_RUNNING_MINUTES = 240;
export const SESSION_TARGET_MINUTES = 90;
```

The automatic focus window and the stall threshold meet at 21 days, so a composition is never both picked by F3 and stalled on the same day.

---

## Focus rule

```ts
export type FocusDecision =
  | { kind: "running"; compositionId: string; sessionId: string }
  | { kind: "pinned"; compositionId: string }
  | { kind: "recent"; compositionId: string }
  | { kind: "none" };

export function pickFocusComposition(input: {
  today: string;
  compositions: readonly MusicComposition[];
  sessions: readonly CompositionSessionView[]; // stored sessions and old notes
}): FocusDecision;
```

| Step | Rule |
|---|---|
| **F1** | Running sessions whose composition is live (any status). When any: the one with the latest `startedAt` (then the larger `id`) → `running` |
| **F2** | Live compositions with status `in_progress` and a `focusPinnedAt`. When any: the latest `focusPinnedAt` (then the smaller `id`) → `pinned` |
| **F3** | Live compositions with status `in_progress`, started, and `A(c)` not null with `days(A(c), D) ≤ 20`. Order: `A` descending, stage rank descending, French order, `id` ascending. When any: the first → `recent` |
| **F4** | → `none` |

### Focus decision table

`D = 2026-12-11`. « dev 2 » = `in_progress`, stage `development`, last activity 2 days ago, one ended session, no pin, unless stated.

| # | Compositions and sessions | Expected |
|---|---|---|
| 1 | none | `none` |
| 2 | A dev 2 | `recent` A |
| 3 | A `in_progress`, stage `idea`, no session, created today | `none` (not started) |
| 4 | A stage `idea`, one ended session 3 days ago | `recent` A |
| 5 | A legacy status `idea`, no stage, no session | `none` (reads « Idée », not started) |
| 6 | A legacy `in_progress`, no stage, no session, title stamped 5 days ago | `recent` A |
| 7 | A dev 2, B mixing 5 | `recent` A |
| 8 | A dev 3, B mixing 3 | `recent` B (same day, closer to release) |
| 9 | « Brume » dev 3, « Aube » dev 3 | `recent` « Aube » |
| 10 | Same title, stage and day; ids `1…` and `2…` | `recent` `1…` |
| 11 | A arrangement 20 | `recent` A (inside the window) |
| 12 | A arrangement 21 | `none` |
| 13 | A `paused`, mixing 1 | `none` |
| 14 | A `finished`, mastering 1 | `none` |
| 15 | A `archived`, dev 1 | `none` |
| 16 | A dev 1, deleted | `none` |
| 17 | A dev 1; B arrangement 30, pinned | `pinned` B (a pin ignores the window) |
| 18 | A pinned 10:00, B pinned 11:00 (two devices) | `pinned` B |
| 19 | A dev 1; B `paused`, pinned | `recent` A (pin ignored) |
| 20 | A dev 1; B deleted, pinned | `recent` A |
| 21 | B pinned; C stage `idea`, running session started 20:00 | `running` C |
| 22 | A running since 20:00; B running since 21:00 | `running` B |
| 23 | A dev 1; B deleted with a running session | `recent` A |
| 24 | A dev 1; B with a deleted running session | `recent` A |
| 25 | A `paused` with a running session | `running` A (leads back to « Terminer ») |
| 26 | A dev 1; B with an ended session today | `recent` B (activity today) |
| 27 | A `in_progress`, stage `released` (reopened), activity 4 | `recent` A |
| 28 | A legacy `in_progress`, no stage, old notes only, latest 4 days ago | `recent` A |

---

## Stall rule

```ts
export type StallDecision =
  | { kind: "show"; compositionId: string; claim: boolean } // claim: write stallRemindedOn = D
  | { kind: "none"; reason: "answered" | "resting" | "no_candidate" };

export function pickStallReminder(input: {
  today: string;
  compositions: readonly MusicComposition[];
  sessions: readonly CompositionSessionView[];
  focusCompositionId: string | null; // from pickFocusComposition
}): StallDecision;
```

**Eligible** composition (all must hold):

| # | Condition |
|---|---|
| E1 | live |
| E2 | status `in_progress` |
| E3 | stage is none, or neither `idea` nor `released` |
| E4 | not the focus composition, and no `focusPinnedAt` |
| E5 | no running session |
| E6 | `A(c)` not null and `days(A(c), D) ≥ 21` |
| E7 | `stallSnoozedUntil` null or ≤ `D` |

| Step | Rule |
|---|---|
| **S1** | If any composition (any row) has `stallRemindedOn = D`: take the one with the smallest `id`. If it is eligible → `show`, `claim: false`. Otherwise → `none` (`answered`). Stop |
| **S2** | `R` = the latest `stallRemindedOn` of any row. If `R` exists and `days(R, D) < 7` (a future `R` included) → `none` (`resting`) |
| **S3** | Candidates = eligible compositions. None → `none` (`no_candidate`) |
| **S4** | `L` = the row with the latest `stallRemindedOn` (then the smallest `id`). If `L` is a candidate and there are others, remove it |
| **S5** | Order: stage rank descending (none last), `A` ascending, French order, `id` ascending |
| **S6** | The first → `show`, `claim: true` |

The use case writes `stallRemindedOn = D` for `claim: true` (one field, one stamp; `claimStallReminder`). « Plus tard » writes `stallSnoozedUntil = D + 30`; « Mettre en pause » writes the status. Both make the composition ineligible, so S1 hides the card for the rest of the day.

### Stall decision table

`D = 2026-12-11`. Base composition **P**: `in_progress`, `mixing`, last activity 30 days ago, no pin, no snooze, never reminded, not the focus. Other compositions are « like P » unless stated. The focus is `none` unless stated.

| # | State | Expected |
|---|---|---|
| 1 | no composition | `none` `no_candidate` |
| 2 | P | `show` P, claim |
| 3 | P, activity 20 days | `none` |
| 4 | P, activity 21 days | `show` P, claim |
| 5 | P at `idea`, activity 60 | `none` |
| 6 | P at `released`, `in_progress`, activity 60 | `none` |
| 7 | P legacy `in_progress`, no stage, activity 60 | `show` P, claim |
| 8 | P legacy status `idea`, no stage | `none` (reads « Idée ») |
| 9 | P `paused` | `none` |
| 10 | P `finished` | `none` |
| 11 | P `archived` | `none` |
| 12 | P deleted | `none` |
| 13 | P is the focus (pinned) | `none` |
| 14 | P pinned; the focus is Q (running session) | `none` (P pinned, Q running) |
| 15 | P with a running session started 40 days ago, Q running since today (focus Q) | `none` (E5) |
| 16 | P snoozed until `D + 5` | `none` |
| 17 | P snoozed until `D` | `show` P, claim |
| 18 | P snoozed until `D − 1` | `show` P, claim |
| 19 | P; Q `arrangement`, 40 | `show` P (closer to release) |
| 20 | P; Q `mixing`, 40 | `show` Q (longer at rest) |
| 21 | « Brume » and « Aube », both like P | `show` « Aube » |
| 22 | Two like P, same title, ids `1…`, `2…` | `show` `1…` |
| 23 | P; Q no stage, 90 | `show` P (no stage last) |
| 24 | P reminded `D`, still eligible | `show` P, no claim |
| 25 | P reminded `D`, then snoozed to `D + 30`; Q eligible | `none` `answered` |
| 26 | P reminded `D`, then paused; Q eligible | `none` `answered` |
| 27 | Q reminded `D − 3`; P eligible | `none` `resting` |
| 28 | Q reminded `D − 6`; P eligible | `none` `resting` |
| 29 | Q reminded `D − 7`, Q and P eligible, Q ranks first | `show` P (Q dropped) |
| 30 | Q reminded `D − 7`, only Q eligible | `show` Q |
| 31 | Q reminded `D − 10`, P reminded `D − 40`, both eligible, Q ranks first | `show` P |
| 32 | Q reminded `D + 2` (clock skew) | `none` `resting` |
| 33 | A (`1…`) and B (`2…`) both reminded `D` (two devices), both eligible | `show` A, no claim |
| 34 | A (`1…`) reminded `D` and paused, B (`2…`) reminded `D` and eligible | `none` `answered` |
| 35 | P: last session 40 days ago, checklist stamped 5 days ago | `none` (activity 5) |
| 36 | P: last session 40 days ago, pin set and removed 3 days ago, snooze ended (stamped 2 days ago) | `show` P (those stamps do not count) |
| 37 | P: no stored session, latest old note 30 days ago, other stamps older | `show` P |
| 38 | P: a deleted session 5 days ago, other activity 30 days ago | `show` P (deleted sessions do not count) |
| 39 | Q deleted, reminded `D − 2`; P eligible | `none` `resting` (any row counts) |

### 365-day simulation (unit test, seeded)

- 15 compositions with random stages (all seven and none) and statuses; two devices A and B with their own copies; a seeded generator.
- Each day: each device opens Aujourd'hui with probability 0.6, at a random hour; before opening it syncs with probability 0.7 (per-field LWW of the composition fields, sessions merged by id).
- When a card shows: « Plus tard » 0.4, « Mettre en pause » 0.1, « Reprendre » then a session 0.2, nothing 0.3. Independently, each day a random composition gets a session with probability 0.3, a stage change 0.05, a pin or unpin 0.02; every 60 days, a paused composition is resumed.
- Assertions over the whole year, per device: **0** days with two different cards shown; **0** claims less than 7 days after the previous claim known to the device; **0** cards about the focus, a pinned, paused, finished, archived, deleted, snoozed, « Idée » or « Sorti » composition, or one with a running session; **0** cards about the composition reminded last while another composition was a candidate. Across devices after a final sync: one `stallRemindedOn` per day at most per device's view, and both devices compute the same decision for the same day.

---

## Gentle-nudge cap

```ts
export type GentleNudge = "idea_resurfacing" | "composition_stall" | "suggestion";

/** In precedence order; at most two. */
export function selectGentleNudges(available: ReadonlySet<GentleNudge>): GentleNudge[];
```

| Resurfaced idea (021) | Stall card (022) | Suggestion block (014) | Shown |
|---|---|---|---|
| no | no | no | — |
| yes | no | no | idea |
| no | yes | no | stall |
| no | no | yes | suggestion |
| yes | yes | no | idea, stall |
| yes | no | yes | idea, suggestion |
| no | yes | yes | stall, suggestion |
| yes | yes | yes | idea, stall (suggestion yields) |

- « Available » means the block would render (021: a resurfacing decision `show`; 022: a stall decision `show`; 014: a non-empty daily suggestion list).
- A yielded nudge renders nothing and writes nothing synced. 021's and 022's claims are only written for nudges that show; with this precedence they are never the ones yielded. 014 keeps its device-local daily snapshot.
- Before 021 merges, `idea_resurfacing` is never available.

---

## Approach order

```ts
export const COMPOSITION_APPROACHES = [
  "loop_eight_bars", "reference_track", "other_element", "separate_sound_design", "take_break",
] as const;

/** Index of the approach the « Je bloque » sheet shows first. */
export function firstApproachIndex(sessions: readonly CompositionSessionView[]): number;
export function nextApproachIndex(index: number): number; // (index + 1) % 5
```

`firstApproachIndex`: among the composition's live stored sessions with an `approach`, the latest by `date`, then `startedAt` (none last), then `id` descending; return the index after its approach, wrapping. None → 0.

| # | Sessions with an approach (oldest → newest) | First shown |
|---|---|---|
| 1 | none | `loop_eight_bars` |
| 2 | `loop_eight_bars` | `reference_track` |
| 3 | `loop_eight_bars`, `other_element` | `separate_sound_design` |
| 4 | `take_break` | `loop_eight_bars` (wrap) |
| 5 | `reference_track` (deleted) | `loop_eight_bars` |
| 6 | two on the same day: `other_element` started 20:00, `loop_eight_bars` started 21:00 | `reference_track` |
| 7 | `separate_sound_design` on a manual session today, `reference_track` on a timer session yesterday | `take_break` |
