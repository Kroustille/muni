# Feature Specification: Idées de projet — la prochaine chose à développer

**Feature directory**: `specs/024-idees-projets/`

**Feature Branch**: `024-idees-projets`

**Created**: 2026-12-17

**Status**: Implemented on 2026-12-17 (T2401–T2437): release 1, the tolerant item reader, shipped and passed its gate (T2405, every device reloaded); release 2, the feature, is built with its accessibility check (T2434), its SC-006 perf check (`project-ideas-perf.spec.ts`: a 200-idea page ready in about 550 ms offline at 4× CPU, one write per move) and the amendment notes in 020 and 021 (T2436). The full CI run (T2438) and the rollout check (T2439) remain. The owner locked every product decision on **2026-12-17** ([Clarifications](#clarifications)). See the [plan](plan.md) and the [tasks](tasks.md) (T2401–T2439, in two releases: a tolerant item reader first, then the feature after its gate).

The schema change takes the **next free migration number at merge time**. That is **0031** while no other spec lands a migration first; 023 has none. If an IndexedDB index is needed, it takes the next IndexedDB version (14).

**Input**: The owner, in their words: « J'aimerais ajouter une liste d'idées directement dans les projets de code pour savoir les prochaines choses à développer. »

**Depends on**: **020** projets de code (projects, one progress per day, « Avancé aujourd'hui », the Projets block on Aujourd'hui, the récap « Code » line, réalisation rules); **021** idées (the `idea` item type, its statuses, quick add's « Idée » chip, resurfacing); 016 « Aube » (quick add, sheets, toasts, the LinkPicker look); 011 récap; 015 réalisations and celebrations.

**Amends**:

| Spec item | What 024 changes |
|---|---|
| 021 Clarification 6 (« Links: None ») | An idea can **belong to one code project**. This is a home, not a « Liés » link: ideas still have no LinkPicker (FR-001). |
| 021 Clarification 5, FR on the Idées list | The Idées list in Bibliothèque shows **only ideas without a project** (FR-010). |
| 021 resurfacing rule | Project ideas are **never** resurfaced on Aujourd'hui (FR-011). |
| 021 récap « Idées » section and `ideas_realized` rule | Both count **free ideas only**. Project ideas count in the « Code » part (FR-021). |
| 021 quick add « Idée » chip | Gains an optional **« Projet »** field (FR-003). |
| 020 « a day of progress » (history, last progress, « ✓ Aujourd'hui », counts, récap, « Ta semaine », fil de vie, réalisations) | A day counts when the owner recorded it (020's `code_progress` row) **or** when at least one of the project's ideas is realized on it. The `code_progress` table is unchanged (FR-013 to FR-016). |
| 020 FR-012 (projects list), FR-024 (Aujourd'hui « Projets » block) | Rows show « {n} idées · Prochaine : {titre} » (FR-018, FR-019). |
| 020 FR-017 (deleting a project) | The project's ideas are soft-deleted with it and restored with it (FR-020). |
| 020 récap line, celebrations | « 12 jours de code, 5 idées réalisées » and one celebration per gesture at most (FR-021, FR-022). |

## Clarifications

### Session 2026-12-17 (the owner, locked)

| # | Topic | Decision |
|---|---|---|
| 1 | **What a project idea is** | The **same « Idée »** as in 021, **attached to a code project**. It keeps Ouverte / Réalisée / Archivée, search, undo and soft delete. |
| 2 | **Next thing to build** | **Free order.** The owner arranges the project's open ideas by hand (drag, or « Mettre en haut »). **The first one is the next.** |
| 3 | **Realizing an idea** | Marking a project idea « Réalisée » **counts as a progress** on the project for that day (020's « Avancé aujourd'hui »), and the **progress links to the idea**. Several ideas realized on one day are **several links** on that day. An idea can be marked realized **on a past day**, and the day can be **corrected** later. |
| 4 | **Where to note one** | On the **project page**; in **quick add (+)** (the « Idée » chip offers a project); from an **existing idea** (« Rattacher à un projet », and detach). Not from the Aujourd'hui block. |
| 5 | **The Idées list** | It shows **only free ideas**. A project's ideas show **on its page only**. |
| 6 | **Resurfacing** | **No.** Project ideas never come back on Aujourd'hui; the project is their place. |
| 7 | **Correcting a realization** | When an idea stops being realized, or its day moves, and that day of the project has **nothing else** (no other idea, no note), the day's **progress goes away** with it. |
| 8 | **The next idea elsewhere** | On each row of the **projects list** and on each project of the **Aujourd'hui « Projets » block**. |
| 9 | **Deleting a project** | Its ideas are **deleted with it**, and they come back with « Annuler ». |
| 10 | **Récap and celebrations** | Realized project ideas count in the **« Code » part**: « 12 jours de code, 5 idées réalisées ». The « Idées » part counts free ideas only. **One discreet celebration per realization at most, never two.** |
| 11 | **Search** | « Chercher dans tout Muni » **finds project ideas**, shown with the project's name, and opens the idea. |

### Interpretation (follows from the answers; the owner can veto any line)

- **The link is the idea's day.** A realized project idea carries the day it was realized (`realizedOn`). A project's day of progress is the union of two things: the days the owner recorded (020's progress rows) and the days its ideas were realized on. That day's history row lists every idea realized on it. No link record and no extra progress row exist, so correcting the day moves the idea from one day to the other in one write. A day held only by ideas stops counting by itself once no realized idea remains on it.
- **« Nothing else » on a day** means three things: no note, no other realized idea of the project on that day, and the owner never recorded the day themselves (a tap on « Avancé aujourd'hui », « Hier » or the date picker). A day the owner recorded is a 020 progress row, so an idea's correction never removes it. Writing a note on a day held only by ideas records the day (020's note creates the row).
- **A new idea goes at the end** of the project's open ideas, the end of the queue. « Mettre en haut » makes it the next.
- **Realized and archived ideas** of a project sit below the open ones, in two collapsed sections: « Réalisées · {n} », newest day first, each with « le 12 déc. », and « Archivées · {n} ». They have no manual order. Reopening an idea puts it back at the end of the open ones.
- **Attaching an existing idea** puts it at the end of the project's open ideas. If the idea is already realized, it keeps its realization: its day is the day its status was last set (from the status stamp), and that day counts as a progress on the project. **Detaching** an idea, or moving it to another project, takes its link away from the old project's day, under the rule of answer 7.
- **Archived projects** keep their ideas. They show on the project's page (reachable from « Archivés »), and nowhere else, except search.
- **An idea whose project is gone** behaves as a free idea and shows in the Idées list, so nothing is lost. This can only happen when another device adds an idea to a project that this device has just deleted.
- **The one celebration per gesture:** if a realization also reaches a 020 milestone (« 10 jours de code »…), only the milestone shows. Otherwise the gesture shows 021's discreet « Idée réalisée ». The 021 réalisation rule `ideas_realized` counts free ideas only, as the récap does. 024 adds no new réalisation rule.

## User Scenarios & Testing

### User Story 1 — Note the next things to build in a project (Priority: P1)

On Muni's page, the owner types « Export CSV des lectures » in « Ajouter une idée », then « Tri par date dans les souvenirs ». Both appear under « Idées », in that order. They drag the second one to the top: it becomes the next. From the bus, they note a third with quick add (+), on the « Idée » chip, choosing « Muni » as the project.

**Why this priority**: this is the request: knowing the next things to develop, in the project itself.

**Independent test**: create a project, add three ideas from the page and from quick add, reorder them, and reload on a second device. Each device shows the same ideas in the same order, the first marked as next. None appears in the Idées list.

**Acceptance scenarios**:

1. **Given** a project page, **When** the owner types a text in « Ajouter une idée » and confirms, **Then** the idea is saved offline-first at the end of the open ideas, and the field clears and keeps focus for the next one.
2. **Given** three open ideas, **When** the owner drags the third to the top, or uses « Mettre en haut » from its menu, **Then** it becomes the first, « Prochaine », and the order holds after a reload and on another device. « Monter » and « Descendre » do the same one step at a time, for keyboard and screen reader use.
3. **Given** quick add on the « Idée » chip, **When** the owner picks a project in the optional « Projet » field, **Then** the idea goes to that project, at the end. Opened from a project page, quick add **presets** that project, and it can be cleared. Without a project, the idea is a free idea, as in 021.
4. **Given** a free idea, **When** the owner chooses « Rattacher à un projet » and picks a project, **Then** it leaves the Idées list and joins the end of the project's open ideas. « Détacher du projet » sends it back to the Idées list, and « Changer de projet » moves it.
5. **Given** the Idées list in Bibliothèque, **When** it opens, **Then** it shows only free ideas, and its count in Bibliothèque counts only them.
6. **Given** two devices that reorder the same project's ideas while offline, **When** both sync, **Then** both end with the same order, with no idea lost or duplicated.

---

### User Story 2 — Realize an idea, and the project moves on (Priority: P1)

The owner finished the CSV export. On the project page, they tap the idea's check: it moves to « Réalisées · le 17 déc. ». Today counts as a progress on the project (« ✓ Avancé aujourd'hui »), and today's row in the history reads « Export CSV des lectures ». They realize that the date sort was actually done yesterday, so they choose « Réalisée un autre jour » → « Hier ».

**Why this priority**: the owner asked for realizing to count as progress and to keep the link.

**Independent test**: realize two ideas today and one yesterday. Today's history row lists two ideas and yesterday's one, and both days count as progress. Undo one, then move another to another day, and the days update by the rule of answer 7.

**Acceptance scenarios**:

1. **Given** an open project idea, **When** the owner taps its check, **Then** in one gesture the idea becomes « Réalisée » on today and today's progress exists on the project. The toast offers « Annuler », which undoes both, unless the day was already recorded.
2. **Given** two ideas realized today, **When** the history shows today, **Then** the row lists both ideas (tappable), and the day counts once (one progress per day, 020).
3. **Given** an open idea, **When** the owner picks « Réalisée un autre jour » and a past day (never a future one), **Then** the idea is realized on that day, and that day's progress exists, created if missing.
4. **Given** a realized idea, **When** the owner changes its day, or reopens it, **Then** the old day loses the link. If that day has nothing else (no note, no other realized idea, never recorded by hand), its progress goes away. The new day gains the link and its progress.
5. **Given** a day recorded by hand with « Avancé aujourd'hui », **When** an idea realized on that day is reopened, **Then** the day stays recorded.
6. **Given** a day created by an idea, **When** the owner adds a note to that day, **Then** the day then holds by its note. Reopening the idea keeps the day.
7. **Given** two devices, **When** one realizes an idea and the other changes its day while offline, **Then** both converge on the later choice, and each day's progress matches the ideas and notes it holds.

---

### User Story 3 — See the next idea without opening the project (Priority: P2)

On the projects list, each row reads « 4 idées · Prochaine : Export CSV des lectures ». On Aujourd'hui, the « Projets » block shows the same line under each project.

**Why this priority**: it turns the list into a to-do glance, but the project page already works without it.

**Independent test**: with ideas in two projects, the list rows and the Aujourd'hui block show the count of open ideas and the first one's title. Reorder, and both update.

**Acceptance scenarios**:

1. **Given** a project with open ideas, **When** the projects list shows it, **Then** its row adds « {n} idée(s) · Prochaine : {titre} », with real plurals and the title cut on one line.
2. **Given** a project without open ideas, **When** it shows, **Then** the line is absent, and the row reads as in 020.
3. **Given** the Aujourd'hui « Projets » block (020 FR-024), **When** a listed project has open ideas, **Then** its row shows « Prochaine : {titre} », and tapping it opens the project.

---

### User Story 4 — Récap, celebration, search, deletion (Priority: P3)

The month's récap says « 12 jours de code, 5 idées réalisées ». Realizing an idea brings 021's discreet celebration, never two at once. Search finds « Export CSV » with « Muni » next to it. Deleting a project takes its ideas with it, and « Annuler » brings everything back.

**Acceptance scenarios**:

1. **Given** project ideas realized this month, **When** the récap opens, **Then** the « Code » line adds « {n} idée(s) réalisée(s) », and the « Idées » section counts free ideas only.
2. **Given** a realization that also reaches a 020 day milestone, **When** it is saved, **Then** only the milestone celebrates. Otherwise only « Idée réalisée » shows. Toggling realized, open, realized never celebrates twice (021).
3. **Given** a search for a project idea's words, **When** results show, **Then** the idea appears with the project's name, and it opens the idea, whose read view shows « Projet : Muni » (a link to the project).
4. **Given** a project with ideas, **When** the owner deletes it, **Then** its ideas are deleted with it, and « Annuler » restores the project and its ideas. When the undo is gone, they stay deleted, as in 020 and 021.
5. **Given** an archived project, **When** the Idées list, resurfacing, Aujourd'hui or the projects list show, **Then** its ideas appear nowhere except its page and search.

### Edge cases

- **An idea added on another device to a project this device deleted**: it shows as a free idea (Interpretation), never lost.
- **Reordering on one device while another adds an idea**: the new idea lands at the end of the merged order. No two ideas share a position after sync; ties break by id.
- **Realizing on a day before the project's creation**: it is allowed, as 020 allows past days.
- **Many ideas**: a project with 200 open ideas stays smooth to scroll and drag at 390 px. Reordering one idea writes one idea, never the whole list.
- **The undo window**: undoing a realization restores the exact previous state (status, day, and the day's progress), even if a sync ran meanwhile.
- **Long titles**: the « Prochaine » line and the history row cut the title on one line with « … ». The read view shows the full text (021).

## Requirements

### Functional requirements

**Belonging and capture**

- **FR-001**: An `idea` item MAY belong to **one** code project (`projectId`), or to none. Ideas get no « Liés » section and no LinkPicker (021).
- **FR-002**: The project page MUST offer « Ajouter une idée »: the same text rules as 021 (first line as title), saved offline-first at the end of the open ideas. The field clears and keeps focus after saving.
- **FR-003**: Quick add's « Idée » chip MUST offer an optional « Projet » field listing the live, non-archived projects. It is preset to the project when quick add opens from a project page (`/projects/{id}`), and it can be cleared. Saving with the text alone stays one gesture (021).
- **FR-004**: An idea's menu MUST offer « Rattacher à un projet », and on a project idea, « Changer de projet » and « Détacher du projet ».

**Order**

- **FR-005**: A project's open ideas MUST have a manual order, shared by every device. The first is labelled « Prochaine ».
- **FR-006**: The owner MUST be able to reorder by drag (touch and mouse) and by menu actions « Mettre en haut », « Monter » and « Descendre ». Moving one idea MUST write only that idea.
- **FR-007**: A new or newly attached idea, and a reopened one, MUST go to the end of the open ideas. Concurrent reorders MUST converge to one order on every device.

**Lists and visibility**

- **FR-008**: The project page MUST show « Idées » with the open ideas in order, then collapsed « Réalisées · {n} » (newest day first, each with its day) and « Archivées · {n} ».
- **FR-009**: Each open idea MUST have a check that realizes it on today in one tap, and a menu with « Réalisée un autre jour », the order actions, « Archiver », the project actions and « Supprimer » (soft delete with undo).
- **FR-010**: The Idées list (021) MUST show only ideas without a project, or whose project is deleted. Its Bibliothèque count MUST count the same set.
- **FR-011**: Resurfacing (021) MUST never pick an idea that belongs to a live project.

**Realization and days**

- **FR-012**: A realized project idea MUST carry its day (`realizedOn`, a local calendar day, never in the future). Realizing on today or a picked past day MUST set it in the same write as the status.
- **FR-013**: A project's day MUST count as a progress, everywhere 020 counts one (history, last progress, « ✓ Aujourd'hui », day counts, « Ta semaine », récap, fil de vie, heatmap, réalisations, the Pratiques line), when the owner recorded it (a 020 progress row) **or** when at least one of the project's ideas is realized on it. The day counts once.
- **FR-014**: Realizing an idea MUST NOT write a 020 progress row. A day held only by ideas shows « ✓ Aujourd'hui » and counts as in FR-013. Tapping « Avancé aujourd'hui » on it opens the note sheet, as a second tap does in 020. Saving a note records the day.
  *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: the note opens in the day's row of « Tes avancées », no longer in a sheet. « Annuler » on that first note takes the recorded day back; the idea still holds the day.*
- **FR-015**: When an idea leaves a day (it is reopened, archived, deleted, detached, moved to another project, or its day is changed), that day MUST stop counting if and only if the owner never recorded it and no other realized idea of the project remains on it. A recorded day is never removed by an idea.
- **FR-016**: The project's history row for a day MUST list the titles of the ideas realized on it (each opens the idea), under the day's note if any.
- **FR-017**: Undoing a realization (toast « Annuler ») MUST restore the idea's status and day and the day's progress exactly as before the gesture.

**Glances**

- **FR-018**: The projects list (020 FR-012) MUST add, on a project with open ideas, « {n} idée(s) · Prochaine : {titre} ».
- **FR-019**: The Aujourd'hui « Projets » block (020 FR-024) MUST add « Prochaine : {titre} » under a project with open ideas.

**Deletion, récap, celebrations, search**

- **FR-020**: Deleting a project MUST soft-delete its ideas in the same gesture, and « Annuler » MUST restore them with the project. Archiving a project MUST NOT touch its ideas.
- **FR-021**: The récap's « Code » line MUST add the count of project ideas realized in the period (by `realizedOn`). The « Idées » section (« notées », « réalisées ») and the `ideas_realized` rule MUST count free ideas only.
- **FR-022**: One realization gesture MUST show at most one celebration: a 020 milestone if reached, else « Idée réalisée ». Received rows never celebrate (021, 015).
- **FR-023**: Search MUST find project ideas, show the project's name with each one, and open the idea. The idea's read view MUST show « Projet : {nom} » linking to the project.

**Sync and compatibility**

- **FR-024**: The new idea fields MUST sync with per-field LWW (HLC), as every field does. A realization gesture writes `status` and `realizedOn` together with one stamp, so the later choice wins as one unit. Older app versions MUST keep parsing rows. The new keys are omitted from the wire while null, as 017 did, so a tab from before 024 still reads and writes ideas without loss. An idea an older tab realizes has no `realizedOn`: its day is the day of its status stamp.
- **FR-025**: Everything in this spec MUST work offline, and converge after sync on every device.

### Key entities

- **Idea (021 `idea` item)**: gains `projectId` (code project or null), `projectRank` (its place among the project's open ideas) and `realizedOn` (its realization day, for project ideas).
- **Code progress (020)**: unchanged. A day of progress is a progress row **or** a day with realized ideas of the project (FR-013).

## Success Criteria

- **SC-001**: Adding an idea on the project page takes **one field and one confirm**, and works offline. A second idea can be typed right after without a tap.
- **SC-002**: Making an idea the next takes **one drag or two taps** (menu → « Mettre en haut »).
- **SC-003**: Realizing an idea on today takes **one tap** and records the day's progress in the same gesture. « Annuler » restores the exact previous state.
- **SC-004**: In a property test over every interleaving of realize, reopen, change day, detach, delete, note and manual record across two devices, the days that count after convergence are exactly the recorded days plus the realization days of the project's realized ideas. No recorded day is ever removed by an idea gesture.
- **SC-005**: The Idées list, resurfacing and the « Idées » récap never include an idea of a live project. Search always finds it.
- **SC-006**: Reordering 200 open ideas writes one row per move. The project page stays within the 016 performance budgets at 390 px (4× CPU).
- **SC-007**: An app tab from before 024 keeps reading and writing ideas and progress without errors or lost fields while a 024 device edits the same rows.

## Assumptions

- The owner keeps a handful of active projects and up to a few dozen ideas each. 200 is the stress case.
- A realized idea's day is the device's local calendar day, as 020's progress uses.
- The order only matters among **open** ideas. Realized and archived ones sort by day or by archive date.

## Out of scope

- Sub-tasks, estimates, labels, priorities beyond the order, due dates, reminders.
- Ideas for other practices (music compositions, plants, workouts). This spec only covers code projects.
- Linking an idea to a commit, a branch or an issue, or fetching anything from a forge (020: the server never calls a third party).
- Showing project ideas in the Idées list, or resurfacing them (the owner's answers 5 and 6).
