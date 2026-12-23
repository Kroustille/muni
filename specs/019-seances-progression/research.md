# Research: Séances & progression (019)

**Date**: 2026-12-10 | **Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Data model**: [data-model.md](data-model.md)

Decisions use the format **Decision** / **Rationale** / **Alternatives rejected**. Ideas from training apps are described generically. No app, brand or product is named in this repository, at the owner's request.

---

## Current state (audit 2026-12-10)

**Method**: a production build of `main` (`dbe0e15`) served by `scripts/dev/serve.sh` on an isolated database. Playwright drove it as the owner would: on a 390 × 844 touch viewport (iPhone-sized) and on a 1440 × 900 desktop, with a fresh account, two séance templates, two workouts, deletes, settings, history and the progression page. A second run targeted the suspected data-loss paths, and the code under `src/domain/fitness`, `src/application/fitness`, `src/components/fitness`, `src/app/(app)/fitness`, the fitness repositories, the sync service and the e2e specs was read. The screenshots were reviewed one by one and are not committed.

### Why « ça ne fonctionne pas du tout »

1. **Edits are silently lost.** One out-of-range value makes every later save of the workout fail (A1). A blank title makes the library save fail halfway and then duplicates séances (A2). Settings changes do not sync back (A3).
2. **The owner's core need cannot be met.** There is nowhere to set « 3 × 15 » or a weight target (A10). Each start gives one empty set per exercise, and last time's weights are never shown (A12).
3. **A logged séance cannot be deleted**, and neither can a set or an exercise (A4, A5). Abandoned séances fill the history (A9).
4. **Several screens are dead ends.** Planning has no UI (A13), so « Passer » and the week strip states never appear. The progression page has no link (A14). The kg/lb setting does nothing (A3, A4b).

### Findings

