# Contract: Resurfacing rule (« Il y a un mois, tu as noté… »)

**Applies to**: FR-033 to FR-043, SC-007 and SC-008. The owner locked the requirements on 2026-12-10 (owner decision 4): an open idea noted a few weeks ago, at most one per day, not the same idea twice in a row, « Plus tard » snoozes, no notification, deterministic and testable. The constants are spec defaults (D8, [research R7](../research.md#r7--the-resurfacing-rule)).

Pure domain code in `src/domain/ideas/resurfacing.ts`: no I/O, no `Date.now()`, no `Intl`. The application layer (`src/application/ideas/resurfacing-use-case.ts`) supplies today's day key and each idea's noted day, then writes the claim.

## Constants

```ts
export const MIN_AGE_DAYS = 21;            // « a few weeks ago »
export const PREFERRED_MAX_AGE_DAYS = 90;  // ideas aged 21–90 days come first
export const RESURFACE_EVERY_DAYS = 3;     // a new idea at most every 3 days
export const REPEAT_GAP_DAYS = 14;         // an idea shown waits 14 days before it can come back
export const SNOOZE_DAYS = 30;             // « Plus tard »
```

## Inputs and output

```ts
type ResurfaceCandidate = {
  id: string;
  createdAt: string;          // ISO instant (tie-breaks)
  notedOn: string;            // YYYY-MM-DD, createdAt's Europe/Paris day (computed by the caller)
  status: "open" | "realized" | "archived" | null;   // null = open
  deletedAt: string | null;
  resurfacedOn: string | null; // YYYY-MM-DD
  snoozedUntil: string | null; // YYYY-MM-DD
};

type ResurfaceInput = {
  today: string;               // YYYY-MM-DD, Europe/Paris (greetingFor(now).dateKey)
  ideas: readonly ResurfaceCandidate[]; // every idea row on the device, deleted ones included
};

type ResurfaceDecision =
  | { kind: "show"; ideaId: string; claim: boolean; ageDays: number }
  | { kind: "none"; reason: "answered_today" | "resting" | "no_candidate" };

export function pickResurfacedIdea(input: ResurfaceInput): ResurfaceDecision;
```

`days(a, b)` is the number of calendar days from day key `a` to day key `b` (`b − a`, negative when `a` is later), computed on UTC day numbers so that daylight-saving changes never matter.

**Visible(idea, D)** ⇔ `status ∈ {open, null}` ∧ `deletedAt = null` ∧ (`snoozedUntil = null` ∨ `snoozedUntil ≤ D`).

## Algorithm for today D

1. **Today's idea.** Let `C` = ideas with `resurfacedOn = D` (deleted ones included). If `C` is not empty, take its first element ordered by `createdAt` ascending, then `id` ascending. If it is visible, return `show` with `claim: false`. Otherwise return `none / answered_today`.
2. **Rest.** If any idea has `resurfacedOn ≠ null` and `days(resurfacedOn, D) < RESURFACE_EVERY_DAYS` (this includes dates in the future), return `none / resting`.
3. **Candidates.** Keep ideas that are visible, with `days(notedOn, D) ≥ MIN_AGE_DAYS`, and with `resurfacedOn = null` or `days(resurfacedOn, D) ≥ REPEAT_GAP_DAYS`. If none, return `none / no_candidate`.
4. **Not twice in a row.** Let `L` be the idea with the greatest `resurfacedOn` among **all** ideas (ties: the one step 1 would pick). If `L` is a candidate and at least one other candidate exists, drop `L`.
5. **Order.** Sort the candidates by:
   1. group: `days(notedOn, D) ≤ PREFERRED_MAX_AGE_DAYS` first;
   2. `resurfacedOn`: never shown (`null`) first, then oldest date first;
   3. `createdAt` ascending;
   4. `id` ascending.
6. **Pick.** Return `show` for the first candidate with `claim: true`. The use case then writes `resurfacedOn = D` on it (`claimResurfacedIdea`).

`ageDays = days(notedOn, D)`.

## Answers on the card

| Answer | Write | Next decision today | Undo |
|---|---|---|---|
| **Réalisée** | `status = realized` (celebrates, US4) | step 1 → `answered_today` | `status = open` → step 1 shows it again |
| **Archiver** | `status = archived` | step 1 → `answered_today` | `status = open` |
| **Plus tard** | `snoozedUntil = D + SNOOZE_DAYS` | step 1 → `answered_today` | `snoozedUntil` = previous value |
| tap the text | none (opens `/items/{id}`) | unchanged | — |
| delete from the page | `deletedAt` | step 1 → `answered_today` | restore |

## Decision table (unit tests, at least 30 cases)

D = `2026-12-10`. `age` is `days(notedOn, D)`. Unlisted fields: open, live, never shown, not snoozed.

| # | Ideas on the device | Expected |
|---|---|---|
| 1 | none | none / no_candidate |
| 2 | A age 20 | none / no_candidate |
| 3 | A age 21 | show A, claim |
| 4 | A age 35, B age 50 | show B (older within the window), claim |
| 5 | A age 35, B age 120 | show A (preferred window first) |
| 6 | A age 120, B age 200 | show B (older first in the late group) |
| 7 | A age 35 realised, B age 25 | show B |
| 8 | A age 35 archived | none / no_candidate |
| 9 | A age 35 deleted | none / no_candidate |
| 10 | A age 35 snoozed until D + 1 | none / no_candidate |
| 11 | A age 35 snoozed until D | show A (the snooze ends on D) |
| 12 | A age 35 snoozed until D − 5 | show A |
| 13 | A age 35, `resurfacedOn` D | show A, no claim |
| 14 | A age 35 realised, `resurfacedOn` D; B age 40 | none / answered_today |
| 15 | A age 35 snoozed until D + 30, `resurfacedOn` D; B age 40 | none / answered_today |
| 16 | A age 35 deleted, `resurfacedOn` D; B age 40 | none / answered_today |
| 17 | A age 40 and B age 35, both `resurfacedOn` D (A created first) | show A, no claim |
| 18 | same as 17, A realised | none / answered_today (A is today's idea) |
| 19 | A age 35 `resurfacedOn` D − 1; B age 40 | none / resting |
| 20 | A age 35 `resurfacedOn` D − 2; B age 40 | none / resting |
| 21 | A age 35 `resurfacedOn` D − 3; B age 40 | show B (A shown < 14 days ago) |
| 22 | A age 35 `resurfacedOn` D − 3, only idea | none / no_candidate |
| 23 | A age 50 `resurfacedOn` D − 14, only idea | show A (the gap is over; it is the only candidate) |
| 24 | A age 50 `resurfacedOn` D − 14; B age 60 `resurfacedOn` D − 20 | show B (A was shown last, step 4) |
| 25 | A age 50 `resurfacedOn` D − 30; B age 60 `resurfacedOn` D − 20 | show A (B shown last; A shown longest ago) |
| 26 | A age 40 never shown; B age 60 `resurfacedOn` D − 40 | show A (never shown first) |
| 27 | A age 40 `resurfacedOn` D + 2 (skewed device); B age 50 | none / resting |
| 28 | A deleted, `resurfacedOn` D − 1; B age 50 | none / resting (deleted rows count for the rest) |
| 29 | A age 35, status `null` | show A (null reads as open) |
| 30 | A and B age 35, same `createdAt`, ids `b…` and `a…` | show the id `a…` |
| 31 | A `notedOn` D + 3 (future) | none / no_candidate |
| 32 | A age 100 `resurfacedOn` D − 20 (shown last); B age 30 `resurfacedOn` D − 50 | show B (A dropped by step 4, although its group is later anyway) |
| 33 | A age 30 shown last (`resurfacedOn` D − 15); B age 200 never shown | show B (step 4 drops A although A's group comes first) |

## Simulation (unit, SC-007)

A seeded simulation runs 365 days with 40 ideas created over the year, two devices that sync between openings, and answers drawn from {none, Réalisée, Archiver, Plus tard, Annuler then none}. It asserts:
- never two different ideas shown on the same day;
- never the same idea on two consecutive resurfacing days while another idea was a candidate;
- never an idea shown within 14 days of its previous showing, or while snoozed;
- never two resurfacing days closer than 3 days;
- with this load, every idea that stays open and unsnoozed is shown at least once before it is 90 days old.

A second test runs both devices offline for one day: each claims a different idea; after one sync both return the same `show` decision (rule 1's tie-break), with no claim.

## Copy

| Key | French |
|---|---|
| `ideas.resurface.heading` | « {ago}, tu as noté… » (`{ago}` from `formatLongAgoFr`, first letter capitalised) |
| `ideas.resurface.realize` | « Réalisée » |
| `ideas.resurface.archive` | « Archiver » |
| `ideas.resurface.later` | « Plus tard » |
| `ideas.resurface.laterToast` | « Ton idée reviendra plus tard. » |
| `ideas.resurface.region` | « Une idée à retrouver » (accessible name of the region when the heading is not used) |

Age examples (`formatLongAgoFr`, [research R20](../research.md#r20--relative-dates-formatdaysagofr-and-a-new-formatlongagofr)): noted 2026-11-17 → « Il y a 3 semaines, tu as noté… »; 2026-11-10 → « Il y a un mois, tu as noté… »; 2026-07-01 → « Il y a 5 mois, tu as noté… »; 2025-12-10 → « Il y a 1 an, tu as noté… ».
