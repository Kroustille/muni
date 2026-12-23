# Feature Specification: Suivi de composition — étapes, séances, aller au bout

**Feature directory**: `specs/022-suivi-composition/`

**Feature Branch**: `022-suivi-composition`

**Created**: 2026-12-11

**Status**: Implemented. **Release 2** (T2212–T2272: stages, checklists, sessions, the focus tile, « Je bloque », the stall card, the récap, réalisations and celebrations) was implemented on 2026-12-13 and ships after the release gate T2211; the rollout check T2273 follows its deployment. Every product decision was locked by the owner on **2026-12-11** ([Clarifications](#clarifications)); no open question is left. [Plan](plan.md), [research](research.md), [data model](data-model.md), [contracts](contracts/) and [tasks](tasks.md) (T2201–T2273) were written on 2026-12-11. **Release 1** (T2201–T2210: copy, fixtures, tolerant readers, pull paging, the server's Paris day, a strict push body) was implemented on 2026-12-13. The migration number is **0030** and the IndexedDB version **13**, after 017 (0029, 12) merged first ([research R19](research.md#r19--migration-0030-and-the-indexeddb-version)). The rollout takes **two releases** ([research R17](research.md#r17--rollout-tolerant-readers-first-then-writers)).

**Input**: The owner, in their words: « J'ai envie de faire une spec pour améliorer le suivi de la composition d'un morceau. » The owner produces electronic music and releases tracks. They follow a production method made of stages (finding ideas, developing them, an optional sound design pass, arrangement and structure, mixing), with **one objective per working session**, sessions of **about 90 minutes**, the habit of **looping 8 bars and finishing everything they need before moving on** when stuck, and a **quick listen to a reference track** for a weak section. This spec describes that method in its own words.

**Improves** an existing feature: compositions of [012 music practice](../012-music-practice/spec.md) (Pratiques › Musique › Compositions). It does not build a new domain.

**Depends on**: 012 (compositions, the music-practice sync channel, per-field LWW through `mergeLwwWire`); 001 foundation (offline store, HLC stamps, soft delete and undo); **016** « Aube » (UI kit, `Sheet`, `SegmentedTabs`, undo toast, Aujourd'hui and its first-read gate, celebrations); 011 récap (contributors, « Ta semaine »); 015 réalisations (achievement rules, celebration window); 014 activity suggestions (its `advance_composition` kind is retired); the Pratiques hub (nav rework, on `main`).

**Coexists with** (each in progress on its own branch, all changing Aujourd'hui):
- **019** séances & progression: a workout tile in « En cours » (migration 0026).
- **020** projets de code: a « Projets » block after « En cours », a « Ta semaine » part and a récap domain (migration 0027, IndexedDB version after 017).
- **021** idées: the 014 block « Une idée » becomes « Une suggestion », and a card « Il y a un mois, tu as noté… » sits between « Ta semaine » and it (migration 0028).
- 018 reserves migration 0025; 017 reserves IndexedDB version 11.

022 gives the Aujourd'hui order for every merge order in [contracts/ui-routes.md](contracts/ui-routes.md#aujourdhui-amends-016).

**Amended by (028)**: [028 — Tout se modifie dans la fiche](../028-edition-directe/spec.md) (2026-12-23): the title, « Prochaine séance », notes, link, style, tempo, mood, linked tracks and both dates are edited where they are read. « Renommer », both « Modifier » and the folded « Détails » are gone.

**Amends**:

| Spec item | What 022 changes |
|---|---|
| 012 « Composition statuses » and FR-001 | The life of a piece (`status`: En cours, En pause, Terminée, Archivée) and where it is (`stage`: Idée → … → Sorti) become two fields. The status `idea` is retired: it is read as « En cours » at the stage « Idée » (FR-001 to FR-006) |
| 012 FR-004 and the « Session notes » contract | Session notes become **sessions** (objective, duration, stage, note), stored in a new synced table. Existing notes are read as sessions with only a note and are never lost (FR-020 to FR-043) |
| 012 FR-006 | « Sorti » records a release date and implies « Terminée » (FR-007, FR-008) |
| 012 contract `composition-workflow-ui.md` | The list groups compositions by stage; the page gets the stage stepper, the checklist, sessions and « Je bloque » ([contracts/ui-routes.md](contracts/ui-routes.md)) |
| 012 contract `music-practice-sync-api.md` | The channel gains a table `compositionSessions`, new composition fields, per-table pull paging (`hasMore`) and tolerant readers ([contracts/composition-sync-api.md](contracts/composition-sync-api.md)) |
| 014 kind `advance_composition` | Retired: no contributor emits it. The stall reminder replaces it (FR-068) |
| 016 FR-041, ui-routes « Aujourd'hui » | « En cours » gains a composition tile; a stall card joins the gentle nudges; at most two gentle nudges show at once (FR-045, FR-060, FR-070) |
| 011 récap, « Ta semaine » | Sessions become Musique lines (`composition_session`); a « Composition » summary; « Ta semaine » gains « séances de composition » (FR-075 to FR-078) |
| 015 réalisation rules and goals | Three rules (`composition_sessions`, `compositions_finished`, `compositions_released`); the « Musique » goal counts sessions (FR-079, FR-080) |
| 016 celebrations | Two kinds: `composition_finished`, `composition_released` (FR-081) |
| Pratiques hub | The Musique row says « Séance de composition en cours » while a timer runs (FR-036) |

## Clarifications

### Session 2026-12-11 (the owner — locked)

| # | Topic | Decision |
|---|---|---|
| 1 | **Stages** | A fixed list, in order: **Idée → Développement → Sound design** (optional, can be skipped) **→ Arrangement → Mixage → Master → Sorti**. |
| 2 | **Progress** | Each composition has **one current stage**. The owner changes it **in one tap**, and **going back is allowed**. Each stage has a **short checklist** the owner ticks if they want, **never a gate** (for Développement: mélodie, accords, boucle de refrain complète). The spec proposes sensible default items, about 3 to 5 per stage, and decides whether the owner can add their own items (keep it small). |
| 3 | **Sessions** | A working session on a composition can carry an **objective** set before starting (« finir le break ») and, at the end, **whether it was reached**; a **duration**, from a **session timer** or entered by hand; the **stage worked on**, defaulting to the current stage; a **free note**. The timer is a **stored start time**: it survives closing the app, works offline and sends no notifications. A timer left running is handled. Existing `sessionNotes` **must survive**. |
| 4 | **Helping to finish** | A **focus composition** on Aujourd'hui: one composition in progress, with its stage and the objective of its next session; pinned by the owner, otherwise chosen by a deterministic rule. A **discreet reminder when a composition stalls**, in the app only (Aujourd'hui), no notifications, with a deterministic, testable rule (threshold, at most one, snooze), and no clash with 014's `advance_composition`. A **« Je bloque »** button that offers **one technique at a time** from a small fixed list (loop 8 bars and finish them; listen to a reference track in the same style for the weak section; start from another element; sound design in a separate session; take a break); the owner can note what they tried. **Counters** in the récap and the réalisations: finished compositions, sessions, time per stage, with discreet celebrations under the existing rules. |
| 5 | **Not wanted** | No reference-tracks feature (the existing « morceaux liés » stay as they are). No version or export history. No link between 021 Idées and compositions. « Sorti » records **only a release date**, with no link to Bibliothèque › Morceaux. |
| 6 | **Answers on three defaults** (second round, 2026-12-11) | A **future release date is allowed** (a release scheduled with the distributor): the piece counts as released from that date (FR-007a). Composition sessions **count** toward the « Musique » goal and « Ta semaine ». Old session notes **appear** in past récaps as sessions. |

### Defaults set by this spec

The owner's decisions leave parameters to the spec. They come from the code and from the owner's words; [research.md](research.md) gives the reasons. They can be changed before the foundation phase without touching the decisions above. None of them is an open question.

| ID | Topic | Default |
|---|---|---|
| D1 | Status and stage | Two fields. `status` is the life of the piece: `in_progress` « En cours », `paused` « En pause », `finished` « Terminée », `archived` « Archivée ». `stage` is where it is. A stored `idea` status is read as « En cours » at the stage « Idée »; a row without a stage reads « Étape à choisir ». **No data is rewritten** ([R1](research.md#r1--two-axes-status-for-the-life-of-the-piece-stage-for-where-it-is)) |
| D2 | « Sorti » and « Terminée » | « Sorti » asks for a release date (today by default; a past date, or a future one up to a year ahead for a scheduled release, owner answer 6) and sets « Terminée » with the earlier of that date and today as `finishedAt` unless the composition is already finished. Leaving « Sorti » clears the release date and keeps the status. Marking « Terminée » never moves the stage ([R2](research.md#r2--idée-sorti-terminée-and-the-récap)) |
| D3 | Changing the stage | One tap on any stage of the stepper, or on **« Étape suivante »**, which skips the optional Sound design (one tap on the stepper reaches it). Every change shows « Annuler » ([R2](research.md#r2--idée-sorti-terminée-and-the-récap)) |
| D4 | Checklist | Fixed default items per stage (3 to 5; none for « Sorti »). The owner can add **up to 5 own items per stage** on a composition, and delete them. Ticking never moves the stage ([R3](research.md#r3--the-checklist-defaults-own-items-never-a-gate)) |
| D5 | Sessions | Rows of a **new synced table** on the music-practice channel, merged per field ([R4](research.md#r4--sessions-a-new-synced-table)) |
| D6 | Timer | A stored start instant. After **4 hours** it counts as left running: the end sheet asks for the duration instead of proposing one. A quiet line at **90 minutes**. No notification, no sound, no wake lock ([R5](research.md#r5--the-timer-a-stored-start-instant)) |
| D7 | Days | Europe/Paris days, as on Aujourd'hui. A session belongs to the day it started. The server accepts dates up to Paris today + 1 ([R6](research.md#r6--days-midnight-and-the-servers-today)) |
| D8 | Stopping | Stopping writes `endedAt` and `durationMinutes` together with one stamp ([R7](research.md#r7--two-devices-one-session)) |
| D9 | Next objective | A field of the composition, shown on Aujourd'hui. Starting a session moves it into the session; « Pas encore » carries it over to the next one ([R8](research.md#r8--the-next-objective-lives-on-the-composition)) |
| D10 | Old session notes | Read as sessions with only a note, with deterministic ids. Editing or deleting one converts it. New code never appends to `sessionNotes` ([R9](research.md#r9--old-session-notes-read-as-sessions)) |
| D11 | Focus | A running session first; else the **latest pin**; else the started composition with the most recent activity in the last **21** days ([contracts/focus-and-stall-rules.md](contracts/focus-and-stall-rules.md)) |
| D12 | Stall | In progress, past the stage « Idée » and not « Sorti », neither the focus nor pinned, inactive for **21** days, not snoozed. At most one card a day, a new one at most every **7** days, never the same twice in a row when another qualifies. « Plus tard » snoozes **30** days ([contracts/focus-and-stall-rules.md](contracts/focus-and-stall-rules.md)) |
| D13 | 014 | `advance_composition` is retired, not reused ([R12](research.md#r12--retire-014s-advance_composition)) |
| D14 | Aujourd'hui | The focus tile opens « En cours ». The stall card sits after the 021 idea card and before « Une suggestion ». **At most two gentle nudges** show at once; the 014 block yields first ([R13](research.md#r13--aujourdhui-placement-and-the-gentle-nudge-cap)) |
| D15 | « Je bloque » | Five techniques in a fixed order, one at a time, starting after the last one tried on that composition. Tries are recorded on sessions ([R14](research.md#r14--je-bloque-five-approaches-one-at-a-time)) |
| D16 | Récap | Sessions are Musique lines; a « Composition » summary gives sessions, time, time per stage, finished and released. « Ta semaine » and the « Musique » goal count sessions ([R15](research.md#r15--récap-sessions-are-musique-lines-plus-a-summary)) |
| D17 | Réalisations | `composition_sessions` (1, 10, 50, 100, 250), `compositions_finished` (1, 5, 10, 25, 50), `compositions_released` (1, 5, 10, 25). Celebrations `composition_finished` and `composition_released` ([R16](research.md#r16--réalisations-and-celebrations)) |
| D18 | Rollout | Release 1: tolerant readers, pull paging, the server's Paris day, a strict push body. Release 2: the writers ([R17](research.md#r17--rollout-tolerant-readers-first-then-writers)) |
| D19 | Labels | Status labels agree with « composition »: « Terminée », « Archivée ». The stage labels are the owner's words, « Sorti » included ([R21](research.md#r21--copy-labels-and-tone)) |

No open question remains.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See where each track is: stages and checklists (Priority: P1)

The owner opens Pratiques › Musique › Compositions. Under « En cours », the compositions are grouped by stage, closest to release first: « Mixage » (1), « Arrangement » (2), « Développement » (3), « Idée » (6). They open « Nuit claire ». Under the title, a stepper reads Idée · Développement · Sound design · Arrangement · Mixage · Master · Sorti, with « Arrangement » current and « 2 sur 4 » ticked. They tick « Transitions entre les parties ». Then they tap **« Étape suivante : Mixage »**: the toast « Étape : Mixage » offers « Annuler ». Two days later the break needs rework, so they tap « Arrangement » on the stepper to go back. On the mixing checklist they add their own item « Voix du refrain calée ». Weeks later they tap « Sorti », keep today as the release date, and the composition reads « Terminée · Sorti le 12 déc. ».

**Why this priority**: « Où en est chaque morceau ? » is the core of tracking a composition. Sessions, focus and reminders all read the stage.

**Independent Test**: Offline, on a 390 × 844 viewport, create « Nuit claire » (« Idée », « En cours »). Move it with the stepper and « Étape suivante » to « Arrangement », go back to « Développement » once, tick two items, add one own item, then mark « Sorti » with a past date. Reload offline: everything is kept. Online: a second device shows the same after one sync. Seed two rows written before 022, one with status `idea` and one `in_progress`: they read « Idée · En cours » and « Étape à choisir · En cours ».

**Acceptance Scenarios**:

1. **Given** the compositions list, **When** it opens, **Then** it shows the tabs **En cours · En pause · Terminées · Archivées** on « En cours ». « En cours » groups rows by stage, closest to release first, down to « Idée », then « Étape à choisir ». Each row shows the title and « Dernière séance {quand} » or « Ajoutée {quand} »; the group names the stage.
2. **Given** the quick-add field of the list, **When** the owner types a title and taps **Ajouter**, **Then** the composition is created offline at the stage « Idée » with the status « En cours ». Nothing else is asked.
3. **Given** a composition page, **Then** the stepper shows the seven stages in order. Sound design is marked « facultatif ». The current stage is highlighted and named under the stepper, with its checklist and « {n} sur {total} ».
4. **Given** the stepper, **When** the owner taps any stage, **Then** it becomes the current stage at once, in one tap, forward or back, and the toast « Étape : {étape} » offers « Annuler ». The checklist shown follows the new stage. Ticks are kept per item, so going back shows them again.
5. **Given** a stage before « Master », **Then** a secondary button reads **« Étape suivante : {étape} »**. From « Développement » it names « Arrangement », since Sound design is optional.
6. **Given** a checklist item, **When** the owner taps it, **Then** it toggles ticked or not ticked, with no effect on the stage. When every item of the current stage is ticked, a calm line reads « Tout est coché pour cette étape. ».
7. **Given** **« Ajouter un point »** under a checklist, **When** the owner types « Voix du refrain calée » and confirms, **Then** the item joins that stage's checklist on this composition only. Up to 5 own items fit per stage; an own item can be deleted, with « Annuler ».
8. **Given** the stage « Sorti » is tapped, **Then** a sheet asks « Date de sortie » (today by default; a past date is allowed; a future date up to one year ahead is allowed for a scheduled release; further is refused with « La date de sortie doit être dans l'année qui vient. »). **Enregistrer** sets the stage « Sorti » and the release date. When the composition was not « Terminée », it also becomes « Terminée » with the earlier of that date and today as its end date. The header reads « Sorti le {date} », or « Sortie prévue le {date} » before a future release date.
   *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: the sheet has no « Enregistrer ». « Aujourd'hui » or « Hier » sets the date in one tap, « Autre jour… » any other. The date is then touched in the header to change it.*
9. **Given** a composition at « Sorti », **When** the owner taps an earlier stage, **Then** the release date is cleared, the status stays as it was, and « Annuler » restores both.
10. **Given** the page's « ⋯ » menu, **Then** it offers « Mettre en pause » or « Reprendre », « Marquer comme terminée » or « Rouvrir », « Archiver » or « Désarchiver », « Épingler sur Aujourd'hui » or « Retirer d'Aujourd'hui », « Renommer » and « Supprimer ». Each change shows an undo toast. « Marquer comme terminée » asks nothing (today by default; « Terminée le … » is editable on the page) and never moves the stage.
   *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: « Renommer » is gone: the title is touched on the page.*
11. **Given** « Toutes les étapes » on the page, **Then** every stage is listed with its checklist progress (« 3 sur 5 ») and its time from sessions (« 2 h 40 »); the owner can tick items of any stage there without changing the current stage.
12. **Given** a row written before 022 with the status `idea`, **Then** it reads « Idée » and « En cours ». **Given** a row with the status `in_progress`, `paused`, `finished` or `archived` and no stage, **Then** its stage reads « Étape à choisir » (a hint on the page: « À quelle étape en es-tu ? ») until the owner picks one. Nothing is rewritten until the owner changes the stage or the status.
13. **Given** any of these actions offline, **When** the owner reconnects, **Then** a second device shows the same result after one sync.

---

### User Story 2 - Work in sessions with one objective (Priority: P1)

In the evening, the owner opens « Nuit claire ». The page reads « Prochaine séance : finir le break ». They tap **Commencer une séance**: the sheet shows the objective, already filled, and « Arrangement » as the stage worked on. They tap **Lancer le minuteur**, close the app and produce for 1 h 25. When they reopen it, the page reads « Séance en cours · 1 h 25 ». They tap **Terminer**: the duration « 1 h 25 » is filled in, they answer « Objectif atteint ? Oui », write « le break respire mieux sans la nappe » and set « Prochaine séance : caler les transitions ». The session joins the history.

Another evening, they forget to stop the timer. The next morning the page reads « Le minuteur tourne depuis hier, 21 h 10 ». **Terminer** asks how long they worked, with « 30 min · 1 h · 1 h 30 · 2 h ». On the train, they also note a session after the fact with **Noter une séance passée**: yesterday, 1 h, Mixage. Their notes from before 022 are still there, shown as sessions with only a note.

**Why this priority**: The owner's method works in sessions with one objective. Without sessions there is nothing to focus on, nothing to count and no sign of a stall.

**Independent Test**: Offline with a fixed clock, start a session on « Nuit claire », close the page, advance the clock 47 minutes, reopen: the page reads « Séance en cours · 47 min ». End it with the defaults: the history shows 47 min, « Arrangement » and the objective. Log a manual session. Advance 6 hours with a new running session: the end sheet asks for the duration. Online: a second device shows the same sessions after one sync. Seed a composition with three `sessionNotes`: they appear in the history, once each.

**Acceptance Scenarios**:

1. **Given** a composition with no running session, **Then** the page's primary action is **Commencer une séance** and a quiet **Noter une séance passée** sits next to it.
2. **Given** **Commencer une séance**, **Then** a sheet « Nouvelle séance » shows « Objectif de la séance » (one line, ≤ 200 characters, prefilled with the next objective, placeholder « Ex. : finir le break »), « Étape travaillée » (chips, the current stage selected) and **Lancer le minuteur**. The objective is optional.
3. **Given** **Lancer le minuteur**, **Then** a session is stored with its start instant, its objective and its stage. The page shows the running card « Séance en cours · {durée} » with the objective, and the primary action becomes **Terminer la séance**. The composition's next objective is cleared, since the session now carries it.
4. **Given** a running session, **When** the app is closed, the device restarts, or the owner goes offline, **Then** the running card still reads the elapsed time from the stored start, to the minute. No notification, sound, vibration or wake lock is ever used.
5. **Given** a running session of 90 minutes or more that is not left running (scenario 7), **Then** the running card adds the quiet line « 1 h 30 : une bonne longueur de séance. ».
6. **Given** **Terminer la séance**, **Then** a sheet « Fin de séance » shows: « Durée » (the elapsed time, rounded to the minute, editable, 1 min to 12 h); « Objectif atteint ? » with **Oui** and **Pas encore** (shown when the session has an objective; optional); « Étape travaillée »; « Note »; « Prochaine séance » (prefilled with the same objective after « Pas encore »). **Enregistrer la séance** stores everything. The stop instant is the moment « Terminer » was tapped. Closing the sheet without saving leaves the timer running.
7. **Given** a running session started more than 4 hours ago, **Then** the running card reads « Le minuteur tourne depuis {jour}, {heure} ». The end sheet leaves « Durée » empty and asks « Combien de temps as-tu travaillé ? » with the chips « 30 min · 1 h · 1 h 30 · 2 h ». The owner must give a duration to save, or can **Supprimer la séance** (with « Annuler »). The app never invents a duration.
8. **Given** **Noter une séance passée**, **Then** a sheet takes « Jour » (today by default, never in the future), « Durée » (optional), « Objectif », « Objectif atteint ? », « Étape travaillée » and « Note ». Saving stores a session without a timer.
9. **Given** a session is saved, **Then** the composition's « Dernière séance » becomes its day when that day is later, and its start date is set to that day when it had none.
10. **Given** the history, **Then** sessions are listed newest first. Each row reads the day (« 12 déc. »), the duration (« 1 h 25 », or « en cours »), the stage, the objective with « atteint » or « pas encore », the note in Newsreader italic, and « Approche : {technique} » when it came from « Je bloque ». The header reads « {n} séances · {durée totale} ».
11. **Given** a session row, **When** the owner taps it, **Then** an edit sheet shows every field. **Supprimer** deletes it with « Annuler ».
    *Amended by 028, 2026-12-23: the sheet has no « Enregistrer ». Each field is saved when it changes, « Début » and « Durée » together, and one « Annuler », shown once the sheet is closed, puts back all that this opening changed.*
12. **Given** a composition with notes written before 022 (`sessionNotes`), **Then** each note appears in the history as a session with its day and its note only, once. Editing or deleting one turns it into a regular session first.
13. **Given** a session already running anywhere on the device, **When** the owner starts another one, **Then** the sheet « Une séance est déjà en cours » names its composition and offers **Reprendre** (opens it) and **Terminer et commencer** (opens its end sheet first). It never shows red.
14. **Given** a session started at 23:40 and ended at 00:50, **Then** it belongs to the day it started and lasts 1 h 10.
15. **Given** any of these actions offline, **When** the owner reconnects, **Then** a second device shows the same sessions after one sync.

---

### User Story 3 - One composition in focus on Aujourd'hui (Priority: P2)

In the morning, Aujourd'hui opens. At the top of « En cours », a wide tile reads « Nuit claire · Arrangement · Prochaine séance : caler les transitions » with **Commencer une séance**. In the evening the owner taps it: the composition page opens with the session sheet. While the timer runs, the tile reads « Séance en cours · 32 min » with **Terminer**. Another week the owner wants to push « Lumière basse » instead: in its « ⋯ » menu they tap **Épingler sur Aujourd'hui**, and the tile follows.

**Why this priority**: The owner asked for help to finish. One composition, its stage and its next objective, one tap from the first screen, turns the intention into tonight's session.

**Independent Test**: With a fixed clock, seed three compositions in progress: A (last session 2 days ago, « Mixage »), B (last session 5 days ago, « Arrangement »), C (« Idée », no session). Aujourd'hui shows A with its next objective. Pin B: the tile shows B. Start a session on C from its page: the tile shows C running. End it: the tile shows B again (pinned). Unpin: A. Make A's last activity 25 days old and B unpinned and 30 days old: no tile. The decision table passes in unit tests ([contracts/focus-and-stall-rules.md](contracts/focus-and-stall-rules.md)).

**Acceptance Scenarios**:

1. **Given** a running session, **Then** the tile (`today-composition-focus`) shows its composition with « Séance en cours · {durée} » (or « depuis {jour}, {heure} » after 4 hours), the session's objective, and **Terminer**, which opens the composition page on its end sheet.
2. **Given** no running session and a pinned composition still « En cours », **Then** the tile shows the pinned one.
3. **Given** neither, **Then** the tile shows the started composition « En cours » with the most recent activity in the last 21 days ([rule F3](contracts/focus-and-stall-rules.md#focus-rule)). A composition at « Idée » with no session is not « started » and is never picked by the rule.
4. **Given** the tile, **Then** it reads the title (a link to the page), the stage, « Prochaine séance : {objectif} » when one is set (otherwise « Dernière séance {quand} »), and a secondary **Commencer une séance** that opens the page with the start sheet. A pin icon marks a pinned composition. The screen's one primary action stays the + slot.
5. **Given** **Épingler sur Aujourd'hui** on a composition, **Then** it is pinned and any other pin is removed, with « Annuler ». **Retirer d'Aujourd'hui** removes the pin. A pin on a composition that is paused, finished, archived or deleted is ignored, and pausing, finishing or archiving a composition removes its pin.
6. **Given** no composition qualifies, **Then** no tile shows, and « En cours » shows only when something else is in progress.
7. **Given** a running session, **Then** the Pratiques hub's Musique row reads « Séance de composition en cours » and opens the composition.

---

### User Story 4 - Je bloque: one approach at a time (Priority: P2)

On « Nuit claire », nothing works tonight. The owner taps **Je bloque**. A sheet shows one approach: « Boucle 8 mesures — Choisis 8 mesures, mets-les en boucle et termine-les entièrement avant de passer à la suite : chaque son, chaque détail. » They tap **Autre approche**: « Une référence — Pour la partie qui coince, écoute un morceau du même style que tu aimes et compare : l'énergie, les sons, la place de chaque élément. ». They tap **J'essaie**: the session sheet opens with the objective « Finir 8 mesures en boucle » and the approach noted. At the end, they write what happened.

**Why this priority**: Being stuck is where tracks die. A short, fixed list, shown one at a time, gives a next step without a lecture.

**Independent Test**: On a composition with no history, « Je bloque » shows approach 1. « Autre approche » walks 2, 3, 4, 5, then 1 again. « J'essaie » on approach 1 opens the start sheet with its objective, and the saved session reads « Approche : Boucle 8 mesures ». Reopen « Je bloque »: it shows approach 2 first. « J'essaie » on « Faire une pause » starts nothing and shows « Bonne pause. Le morceau t'attendra. ». « Noter un essai » stores a session with only the approach and a note.

**Acceptance Scenarios**:

1. **Given** a composition page, **Then** a quiet **Je bloque** button sits under the primary action; it is also on the running card.
2. **Given** **Je bloque**, **Then** the sheet « Une approche à essayer » shows exactly one approach: its name and two lines of text. Approaches come from a fixed list of five, in a fixed order ([research R14](research.md#r14--je-bloque-five-approaches-one-at-a-time)).
3. **Given** the sheet opens, **Then** the approach shown first is the one after the last approach tried on this composition (the latest session with an approach), or the first approach when none was tried.
4. **Given** **Autre approche**, **Then** the next approach in the list replaces it, wrapping after the fifth. Nothing is written.
5. **Given** **J'essaie** with no running session, **Then** the start sheet opens with the approach's objective (editable) and the approach recorded on the new session. **Given** a running session, **Then** the approach is recorded on it, and its objective is set when it had none.
6. **Given** **J'essaie** on « Faire une pause », **Then** no session starts, the sheet closes, and the toast reads « Bonne pause. Le morceau t'attendra. ».
7. **Given** **Noter un essai**, **Then** a note field (≤ 2 000 characters) stores a session for today with the approach, the current stage and the note, without duration.
8. **Given** the end sheet of a session with an approach, **Then** it reads « Approche : {nom} » above the note, whose placeholder is « Qu'est-ce qui a marché ? ».
9. **Given** any approach text, **Then** it uses « tu », names no source, and contains no guilt word.

---

### User Story 5 - A discreet word when a composition rests (Priority: P3)

« Lumière basse » has been at « Arrangement » for a month, and the owner has been working on other things. One morning, after « Ta semaine », a card says « Une composition au repos · Lumière basse · Arrangement · dernière séance le 10 nov. » with **Reprendre**, **Mettre en pause** and **Plus tard**. The owner taps **Plus tard**: the card leaves and the toast reads « Lumière basse reviendra plus tard. ». No notification is ever sent.

**Why this priority**: The owner asked for it, and it needs sessions and the focus first. It must stay rare and kind.

**Independent Test**: With a fixed clock, seed four compositions in progress: P (« Mixage », 30 days inactive), Q (« Arrangement », 40 days), R (« Idée », 60 days), F (the focus, 25 days, pinned). The card shows P (closer to release). Reload: same card. « Plus tard »: gone, nothing else that day. +1 to +6 days: no card. +7 days: Q. The decision table and a 365-day simulation pass in unit tests.

**Acceptance Scenarios**:

1. **Given** an eligible composition ([rule S1–S6](contracts/focus-and-stall-rules.md#stall-rule)), **When** Aujourd'hui opens, **Then** the card `today-composition-stall` shows it and records today on it (`stallRemindedOn`).
2. **Given** today's card was already picked (on this device or another), **Then** the same composition shows all day while it stays eligible; otherwise no card shows that day. Never two in one day.
3. **Given** the card, **Then** it reads « Une composition au repos », the title (a link), the stage and « dernière séance {quand} » (or « ajoutée {quand} »), and the next objective in Newsreader italic when one is set.
4. **Given** **Reprendre**, **Then** the composition page opens with the start sheet. The card stays for the day until the composition is no longer eligible (a session started, a status change, a pin).
5. **Given** **Mettre en pause**, **Then** the status becomes « En pause », the card leaves, and the toast « {titre} : en pause » offers « Annuler ».
6. **Given** **Plus tard**, **Then** the composition is snoozed for 30 days, the card leaves, and the toast « {titre} reviendra plus tard. » offers « Annuler ».
7. **Given** a reminder shown on a day, **Then** no new reminder shows within the next 6 days, and the next one names another composition when another qualifies.
8. **Given** a composition that is paused, finished, archived, deleted, at « Idée » or « Sorti », in focus or pinned, with a running session, snoozed, or active in the last 21 days, **Then** it is never the subject of the card.
9. **Given** the 014 suggestions, **Then** none of them is ever about a composition (`advance_composition` is retired).
10. **Given** the 021 idea card, this card and the 014 block would all show, **Then** only the first two show; the 014 block yields that day.
11. **Given** any state, **Then** Muni sends no notification and shows no badge for it.

---

### User Story 6 - Counted and celebrated (Priority: P3)

At the end of November, the récap has a « Composition » summary: « 11 séances · 14 h 20 », « Temps par étape » (Développement 3 h 10, Arrangement 6 h 40, Mixage 4 h 30), « 2 compositions terminées · 1 morceau sorti : Nuit claire ». Each session is also a Musique line. When the owner marks « Nuit claire » as released, a toast says « Morceau sorti : Nuit claire. » for 4 seconds. On the first release, the réalisation « Premier morceau sorti » follows. « Ta semaine » reads « 3 séances de composition ».

**Why this priority**: Requested by the owner; it reads what US1 and US2 produce.

**Independent Test**: Seed a November with 11 sessions (14 h 20, one without duration, one without stage) on two compositions, one finished in November, one released in November, one deleted composition with sessions, and a running session. The récap reads the figures above, with deleted and running sessions excluded and the session without duration counted in sessions but not in time. Mark a composition « Terminée »: one toast; reopen and finish it again in the same session: no second toast. A change received through sync: no toast.

**Acceptance Scenarios**:

1. **Given** a récap period with ended sessions, **Then** each is a Musique line (title: the composition; subtitle: « Séance de composition », the stage and the duration), linking to the composition. Running sessions and sessions of deleted compositions are not counted.
2. **Given** a récap period with sessions, finished or released compositions, **Then** a « Composition » summary (`recap-composition`) reads « {n} séance(s) · {durée} », « Temps par étape » in stage order (only stages with time; « Sans étape » last), and « {n} composition(s) terminée(s) » and « {n} morceau(x) sorti(s) : {titres} » when not zero.
3. **Given** « Ta semaine », **Then** sessions count as « **{n} séance(s)** de composition », a new part after « compositions terminées », under the existing three-part rule.
4. **Given** a « Musique » goal, **Then** sessions count toward it, like practice logs.
5. **Given** the owner marks a composition « Terminée » through a single action, **Then** the toast « Composition terminée : {titre}. » shows once per browser session, and is withdrawn on « Annuler ».
6. **Given** the owner sets « Sorti », **Then** only « Morceau sorti : {titre}. » shows, even when « Sorti » also finished the composition.
7. **Given** a status or stage received through sync, **Then** nothing celebrates.
8. **Given** the 1st, 10th, 50th, 100th or 250th session, the 1st, 5th, 10th, 25th or 50th finished composition, or the 1st, 5th, 10th or 25th released track, **Then** the réalisation « Première séance de composition » / « {n} séances de composition », « Première composition terminée » / « {n} compositions terminées », « Premier morceau sorti » / « {n} morceaux sortis » is earned under the existing rules (deterministic ids, silent backfill, celebration window, never revoked).

---

### Edge Cases

- **Rows written before 022**: status `idea` reads « En cours » at « Idée »; any other status without a stage reads « Étape à choisir ». `checklist` absent reads as empty; the other new fields read as null.
- **An older tab still writing** during the rollout: it may store `status: "idea"` on a composition that has a later stage. The row reads « En cours » at its stored stage. It cannot see sessions; their table is unknown to it and ignored.
- **A tab older than release 1**: it cannot read composition rows that carry the new keys. Its music-practice pull fails before the cursor moves, so it stops receiving music-practice changes until it reloads; its pushes still go through. The existing « Une nouvelle version de Muni est prête. » bar offers « Recharger ». Release 1 must be live first, so that only very old tabs are affected ([R17](research.md#r17--rollout-tolerant-readers-first-then-writers)).
- **Timer started on one device, stopped on another**: the second device sees the running session after its pull and can stop it. Both devices converge after one sync each.
- **Both devices stop the same session offline**: the later stop wins its `endedAt` and `durationMinutes` together, so the duration always matches one stop. Notes or objective answers written on both devices merge field by field.
- **Started offline on the phone, logged by hand on the computer**: both sessions exist after sync. The phone's timer keeps running until it is stopped or deleted; after 4 hours it asks for its duration.
- **Two running sessions after a sync** (started on two devices offline): both show in their history as « en cours ». The focus follows the most recent start. Each can be ended or deleted.
- **Clock skew**: an elapsed time below zero (a start written by a device whose clock is ahead) reads « Séance en cours · à l'instant ». A saved duration is at least 1 minute.
- **Daylight-saving change during a session**: the duration comes from instants, so it is exact.
- **Midnight**: a session belongs to the Paris day it started. Aujourd'hui after midnight still shows it running, as « depuis hier, 23 h 40 ».
- **A manual session dated today, pushed just after midnight in Paris**: accepted. The server computes its day in Europe/Paris with one day of tolerance; before 022 it used the server's UTC day and refused such rows ([R6](research.md#r6--days-midnight-and-the-servers-today)).
- **A session whose composition is deleted**: hidden everywhere (history, focus, counts, récap). Restoring the composition brings its sessions back.
- **Deleting a composition with a running session**: the session stays stored and stops showing. The focus moves on.
- **Converting an old note on one device while an older tab appends a note**: the merged `sessionNotes` may still hold the converted entry. Its deterministic id matches the session row, so it is shown once.
- **Two identical old notes** (same day, same text): each gets its own id (the occurrence index is part of the name).
- **Checklist ticked on two devices offline**: the later write wins the whole checklist; the other device's ticks are lost. This is acceptable for one person and documented, as for 019's exercise arrays.
- **An item key unknown to this version** (a default item retired later, or added by a later version): kept in the stored checklist, not shown.
- **« Sorti » on a paused or archived composition**: it becomes « Terminée ». « Rouvrir » later clears its end date, as today.
- **Reopening a released composition**: allowed. The stage stays « Sorti » until the owner changes it. The composition's récap « terminée » line disappears with its end date, as in 012.
- **Status changed on one device, stage on another**: both kept (separate fields). Stage and release date always move together (one stamp).
- **The stall card's composition gets a session the same day**: the card leaves. No other card comes that day.
- **Two devices offline pick different stall reminders on the same day**: after sync, the day's card is the one with the smaller id when it is still eligible, otherwise none; the other counts as reminded. One device switches once at most.
- **New account or no composition**: no tile, no card, no summary.
- **Large text (200 %)**: the stepper keeps 44 px targets and wraps the stage name; sheets scroll.

## Requirements *(mandatory)*

### Functional Requirements

**Stages and status (US1)**

- **FR-001**: A composition MUST have a **stage**, one of `idea` « Idée », `development` « Développement », `sound_design` « Sound design », `arrangement` « Arrangement », `mixing` « Mixage », `mastering` « Master », `released` « Sorti », in that order, or none (« Étape à choisir ») for rows written before 022. `sound_design` is optional.
- **FR-002**: A composition's **status** MUST be one of `in_progress` « En cours », `paused` « En pause », `finished` « Terminée », `archived` « Archivée ». The stored value `idea` MUST stay accepted everywhere (wire, server, database) and MUST be read as `in_progress`, with the stage `idea` when the row has no stage. New code MUST never write `idea`.
- **FR-003**: A new composition (quick add) MUST be created with the status `in_progress` and the stage `idea`, from a title only.
- **FR-004**: The owner MUST be able to change the stage in **one tap** on any stage of the stepper, forward or back, and with **« Étape suivante »**, which goes to the next stage and skips `sound_design`. Every stage change MUST show the toast « Étape : {étape} » with « Annuler ».
- **FR-005**: Every write of the stage MUST also write `releasedOn` (null unless the stage is `released`) under the **same HLC stamp**.
- **FR-006**: Changing the stage MUST NOT change the status, except for FR-007. Changing the status MUST NOT change the stage.
- **FR-007**: Setting the stage `released` MUST ask for a release date (default today, Europe/Paris; any past date, or a future date up to 365 days after today). The same write MUST set the status `finished` and `finishedAt` = the earlier of the release date and today when the status is not already `finished`; an existing `finishedAt` is kept.
- **FR-007a**: A release date after today is a **scheduled release** (owner answer 6). Until that day the page, the list and the stepper MUST read « Sortie prévue le {date} »; from that day they read « Sorti le {date} » with no write. The release MUST count (récap « morceaux sortis », `compositions_released`, « Ta semaine ») only from its release date. Setting a future date MUST NOT queue `composition_released`; the celebration is queued once, on the first open on or after the release date, by the same evaluation that runs réalisations at start-up, with the same key `composition_released:{id}`, and never for a date more than 7 days past (FR-081).
- **FR-008**: Leaving the stage `released` MUST clear `releasedOn`. The status MUST stay as it is.
- **FR-009**: « Marquer comme terminée » MUST set the status `finished` with `finishedAt` today (editable, not after today). « Rouvrir », « Reprendre » and « Désarchiver » MUST set the status `in_progress`; leaving `finished` clears `finishedAt` (012 rule kept).
  *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: « Terminée le … » is touched to change its day, in the small sheet « Date de fin ». No « Modifier ».*
- **FR-010**: Pausing, finishing, archiving or deleting a composition MUST clear its focus pin in the same write.
- **FR-011**: A composition whose status is `finished` MUST keep its récap meaning: one « Composition terminée » line on its `finishedAt` (011, unchanged). « Sorti » implies « Terminée » (FR-007), so a release is counted once as a finished composition.
- **FR-012**: The compositions list MUST show the tabs **En cours · En pause · Terminées · Archivées** and always open on « En cours ». « En cours » groups rows by stage, closest to release first (`released` for reopened rows, then `mastering` down to `idea`, then « Étape à choisir »), newest activity first inside a group. Each row shows the title, the stage (its group in « En cours », the meta line elsewhere), and « Dernière séance {quand} » or « Ajoutée {quand} »; a pinned row shows a pin icon; a released row in « Terminées » shows « Sorti le {date} ». The search field filters by title, as today. The status picker of the old quick-add form is removed.

**Checklist (US1)**

- **FR-013**: Each stage except `released` MUST have a fixed list of default checklist items with stable keys and French labels ([data-model § Checklist catalog](data-model.md#checklist-catalog-srcdomainmusic-practicecomposition-checklistts)): 3 items for `idea`, 5 for `development`, 3 for `sound_design`, 4 for `arrangement`, 4 for `mixing` and 4 for `mastering`.
- **FR-014**: Ticking an item MUST toggle it in one tap and MUST NOT change the stage, the status or anything else. The checklist is never a gate: every stage can be reached with nothing ticked.
- **FR-015**: The page MUST show the current stage's items with « {n} sur {total} » (default and own items), and « Toutes les étapes » MUST list every stage with its progress and its session time, where items of any stage can be ticked.
- **FR-016**: The owner MUST be able to add **own items** to any stage of a composition (label 1–80 characters after trimming, at most **5 per stage**) and delete them with « Annuler ». Default items cannot be deleted, renamed or hidden.
- **FR-017**: The checklist MUST be stored as one field of the composition (ticked keys and own items) and merged as a whole (LWW). Ticked keys that this version does not know MUST be kept on rewrite and never shown.
- **FR-018**: When every item of the current stage is ticked, the page MUST show « Tout est coché pour cette étape. » and nothing else (no automatic move, no celebration).
- **FR-019**: Checklist labels MUST come from i18n keys; own item labels are the owner's text.

**Sessions (US2)**

- **FR-020**: A **session** MUST belong to one composition and carry: its day (`date`, Europe/Paris); an optional timer start instant (`startedAt`); an optional stop instant (`endedAt`); an optional duration in minutes (1–720); an optional objective (≤ 200 characters); an optional « objectif atteint » answer (yes, not yet, or none); an optional stage; an optional approach (from « Je bloque »); an optional note (≤ 2 000 characters).
- **FR-021**: A session MUST be **running** when it has `startedAt` and no `endedAt` and is not deleted. A running session has no duration.
- **FR-022**: **Commencer une séance** MUST open the start sheet with the composition's next objective and current stage. **Lancer le minuteur** MUST store a session with `startedAt` = now, `date` = today (Paris), the objective and the stage, and clear the composition's next objective in a second write (both undone together by « Annuler » on the start toast).
- **FR-023**: The elapsed time MUST be computed from the stored `startedAt` and the device clock each time it is shown, refreshed at most once a minute while the page is visible. It MUST survive closing the app, reloading, restarting the device and going offline. 022 MUST NOT use notifications, sounds, vibration, background timers or a wake lock.
- **FR-024**: From **90** minutes of elapsed time until the session counts as left running (FR-026), the running card MUST add « {durée} : une bonne longueur de séance. ». It is information only.
- **FR-025**: **Terminer la séance** MUST capture the stop instant when tapped and open the end sheet with the elapsed time rounded to the minute (at least 1), the objective answer (when the session has an objective), the stage, the note and « Prochaine séance ». **Enregistrer la séance** MUST write `endedAt` and `durationMinutes` together under one HLC stamp, and the other answered fields. Dismissing the sheet writes nothing.
- **FR-026**: A running session MUST count as **left running** once its elapsed time exceeds **4 hours**. The running card then reads « Le minuteur tourne depuis {jour}, {heure} ». The end sheet MUST leave « Durée » empty with « Combien de temps as-tu travaillé ? » and the chips « 30 min · 1 h · 1 h 30 · 2 h », and MUST NOT save without a duration. A duration is never invented.
- **FR-027**: A session's day MUST be the Europe/Paris day of its `startedAt` for a timer session, and the chosen day for a manual one. A session ended after midnight keeps its start day. Durations come from instants, never from wall-clock arithmetic.
- **FR-028**: **Noter une séance passée** MUST store a session without `startedAt`, with the chosen day (not after today), an optional duration, objective, answer, stage and note.
- **FR-029**: « Prochaine séance » in the end sheet MUST write the composition's next objective (≤ 200 characters). After « Pas encore », it MUST be prefilled with the session's objective. The page MUST also let the owner edit the next objective directly (« Prochaine séance · Modifier »).
  *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: « Prochaine séance » is edited where it is read, or from its « + ». No « Modifier ».*
- **FR-030**: Saving or ending a session MUST set the composition's `lastWorkedAt` to the session's day when that is later, and its `startedAt` to that day when it is null.
  *Amended by 028, 2026-12-23: a session's day corrected to an earlier one takes `lastWorkedAt` back to the latest session day, when it was that session that had set it. « Annuler » gives the composition the exact days it had, and adds no activity (FR-062).*
- **FR-031**: Every session field MUST be editable from the history (edit sheet), and a session MUST be deletable (soft delete) with « Annuler », including a running one (**Supprimer la séance**).
  *Amended by 028 FR-042, 2026-12-23: in the sheet each field is saved when it changes (`src/components/music-practice/session-edit-sheet.tsx`); the objective and the note are texts edited in place. « Début » and « Durée » are one group: while one can't be saved, neither is written, and the sheet says which ones the session keeps. A start after the session's end is refused.*
- **FR-032**: The history MUST list live sessions newest first (by day, then start instant), each with the day, the duration or « en cours », the stage, the objective with « atteint » / « pas encore », the note (Newsreader italic) and the approach. Its header MUST read « {n} séance(s) · {durée totale} ».
- **FR-033**: Starting a session while another one is running (known on this device) MUST open the sheet « Une séance est déjà en cours » with **Reprendre** and **Terminer et commencer**. It MUST never refuse with a red message.
- **FR-034**: When several sessions run (two devices offline), each MUST show as « en cours » in its composition's history and each MUST be endable or deletable.
- **FR-035**: Every session write (start, end, manual, edit, delete, restore) MUST work offline and sync on the music-practice channel.
- **FR-036**: While a session runs, the Pratiques hub's Musique row MUST read « Séance de composition en cours » and open its composition (the hub's `ongoing` activity).
- **FR-037**: Durations MUST be displayed through one shared helper: « 45 min », « 1 h », « 1 h 05 », « 14 h 20 ». Times of day read « 21 h 10 ».
- **FR-038**: The objective, stage, approach and note of a session MUST be saved even when the owner does not answer the other questions. The objective is never required.
- **FR-039**: A composition page with a running session MUST show the running card (objective, elapsed time, **Terminer la séance** as the primary action, **Je bloque**), above the stepper.

**Old session notes (US2)**

- **FR-040**: Every entry of a composition's `sessionNotes` MUST be shown as a session with only its day and its note, with a deterministic id derived from the composition id, the day, the text and its occurrence index ([R9](research.md#r9--old-session-notes-read-as-sessions)).
- **FR-041**: An old note whose deterministic id matches a stored session (live or deleted) MUST NOT be shown.
- **FR-042**: Editing or deleting an old note MUST first store it as a session with its deterministic id, then remove the entry from `sessionNotes` (whole-field write).
- **FR-043**: 022 code MUST NOT append to `sessionNotes`. The field, its column and its wire key stay, so older tabs keep working.

**Focus on Aujourd'hui (US3)**

- **FR-045**: Aujourd'hui MUST show at most one **focus composition tile** (`today-composition-focus`), spanning the full width at the top of « En cours », chosen by the pure focus rule of [contracts/focus-and-stall-rules.md](contracts/focus-and-stall-rules.md#focus-rule): a running session first, then the latest pin, then the started composition in progress with the most recent activity in the last 21 days.
- **FR-046**: The tile MUST show the title (link), the stage, and either the running state with **Terminer** or « Prochaine séance : {objectif} » (else « Dernière séance {quand} ») with a secondary **Commencer une séance**. A pinned composition shows a pin icon.
- **FR-047**: **Épingler sur Aujourd'hui** MUST write `focusPinnedAt` = now on the composition and clear it on any other pinned composition; **Retirer d'Aujourd'hui** clears it. Both show « Annuler ».
- **FR-048**: The tile's actions MUST open `/music-practice/compositions/{id}?session=start` or `?session=end`, which open the start or end sheet on arrival.
- **FR-049**: The tile MUST join Aujourd'hui's first-read gate and `muni:today-ready`. It MUST be computed from local data only.
- **FR-050**: « En cours » MUST show when the tile exists, even with no book, series or workout tile. The tile does not count toward the four tiles of the « En cours » grid.

**« Je bloque » (US4)**

- **FR-052**: The composition page and its running card MUST offer **Je bloque**, which opens the sheet « Une approche à essayer » with **one** approach from the fixed list: `loop_eight_bars`, `reference_track`, `other_element`, `separate_sound_design`, `take_break` ([R14](research.md#r14--je-bloque-five-approaches-one-at-a-time)).
- **FR-053**: The first approach shown MUST be the one after the approach of the latest live session of that composition that has one (by day, then start instant, then id), wrapping, or the first when none.
- **FR-054**: **Autre approche** MUST show the next approach, wrapping, and write nothing.
- **FR-055**: **J'essaie** MUST: for `take_break`, close the sheet and show « Bonne pause. Le morceau t'attendra. », writing nothing; otherwise, with no running session, open the start sheet with the approach's objective and record the approach on the new session; with a running session, record the approach on it and set its objective when empty.
- **FR-056**: **Noter un essai** MUST store a session for today with the approach, the current stage and a note, without duration.
- **FR-057**: Approach texts MUST be French i18n strings with « tu », describe the method in Muni's own words, and name no source, site, book or person.

**Stall reminder (US5)**

- **FR-060**: Aujourd'hui MUST show at most one **stall card** (`today-composition-stall`) per Europe/Paris day, chosen by the pure stall rule of [contracts/focus-and-stall-rules.md](contracts/focus-and-stall-rules.md#stall-rule).
- **FR-061**: An eligible composition MUST be live, `in_progress` (after FR-002), at a stage other than `idea` and `released` (no stage counts as eligible), neither the day's focus composition nor pinned, without a running session, with its last activity at least **21** days before today, and not snoozed (`stallSnoozedUntil` absent or ≤ today).
- **FR-062**: A composition's **last activity day** MUST be the latest of: its live sessions' days (old notes included), `lastWorkedAt`, and the Europe/Paris days of the stamps of `title`, `status`, `stage`, `checklist` and `nextObjective`. Writing the pin or the reminder fields MUST NOT count as activity.
  *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: « Annuler » is no activity. The last activity, the focus and the stall reminder then read as before the undone change, on every device ([data-model](data-model.md#use-cases-srcapplicationmusic-practicecompositionts-extended)). The undo on the stall card itself still counts, as before.*
- **FR-063**: A new reminder MUST NOT be picked when any composition's `stallRemindedOn` is less than **7** days before today (or later than today). The composition reminded last MUST NOT be picked when another candidate exists.
- **FR-064**: Among candidates, the order MUST be: stage closest to release first (no stage last), then the oldest last activity, then the title in French order, then the id. The picked composition MUST be claimed by writing `stallRemindedOn` = today (one field, synced).
- **FR-065**: A composition whose `stallRemindedOn` is today MUST be the day's reminder (first by id when several). It shows while it stays eligible; otherwise no card shows that day.
- **FR-066**: The card MUST offer **Reprendre** (secondary: opens the page with the start sheet), **Mettre en pause** and **Plus tard** (quiet). « Mettre en pause » sets the status `paused`; « Plus tard » sets `stallSnoozedUntil` = today + **30**. Both show « Annuler ».
- **FR-067**: The stall card MUST never send a notification, set a badge, or show outside Aujourd'hui.
- **FR-068**: The 014 contributor MUST NOT emit candidates for compositions. The kind `advance_composition` stays in the type and in `fr.json` for stored snapshots only.

**Aujourd'hui placement and the gentle-nudge cap**

- **FR-070**: Aujourd'hui MUST show **at most two gentle nudges** at once. Gentle nudges are the 021 resurfaced idea, the 022 stall card and the 014 suggestion block. Precedence is: resurfaced idea, stall card, suggestion block; the third yields for the day. Ce jour-là, « En cours », « Projets », « Ta semaine » and the quote are not nudges.
- **FR-071**: The order MUST be: greeting · capture · welcome · Ce jour-là · « En cours » (focus tile first) · « Projets » (020) · « Ta semaine » · resurfaced idea (021) · stall card · « Une suggestion » (014) · quote, for every merge order of 019, 020 and 021 ([contracts/ui-routes.md](contracts/ui-routes.md#aujourdhui-amends-016)).
- **FR-072**: The stall card MUST join the first-read gate. A yielded nudge MUST NOT write anything (no claim).
- **FR-073**: Aujourd'hui MUST still show every block in under 1 s offline with 200 compositions and 2 000 sessions (016 SC-010 extended).

**Récap, réalisations, celebrations (US6)**

- **FR-075**: Every live, ended session of a live composition (and every shown old note) MUST be a récap line in the Musique domain with `musicLineKind: "composition_session"`, dated on its day, titled with the composition, with the subtitle « Séance de composition » plus the stage and the duration when known, linking to the composition. Running sessions MUST NOT be counted until they end.
- **FR-076**: The récap MUST show a « Composition » summary for any period with sessions, finished compositions or released tracks: sessions count and total time; time per stage in stage order (sessions without a stage under « Sans étape »; sessions without a duration counted in sessions only); finished compositions (by `finishedAt`) and released tracks (by `releasedOn`, with titles). Zero parts are left out.
- **FR-077**: « Ta semaine » MUST count `composition_session` lines as a new part « **{n} séance(s)** de composition », after « compositions terminées » in sentence order.
- **FR-078**: The Fil de vie and the récap line subtitles MUST label `composition_session` lines « Séance de composition ». The « Musique » goal metric MUST count them. The existing réalisation `practice_sessions` MUST NOT count them.
- **FR-079**: Three réalisation rules MUST be added, version 1: `composition_sessions` (thresholds 1, 10, 50, 100, 250; from `composition_session` lines, one per session), `compositions_finished` (1, 5, 10, 25, 50; one per composition, from « Composition terminée » lines), `compositions_released` (1, 5, 10, 25; one per live composition with `releasedOn`, on that day). They follow the existing rules: deterministic ids, evaluation after local writes, silent after sync and on backfill outside the celebration window, never revoked, no link.
- **FR-080**: Réalisation titles MUST read « Première séance de composition » / « {count} séances de composition », « Première composition terminée » / « {count} compositions terminées », « Premier morceau sorti » / « {count} morceaux sortis ».
- **FR-081**: A local single action that sets `finished` MUST queue the celebration `composition_finished` (« Composition terminée : {titre}. », key `composition_finished:{id}`); setting the stage `released` with a release date on or before today MUST queue only `composition_released` (a future date waits for its day, FR-007a) (« Morceau sorti : {titre}. », key `composition_released:{id}`). « Annuler » and leaving the state retract them. Synced changes never celebrate. The session dedupe of the queue applies.
- **FR-082**: Finishing a session MUST NOT celebrate by itself; only réalisation thresholds do.

**Data, sync, migration, rollout**

- **FR-090**: The composition MUST gain the fields `stage`, `releasedOn`, `checklist`, `nextObjective`, `focusPinnedAt`, `stallRemindedOn` and `stallSnoozedUntil`, each merged per field by HLC LWW ([data-model.md](data-model.md)).
- **FR-091**: Sessions MUST be a new entity on the music-practice channel (`compositionSessions[]` on push and pull), stored in a new PostgreSQL table and a new IndexedDB store, merged per field, soft-deleted with stamped `deleted_at`, and scoped to the session user.
- **FR-092**: **Release 1** (no new data) MUST ship first and be live in production before any writer merges: (a) client pull readers of the seven music-practice entities drop unknown top-level keys **and their stamps**; the composition `checklist` object, once it exists, is read loose; (b) the music-practice pull pages each table independently (`pullCursor`, `hasMore`) and the client pulls again while `hasMore`, up to 20 pages per run; (c) the server's « not in the future » checks use the Europe/Paris day plus one day of tolerance; (d) the push body rejects unknown top-level keys with 400, so a rolled-back server never acknowledges rows it cannot store.
- **FR-093**: **Release 2** adds the migration, the fields, the table and every writer. New composition wire keys MUST be optional on push; when absent, the stored value wins (no incoming stamp). Pulled rows always carry them.
- **FR-094**: The migration (`0030_composition_tracking`, after 0025–0028 of 018–021 and 017's 0029) MUST be additive and safe while the previous release serves: nullable columns, one `NOT NULL` column with a constant default (`checklist`), checks that every row the previous code writes satisfies, and a new table. No data is rewritten. `down` drops them.
- **FR-095**: The IndexedDB database MUST gain the stores `musicPracticeCompositionSessions` (index `compositionId`) and `musicPracticeCompositionSessionOutbox` in version 13 (after 017's 12).
- **FR-096**: Server push validation MUST reject (422 for the batch): a composition with `stage = released` and no `released_on`, or `released_on` without `released`; a stage, approach or status outside its list (`idea` status allowed); `next_objective` over 200 characters; a checklist with more than 5 own items for one stage or an own label outside 1–80 characters; a session with a duration outside 1–720, `ended_at` before `started_at`, `ended_at` without `started_at`, a running session with a duration, an objective over 200 or a note over 2 000 characters, or a day after Paris today + 1. The database checks MUST reject the same rows.
- **FR-097**: Per-user isolation MUST hold for sessions and the new fields; automated tests prove another account can neither pull nor overwrite them.
- **FR-098**: Once release 2 is live, the service MUST NOT roll back past it; fixes roll forward ([R17](research.md#r17--rollout-tolerant-readers-first-then-writers)).
- **FR-099**: Days in 022 (session days, focus, stall, récap) MUST be Europe/Paris calendar days computed by one helper, as on Aujourd'hui.

**Accessibility and quality**

- **FR-100**: Every control MUST be at least 44 × 44 px with a visible focus. The stepper MUST be a list of buttons whose accessible names include the stage and its state (« Arrangement, étape actuelle », « Sound design, facultatif »), with `aria-current="step"` on the current stage. Checklist items MUST be toggle buttons with `aria-pressed` and their label. The elapsed time MUST NOT be announced by a live region. Sheets trap focus and are labelled. Toasts use `role="status"`. Text inputs use at least 16 px text. Both themes MUST pass AA contrast; stage chips never rely on colour alone.
- **FR-101**: Every string MUST go through `t()` / `tPlural()` with « tu », real plurals and no guilt words. The tone test MUST cover the new `musicPractice.`, `today.composition`, `recap.composition`, `celebration.composition` and `progression.achievement.rule.composition` keys. Dates and durations go through `src/i18n/format.ts`. Red is used only for real errors.
- **FR-102**: The words « idée » and « idées » MUST NOT name anything new in 022 other than the stage « Idée » (021 FR-062). The approach sheet uses « Autre approche », never « Une autre idée ».

### Key Entities

- **Composition** (012, extended): title, status (`in_progress`, `paused`, `finished`, `archived`; legacy `idea` read as `in_progress`), **stage**, **release date**, **checklist** (ticked keys and own items), **next objective**, **focus pin instant**, **stall reminder day**, **stall snooze day**, plus every 012 field (`sessionNotes` kept, frozen).
- **Composition session** (new): composition, day, timer start and stop, duration, objective and its answer, stage, approach, note, soft delete, field stamps.
- **Checklist catalog** (code, not stored): default items per stage with stable keys.
- **Approaches** (code, not stored): five « Je bloque » approaches with stable ids.
- **Derived, never stored**: effective status and stage, last activity day, running and left-running state, elapsed time, the focus decision, the stall decision, the gentle-nudge selection, old notes as sessions, the récap summary.
- **Réalisations** (015 table, existing): three new rules.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Changing the stage takes **1 tap** from the composition page, forward or back (stepper or « Étape suivante »); « Sorti » takes **2 taps** (the stage, then « Enregistrer » with today's date); ticking an item takes **1 tap** (e2e counts).
  *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: the second tap of « Sorti » is « Aujourd'hui ».*
- **SC-002**: Starting a timed session with the prefilled objective and stage takes **≤ 2 taps** from the composition page and **≤ 3 taps** from Aujourd'hui (focus tile, then « Lancer le minuteur »). Ending it with the proposed values takes **≤ 2 taps** (« Terminer la séance », « Enregistrer la séance ») (e2e counts).
- **SC-003**: Offline, a session started, the page closed and reopened after **47** minutes (fixed clock), then ended with the defaults, is stored with **47** minutes, and a second device shows the identical session after **one** sync once online (e2e).
- **SC-004**: In **100 %** of interleavings of two devices that both stop the same session offline (unit property test, and one integration case through the sync routes and PostgreSQL), the merged `durationMinutes` equals the duration written with the merged `endedAt`. A timer started on device A and stopped on device B converges on both devices after one sync each (integration and e2e).
- **SC-005**: The focus rule matches its decision table in **100 %** of at least **20** unit cases; the stall rule in **100 %** of at least **30**. A seeded 365-day simulation with 15 compositions, two devices that sync between openings and random answers shows **0** days with two stall cards, **0** reminders less than 7 days after the previous one, **0** reminders about the focus, a pinned, paused, finished, archived, deleted, snoozed, « Idée » or « Sorti » composition, or one with a running session, and **0** consecutive reminders about the same composition while another was a candidate.
- **SC-006**: For a seeded set of compositions with **40** old `sessionNotes` (duplicates and same-day notes included), **100 %** appear in the history and in the récap exactly once; after converting one on device A while a release-1 tab on device B appends a note, both devices show each note exactly once after sync (unit and integration).
- **SC-007**: Compatibility: a release-1 client reading a release-2 composition keeps **0** unknown top-level keys and **0** unknown stamps; after it rewrites and pushes that row, the server still holds **every** new field unchanged. A pre-022 row (status `idea`, no stage) reads « En cours » at « Idée » (unit and integration).
- **SC-008**: Pull paging: with **250** changed sessions and **3** changed compositions after the cursor, a device converges with **0** rows skipped in any table (integration).
- **SC-009**: Aujourd'hui shows **≤ 2** gentle nudges in **100 %** of the 8 combinations of the three sources (unit), and in e2e with all three seeded.
- **SC-010**: A month seeded with 11 sessions (14 h 20 over three stages, one without duration, one without stage), one composition finished and one released in the month, plus a deleted composition's sessions and a running session, reads exactly « 11 séances · 14 h 20 », the expected times per stage, « 2 compositions terminées · 1 morceau sorti : Nuit claire », and lists 11 Musique session lines (unit and e2e).
- **SC-011**: Finishing a composition → **1** toast; finished → reopened → finished in one session → **1**; « Sorti » on an unfinished composition → exactly **1** toast (« Morceau sorti »); synced and bulk changes → **0** (unit and e2e).
- **SC-012**: A session started at 23:40 and ended at 00:50 (Paris, fixed clock) is dated the start day, lasts **70** minutes, and counts once in that day's récap; a manual session for today pushed at 00:30 Paris is accepted by the server (unit, integration and e2e).
- **SC-013**: axe reports **0** serious or critical violations on the compositions list (each tab), the composition page (with the start, end, manual, « Je bloque », release and own-item sheets open), and Aujourd'hui with the focus tile and the stall card, in light and dark. Every control is ≥ 44 px and every text input uses ≥ 16 px text (e2e).
- **SC-014**: Aujourd'hui shows every block in **< 1 s** offline with 200 compositions and 2 000 sessions at 4× CPU throttling; the focus and stall rules over that data take **< 20 ms** (unit benchmark).
- **SC-015**: The migration round trip (`up`, `down`, `up`) passes; with the schema migrated, the previous release's code inserts and updates compositions without error and its rows keep the new columns' values (integration).
- **SC-016**: **0** new copy keys fail the tone deny list; **0** approach texts name a source; the i18n audit passes with **0** hard-coded strings (unit).

## Assumptions

- 012 compositions, the music-practice channel, 016, 011, 014, 015 and the Pratiques hub are on `main`. They are.
- One owner, tens of compositions and a few thousand sessions over the years (constitution scale).
- The owner mostly uses an installed iPhone PWA, often late in the evening, and sometimes a desktop browser next to their production software.
- Muni is not a production tool: it holds no audio, no project file and no reference track.
- French UI terms: **Étape**, **Étape suivante**, **Étape à choisir**, **Idée**, **Développement**, **Sound design**, **Arrangement**, **Mixage**, **Master**, **Sorti**, **En cours**, **En pause**, **Terminée**, **Archivée**, **Séance**, **Objectif**, **Prochaine séance**, **Lancer le minuteur**, **Terminer la séance**, **Je bloque**, **Autre approche**, **J'essaie**, **Plus tard**, **Mettre en pause**, **Épingler sur Aujourd'hui**.

## Out of Scope (v1)

- Reference tracks as a feature (the existing « morceaux liés » stay as they are) (owner decision 5).
- Versions, bounces, export history, project files, audio of any kind (owner decision 5; 012 out of scope).
- Any link between 021 ideas and compositions (owner decision 5).
- A link from « Sorti » to Bibliothèque › Morceaux, release platforms or links (owner decision 5).
- Notifications, badges, sounds, vibration, background timers or a wake lock (owner decision 3).
- Several stages at once, sub-stages, or per-stage due dates and deadlines.
- Editing, hiding or reordering the default checklist items; reordering own items.
- Planning sessions in a calendar; a weekly session target; streaks.
- A Réglages switch for the focus tile or the stall card (it can come later, like Ce jour-là's).
- DJ sets and apprentissage (unchanged), and wiring the other 014 music suggestions (still unwired).
- Compositions in the global search.

## References

- [012 Music practice](../012-music-practice/spec.md), the improved spec, and its [sync](../012-music-practice/contracts/music-practice-sync-api.md) and [composition UI](../012-music-practice/contracts/composition-workflow-ui.md) contracts
- [019 Séances & progression](../019-seances-progression/spec.md) (tolerant readers, research R13)
- [020 Projets de code](../020-projets-code/spec.md) and [021 Idées](../021-idees/spec.md) (Aujourd'hui, récap, réalisations)
- [016 Refonte « Aube »](../016-refonte-aube/spec.md) and the [design specification](../../docs/design-specification.md)
- [Constitution](../../.specify/memory/constitution.md)