| ID | Area | Finding (observed or read) | Evidence | Severity | → Requirement |
|---|---|---|---|---|---|
| **A1** | Logging | **Poison value**: typing RPE « 11 » (or reps « 8.5 ») keeps the value in local state, but `validateLoggedExercises` throws on every following `updateLoggedExercises`. The error is unhandled (`pageerror: Too big: expected number to be <=10`), and every edit made afterwards in that workout (a 2nd set at 8 × 70 kg, a whole new exercise) is gone after a reload. | e2e run 2: after reload, 1 set and no squat block, although 2 sets and a squat were on screen. `workout-log-editor.tsx` commits each keystroke and `[id]/page.tsx` has no `catch` | Critical, data loss | FR-025, FR-026, SC-003 |
| **A2** | Library | **Batch save**: a blank title throws a ZodError in the middle of the `save()` loop. Séances before it are created, the user stays on the page with no message, and the drafts keep `isNew: true`, so the next « Enregistrer » creates them again: « Pompes du matin | Pompes du matin ». Unsaved edits are lost when leaving the page (title reverted after navigation). | e2e run 2; `sessions/page.tsx` `save()` | High, duplicates and loss | FR-010, FR-017 |
| **A3** | Settings | `upsertFitnessUserSettings` writes the row **without HLC field stamps**. The server merge then falls back to comparing values, so « lb » beats « kg » and `true` beats `false`: a device can switch to lb or turn adherence on, but never back. A second device still showed « lb, adherence on » after the first switched back to « kg, off ». There is also no saved feedback. | e2e run 2 (second context); `merge-lww.ts` value fallback; `settings/page.tsx` | High, sync divergence | FR-070 |
| **A4** | History | There is **no way to delete a logged workout** (history, recent activity or workout page), although `deleteWorkout` exists and 008 FR-050 requires it. | Screens « history », « workout finished »; `grep deleteWorkout` (use case only) | High (owner's request) | FR-004 |
| **A4b** | Units | The « lb » setting is ignored. The editor shows and stores the typed number as `chargeKg`, and the progression page prints « kg ». | Stored 65 kg showed « 65 » with lb selected | Medium | FR-071 (kg only) |
| **A5** | Logging | **No remove set, no remove exercise, no reorder** in a workout (008 FR-025 was never built). A set added by mistake stays forever. | Screens « workout sets entered »; 0 remove controls in a block | High | FR-005 |
| **A6** | Sync | The fitness pull sets its cursor to the **maximum** `server_updated_at` across 5 tables, each limited to 100 rows. When one table returns a full page, its remaining rows are skipped forever on that device. Memories-growth fixed this with `pullCursor`, but fitness did not. | `fitness-sync-service.ts` `pull`; `memories-growth-sync-service.ts` `pullCursor`; `SYNC_PULL_LIMIT = 100` | Medium (shows up after about 100 workouts or on a new device) | FR-083 |
| **A7** | Week strip | Hard-coded French bypasses i18n: « 0 fait · 0 passé · 0 prévu » with no plurals (« 2 fait »). Dates show as « 12-10 », and there are no weekdays. Only *planned* séances get chips, and planning has no UI, so the strip is just three counters. | Screen « home with library »; `week-strip.tsx` | Medium | FR-063 |
| **A8** | Home | When a workout is in progress, the home has **no « Reprendre »** unless the workout came from today's planned séance. « Commencer » or « Séance libre » show a **red** refusal (`text-danger`) with no link to the current workout. | Screen « home second start refused » | Medium (tone, flow) | FR-060, FR-062 |
| **A9** | History | The history and « Activité récente » list in-progress and abandoned workouts like finished ones, with no label. « Dupliquer comme modèle » does **not** create a template: it starts a new in-progress workout that copies the old reps and weights as if they had been performed. | Screen « history with abandoned »; `duplicateWorkoutAsTemplate` | Medium | FR-004, FR-065 |
| **A10** | Targets | Templates have `defaultSetCount` and `targetReps` in the domain, but the library editor has **no field** for them, nor for a weight or rest. A séance is just a title and a list of names. | Screen « library two drafts » (title inputs only) | High (owner's request) | FR-011 to FR-016 |
| **A11** | Targets | `exercisesFromTemplate` writes `targetReps` into each set's `reps`, so a target would be recorded as performed. This is latent today because A10 means no target can be set. | `application/fitness/workout.ts` | Medium (latent) | FR-016, FR-022 |
| **A12** | Logging | The second time a séance is started, each exercise gets **one empty set**, with no last-time values, no placeholders and no « Précédent ». New sets start empty instead of copying the previous one. The bench press shows a « Durée » column, and a bodyweight exercise shows « Plus de champs » under every set. The planche (timed) is laid out as reps. | Screens « workout started », « workout second time »; `set-input-layout.ts` | High | FR-020 to FR-024, FR-027 |
| **A13** | Planning | **Planning has no UI at all**: `planifier` and `unplanifier` exist but nothing calls them. Planned séances cannot be created, skipped or deleted, so 008 US2 scenarios 1, 4 and 6 and US6 cannot be reached. | `grep getFitnessScheduleUseCases` (home only reads); no « Planifier » text on any screen | Medium | FR-003, FR-061, FR-063 |
| **A14** | Progression | `/fitness/exercises/[id]/progression` is **linked from nowhere**. It lists only « date — best charge kg » (« — » for bodyweight), with no curve, no reps and no records. | Screen « progression bench »; no `href` to it | Medium (owner's request) | FR-050 to FR-053 |
| **A15** | Catalog | The exercise picker `fetch`es `/fitness/exercises.catalog.json` each time it opens. It works offline only through the service-worker or HTTP cache, while the seeded IndexedDB catalog store goes unused by the picker. | `exercise-picker.tsx` | Low (offline risk) | FR-084 |
| **A16** | Recovery | After **Terminé**, the recovery sheet has one « Énergie » field. Clearing it sends `Number("") = 0`, which the schema rejects (unhandled). Each change replaces the whole `recovery` object with energy alone, dropping sleep, soreness and note. The field is uncontrolled, so it keeps showing a value that was never saved. | `workout-log-editor.tsx` | Low | FR-025 (per-field validation); recovery kept in the finish summary |
| **A17** | iPhone | Set inputs and the library title input are `text-sm` (14 px), so **iOS Safari zooms on focus**. The inputs are `type="number"` with no `inputmode`, which on a French iPhone gives an unreliable decimal separator. | `workout-log-editor.tsx`, `session-library-editor.tsx` | Medium (on device) | FR-024 |
| **A18** | Workout UI | The workout screen has **no header** (no back link, no elapsed time), no set numbers, a « Charge » with no unit, 4 cramped equal columns (« Durée (m » cut off), a red « Supprimer » / « Retirer » for ordinary actions in the library, and a finished workout that looks editable with no « Modifier » state. | Screens « workout sets entered », « library two drafts », « workout finished » | Medium | FR-006, FR-021, FR-028, FR-091 |

**What works**: creating séances from the curated picker (search, muscle filters, recents); soft-deleting a template with « Annuler » in the library, which survives a reload; starting from the picker; adding sets; values persist when no invalid value was typed; finishing; the « Record personnel » badge on a heavier set; the first-workout celebration; « Ta semaine » counting workouts on Aujourd'hui; and the desktop layout, which is usable.

**Fixed before 019**: a quick-fix branch fixes A1, A2, A3, A4, A6 and A16 before 019 starts (decided 2026-12-10). 019 keeps their regression tests as verification tasks and does not redo them.

**On « supprimer une séance »**: the template delete works, but it is a small red text link inside a batch editor that also has an « Enregistrer » button, so it does not feel final. The owner most likely also means a *logged* séance, which is impossible today (A4), and planned séances, which cannot even be created (A13). 019 covers all three (US1).

---

## R1 — Targets live in the template's exercise rows

**Decision**: Extend each `templateExercises` jsonb row with optional target fields (`sets`, `reps`, `repsMax`, `loadKg`, `durationSeconds`, `restSeconds`, `loadStepKg`, `progression`, `note`), a stable `key`, and a `dismissedSuggestionKey`. The existing `defaultSetCount` and `targetReps` are read as `sets` and `reps`. A logged exercise keeps a **snapshot** of the target taken at start.

**Rationale**: Targets belong to an exercise *in a séance*: a heavy day and a light day differ. jsonb rows are already the unit of LWW for templates, so no new table, sync entity or Postgres column is needed. The snapshot keeps the history honest when a target changes later, and the success rules need it.

**Alternatives rejected**: a `fitness_exercise_target` table per user and exercise (it loses per-séance targets and adds a sync entity); targets on the catalog entry (the catalog is shared and read-only); no snapshot (success could only be evaluated against today's target, so accepting a suggestion would rewrite the meaning of the past).

---

## R2 — Placeholders, not prefilled values; a done flag on sets

**Decision**: Values from the target and from last time are **placeholders**. A set stores values only when the owner types them or taps ✓, which copies the placeholders and sets `done: true`. Typing reps, weight or a duration sets `done` too. Legacy sets with no `done` flag count as performed when they hold a value.

**Rationale**: Training apps converge on this pattern: show last time next to each set and validate it in one tap. It makes logging one tap per set, which is capture speed (constitution II), and it removes the ambiguity of A11, where a prefilled value looks performed.

**Alternatives rejected**: prefilling the values (that is A11: untouched sets record the plan as if it had been done); a separate « planned sets » array (more structure for the same information).

---

## R3 — Last performance

**Decision**: « Précédent » and placeholders come from the most recent **completed, non-deleted** workout that contains the exercise: the same séance's row (`templateExerciseKey`) first, then any workout with the same `exerciseId`, matched set by set by index among the work sets.

**Rationale**: A séance repeats, so the same row is the best reference. A free workout still benefits from the exercise's last occurrence. It is computed locally in O(workouts) with no index (a few hundred logs).

**Alternatives rejected**: the best set ever as the placeholder (it overshoots after a lighter day); a stored « last values » cache (it can drift; derived data is cheap here).

---

## R4 — Progression: rule-based suggestions, applied with one tap

**Status**: locked by the owner on 2026-12-10 (OQ-1, OQ-2, OQ-6).

**Decision**: A pure domain engine ([contracts/progression-rules.md](contracts/progression-rules.md)). It uses **double progression** for rep ranges (top of the range on every work set, then add one weight step and go back to the bottom), **fixed increments** for fixed targets after 2 successful séances in a row, a **bodyweight path** (more reps, then a harder variant or added weight), **assistance reduction** for assisted machines, **+5 s / +10 s** for holds, and a **plateau → deload** hint after 4 séances without success or improvement. Suggestions show on the finish summary and as quiet chips. They change nothing until **Appliquer**. « Plus tard » snoozes until the next séance.

**Rationale**: Double progression is the most widely recommended self-coached method for hypertrophy and general strength, and it fits the owner's example (« rajouter des répétitions ou du poids »). Asking before changing respects « calm, no pressure »: the owner stays in control and nothing silently gets harder. The plateau hint is the gentle counterpart that answers « why am I stuck » without blame. A deterministic rule table is easy to test (SC-004) and to explain in one sentence on screen.

**Alternatives rejected**: an automatic ramp that raises targets on a schedule (OQ-1 C: imposed, and wrong after a bad week); RPE-based auto-regulation (008 rejected it; it needs RPE on every set); percentage programs based on a tested 1RM (they need max testing, so they are program software, out of scope); AI suggestions (constitution IV).

---

## R5 — Weight steps

**Status**: locked by the owner on 2026-12-10 (OQ-3).

**Decision**: The default step comes from the catalog equipment: `barre` 2.5 kg, `haltères` 2 kg, `kettlebell` 4 kg, `machine` and `câble` 5 kg, added weight on `poids du corps` 2.5 kg. Anything else (`accessoire`, `banc` alone) gets 2.5 kg. Each template row can override it with `loadStepKg`. The steps feed both the − / + buttons and the suggestions.

**Rationale**: These are the smallest common jumps: a pair of 1.25 kg plates, typical dumbbell racks, stack plates and kettlebell sizes. The per-row override handles gyms with 2.5 kg dumbbells or microplates without a settings screen.

**Alternatives rejected**: one global step (wrong for at least half the equipment); a per-equipment settings page (one more screen for a rare need; the per-row override covers it).

---

## R6 — Catalog v2: load type, measure, harder variants

**Decision**: Bump `exercises.catalog.json` to `version: 2` with optional fields:
- `load`: `"external" | "bodyweight" | "assisted" | "none"`. When it is absent: `modality ≠ strength` gives `none`; equipment containing `poids du corps` gives `bodyweight`; anything else gives `external`. Only `tractions-assistees` sets `load: "assisted"` explicitly.
- `measure`: `"reps" | "time"`. When it is absent: `reps` for strength, `time` for cardio and mobility. Set explicitly to `time` for `planche` and `planche-laterale`.
- `harderVariantId`: `pompes-inclinees → pompes → pompes-declivees` and `tractions-assistees → traction-supination → traction-pronation`. Only chains that stay within bodyweight (or go from assisted to bodyweight) are listed. More chains arrive with later catalog releases.

`validate-catalog.mjs` checks that the enums hold and that every variant id exists. The client re-seeds on the version bump (existing behaviour). The picker reads from IndexedDB (A15).

**Rationale**: The derivation keeps the diff to about 8 entries. Explicit overrides fix the two real mistakes (assisted pull-ups treated as loaded, the planche laid out as reps). Variant chains give bodyweight training a progression path beyond more reps.

**Alternatives rejected**: annotating all 121 entries (noisy, and drift-prone); guessing « assisted » from the id (fragile); letting the user define variants (custom exercise logic, which 008 FR-028 rules out).

---

## R7 — Curve metrics and the estimated max

**Decision**: The default metric for loaded exercises is the **estimated max** (Epley, sets of 12 reps or fewer), with « Charge » (heaviest work set) and « Volume » as alternatives. Bodyweight exercises use best-set reps and total reps. Holds use the best duration. Assisted exercises use the lowest assistance. There is one point per séance, a stepped target line from the snapshots, and a hand-built SVG with a text summary and a table.

**Rationale**: The estimated max merges weight and reps into one rising line, so adding a rep at the same weight still shows progress, which is the core of double progression. Epley is simple and accurate enough in the 1–12 rep range. A hand-built SVG respects « no component library » and keeps the bundle small, and the recap heatmap is already hand-built. The target line is the visible « courbe de durcissement ».

**Alternatives rejected**: other formulas (they differ by a few percent in this range and add nothing); a chart library (forbidden by the repo rules and heavy); tonnage as the default (it rewards junk volume and misleads after a deload).

---

## R8 — Personal records

**Decision**: Records are derived on read from work sets: heaviest weight, best estimated max, most reps at a weight (existing), most reps in a set, longest hold and least assistance, each with the date it was set. They show on the finish summary, as the existing badge in the workout, and on the progression page. Nothing is stored and nothing is shared.

**Rationale**: This follows 008 research §7 (derived, so no sync surface). Excluding warm-ups and legacy « empty » sets keeps records honest. Several record types matter because a bodyweight lifter never beats a weight record.

**Alternatives rejected**: a stored records table (it can drift after a deleted workout); celebrations with confetti for every record (too loud; the calm badge plus the summary line is enough, and the 015 celebrations stay for achievements).

---

## R9 — Rest timer (later) and the limits of an iOS PWA

**Decision** (owner, OQ-8, 2026-12-10): **019 has no rest timer.** Each template exercise keeps an optional target rest (`restSeconds`), shown as information only: « repos 2 min » in the séance page summary and « Repos 1 min 30 » on the exercise card in the workout. There is no countdown, no sound, no vibration, no stored timer state and no screen wake lock. The rest timer moves to « Later » (R18).

**Platform facts** (checked 2026-12), kept for the day the timer comes back:
- iOS does not support the Vibration API in Safari or in installed web apps, so vibration works on Android only.
- An installed web app on iOS can receive **Web Push** (iOS 16.4 and later, after a permission granted from a tap). But there is no API to **schedule a local notification**: the Notification Triggers proposal never shipped, and JavaScript timers stop while the app is in the background or the phone is locked. An alert at the end of a rest period while locked would need a server sending a push at the right instant. That takes network access, a push subscription and server-side scheduling, which breaks offline-first (constitution I) and adds infrastructure.
- Screen Wake Lock works in Safari from 16.4 and in installed Home Screen web apps from **iOS 18.4**, which fixed a bug in installed apps. Earlier versions need the feature check and a « Non disponible sur cet appareil » fallback.
- Audio in an installed iOS web app plays only after a user gesture and stops when the app goes to the background. That is fine for a foreground tone, but it cannot serve as a lock-screen alarm.

**What a later timer would look like**:
- An in-app countdown stored as an absolute end instant, so the remaining time stays right after a reload, a background period or a lock.
- A visual cue and an optional sound, in the foreground only.
- Vibration where the platform supports it (not on iOS).
- An opt-in screen wake lock.
- Never a lock-screen alert, which iOS cannot do offline.

**Rationale**: The owner wants the workout screen to stay simple. Showing the target rest still helps pace a séance at no cost: it is one optional field of the target, already in the summaries.

**Alternatives rejected**:
- An in-app timer in v1: the owner declined it.
- Server-scheduled push: it breaks offline-first, adds infrastructure and a permission prompt, and cannot work with no signal in a basement gym.
- A looping silent audio trick to keep JavaScript alive: fragile, and it drains the battery.

---

## R10 — Delete, undo and the end of « Abandonner »

**Status**: locked by the owner on 2026-12-10 (OQ-7). Deleting a workout from the history with undo landed before 019 (A4 quick fix).

**Decision**: Soft delete with an undo toast everywhere: templates (cascading to future planned séances), workouts, planned séances, sets and exercises inside a workout, and accepted suggestions (« Objectif mis à jour »). Undo uses the existing `showUndo({ message, actionLabel, onUndo })` slot of `UndoDeleteProvider`, which needs no UI-kit API change. New in-progress workouts offer **Supprimer la séance** instead of « Abandonner ». The `abandoned` status stays readable.

**Rationale**: This is the owner's first request. One gesture works on every list (swipe left, as in 016 rows) and in every page menu. Abandoned logs carried no value and cluttered the history (A9). Partial work is kept by **Terminer**, which the precision floor already allows.

**Alternatives rejected**: confirmation dialogs (slower; undo is the 001 pattern); hard deletes (they break sync tombstones); keeping « Abandonner » next to « Supprimer » (two words for one intention).

---

## R11 — Autosave and per-field validation (fixing the data loss)

**Decision**:
1. Each input validates its own value: it parses « , » or « . », clamps nothing, and shows an inline hint when the value is out of range without committing it.
2. Committed edits go through a **serialized write queue per workout** (`createSerialWriter`), so a write never overwrites a newer local state, and errors surface as a quiet inline message, never as an unhandled rejection.
3. Writes are coalesced: weight and reps commit on change, debounced at 300 ms per field, and immediately on ✓ or blur.
4. Séance pages save each structural change at once and the title debounced at 400 ms. There is no batch « Enregistrer ».
   *Amended by 028, 2026-12-23: the title is saved when it is left.*

**Rationale**: The quick-fix branch already fixed A1, A2 and A16 in the current screens before 019. The 019 rewrite keeps those guarantees and adds ordering, so a late write can no longer overwrite newer typing. Debouncing also stops one outbox write and one sync trigger per keystroke.

**Alternatives rejected**: whole-form validation at save time (that is A1 and A2); silently clamping out-of-range values (it hides typos and stores the wrong number).

---

## R12 — kg only

**Status**: locked by the owner on 2026-12-10 (OQ-5).

**Decision**: Hide the kg/lb option. Every input and display is in kg with French decimals. The `charge_unit` column and wire field stay for older clients and are ignored by the 019 UI.

**Rationale**: The owner trains in France. lb had never worked (A4b), so no stored value is in lb. Supporting lb properly means conversion, rounding (135 lb is 61.235 kg) and steps in lb, all for no current user (constitution IV).

**Alternatives rejected**: fixing lb (cost with no benefit; it can come back later on top of `chargeKg` storage, which is unit-neutral).

---

## R13 — Compatibility: tolerant readers first, then writers

**Context**: Production deploys automatically after green CI on `main`. Clients are a PWA that updates on the next load, so an older bundle may keep running in an open tab. Today every fitness schema is `z.strictObject`, top level and nested. An older client that pulls a row with a new nested key (for example `sets[].done`) fails `wireToFitnessWorkoutLog`, the whole pull page throws, and its cursor never advances.

**Decision**: There are two deploy steps, and step 1 must be **in production before any step 2 code merges**:
1. **Tolerant readers** (Phase 3 of the tasks). Nested objects (`templateExerciseSchema`, `loggedExerciseSchema`, `setRowSchema`) become `z.looseObject`: known keys stay validated and unknown keys are **preserved**, so a rewrite by this version keeps fields written by a newer one. Client pull readers parse top-level wires with unknown keys **stripped**, which is safe because per-field LWW keeps the server's value for a field the client did not send. The new top-level settings field is declared **optional** on the push wire. (The pull cursor fix, A6, already landed with the quick-fix branch.)
2. **Writers** (Phase 4 and later). The new fields are written, migration 0028 adds the settings column, and catalog v2 ships.

**Rationale**: This is the expand-then-use pattern. It costs one small release and removes the window in which a cached client cannot sync. It also future-proofs the next schema addition. The server stays strict on *types* of known fields, and unknown nested keys are bounded by the 500-row push limit and the request size.

**Alternatives rejected**: a client version header with server-side field filtering (more moving parts for a single-user app); ignoring the window (an older tab silently stops syncing fitness until it reloads, which is unacceptable for an offline-first log); new columns for everything (`logged_exercises` sets are nested by nature, research 008 §2).

---

## R14 — Pull cursor across tables

**Status**: landed before 019 with the quick-fix branch (A6). 019 only keeps its regression test green (tasks.md T1908).

**Decision**: Reuse `pullCursor(pages, limit, since)` from the memories-growth sync service (export it to `src/application/server/pull-cursor.ts`). The fitness pull returns `{ …, cursor, hasMore }`, and the fitness engine pulls again while `hasMore` is true, up to 5 pages per run.

**Rationale**: The quick fix reused code that was already proven.

---

## R15 — Library UX: list plus one page per séance

**Decision**: `/fitness/sessions` is a list of rows (title, summary, last done) with a swipe-left delete and a « ⋯ » menu (Dupliquer, Supprimer). `/fitness/sessions/[id]` is the séance page: title, exercise rows with target summaries, a target Sheet, Monter / Descendre / Retirer, **Ajouter un exercice**, and **Commencer** as the single primary action. **Planifier**, **Dupliquer** and **Supprimer** sit in « ⋯ ».

**Rationale**: It follows the 016 list and detail pattern. It removes the batch save behind A2 (fixed in the old editor by the quick-fix branch) and makes delete obvious. One séance per screen leaves room for targets.

**Alternatives rejected**: keeping the stacked batch editor and adding target fields to it (it would become a long form with the same save problems).

---

## R16 — Planning: a minimal UI over the existing use cases

**Decision**: **Planifier** on the séance page (Aujourd'hui, Demain, a date input) and a « Prévu » section on the home for the next 7 days, with **Commencer**, **Passer** and **Retirer du planning**. There is no recurrence (008 rejected weekly programs).

**Rationale**: The domain, sync and status logic already exist (008 Phase A). Only the screens are missing (A13). It is P3 because the owner did not ask for it.

---

## R17 — Aujourd'hui and recap

**Decision**: Aujourd'hui › « En cours » gets a workout tile (in progress: **Reprendre**; planned today: **Commencer**). The recap and « Ta semaine » keep counting completed workouts. Records are not added to the recap in v1.

**Rationale**: Resuming a séance from the home screen is the main cross-app need. The recap is fine as it is.

---

## R18 — Ideas evaluated (from good training apps, described generically)

| Idea | Verdict | Why |
|---|---|---|
| Sets × reps target per exercise (3 × 15) | **v1** (US2) | Locked by the owner |
| Rep range target (8–12) | **v1** | Needed for double progression |
| Target weight; bodyweight vs loaded vs assisted | **v1** | Locked (« les poids ») and needed for honest rules |
| Target rest per exercise, shown as information | **v1** | Nearly free; helps pace a séance without a timer (OQ-8) |
| Last time's values next to each set, prefill on one tap | **v1** (US3) | The most common pattern; it cuts taps and enables progression |
| Double progression and fixed increments as suggestions | **v1** (US4) | Locked (« alertes pour pousser à progresser »); calm because applied only on a tap |
| Bodyweight path (more reps, harder variant, added weight) | **v1** | A large share of the owner's exercises are bodyweight (« pompes ») |
| Per-equipment weight steps, overridable | **v1** | Correct − / + and suggestions |
| Plateau detection and deload hint | **v1** | The gentle counterpart of nudges; no guilt |
| Progression curve (estimated max, best set, volume) with a target line | **v1** (US5) | Locked (« courbe ») |
| Personal records (several types) | **v1** | Already partly there; motivating without being social |
| Rest timer with vibration or sound, keeping the screen on | **Later** (owner, OQ-8) | The owner declined it for v1; the iOS limits are documented for later (R9) |
| Lock-screen rest alerts or push notifications | **No (v1)** | Impossible offline on iOS; it would need server push |
| Warm-up sets flag | **v1** | Keeps records and rules honest; one menu item |
| Per-exercise note (« siège cran 4 ») and a note for the day | **v1** | Cheap; useful at the machine |
| Duplicate and reorder séances and exercises | **v1** | Basic library hygiene |
| Start from a past workout (« Refaire »), save a workout as a séance | **v1** | Replaces the misleading « Dupliquer comme modèle » |
| Edit a finished workout (sets, date) | **v1** | Logging after the fact, fixing mistakes |
| Delete and undo everywhere | **v1** (US1) | Locked |
| RPE per set | **Keep, hidden behind « Plus »** | Already exists; not needed by the rules |
| RIR (reps in reserve) | **Not now** | It duplicates RPE; more fields at the bench |
| Supersets and circuits | **Later** | They change the logging order; worth a spec of its own |
| Tempo prescriptions | **Later** (text hint only in v1) | The bodyweight ceiling hint can mention a slower descent |
| Plate calculator | **Later** | Nice for barbells, not core; needs bar and plate settings |
| Body-weight log (and an estimated max for bodyweight work) | **Later** | A new tracked metric with privacy and tone questions |
| Muscle-group volume per week, a muscle map | **Later** | Analytics-heavy; « show, don't count » |
| Programs, periodisation blocks, generated plans | **No** | 008 out of scope; coach software |
| Custom exercises | **No (v1)** | 008 FR-028 stays; ask the owner if the catalog lacks exercises |
| Social feed, sharing, leaderboards, streak loss | **No** | Muni principles |
| AI coach | **No** | Constitution IV |
| Health or wearable sync | **No** | 008 locked |

---

## R19 — Constitution check

| Principle | Status | Notes |
|---|---|---|
| I. Offline-first | Pass | Everything is local; no notifications |
| II. Capture speed | Pass | One tap per set as planned; targets optional; « Séance libre » unchanged |
| III. Typed lists | Pass | Fitness keeps its own fields (targets, load types) |
| IV. Simplicity | Pass | jsonb extensions, derived records, a rule table, no CRDT, no AI, no new dependency |
| V. Privacy | Pass | Existing per-user isolation; nothing new leaves the device or server |
| VI. Portable backend | Pass | One additive Kysely migration |
| VII. Hexagonal | Pass | Rules and derivations in `domain/fitness`; use cases in `application/fitness`; UI renders |

No amendment is needed.

## R20 — Migration number and IndexedDB

Spec 018 (wishlist) takes `0025_item_wishlist`, so 019's migration is **`0028_fitness_progression_settings`**. If the merge order changes, the number is fixed at merge time. There is **no IndexedDB version bump**: all new client data lives inside existing records, and the catalog store already exists. 019 stores nothing in `localStorage`.

## Sources (platform facts, checked 2026-12-10)

- WebKit: Web Push for Web Apps on iOS and iPadOS (iOS 16.4)
- Safari 18.4 release notes: « Fixed Wake Lock API for Home Screen Web Apps »
- MDN: Screen Wake Lock API, Vibration API (no support in Safari on iOS)
- Public explanations of double progression and progressive overload (rep range, add load when the top of the range is reached on all sets)
