# Feature Specification: Séances & progression (fitness that works, sets × reps, weights, progression)

**Feature directory**: `specs/019-seances-progression/`

**Feature Branch**: `019-seances-progression`

**Created**: 2026-12-10

**Status**: Implemented (2026-12-13), T1901–T1972. The audit of the shipped fitness area ran on 2026-12-10 ([research.md § Current state](research.md#current-state-audit-2026-12-10)). Plan, research, data model, contracts and tasks (T1901–T1972) are written. The owner answered every open question on 2026-12-10 ([Clarifications](#session-2026-12-10-owners-answers-to-the-open-questions-locked)). A quick-fix branch fixes the audit's worst bugs (A1, A2, A3, A4, A6, A16) before 019.

**Input**: The owner, in their words: « J'aimerais améliorer les séances de sport parce que ça ne fonctionne pas du tout. J'aimerais : pouvoir supprimer une séance ; ajouter des répétitions et un nombre de répétitions (ex : 3x15 pompes) ; ajouter les poids que j'utilise ; ajouter une courbe de durcissement des exercices ou des alertes pour pousser à progresser (rajouter des répétitions ou du poids…) ; trouve d'autres idées si possible par rapport aux applis de sport ».

**Depends on**: 008 fitness (séance templates, workout logs, catalog, fitness sync channel), 001 foundation (offline store, LWW sync, soft delete and undo), 016 « Aube » (UI kit, Sheet, SegmentedTabs, rows, Sport hub entry, Aujourd'hui), 015 celebrations (one toast at a time).

**Amends** [008-fitness-training](../008-fitness-training/spec.md):

| 008 item | What 019 changes |
|---|---|
| FR-012 (template hints « default set count, target reps, notes ») | Becomes structured **targets** per template exercise: sets, fixed reps or a rep range, target weight, target duration, rest, weight step, progression on/off. All of them can be edited in the UI (FR-010 to FR-016). |
| FR-020 (home), contract `ui-routes.md` | The home gets a « Séance en cours » card with **Reprendre**, a séance list with **Commencer** on each row instead of a `<select>`, and a day-by-day week strip (FR-060 to FR-064). |
| FR-022 (statuses) | New workouts can no longer be **abandoned**: the secondary action on an in-progress workout becomes **Supprimer la séance**, with undo. Logs that are already `abandoned` stay readable, are labelled, and can be deleted (FR-004). |
| FR-024 / FR-024a (set fields and layout) | A set gains a **done** flag and a **warm-up** flag. The layout follows the exercise's load type (loaded, bodyweight, assisted, timed, cardio) instead of 4 equal columns. Values from the target or from last time are shown as placeholders and are never saved as performed (FR-020 to FR-029). |
| FR-025 (add, edit, reorder, remove exercises and sets) | This was never built. 019 builds it (FR-005, FR-006). |
| FR-032 (PRs: max charge, max reps at charge) | Adds best estimated max, most reps in a set (bodyweight), longest hold (timed) and least assistance (assisted). PRs are computed on work sets only (FR-050 to FR-053). |
| FR-050 (delete with undo for workout, template, scheduled) | Only the template delete existed, buried in a batch editor. 019 makes delete work from every list and every page (FR-001 to FR-004). |
| Contract `session-library.md` (one batch editor with « Enregistrer ») | Replaced by a séance list and one page per séance that saves every change at once (FR-010, FR-017). |
| Out of scope « Rest timers » | Stays out of scope (owner, OQ-8). 019 only adds a target rest per exercise, shown as information (« Repos 1 min 30 », FR-040). Push notifications stay out of scope too. |
| Assumption « charge kg or lb » | The UI uses **kg only** (owner, OQ-5). The `charge_unit` column stays for older clients. |
| Exercise catalog `version: 1` | Version 2 adds optional `load`, `measure` and `harderVariantId` fields (data-model § Catalog v2). Ids do not change. |

Everything else in 008 stays: the curated catalog (no custom exercises, FR-028), the offline-first sync channel, séance templates not tied to weekdays, one workout in progress at a time, and the recovery check-in.

## Clarifications

### Session 2026-12-10 (owner's request, locked)

| Topic | Decision |
|---|---|
| **Delete** | Deleting a séance MUST work. This covers the séance template, a logged workout and a planned séance, each with undo. |
| **Sets × reps** | Each exercise in a séance has a target such as « 3 × 15 pompes ». |
| **Weights** | The weights used are entered for each set and kept as a target for each exercise. |
| **Progression** | There is a mechanism that pushes to progress: a curve and/or alerts suggesting more reps or more weight. |
| **Other ideas** | Ideas come from good training apps, described generically. No app, brand or product is named in the repository. |
| **Tone** | Calm, private, offline-first, French with « tu ». No social features. No pressure beyond the existing celebrations. |

### Interpretation (confirmed by the owner's answers)

- « **Courbe de durcissement** » is read as two things. The first is a **progression curve** per exercise: performance over time, with the **target line** rising in steps each time a progression is accepted. The second is **suggestions** that propose the next step. Targets are never raised automatically on a schedule: every change waits for the owner's tap (OQ-1).
- « **Ça ne fonctionne pas du tout** » matches the audit. Edits are silently lost, targets cannot be set, last time's values never show, a logged séance cannot be deleted, the kg/lb setting does not work, and planning and the progression page cannot be reached ([research.md § Current state](research.md#current-state-audit-2026-12-10)). Every defect found there is turned into a requirement below.

### Session 2026-12-10 (owner's answers to the open questions, locked)

| ID | Topic | Decision |
|---|---|---|
| OQ-1 | Progression rule | **Rule-based suggestions, applied only on a tap.** Double progression for rep ranges, fixed increments for fixed targets, and a deload proposal after a stall. Nothing changes without the owner's tap. An automatic ramp and a curve without suggestions are not used. |
| OQ-2 | When to suggest | A **range** suggests once every work set reached the top of the range in the **last séance**. A **fixed target** suggests once it was reached **2 séances in a row**. |
| OQ-3 | Weight steps | **Per equipment**: barbell 2.5 kg, dumbbells 2 kg, kettlebell 4 kg, machine and cable 5 kg, added weight on bodyweight exercises 2.5 kg. Each can be changed per exercise in its target. |
| OQ-4 | Alerts | **In the app only**: the finish summary, a « Progression possible » chip on the séance page, and a chip on the exercise during the workout. No notifications. |
| OQ-5 | Units | **kg only.** The lb option is hidden. The `charge_unit` column stays for older clients. Values typed while « lb » was selected were already stored as kg, so nothing needs converting. |
| OQ-6 | Bodyweight | **A dedicated path**: +1 rep below 10 reps, +2 from 10 reps (3 × 15 → 3 × 17), up to 25. Then the catalog's harder variant (pompes inclinées → pompes → pompes déclinées), or 2.5 kg of added weight. Assisted machines lower the assistance. |
| OQ-7 | « Abandonner » | Becomes **Supprimer la séance**, with undo. A partly logged séance is finished with **Terminer**. |
| OQ-8 | Rest timer | **No rest timer.** Each exercise keeps an optional target rest, shown as information only (« Repos 1 min 30 »). There is no countdown, no sound, no timer state and no keep-screen-on. The rest timer moves to « Later » ([research R9](research.md#r9--rest-timer-later-and-the-limits-of-an-ios-pwa)). |

No open question is left.

### Fixed before 019 (quick-fix branch)

A separate quick-fix branch lands these audit fixes before 019 starts:
- **A1**: the poison value (per-field validation, caught save errors).
- **A2**: the blank title and the duplicated séances.
- **A3**: stamped settings writes.
- **A4**: deleting a logged workout from the history, with undo.
- **A6**: the fitness pull cursor (`pullCursor` and `hasMore`).
- **A16**: the recovery fields.

019 does not redo them. The requirements that cover them (FR-004, FR-017, FR-025, FR-070, FR-083) stay in this spec so that 019's rewrites keep them true. Their regression tests become verification tasks ([tasks.md](tasks.md) Phase 2).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Delete and correct anywhere (Priority: P1)

At home on the couch, the owner cleans up. They delete a test séance from **Tes séances**, delete yesterday's duplicate workout from **Historique**, and remove a planned séance they will not do. Each delete takes one swipe or two taps and shows « Annuler » for a few seconds. In a workout, they remove a set they logged by mistake, take out an exercise they skipped, move an exercise up, and fix the weight of a séance they finished last week through **Modifier**.

**Why this priority**: This was asked first (« pouvoir supprimer une séance »). Without it, every mistake stays forever, and that is a large part of « ne fonctionne pas du tout ».

**Independent Test**: Offline, create a séance, start and finish it twice, plan it tomorrow. Delete the planned séance, one logged workout and then the template. Undo each delete once and check it comes back. Delete again. After reconnecting, a second device shows the same state. (Until 2026-12-23, « Créer » and « Commencer » offline ended on the browser's error page, because the new page had never been opened on the device: fixed by 023 FR-007.)

**Acceptance Scenarios**:

1. **Given** the séance list, **When** the owner swipes a row left (or opens its « ⋯ » menu) and chooses **Supprimer**, **Then** the séance disappears, the toast « Séance supprimée » offers **Annuler**, and past workouts made from it stay in the history with their title.
2. **Given** a séance page, **When** the owner chooses **Supprimer** in its « ⋯ » menu, **Then** the same thing happens and the owner returns to the séance list. Planned séances of it from today onward are removed too, and come back on **Annuler**.
3. **Given** the history or a finished workout, **When** the owner chooses **Supprimer**, **Then** the workout disappears from the history, from the week strip and from the counts, and **Annuler** restores it.
4. **Given** a workout in progress, **When** the owner chooses **Supprimer la séance**, **Then** it is deleted with undo, and **Commencer** works again at once. There is no « Abandonner » any more.
5. **Given** a planned séance on the home or in the week, **When** the owner chooses **Retirer du planning**, **Then** it disappears with undo.
6. **Given** a workout, **When** the owner deletes set 2 of an exercise, **Then** the remaining sets renumber (1, 2) and the toast « Série supprimée » offers **Annuler**.
7. **Given** a workout, **When** the owner chooses **Retirer l'exercice** or **Monter / Descendre** in the exercise menu, **Then** the exercise is removed (with undo) or moved, and the change survives a reload.
8. **Given** a finished workout, **When** the owner taps **Modifier**, changes a weight and the date, then taps **OK**, **Then** the history, the records and the progression curve reflect the change.
9. **Given** any of these actions offline, **When** the owner reconnects, **Then** a second device shows the same result after one sync.

---

### User Story 2 - Targets per exercise: sets × reps, weight, rest (Priority: P1)

The owner builds « Haut du corps » in the séance page: Pompes **3 × 15**, Développé couché **3 × 8–12 à 60 kg**, Planche **3 × 45 s**, with rest set to 2 min on the bench press. The séance list shows « 3 exercices · 3 × 15 pompes, 3 × 8–12 développé couché… ». They can also duplicate the séance, reorder the exercises and add a note such as « siège cran 4 ».

**Why this priority**: This was locked by the owner (« 3x15 pompes », « les poids que j'utilise »). The domain already had `defaultSetCount` and `targetReps` but no screen to set them.

**Independent Test**: Offline, create « Haut du corps » with the three targets above, reload, and check the summaries. Start the séance: each exercise shows its target and the right number of set rows.

**Acceptance Scenarios**:

1. **Given** a séance page, **When** the owner taps an exercise, **Then** a sheet « Objectif » opens with: **Séries** (stepper 1–20), **Répétitions** with a « Fixe · Fourchette » toggle (15, or 8–12), **Charge** in kg with − / + by the exercise's step, **Repos** (« 1 min · 1 min 30 · 2 min · 3 min · Autre »), **Note**, **Suggestions de progression** (on by default), and under « Avancé » the **pas de charge**.
2. **Given** a bodyweight exercise (Pompes), **When** the sheet opens, **Then** the charge reads « Poids du corps » with an optional « Lest » (added weight, kg). **Given** a timed exercise (Planche), **Then** « Durée » in seconds replaces the reps. **Given** an assisted machine, **Then** « Assistance » replaces the charge.
3. **Given** targets are set, **When** the séance list or page shows the exercise, **Then** it reads « 3 × 15 », « 3 × 8–12 · 60 kg », « 3 × 45 s » or « 3 × 10 · assistance 20 kg », with French number formatting (« 62,5 kg »).
4. **Given** an exercise without a target, **When** the séance starts, **Then** it gets one empty set and a quiet link **Ajouter un objectif**. Targets stay optional.
5. **Given** a séance, **When** the owner edits the title, adds or removes an exercise, changes a target or moves an exercise, **Then** the change is saved at once, with no « Enregistrer » button. Leaving the page loses nothing.
6. **Given** a séance, **When** the owner chooses **Dupliquer**, **Then** « Haut du corps (copie) » is created with the same exercises and targets and opens.
7. **Given** an invalid entry (a blank title, 8–6 as a range, a negative weight), **When** the owner types it, **Then** an inline hint explains the problem and the last valid value stays saved. Nothing is lost and nothing is duplicated.

---

### User Story 3 - Log a set in one tap, with last time and the weights (Priority: P1)

At the gym, the owner opens « Haut du corps ». Each set row shows « Précédent : 60 × 12 » and placeholders taken from the target and from last time. If they did what was planned, one tap on ✓ saves the set with those values. If not, they change the weight with − / + or type the reps, and the set is saved. **+ Série** copies the previous set. A set can be marked as a warm-up. Typing a wrong value never loses anything. If they leave the screen, the home shows « Séance en cours · Reprendre ».

**Why this priority**: Logging is the core loop and it is where edits were silently lost. Showing last time is the most common feature in training apps, and progression needs it.

**Independent Test**: Log « Haut du corps » once with 60 kg × 12, 12, 11. Start it again: the placeholders read 60 × 12, 12, 11 and « Précédent » matches. Validate set 1 with ✓, type 62,5 kg on set 2, enter 11 as RPE and 8.5 as reps, then reload. Every valid value is still there and the invalid ones were rejected inline.

**Acceptance Scenarios**:

1. **Given** a séance started from a template with targets, **When** the workout opens, **Then** each exercise has as many set rows as its target, each showing the set number, « Précédent » (last time's weight × reps for that set), and kg and reps fields whose placeholders come from the target and last time (FR-022).
2. **Given** a set row with placeholders, **When** the owner taps ✓, **Then** the placeholders become the set's saved values and the row is marked done.
3. **Given** a set row, **When** the owner types a weight or reps, **Then** the value is saved and the set counts as done. The weight − / + buttons move by the exercise's step (2.5 kg on a barbell).
4. **Given** a value out of range (RPE 11, reps 8.5, a negative weight), **When** it is typed, **Then** an inline hint shows (« Entre 1 et 10 ») and the field keeps its last valid value. Every other edit in the workout keeps being saved (A1, landed before 019 with the quick fix and kept by the rewrite).
5. **Given** fast typing, **When** the owner types « 62,5 » with the iPhone decimal keyboard (comma), **Then** 62.5 kg is stored. Inputs are at least 16 px, so iOS does not zoom.
6. **Given** a set, **When** the owner marks it **Échauffement**, **Then** it shows « É » instead of a number and does not count toward targets, records, suggestions or volume.
7. **Given** **+ Série**, **When** tapped, **Then** a new row appears with the previous set's values as placeholders.
8. **Given** a workout in progress, **When** the owner opens Sport or Aujourd'hui, **Then** a card « Séance en cours · Haut du corps · depuis 18 h 05 » offers **Reprendre** as the screen's primary action. Starting another séance offers to continue the current one instead (FR-062).
9. **Given** an exercise with a note in the séance, **When** the workout shows it, **Then** the note appears under the exercise name in Newsreader italic.
10. **Given** the owner is offline for the whole séance, **When** they finish and reconnect, **Then** every set syncs and a second device shows the same values.
11. **Given** an exercise whose target has a rest, **Then** its card shows « Repos 1 min 30 » next to the target, as information only. There is no countdown, sound or timer (OQ-8).

---

### User Story 4 - Gentle nudges to progress (Priority: P1)

After the owner has done « 3 × 12 à 60 kg » on the bench press (range 8–12), the finish summary says « Pour la prochaine fois : Développé couché, essaie 62,5 kg pour 3 × 8. » with **Appliquer** and **Plus tard**. For push-ups (3 × 15, two séances in a row): « Essaie 3 × 17. ». After 25 incline push-ups: « Essaie les pompes classiques. ». When the bench press has not moved in 4 séances: « Le développé couché ne bouge plus depuis 4 séances. Une séance plus légère (−10 %) aide souvent à repartir. ». Nothing changes without a tap. « Plus tard » brings the suggestion back only after the next séance. Exercises logged without a target get « Garder 3 × 12 à 60 kg comme objectif ? ».

**Why this priority**: This was locked by the owner (« des alertes pour pousser à progresser »). It is the difference between a log and a training partner.

**Independent Test**: Seed three completed workouts of « Haut du corps » that reach the top of the range on every set. Finish a fourth: the summary proposes +2.5 kg with the range reset to its bottom. **Appliquer** updates the séance target, and the next workout's placeholders read 62.5 kg × 8. **Plus tard** hides the suggestion until another successful séance.

**Acceptance Scenarios**:

1. **Given** a rep range target and a last séance where every work set reached the top of the range at the target weight, **When** the workout is finished, **Then** the summary suggests the target weight plus one step, with reps back to the bottom of the range ([contracts/progression-rules.md](contracts/progression-rules.md) rule R1).
2. **Given** a fixed target with a weight, reached in 2 séances in a row, **Then** the suggestion is the weight plus one step with the same reps (R2).
3. **Given** a bodyweight fixed target reached in 2 séances in a row, **Then** the suggestion is +1 rep below 10 reps or +2 reps from 10 reps (R3). At the 25-rep ceiling, it is the catalog's harder variant when there is one, otherwise 2.5 kg of added weight (R3b).
4. **Given** an assisted exercise reaching its target, **Then** the suggestion lowers the assistance by one step. At 0 kg it suggests the unassisted variant (R4). **Given** a timed exercise, **Then** it adds 5 s below 60 s and 10 s from 60 s (R5).
5. **Given** 4 completed séances since the last target change with no success and no improvement, **When** the workout is finished, **Then** a plateau hint offers **Alléger la prochaine** (−10 %, rounded down to the step) or **Plus tard** (P1).
6. **Given** a suggestion, **When** the owner taps **Appliquer**, **Then** the séance's target changes (synced, undoable from the toast « Objectif mis à jour »). The progression curve's target line steps up from that date.
7. **Given** a suggestion, **When** the owner taps **Plus tard**, **Then** it does not show again until the basis changes (a new successful séance). It never shows twice on the same day.
8. **Given** an exercise logged with sets but no target, **When** the workout is finished, **Then** the summary offers « Garder 3 × 12 à 60 kg comme objectif ? » (sets = work sets done, reps = the lowest reps, weight = the heaviest working weight).
9. **Given** suggestions are switched off for an exercise or globally (Réglages du sport), **Then** no suggestion or plateau hint appears for it.
10. **Given** any suggestion text, **Then** it uses « tu », contains no guilt word ([tone test](../../tests/unit/memories-growth/tone.test.ts) deny list, extended to `fitness.*`), and is never shown in red.

---

### User Story 5 - Progression curve and personal records (Priority: P2)

From any exercise name, in the workout, on the séance page or in Exercices, the owner opens its progression. It shows a curve of the estimated max (or of the heaviest weight, or of the best reps for push-ups), the target line rising in steps, the records (« Charge max 70 kg · Max estimé 84 kg · 12 rép. à 60 kg »), and the séances with their sets (« 3 déc. · 60 × 12, 12, 11 »).

**Why this priority**: This is the « courbe » half of the owner's request, and the only answer to « est-ce que je progresse ? ». It comes after the nudges because suggestions work without a chart.

**Independent Test**: Seed 12 workouts of the bench press with a rising load. The progression page draws 12 points, the target line steps at each accepted suggestion, the records are correct, and the page loads in under 1 s on a phone viewport.

**Acceptance Scenarios**:

1. **Given** a loaded exercise logged at least twice, **When** its progression opens, **Then** a line chart shows one point per séance for the chosen metric (« Max estimé · Charge · Volume »). The default is « Max estimé », computed only on sets of 12 reps or fewer.
2. **Given** a bodyweight exercise, **Then** the metrics are « Répétitions (meilleure série) · Total ». **Given** a timed exercise, **Then** « Durée ». **Given** an assisted exercise, **Then** « Assistance », where lower is better and is drawn that way.
3. **Given** targets that changed over time, **Then** a stepped target line is drawn under the points, with the current target written next to it.
4. **Given** records, **Then** the page lists the relevant ones with the date they were set. A new record during a workout shows the existing « Record personnel » badge and appears on the finish summary.
5. **Given** a screen reader, **Then** the chart has a text summary (« De 55 à 70 kg en 3 mois ») and a table of the points.
6. **Given** **Exercices** (`/fitness/exercises`), **Then** every exercise ever logged is listed by last use with its last best set, and opens its progression.
7. **Given** an exercise later removed from the catalog, **Then** the page uses the name snapshot with « exercice archivé ».

---

### User Story 6 - Plan a séance, see the week, find it on Aujourd'hui (Priority: P3)

From a séance page, the owner taps **Planifier** and picks « Demain ». The home shows « Prévu demain : Haut du corps ». The week strip shows L M M J V S D with a filled dot on days with a finished workout, a ring on planned days and a dash on passed ones. On Aujourd'hui, a séance in progress or planned for today appears in « En cours ».

**Why this priority**: The use cases exist since 008, but there was no screen, so planning, **Passer** and the week strip states were dead. Useful, but not part of the owner's request.

**Independent Test**: Plan « Haut du corps » tomorrow and « Jambes » on Saturday, finish a free séance today, and pass Saturday's. The week strip shows today filled, tomorrow as a ring and Saturday as a dash. Remove tomorrow's plan with undo.

**Acceptance Scenarios**:

1. **Given** a séance page, **When** the owner taps **Planifier** and picks « Aujourd'hui », « Demain » or a date, **Then** a planned séance is created. Several on the same date keep their order.
2. **Given** planned séances in the next 7 days, **When** the home opens, **Then** a « Prévu » section lists them (« Aujourd'hui », « Demain », « Samedi 12 déc. »). Today's has **Commencer** and **Passer**, and each has **Retirer du planning**.
3. **Given** the current week, **Then** the strip shows the 7 days with their weekday initial and date, and the states fait, prévu and passé, plus « 2 séances cette semaine » with correct plurals. All strings go through i18n.
4. **Given** a séance in progress or planned today, **When** Aujourd'hui opens, **Then** « En cours » shows it with **Reprendre** or **Commencer**.

---

### Edge Cases

- **Old workouts without targets** (every log before 019): they show no target and no « Précédent » mismatch, take no part in the success rules, and still feed the curve and the records. A set without a `done` flag counts as performed when it has reps, weight or a duration.
- **Rows from older clients**: an older app version may write templates and logs without the new fields. They are read with defaults. An older version may also receive rows that contain new nested fields. From the first 019 release ([research R13](research.md#r13--compatibility-tolerant-readers-first-then-writers)) those fields are preserved and never stripped, so they survive a rewrite. A tab still running a build from before 019 fails to read new rows until it reloads, as with earlier schema additions.
- **The same exercise twice in a séance** (two bench press blocks): each template row has its own stable `key`, so targets, history and suggestions never mix.
- **The same exercise in two séances** (heavy day and light day): each séance keeps its own target and suggestions. « Précédent » prefers the same séance's last occurrence, then any workout.
- **The template changes during a workout**: today's workout keeps the target snapshot taken at start. Accepting a suggestion from the summary updates the template, not past logs.
- **Template deleted while a workout made from it is in progress**: the workout continues with its snapshot. Suggestions on its summary are hidden, because there is no template to update.
- **Two devices offline**: per-field LWW. The `template_exercises` and `logged_exercises` arrays merge as a whole, so the last edit of the array wins. This is acceptable for one person and is documented.
- **A séance finished with nothing logged**: it counts as done (008 precision floor) and has no effect on progression.
- **Weight not a multiple of the step** (61 kg with a 2.5 kg step): the suggestion is 63.5 kg, because the step is added as is. The deload rounds down to a multiple of the step.
- **Very high reps** (above 12): no estimated max. The curve uses the heaviest weight instead.
- **Units**: values typed while the old « lb » option was selected were stored as kg and are shown as kg. The option disappears.
- **Catalog version 1 stored on the device**: the catalog is upgraded to version 2 on start (existing seeding). `load` and `measure` are computed for an entry that lacks them.
- **Deleting a workout that set a record**: records are computed again, and the previous best becomes the record again.
- **Undo after navigation**: the undo toast lives in the app shell, so undo works after the screen closes (existing UndoDeleteProvider `showUndo`).

## Requirements *(mandatory)*

### Functional Requirements

**Delete and correct (US1)**

- **FR-001**: The owner MUST be able to delete a séance template from the séance list (swipe left or « ⋯ ») and from its page, as a soft delete with an « Annuler » toast. Past workouts MUST keep their title and sets.
- **FR-002**: Deleting a template MUST also soft-delete its planned séances dated today or later, and **Annuler** MUST restore both.
- **FR-003**: The owner MUST be able to delete a planned séance (**Retirer du planning**) with undo.
- **FR-004**: The owner MUST be able to delete a workout log from the history (swipe left or « ⋯ ») and from the workout page (« ⋯ › Supprimer »), whatever its status, with undo. An in-progress workout offers **Supprimer la séance** instead of « Abandonner ». Logs that are already `abandoned` show « Abandonnée » in the history. Deleting from the history with undo landed before 019 (A4, quick fix). 019 adds the workout page, the in-progress case, the swipe and the row menu.
- **FR-005**: In a workout, the owner MUST be able to delete a set (with undo), remove an exercise (with undo), and move an exercise up or down. Set numbers MUST follow the remaining order.
- **FR-006**: A finished workout MUST open read-only, with a **Modifier** action that allows editing sets, exercises, title and calendar date. The change MUST update records, curves, the week strip and the recap.
  *Amended by 028, 2026-12-23: **Modifier** then **OK** holds the sets, the exercises and the date only. The title is changed where it is read, and so is the note of the day of each exercise (FR-029); neither opens while **Modifier** is on. **OK** writes the sets and the date together, on the workout as it is then: a title, a note, or an exercise changed on another device meanwhile stays. When it can't be written, the page stays as it is and says so.*
- **FR-007**: Every delete MUST work offline and sync as a soft delete (`deleted_at` stamped by HLC). Restore MUST stamp `deleted_at` again.

**Séance targets and library (US2)**

- **FR-010**: `/fitness/sessions` MUST list the séances (title, exercise count, the first target summaries, « il y a 3 jours »). Each row opens `/fitness/sessions/[id]`, and **Nouvelle séance** creates one after asking only its title.
- **FR-011**: Each template exercise MUST support optional targets: number of sets (1–20); fixed reps (1–100) **or** a rep range (min < max ≤ 100); target weight in kg (0–1000, up to two decimals); target duration in seconds for timed exercises (1–3600); rest in seconds (0–900, shown as information only, FR-040); weight step in kg (0.25–50); a progression switch (on by default); and a note of up to 500 characters.
- **FR-012**: The target sheet MUST adapt to the exercise's load type and measure (catalog v2). **Loaded**: charge. **Bodyweight**: « Poids du corps » plus an optional « Lest ». **Assisted**: « Assistance ». **Timed**: « Durée » instead of reps. **Cardio and mobility**: duration only, with no progression.
- **FR-013**: Target summaries MUST read « 3 × 15 », « 3 × 8–12 · 60 kg », « 3 × 45 s », « 3 × 10 · lest 5 kg » or « 3 × 10 · assistance 20 kg », with French decimals.
- **FR-014**: The owner MUST be able to reorder exercises in a séance (Monter / Descendre), remove them, duplicate a séance (« (copie) »), and reorder séances in the list.
- **FR-015**: Each template exercise row MUST carry a stable `key` (uuid). Rows without one MUST get it at their next edit.
- **FR-016**: Starting a séance MUST create one set row per target set (one row when there is no target) and copy a **target snapshot** onto each logged exercise. The target value MUST NOT be written as performed reps (fixes audit A11).
- **FR-017**: Séance edits MUST save on each change (the title debounced at 400 ms), with no batch « Enregistrer ». An invalid value MUST show an inline hint and never be saved. A failed save MUST never create duplicates (A2: landed before 019 in the old batch editor with the quick-fix branch; the séance page MUST keep the guarantee).
  *Amended by 028, 2026-12-23: the title is a text edited where it is read. It is saved when it is left, whatever the way out, and kept if the app is killed; « Titre modifié » shows with « Annuler ». A blank one brings the old one back and says so; over 200 characters it says the limit and cuts nothing. The page follows the device: a change made elsewhere shows at once, and a séance deleted elsewhere offers « Restaurer », which also brings back the dates deleted with it.*

**Logging (US3)**

- **FR-020**: Each logged set MUST support a `done` flag and a `warmup` flag, in addition to the 008 fields. A set without `done` (legacy) counts as performed when it has reps, weight or a duration.
- **FR-021**: The set layout MUST follow the load type and measure. **Loaded**: # · Précédent · kg · Rép. · ✓. **Bodyweight**: # · Précédent · Rép. · ✓, with « Lest » folded away. **Assisted**: # · Précédent · Assistance · Rép. · ✓. **Timed**: # · Précédent · Durée · ✓. **Cardio**: Durée (min) · Distance / note · ✓. RPE MUST stay available behind « Plus ».
- **FR-022**: Placeholders MUST come first from the target snapshot. Otherwise they come from the previous occurrence of the same set index: first in the same séance, then in any workout. For a range, the reps placeholder is last time's reps when they fall within the range at the same weight, otherwise the bottom of the range. Placeholders MUST NOT be stored until ✓ is tapped.
- **FR-023**: Tapping ✓ MUST copy the placeholders into empty fields and set `done`. Typing reps, weight or a duration MUST set `done`. Tapping ✓ again MUST clear `done` and keep the values.
- **FR-024**: Weight fields MUST offer − / + buttons by the exercise's step, accept both « , » and « . », use `inputmode="decimal"` (reps: `numeric`) and a font of at least 16 px.
- **FR-025**: Validation MUST happen per field at input time. An out-of-range value shows an inline hint and is not committed. One invalid field MUST never prevent other edits from being saved (A1: landed before 019 with the quick-fix branch; the editor rewrite MUST keep its regression test green).
- **FR-026**: Workout writes MUST go through one serialized queue per workout. The editor's local state is the source of truth while it is open, and a write that resolves late MUST NOT overwrite newer typing.
- **FR-027**: **+ Série** MUST add a set whose placeholders are the previous set's values. A set MUST be markable as **Échauffement** and excluded from targets, records, suggestions and volume.
- **FR-028**: The workout header MUST show a back link to Sport, the title, the elapsed time (« 32 min ») and a « ⋯ » menu (Renommer, Supprimer la séance). The primary action at the bottom is **Terminer la séance**.
  *Amended by 028, 2026-12-23: « Renommer » is gone from « ⋯ »: a tap on the title changes it, in a workout being done as in a finished one. During a workout only the words themselves open it, not the space beside them. **Terminer la séance** waits until every set is on the device.*
- **FR-029**: An exercise's note from the séance MUST appear under its name. A note for the day (up to 500 characters) MUST be addable per logged exercise.
  *Amended by 028, 2026-12-23: once the workout is finished, the note of the day is changed in the exercise's card, where it is read. Without one, a note button is in the corner of the card. During a workout it keeps its sheet (« ⋯ », **Note du jour**).*

**Progression suggestions (US4)**

- **FR-030**: A pure domain function MUST compute, for each template exercise with targets, at most one suggestion (progression, harder variant, plateau or « fixer comme objectif »), from the target snapshots and work sets of its completed history, following [contracts/progression-rules.md](contracts/progression-rules.md).
- **FR-031**: Suggestions MUST appear on the finish summary (« Pour la prochaine fois »), as a « Progression possible » chip on the séance page and on the exercise during the next workout. **Appliquer** updates the template target and today's snapshot when the workout is still open. **Plus tard** stores a dismissal key.
- **FR-032**: A dismissed suggestion MUST NOT show again until its basis (the last successful workout) changes. The dismissal MUST sync with the template.
- **FR-033**: **Appliquer** MUST be undoable through the toast « Objectif mis à jour ».
- **FR-034**: Suggestions MUST be switchable per exercise (target sheet) and globally (Réglages du sport). They MUST stay inside the app: no notification, no badge outside Sport and Aujourd'hui.
- **FR-035**: Suggestion copy MUST use « tu », MUST NOT contain guilt words, and MUST NOT use red. The tone test MUST cover `fitness.*` keys.

**Curve and records (US5)**

- **FR-050**: `/fitness/exercises/[exerciseId]/progression` MUST draw a hand-built SVG line chart with one point per completed séance. Metrics depend on the load type: estimated max (Epley, reps ≤ 12), heaviest weight and volume for loaded exercises; best set reps and total reps for bodyweight; best duration for timed; least assistance for assisted. A stepped target line MUST be drawn when targets exist.
- **FR-051**: Records MUST be computed on work sets of completed, non-deleted workouts: heaviest weight, best estimated max, most reps at a weight, most reps in a set, longest hold and least assistance, each where relevant, with the date it was set.
- **FR-052**: The page MUST be reachable from the exercise name in a workout, on a séance page and in the history detail, and from `/fitness/exercises`, which lists every logged exercise by last use.
- **FR-053**: The chart MUST have a text summary and a data table for assistive technology. Units MUST be kg with French formatting.

**Rest shown as information (US2, US3)**

- **FR-040**: A template exercise's target rest (FR-011) MUST be shown as information only: in the target summary on the séance page (« repos 2 min ») and on the exercise card in the workout (« Repos 1 min 30 »). An absent rest, or a rest of 0, shows nothing.
- **FR-041**: 019 MUST NOT include a rest countdown, a sound, a vibration, any stored timer state or a screen wake lock (owner, OQ-8). The rest timer is « Later » ([research R9](research.md#r9--rest-timer-later-and-the-limits-of-an-ios-pwa)).

**Home, planning, week, Aujourd'hui (US3, US6)**

- **FR-060**: The Sport home MUST show, in order: the in-progress card (**Reprendre** as the primary action) or today's planned séance (**Commencer**); « Prévu » for the next 7 days; « Tes séances », each row with a quiet **Commencer**; « Séance libre »; the week strip; « Récent » (3 workouts with a summary) with links to Historique and Exercices.
- **FR-061**: A séance page MUST offer **Planifier** (Aujourd'hui, Demain, a date) and list its upcoming planned dates, each with **Retirer du planning**.
- **FR-062**: Starting a séance while another is in progress MUST open a sheet « Une séance est en cours » with **Reprendre** and **Supprimer et commencer**. It MUST never show red text (fixes audit A8).
- **FR-063**: The week strip MUST show Monday to Sunday with the weekday initial and date. A day is « fait » when it has a completed workout (planned or not), « prévu » when it has a planned séance not done yet, and « passé » when one was skipped. It MUST show « {n} séance(s) cette semaine » through `tPlural`. No string is hard-coded (fixes audit A7).
- **FR-064**: Aujourd'hui › En cours MUST show a séance in progress (**Reprendre**) or planned today (**Commencer**).
- **FR-065**: History rows MUST show the title, date, a summary (« 5 exercices · 16 séries · 45 min ») and a status label for « En cours » or « Abandonnée ». « ⋯ » offers **Refaire** (start a new workout from it, with last time as placeholders, not as performed values), **Enregistrer comme séance** (create a template with targets taken from what was done) and **Supprimer**. This replaces the misleading « Dupliquer comme modèle » (audit A9).

**Settings and units**

- **FR-070**: Réglages du sport MUST save each change at once, with HLC field stamps (A3: landed before 019 with the quick-fix branch). The settings are progression suggestions on/off (new, default on) and weekly adherence (existing). There is no rest setting and no device-only setting (OQ-8).
- **FR-071**: Weights MUST be entered and displayed in kg only. The lb option MUST NOT be offered (OQ-5).

**Sync, compatibility, migration**

- **FR-080**: All new data MUST be created, edited and deleted offline and sync on the existing fitness channel with per-field LWW. New nested fields live inside the existing `template_exercises` and `logged_exercises` jsonb fields (whole-field LWW). The new settings field is a top-level column with its own stamp.
- **FR-081**: Before any client writes a new field, a release MUST ship **tolerant readers**. Client and server MUST accept unknown keys in nested exercise and set objects and preserve them on rewrite. Client pull readers MUST ignore unknown top-level fields. New top-level wire fields MUST be optional on push. That release MUST be live in production before the writers merge (research R13).
- **FR-082**: The Postgres migration (`0028_fitness_progression_settings`; 018 takes 0025, 020 takes 0026, 021 takes 0027, and the number is fixed at merge time if the order changes) MUST be additive only. The new settings column is `NOT NULL` with a default, so code that ignores it keeps working while the new code deploys. No IndexedDB version bump is needed.
- **FR-083**: The fitness pull MUST NOT skip rows when one table returns a full page. It uses the per-table cursor rule (`pullCursor`, `hasMore`). A6 landed before 019 with the quick-fix branch, and 019 keeps its regression test green.
- **FR-084**: The exercise catalog MUST move to version 2 with optional `load`, `measure` and `harderVariantId` fields. Any entry without them gets values from a pure domain function. The existing ids and the curated-only rule (008 FR-028) stay. The exercise picker MUST read the catalog from the local IndexedDB store, not from the network (audit A15).

**Accessibility and quality**

- **FR-090**: Every control MUST be at least 44 px with a visible focus. Set inputs MUST have labels that include the set number (« Charge, série 2 »). ✓ is a toggle button with `aria-pressed`. Menus and sheets keep focus order. Both themes MUST pass AA contrast.
- **FR-091**: All strings MUST go through `t()` / `tPlural()` and dates through `src/i18n/format.ts`. Red is used only for real errors.

### Key Entities

- **Séance template** (008, extended): its `templateExercises` rows gain a stable `key`, optional **targets** (sets, reps or range, weight, duration, rest, step, progression) and a dismissed-suggestion key.
- **Workout log** (008, extended): each logged exercise gains a **target snapshot**, a link to its template row (`templateExerciseKey`) and a day note. Each set gains `done` and `warmup`.
- **Fitness settings** (008, extended): progression suggestions on/off.
- **Catalog entry v2** (read-only): optional `load` (external, bodyweight, assisted or none), `measure` (reps or time) and `harderVariantId`.
- **Derived, never stored**: last performance, success per séance, progression suggestion, plateau signal, personal records, progression series.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Deleting a séance, a workout or a planned séance takes **≤ 2 taps** from its list row or page, and **Annuler** restores it completely, including planned séances removed with a template (e2e, phone viewport).
- **SC-002**: Logging a 4-exercise séance of 3 sets each, done exactly as planned, takes **≤ 14 taps** from **Commencer** to the finish summary (12 ✓ plus start plus finish) (e2e count).
- **SC-003**: **0 edits lost**. In an e2e run that types 30 values, including 5 out of range, at 10 characters per second and reloads after the last one, every valid value persists and every invalid one shows a hint. Unit tests prove a late write never overwrites newer state.
- **SC-004**: The progression engine matches the decision table in [contracts/progression-rules.md](contracts/progression-rules.md) on **100 %** of its cases (at least 30 unit cases, covering every rule, the ceilings, deload rounding, warm-ups, legacy sets and dismissal).
- **SC-005**: On a 390 × 844 viewport with the CPU throttled 4×, the progression page for an exercise with 100 séances renders in **< 1 s**. Computing series and records over 1 000 workouts takes **< 100 ms** (unit benchmark).
- **SC-006**: Offline, the owner can create a séance with targets, log it, finish it, apply a suggestion and delete a workout. After reconnecting, a second device shows identical data after **one** sync cycle (integration and e2e).
- **SC-007**: Compatibility. A pre-019 row (no new fields) is accepted and displayed by 019 code. A 019 row read by the tolerant-reader release keeps every unknown nested key after a rewrite. A full pull page in one table still skips **0** rows of another table (integration tests; the pull-cursor test comes from the A6 quick fix).
- **SC-008**: axe reports **0** serious or critical violations on the Sport home, séance list, séance page, workout, finish summary and progression page, in light and dark. All set inputs are at least 16 px (e2e assertion).
- **SC-009**: From a workout or a séance page, the owner reaches an exercise's progression in **≤ 2 taps**.

## Assumptions

- The owner trains at home and at a gym, mostly with free weights, machines and bodyweight, on an iPhone (installed PWA) and sometimes on desktop.
- Suggestions describe what to try next. They are never prescriptions, coaching or medical advice.
- The owner usually performs warm-up sets but does not always log them.
- French UI terms: **séance** (template and workout), **Tes séances**, **Objectif**, **Série**, **Rép.**, **Charge**, **Lest**, **Assistance**, **Repos**, **Échauffement**, **Précédent**, **Prêt à progresser**, **Appliquer**, **Plus tard**, **Max estimé**, **Record personnel**, **Reprendre**, **Planifier**, **Retirer du planning**.
- 019 builds on 016 « Aube » components and does not change any existing UI-kit API.

## Out of Scope (v1)

- A rest timer: countdown, sound, vibration, keep-screen-on (owner, OQ-8; « Later » in research R9). Only the target rest is shown, as information.
- Push notifications, background alerts while the phone is locked, and scheduled notifications (not possible offline on iOS: research R9).
- Supersets and circuits, tempo prescriptions, RIR, a plate calculator, body-weight tracking, warm-up generators (research R18 evaluates them as « later »).
- Custom exercises (008 FR-028 stays), video or animated form guides, programs or periodisation templates, automatic program generation, AI coaching.
- Social features, sharing, leaderboards, streak pressure, and any external health or wearable integration.
- Imperial units.

## References

- [008 Fitness training](../008-fitness-training/spec.md), the amended spec, and its [catalog](../008-fitness-training/exercises.catalog.json)
- [016 Refonte « Aube »](../016-refonte-aube/spec.md) and the [design specification](../../docs/design-specification.md)
- [Constitution](../../.specify/memory/constitution.md)
