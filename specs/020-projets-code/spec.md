# Feature Specification: Projets de code — « Avancé aujourd'hui »

**Feature directory**: `specs/020-projets-code/`

**Feature Branch**: `020-projets-code`

**Created**: 2026-12-10

**Status**: Implemented (2026-12-11). The owner made the request on 2026-12-10, answered every open question the same day and decided the navigation ([Clarifications](#clarifications)); no open question is left. [Plan](plan.md), [research](research.md), [data model](data-model.md), [contracts](contracts/) and [tasks](tasks.md) (T2001–T2066).

**Amended by**: [024 — Idées de projet](../024-idees-projets/spec.md) (2026-12-17): a project holds ideas, the next things to build. A **day of progress** is a day the owner recorded (`code_progress`, unchanged) **or** a day on which at least one of the project's ideas is realized, read as one union everywhere a day counts (history, last progress, « ✓ Aujourd'hui », counts, Pratiques, Aujourd'hui, récap, « Ta semaine », fil de vie, réalisations). The projects list and Aujourd'hui show « {n} idées · Prochaine : {titre} » (FR-012, FR-024); deleting a project takes its ideas and « Annuler » restores them (FR-017); the récap line reads « 12 jours de code, 5 idées réalisées » and a gesture celebrates once at most. See the [024 amendments table](../024-idees-projets/spec.md) and [data model § Days of progress](data-model.md#derived-values-computed-locally-never-stored).

**Input**: The owner, in their words: « J'aimerais sauvegarder les différents projets de code sur lesquels je travaille et pouvoir indiquer que j'ai avancé dessus pour m'en souvenir, sans forcément préciser sur quoi j'ai avancé. »

**Depends on**:
- 001 foundation: offline store, sync, per-field LWW, soft delete and undo.
- 016 « Aube »: UI kit, `ListRow` swipes, `Sheet`, undo toast, Aujourd'hui, « Liés » (`LinkedSection`, `LinkPicker`).
- 015: souvenir links, réalisations and their celebration window, fil de vie.
- 011: récap contributors, which feed « Ta semaine », the fil de vie and the réalisations.
- **The « Pratiques » navigation branch** (owner decision 2026-12-10, built separately). 020's tasks assume the Pratiques hub exists on `main` and only add one entry to it ([Clarifications § 8](#session-2026-12-10-owners-answers-locked)).

**Coexists with**:
- **The « Pratiqué aujourd'hui » branch** (music practice, built in parallel). 020 uses the same interaction and wording ([§ Consistency](#consistency-with-pratiqué-aujourdhui-music-practice)). Either can ship first.
- **017 Personnes & Lieux** (planned). Projects use 017's `{ kind, id }` typed links. They can link people and places once 017 lands ([research R11](research.md#r11--links-where-each-link-lives-and-how-it-fits-017)).
- **018 and 019**. They reserve migrations 0025 and 0026, so 020 uses `0027`. The number is fixed at merge time.

**Amends**:
- 015: souvenir and réalisation link kinds gain `code_project`, and the réalisation rules gain two.
- 011: the récap gains a domain, `code`.
- 016: Aujourd'hui gains a « Projets » block and a « Ta semaine » part, and « Liés » gains a kind.
- The Pratiques hub gains a « Projets » entry.
- Design spec § 3.2 gains a domain colour, `--code`.
- Global search gains a « Projets » group.

## Clarifications

### Session 2026-12-10 (owner's request, locked)

| Topic | Decision |
|---|---|
| **List** | A list of the owner's code projects. |
| **One tap** | « Avancé aujourd'hui » in one tap. No detail is required. |
| **Purpose** | Remembering: when the owner last worked on each project, and how often. |

### Session 2026-12-10 (owner's answers, locked)

| # | Topic | Decision |
|---|---|---|
| 1 | Fields | **Minimal.** A project has a name (required) and one optional link. There is no description, no stack tags, no status field and no start date. Archiving and soft delete are allowed, so finished projects can leave the main list, but this stays light. |
| 2 | Repository link | **A plain clickable link.** Nothing is fetched from any forge, and the server never calls a third party. |
| 3 | Note per progress | **Optional and hidden by default.** The tap alone records. A small « + note » lets the owner add a short text, and the app never asks for one. |
| 4 | Past days, frequency | **Past days: yes.** « Hier » takes one tap, and a date picker allows no future date. **One progress per day per project**: a second tap on the same day adds nothing, and its note can still be edited. |
| 5 | Views | **List only.** The projects list is sorted by last progress (« il y a 3 jours »). The project page lists the dates with their notes. There is no heatmap, no calendar and no reminder. |
| 6 | Integrations | **All four.** **Aujourd'hui**: projects worked on this week in « Ta semaine », and a quick tap on a current project. **Récap**: « 12 jours de code ce mois-ci ». **Réalisations**: discreet celebrations, such as the first project or the 10th day of progress, following the existing rules and never spamming. **Souvenirs and links**: a project can be linked to a souvenir or to items through « Liés » and the LinkPicker (016), in a way that fits 017's typed links. |
| 7 | Import | **Manual only.** |
| 8 | Navigation | **« Plus » becomes « Pratiques ».** The bottom bar reads Aujourd'hui · Bibliothèque · (+) · Souvenirs · Pratiques. The Pratiques hub lists Sport, Musique (pratique musicale), Plantes and **Projets**, each one tap away with its last activity line. Récap and statistics move to Souvenirs (« Regarder en arrière »). Search moves into Bibliothèque. Réglages sits behind an icon at the top of Aujourd'hui. **Another branch builds this change now, independently of 020.** 020 only adds the « Projets » entry to the Pratiques hub in `nav-config.ts`, with its last activity line (« Avancé aujourd'hui », « Dernière avancée : il y a 3 jours »). |

No open question remains.

### Interpretation (follows from the answers; the owner can veto any line)

- **Archiving** is a per-project flag (`archivedAt`), not a status. Archived projects move to a collapsed « Archivés » section at the bottom of the list ([research R2](research.md#r2--minimal-fields-and-a-light-archive)).
- **The day** of a progress is the device's local calendar day at the moment of the tap, as for music practice ([research R5](research.md#r5--which-day-a-tap-belongs-to)).
- **A second tap** on a day already recorded opens that day's note. It never adds a row and never removes one. Removing is done with « Annuler » or from the date row ([research R4](research.md#r4--undo-second-tap-and-restore)).
- **Counting.** « Ta semaine » counts the distinct **projects** worked on this week, as the owner asked. The récap counts the distinct **days** (« 12 jours de code »). Réalisations count the first project and the distinct days ([research R9](research.md#r9--integrations-through-one-récap-contributor)).
- **Code progress is a récap domain.** So, like every récap domain, it also appears in the **fil de vie** (with a « Code » filter chip) and in the **existing récap heatmap**. Neither is a new view of the Projets screens, which stay a list, as decided in answer 5.

### Consistency with Pratiqué aujourd'hui (music practice)

| Element | Music practice (parallel branch) | 020 |
|---|---|---|
| One-tap action | « Pratiqué aujourd'hui » | « Avancé aujourd'hui » |
| Done state | pressed, with undo | « ✓ Avancé aujourd'hui », `aria-pressed="true"`, toast with « Annuler » |
| Last activity | « Dernière pratique : il y a 3 jours » | « Dernière avancée : il y a 3 jours » |
| History | list of dates | dates grouped by month, with their notes |
| Relative day | shared helper `formatDaysAgoFr` | the same helper ([research R8](research.md#r8--consistency-with-pratiqué-aujourdhui-and-what-to-share)) |

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Note my projects and say « Avancé aujourd'hui » in one tap (Priority: P1)

In the evening, the owner opens Pratiques › **Projets**, taps **Ajouter**, types « Carnet de recettes », pastes `https://forge.example/someone/carnet` and taps **Créer**. On the project page, they tap **Avancé aujourd'hui**. The button reads « ✓ Avancé aujourd'hui » and a toast says « Avancée notée pour « Carnet de recettes ». » with **Annuler**. Back on the list, the project sits at the top with « Dernière avancée : aujourd'hui ». A week later, the list shows « Outil de budget — Dernière avancée : hier » first and « Carnet de recettes — Dernière avancée : il y a 6 jours » next. On the train with no network, a swipe right on a row records today in one gesture. Everything reaches the server at the next sync.

**Why this priority**: This is the request itself: a list of projects and a one-tap signal. Without it, nothing else has data.

**Independent Test**: Offline, create two projects (one with a link, one name only), record today on one from its page and on the other with a swipe, reload: both progress entries are kept, and the list is sorted by last progress with « aujourd'hui ». Tap « Avancé aujourd'hui » again: no new entry. Reconnect: a second device shows the same list and the same two entries.

**Acceptance Scenarios**:

1. **Given** the Projets list, **When** the owner taps **Ajouter**, types a name and taps **Créer**, **Then** the project is created with the name only, offline included, and opens. The link field is optional.
2. **Given** the create or edit sheet, **When** the owner fills the link with `https://forge.example/someone/carnet` while the name is empty, **Then** the name field proposes « carnet » (parsed on the device, no network), which the owner can keep or change.
3. **Given** a link that does not start with `https://` or `http://` (such as `javascript:alert(1)` or `forge.example/x`), **When** the owner leaves the field, **Then** the hint « Ce lien doit commencer par https:// ou http:// » shows and nothing invalid is saved.
4. **Given** a project page, **When** the owner taps **Avancé aujourd'hui**, **Then** a progress is recorded for the device's calendar day, the button shows « ✓ Avancé aujourd'hui », and the toast offers **Annuler** for 5 s. **Annuler** removes exactly that progress.
5. **Given** today is already recorded, **When** the owner taps the button again (or taps twice by accident), **Then** no second entry exists, and the note sheet for today opens.
6. **Given** the list, **When** the owner swipes a row right, **Then** today is recorded with the same toast. If today is already recorded, the swipe shows « Déjà noté aujourd'hui » and changes nothing.
7. **Given** several projects, **When** the list opens, **Then** rows are sorted by last progress day, newest first. A project without progress sorts by its creation day. Ties are broken by name in French order. Each row reads « Dernière avancée : {aujourd'hui | hier | il y a 3 jours | le 3 déc. | le 24 déc. 2025} » (FR-013) or « Ajouté {aujourd'hui | …} » when it has no progress yet, plus a « Aujourd'hui » check indicator when today is recorded.
8. **Given** a project with a link, **When** the owner taps the link on its page, **Then** it opens in a new tab. Before that tap, no request goes to the link's host.
9. **Given** two devices offline, **When** both record the same project for the same day and then sync, **Then** exactly one progress exists for that day, on the server and on both devices.

---

### User Story 2 - Remember when and how often, with past days and notes (Priority: P1)

Saturday morning, the owner remembers they worked on « Outil de budget » last night. On its page they tap **Hier**: done. On Wednesday they had refactored the login. **Autre jour…** opens a date picker. They pick Wednesday, then tap **+ note** and type « refonte du login ». The page now reads « 14 jours d'avancée, dont 5 ce mois-ci » above « Tes avancées »: « décembre 2026 — aujourd'hui · hier · mercredi 9 décembre *refonte du login* · … », then « novembre 2026 — … ». A wrong date is removed from its row, with undo.

**Why this priority**: « Pour m'en souvenir »: the dates (and the optional words) are what the owner will look at later. Logging after the fact is common: you rarely open an app while coding.

**Independent Test**: With a project, record « Hier », then pick a date 10 days ago and add a note, then try to pick tomorrow (impossible), then pick yesterday again (it opens yesterday's note instead of adding a row). Reload: the history shows both days newest first, grouped by month, the note in italics, and the summary counts 2 days. Remove the older one, undo, remove again: 1 day left.

**Acceptance Scenarios**:

1. **Given** a project page, **When** the owner taps **Hier**, **Then** a progress is recorded for yesterday in one tap with « Avancée notée pour hier. » and **Annuler**. If yesterday is already recorded, « Hier » shows as done (« ✓ Hier ») and a tap opens its note.
2. **Given** **Autre jour…**, **When** the date picker opens, **Then** its latest selectable day is today; future days cannot be chosen. Confirming a day records it; choosing a day already recorded opens that day's note.
3. **Given** a recorded day, **When** the owner taps **+ note** (beside the done state, or on the date row), **Then** a small sheet « Une note pour ce jour ? » opens with one field (placeholder « Par exemple : refonte du login », ≤ 280 characters) and **Enregistrer**. Saving an empty field removes the note. The app never opens this sheet by itself.
   *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: no sheet nor « Enregistrer » on the project's page. The note is touched and edited where it is read, in « Tes avancées », and saved when it is left, with « Annuler ». « + note » under **Avancé aujourd'hui** opens it there. Today's note is read in the history only. From Aujourd'hui, the note keeps its sheet.*
4. **Given** the project page, **When** it opens, **Then** « Tes avancées » lists the recorded days newest first, grouped by month (« décembre 2026 »), each with « aujourd'hui », « hier » or « mercredi 9 décembre » and its note in Newsreader italic. A summary line reads « {n} jours d'avancée, dont {m} ce mois-ci » with real plurals (hidden when there is no progress; « dont … » hidden when m = 0). After 60 rows, **Voir plus** shows the next 60.
5. **Given** a date row, **When** the owner taps it and chooses **Retirer cette avancée**, **Then** the day leaves the list with an undo toast. Recording that day again later brings back the same entry with its note.
   *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: « Retirer cette avancée » is « Retirer ce jour », under the note while it is open. The words just typed are saved first, so « Annuler » brings the day back with them.*
6. **Given** no progress yet, **When** the page opens, **Then** a calm line says « Quand tu avances, un geste suffit : tu retrouveras ici les jours où tu as travaillé dessus. »
7. **Given** any of these actions offline, **When** the owner reconnects, **Then** a second device shows the same days and notes after one sync.

---

### User Story 3 - Keep the list light: rename, archive, delete (Priority: P2)

A side project is finished. From its « ⋯ » menu the owner chooses **Archiver**: it leaves the main list and joins a collapsed « Archivés · 1 » section at the bottom, history intact. They rename another project and replace its link. They delete a test project with a swipe left; « Annuler » brings it back.

**Why this priority**: Answer 1 asked that finished projects can leave the list. It matters once the list grows, after the core flows.

**Independent Test**: Archive a project with progress: it moves to « Archivés », still opens with its dates, and still counts in the récap. Unarchive it. Rename a project: the list, the récap lines and the Liés show the new name. Delete a project with progress, undo, delete again: it disappears from the list, the récap, Aujourd'hui and the counts.

**Acceptance Scenarios**:

1. **Given** a project page, **When** the owner opens « ⋯ » and taps **Modifier**, **Then** a sheet edits the name and the link (both validated as at creation), saved on **Enregistrer**.
   *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: « Modifier » is gone. The name is touched where it is read; the link has « Ouvrir » and « Changer », or « + Lien » without one. The sheet stays for « Nouveau projet ».*
2. **Given** a project, **When** the owner chooses **Archiver** (page menu or row actions), **Then** it leaves the main list and appears in the collapsed « Archivés · {n} » section at the bottom, opened with one tap. Its page shows an « Archivé » chip and **Désarchiver** in « ⋯ ». Its progress stays in the history, the récap and the réalisations. It no longer appears on Aujourd'hui.
3. **Given** an archived project, **When** the owner records a progress from its page, **Then** the progress is recorded and the project stays archived.
4. **Given** a row, **When** the owner swipes left (or chooses **Supprimer** in its actions, or in the page menu), **Then** the project is soft-deleted with the toast « Projet supprimé : {nom} » and **Annuler**. Its progress is kept but hidden everywhere until the project is restored. Réalisations already earned stay (015 FR-021).
5. **Given** a row, **When** the owner long-presses it or focuses its **Actions** button, **Then** a sheet offers « Avancé aujourd'hui », « Avancé hier », « Archiver » (or « Désarchiver ») and « Supprimer ».
6. **Given** no project, **When** the list opens, **Then** a calm empty state says « Note tes projets de code : un nom suffit. Ensuite, un geste pour dire que tu as avancé. » with a secondary **Ajouter un projet**.

---

### User Story 4 - On Aujourd'hui and in Pratiques (Priority: P2)

The owner opens Muni in the morning. Under « En cours », a « Projets » block shows « Outil de budget — Dernière avancée : hier » and « Carnet de recettes — il y a 4 jours », each with an **Avancé aujourd'hui** button: one tap and it is noted, without leaving Aujourd'hui. « Ta semaine » reads « 2 films vus, **2 projets** avancés et 1 séance de sport. » In the bottom bar, Pratiques › « Projets » reads « Avancé aujourd'hui ».

**Why this priority**: The owner asked for these (answer 6). They put the one-tap action where the owner already looks every day. They build on US1.

**Independent Test**: With three non-archived projects worked on within 30 days, one archived, and one untouched for 2 months: Aujourd'hui shows the three recent ones (max 3), newest first. One tap records today on one of them, with « Annuler ». « Ta semaine » counts 2 projects for 3 progress entries on 2 projects this week. The Pratiques hub entry reads « Avancé aujourd'hui », and after undo « Dernière avancée : hier ».

**Acceptance Scenarios**:

1. **Given** live, non-archived projects whose last progress (or creation, when they have none) is within the last 30 days, **When** Aujourd'hui loads, **Then** a « Projets » block lists up to 3 of them, sorted by last progress, each with its name (opening the project), « Dernière avancée : … » and a secondary toggle **Avancé aujourd'hui** (accessible name « Avancé aujourd'hui sur {projet} »).
2. **Given** that block, **When** the owner taps **Avancé aujourd'hui**, **Then** the progress is recorded exactly as on the project page (FR-006), the button shows « ✓ Aujourd'hui », and the toast offers **Annuler**. A second tap opens the note sheet.
3. **Given** no project qualifies (none, all archived, or none touched for 30 days), **When** Aujourd'hui loads, **Then** the block is not shown. No reminder or nudge replaces it.
4. **Given** progress on 2 distinct projects this week (Monday to Sunday, récap week), **When** « Ta semaine » is built, **Then** it includes « **2 projets** avancés » (« **1 projet** avancé » for one), under the existing three-part rule.
5. **Given** the Pratiques hub, **When** it shows « Projets », **Then** its activity line reads « Avancé aujourd'hui » when any live project has progress today, else « Dernière avancée : {relatif} », else « Pas encore d'avancée » when projects exist without progress, else « Note tes projets de code ».
6. **Given** the day changes while Aujourd'hui is open, **When** the date key rolls over, **Then** the block and the hub line recompute (yesterday's done state is no longer « aujourd'hui »).

---

### User Story 5 - Look back: récap, fil de vie and discreet réalisations (Priority: P2)

At the end of the month, the récap has a « Code » section: « 12 jours de code ce mois-ci », then one line per progress (« Outil de budget — refonte du login »), each opening its project. In the fil de vie, the days appear among books and workouts, and the « Code » filter chip hides them. On the 10th distinct day of code, a single toast says « Nouvelle réalisation : 10 jours de code. ». The very first project gave « Premier projet de code noté. ».

**Why this priority**: Answer 6. It turns the taps into memories, through the existing récap, fil de vie and réalisations.

**Independent Test**: Seed 15 progress entries on 2 projects across 12 distinct days of this month. The récap month shows the « Code » section with « 12 jours de code ce mois-ci » and 15 lines. Delete one project: its lines leave the récap. Seed the 10th distinct day through a tap: exactly one réalisation « 10 jours de code », celebrated once. A second device or a re-evaluation creates no duplicate. An ordinary tap shows only the undo toast.

**Acceptance Scenarios**:

1. **Given** progress in the récap period, **When** the récap opens, **Then** a « Code » section lists one line per progress, newest first (project name, then the note or « Avancée »), each linking to the project. Its summary reads « {n} jours de code » plus the period phrase: « cette semaine », « ce mois-ci » or « cette année » for the current period, nothing otherwise. Day granularity reads « {n} projets avancés ».
2. **Given** a deleted project, **When** any récap, fil de vie, « Ta semaine » or réalisation count is computed, **Then** its progress is excluded.
3. **Given** the fil de vie with the « Tout » filter, **When** a day has code progress, **Then** each progress shows as a domain line in the `--code` colour, and the « Code » chip toggles them. A filter saved before 020 that listed every domain known then is read as « Tout ».
4. **Given** the owner creates their first project, **When** réalisations are evaluated, **Then** « Premier projet de code noté » is earned once (deterministic id) and celebrated with one toast, if earned in the last 7 days on this device.
5. **Given** the 10th, 50th, 100th, 250th or 500th distinct day with progress, **When** réalisations are evaluated, **Then** « {n} jours de code » is earned once on the day that threshold was reached (a back-dated entry counts on its own date). It celebrates only when this device recorded it within the 7-day window. Received rows stay silent (016 FR-045).
6. **Given** an ordinary tap that crosses no threshold, **When** it is saved, **Then** no celebration shows, only the undo toast.

---

### User Story 6 - Link projects to souvenirs and items, and find them (Priority: P3)

The owner writes a souvenir « Première mise en ligne du carnet », taps **Relier à…**, picks the « Projets » chip and « Carnet de recettes ». The project page now shows the souvenir under « Liés ». From the project page, **Relier à…** links the book that helped them. The book page shows the project in its own « Liés ». Global search « carnet » finds the project under « Projets ».

**Why this priority**: Answer 6. It uses 016's « Liés » and 015's souvenir links and fits 017's typed links. It is the last layer, after the project data exists.

**Independent Test**: Link a souvenir to a project from the souvenir, and a book to the project from the project page. Each side shows the other in « Liés » after a reload and on a second device. Delete the book: the project's « Liés » no longer lists it. Search « CARNET » or « carnét »: the project appears in the « Projets » group.

**Acceptance Scenarios**:

1. **Given** a souvenir (or a manual réalisation), **When** the owner opens **Relier à…**, **Then** the picker offers a « Projets » chip listing live projects, archived ones included and marked « Archivé ». Picking one stores `{ kind: "code_project", id }` on the souvenir (or réalisation).
2. **Given** a project page, **When** the owner opens **Relier à…**, **Then** the picker offers souvenirs and items (not shopping), and people and places once 017 is on `main`. A souvenir is linked by adding the project to the souvenir's links. An item, person or place is stored in the project's own links (≤ 20).
3. **Given** an item page, **When** the owner links a project through **Relier à…**, **Then** the link is stored on the project, and both pages show it in « Liés ».
4. **Given** a linked entity that is deleted or unknown, **When** « Liés » renders, **Then** it shows « Élément supprimé » with a remove action (015 wording).
5. **Given** global search, **When** the owner types part of a project's name (any case or accents), **Then** the project appears in a « Projets » group and opens its page. The LinkPicker searches projects locally, offline.

---

### Edge Cases

- **Two devices, same day, offline**: both create the progress row with the **same id**, derived from the project and the day. The server merges them into one row, and per-field LWW decides the note and the removal ([research R3](research.md#r3--one-progress-per-project-per-day-deterministic-ids)).
- **Removed on one device, noted on another**: `deleted_at` and `note` merge independently. The day stays removed and keeps the note. Recording that day again restores it with the note.
- **Recorded on one device, removed on another later**: the later action wins (LWW on `deleted_at`). A device that has not pulled yet still shows the day as recorded until its next sync.
- **Around midnight**: a tap at 23:59 records that day. An « Annuler » after midnight removes that same entry. Aujourd'hui and the hub recompute when the date key changes.
- **Travel and time zones**: the day is the device's local calendar day at the time of the tap. The server accepts a day up to its UTC date + 1, so devices east of UTC are never rejected. Later than that is rejected as a future day.
- **Wrong device clock**: the date picker caps at the device's today. The server's « UTC date + 1 » bound stops far-future days. A day in the past is always accepted (projects can predate Muni).
- **Day correction**: a progress's day cannot be edited, because it is part of its identity. Moving it means « Retirer » plus recording the right day.
- **Project deleted while another device records progress offline**: after sync, the project is deleted (LWW) and the new progress is stored but hidden. Restoring the project brings it back.
- **Archived project**: it is excluded from Aujourd'hui. It stays in the list's « Archivés » section, in the history, the récap, the fil de vie, the réalisations, search and the picker.
- **Rename**: récap lines, the fil de vie, « Liés » and search show the current name (they read the project when displayed). Earned réalisation titles never change (015).
- **Duplicate names**: allowed. Projects are told apart by their link or their history. There is no merge feature.
- **Link edge cases**: only `http://` and `https://` are accepted, up to 2 048 characters, trimmed. A stored value that somehow fails `safeExternalUrl` renders as plain text, never as a link. The app never fetches a favicon, a preview or metadata.
- **Very long history**: a project with 1 000+ days renders 60 rows at a time with « Voir plus ». Counts are computed over all rows.
- **Older app tabs**: a tab still running the previous bundle knows nothing of the new stores and channel and ignores them. If it pulls a souvenir or réalisation carrying a `code_project` link, its memories pull fails until it reloads (same accepted rollout as 017's new link kinds). No data is lost: it cannot drop a link it never parsed ([research R12](research.md#r12--rollout-safety-migration-indexeddb-older-tabs)).
- **Sign-out with unsynced progress**: the existing pending-write count includes the new outboxes, so sign-out asks before wiping, as for every domain.
- **Orphan progress on the server** (a project row missing for that user): the push is rejected with a row error and nothing is written. A normal client always pushes the project first.
- **Achievements and removal**: removing a progress after a threshold was reached never takes the réalisation away (insert-only, 015 FR-021).

## Requirements *(mandatory)*

### Functional Requirements

**Projects**

- **FR-001**: The owner MUST be able to create a project with a **name** (required, 1–100 characters after trimming) and an optional **link**. Creating needs only the name and works offline.
- **FR-002**: The link MUST be one web address with the `http` or `https` scheme, at most 2 048 characters, stored trimmed. Any other value is rejected inline with « Ce lien doit commencer par https:// ou http:// ». It is shown as a plain link that opens in a new tab (`target="_blank"`, `rel="noopener noreferrer"`) only when tapped.
- **FR-003**: When the link is filled and the name is empty, the form SHOULD propose a name from the link's last path segment, parsed on the device with no network (`https://forge.example/someone/carnet` → « carnet »).
- **FR-004**: A project MUST NOT have a description, tags, a status, a start date or an import source (owner answers 1 and 7).
- **FR-005**: The owner MUST be able to rename a project and to change or clear its link.

**Progress (« Avancé aujourd'hui »)**

- **FR-006**: **Avancé aujourd'hui** MUST record a progress on the project for the device's local calendar day, in one tap, with no detail asked, offline included. The control then shows « ✓ Avancé aujourd'hui » (`aria-pressed="true"`), and a toast « Avancée notée pour « {projet} ». » offers **Annuler** for 5 s.
- **FR-007**: There MUST be at most one progress per project per calendar day, across all devices. The progress id is derived from the project id and the day ([data model](data-model.md#progress-id)). A tap on a day already recorded MUST add nothing and opens that day's note sheet instead.
- **FR-008**: **Hier** MUST record yesterday in one tap. **Autre jour…** MUST open a date picker whose latest day is today (no future day). Choosing a day already recorded opens its note.
- **FR-009**: A progress MAY carry a **note** (≤ 280 characters, trimmed; empty means none), added or edited through « + note » after recording or from its date row. The app MUST never ask for it.
- **FR-010**: Removing a progress (« Annuler » or « Retirer cette avancée ») MUST be a soft delete with undo. Recording the same day again MUST restore that entry, keeping its note. « Annuler » restores exactly the state before the tap: a tap that restored a removed entry is undone by removing it again.
- **FR-011**: The day of a progress MUST NOT be editable. A correction is a removal plus a new record.

**Remember when and how often**

- **FR-012**: The projects list MUST be sorted by last progress day, newest first. A project without progress uses its creation day, and ties are broken by name in French order. Each row shows « Dernière avancée : {relatif} » (« Ajouté {relatif} » when it has no progress) and, when today is recorded, a check indicator « Aujourd'hui ». *Amended 2026-12-17 by 024 (FR-013, FR-018): the last progress day and « Aujourd'hui » read the days of progress, realized ideas included; a project with open ideas adds a second line « {n} idée(s) · Prochaine : {titre} », cut with « … ».*
- **FR-013**: Relative days MUST use one shared helper (`formatDaysAgoFr`): « aujourd'hui », « hier », « il y a N jours » (2–6), then the date « le 3 déc. » (« le 24 déc. 2025 » in another year). It is the same helper as music practice's « Pratiqué … », already on `main` with these thresholds, so 020 follows them (amended 2026-12-11, T2004) ([research R8](research.md#r8--consistency-with-pratiqué-aujourdhui-and-what-to-share)).
- **FR-014**: The project page MUST show the name, the link, **Avancé aujourd'hui**, **Hier** and **Autre jour…**. It also shows the summary « {n} jours d'avancée, dont {m} ce mois-ci » with real plurals and « Tes avancées »: recorded days newest first, grouped by month, each with its date label and its note in Newsreader italic, 60 at a time.
- **FR-015**: Projets MUST NOT show a heatmap or calendar, send reminders or notifications, count streaks, or compare periods (owner answer 5; 009 tone).

**Tidy up**

- **FR-016**: The owner MUST be able to **archive** and **unarchive** a project from its page menu and its row actions. Archived projects leave the main list for a collapsed « Archivés · {n} » section at its bottom. They keep their history, still count in the récap and the réalisations, and are not shown on Aujourd'hui.
- **FR-017**: Deleting a project MUST be a soft delete with undo. Its progress stays stored but is hidden from every list, count, récap, « Ta semaine », fil de vie and réalisation evaluation until the project is restored. Earned réalisations stay (015 FR-021). *Amended 2026-12-17 by 024 (FR-020): the project's ideas are soft-deleted in the same gesture, and « Annuler » restores them with it (only the ones this deletion took).*
- **FR-018**: On the list, a swipe right MUST record today (or say « Déjà noté aujourd'hui »), a swipe left MUST delete with undo, and the row actions (long-press, or the focus-revealed **Actions** button) MUST offer « Avancé aujourd'hui », « Avancé hier », « Archiver » / « Désarchiver » and « Supprimer ». The row carries no button (016 ListRow rule).

**Sync, data, privacy**

- **FR-019**: Projects and progress MUST sync on their own channel (`/api/sync/code-projects/*`). They use per-field HLC LWW, soft deletes, per-row outboxes and per-user isolation. A local change not pushed yet MUST survive a pull, applied through `resolveRemoteRow`.
- **FR-020**: The server MUST scope every read and write to the session user and validate bounds and the link scheme. It MUST check that a progress id equals the derived id, that its project exists for that user (otherwise a row error is returned and nothing is written), and that its day is ≤ the server's UTC date + 1. A progress's `project_id` and `progress_on` are immutable.
- **FR-021**: The Postgres migration MUST be additive (two new tables, no change to existing tables or channels) and safe while the previous release still serves.
- **FR-022**: No project data, link or note MUST leave for a third party, from the browser or from the server. The link is never fetched: no metadata, favicon or preview (owner answer 2; rule X2).

**Pratiques and Aujourd'hui**

- **FR-023**: The Pratiques hub MUST list **Projets** one tap away, with its activity line: « Avancé aujourd'hui », else « Dernière avancée : {relatif} », else « Pas encore d'avancée » (projects without progress), else « Note tes projets de code ». The entry is defined in one place in `src/components/nav-config.ts`.
- **FR-024**: Aujourd'hui MUST show a « Projets » block after « En cours ». It lists up to 3 live, non-archived projects whose last progress (or creation, when they have none) is within the last 30 days, sorted by last progress. Each row has a secondary toggle **Avancé aujourd'hui** behaving as FR-006 and FR-007. The block is hidden when no project qualifies and for a new account. *Amended 2026-12-17 by 024 (FR-015, FR-019): « last progress » and the toggle's state read the days of progress, realized ideas included; a listed project with open ideas shows « Prochaine : {titre} » under its name. An archived project's ideas never show here.*
- **FR-025**: « Ta semaine » MUST gain a part counting the distinct projects with progress this récap week, with real plurals: « **1 projet** avancé », « **2 projets** avancés ». The part follows the existing three-part and closing rules, using that count.

**Récap, fil de vie, réalisations**

- **FR-026**: The récap MUST gain a « Code » domain. It shows one line per live progress in the period (title: the project name; subtitle: the note, or « Avancée »; link: the project). The section summary is « {n} jours de code » counting distinct days, plus « cette semaine », « ce mois-ci » or « cette année » for the current period. Day granularity reads « {n} projets avancés ».
- **FR-027**: Code progress MUST appear in the fil de vie as domain lines with a « Code » filter chip, and in the existing récap heatmap like every domain. A timeline filter stored before 020 that listed every domain known then is read as « Tout ».
- **FR-028**: Réalisations MUST gain two rules, evaluated locally with deterministic ids. `code_projects_added` gives « Premier projet de code noté » at 1 project. `code_progress_days` gives « {n} jours de code » at 10, 50, 100, 250 and 500 distinct days. They follow 015's celebration window (7 days, this device, one toast at a time, received ones silent). An ordinary tap MUST NOT celebrate.

**Links and search**

- **FR-029**: Souvenirs and manual réalisations MUST be able to link projects (kind `code_project`) through the LinkPicker « Projets » chip. These links are stored on the souvenir or réalisation.
- **FR-030**: A project MUST be able to link items (not shopping) and, once 017 is on `main`, people and places. These links are stored on the project (`links`, ≤ 20, unique), whichever page they were created from.
- **FR-031**: The project page MUST show « Liés » (016 `LinkedSection`) with **Relier à…**. Items, souvenirs, réalisations, people and places linked to a project MUST show it in their own « Liés ». Backlinks are computed locally and never stored twice.
- **FR-032**: Global search MUST find projects by name, ignoring case and accents, in a « Projets » group. The LinkPicker MUST search projects locally, offline.

**Language and accessibility**

- **FR-033**: Copy MUST be French with « tu » and stay calm. Nothing says « en retard », « depuis trop longtemps », « série », « manqué » or « tu dois ». The tone test covers the `codeProjects.` keys.
- **FR-034**: The one-tap control MUST be a toggle button with `aria-pressed` and an accessible name that includes the project where several appear (Aujourd'hui). Targets are ≥ 44 px. Swipes have a tap equivalent. Toasts use `role="status"`. The date input is labelled. The external link announces « (s'ouvre dans un nouvel onglet) ». AA contrast holds in both themes, including the new `--code` colour.

### Key Entities

- **Projet de code** (`code_project`, synced): a name, an optional link, optional typed `links` (items; people and places with 017), an archive flag, soft delete.
- **Avancée** (`code_progress`, synced): one per project per calendar day, with a derived id, the project, the day and an optional note. Soft-deleted when removed.
- **Dernière avancée, jours d'avancée** *(derived, never stored)*: the newest live progress day of a project, and its distinct-day counts.
- **Lien typé** (015/017 `{ kind, id }`): `code_project` as a target on souvenirs and réalisations; `item`, `person` and `place` as targets on a project.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Recording today's progress takes **1 tap** on the project page and on the Aujourd'hui block, **1 swipe** on a list row, and « Hier » takes **1 tap** (e2e counts the actions).
- **SC-002**: Creating a project with a name only takes **3 taps** plus typing from the Pratiques hub: Projets, Ajouter, Créer (e2e).
- **SC-003**: A second tap on a day already recorded creates **0** extra rows. Two devices recording the same project and day offline end with **exactly 1** row on the server and on both devices after syncing (unit, integration, e2e with two contexts).
- **SC-004**: Creating, viewing and syncing a project that has a link sends **0** requests to any host other than Muni's origin. The link's host is contacted only after the owner taps it (e2e request guard).
- **SC-005**: With the network cut, creating, recording (today, « Hier », a picked day), adding a note, archiving and deleting all survive a reload and reach the server at the next sync (e2e offline).
- **SC-006**: A tap's local write completes in **< 100 ms**. The list renders in **< 300 ms** offline with 50 projects and 5 000 progress entries, and a project page with 1 000 entries in **< 300 ms** (unit benchmark and e2e performance mark).
- **SC-007**: Isolation: user B can neither read, write nor attach progress to user A's projects (integration through the sync routes and PostgreSQL).
- **SC-008**: A month holding 15 progress entries on 2 projects over 12 distinct days shows « 12 jours de code ce mois-ci » in the récap. A week with 3 entries on 2 projects shows « **2 projets** avancés » in « Ta semaine » (unit and e2e).
- **SC-009**: The 10th distinct day earns exactly **one** « 10 jours de code », celebrated once. A re-evaluation or a second device adds **0** rows, and ordinary taps show **0** celebrations (unit and e2e).
- **SC-010**: The `codeProjects.` keys contain **0** tone-deny words, and every count uses real French plurals (i18n and tone tests).
- **SC-011**: A souvenir linked to a project appears in the project's « Liés » and the project in the souvenir's, on a second device after one sync (e2e).
- **SC-012**: The migration applies and rolls back cleanly, and the previous release's routes keep answering with the new tables present (integration).

## Assumptions

- The « Pratiques » navigation branch is on `main` before 020's US4 tasks (T2040–T2044). The other phases do not need it.
- 016 Liés and LinkPicker, 015 réalisations and the 011 récap contributors are on `main` (they are).
- One owner, up to about 50 projects and a few thousand progress entries in total.
- The device's local calendar day is the day of a tap, as for music practice.
- French UI terms: **Projets**, **Projet de code**, **Avancé aujourd'hui**, **Hier**, **Autre jour…**, **+ note**, **Tes avancées**, **Dernière avancée**, **Archiver**, **Archivés**, **jours de code**.

## Out of Scope (v1)

- Metadata fetched from a forge (stars, last commit, language), favicons, link previews (owner answer 2).
- Importing repositories from a forge (owner answer 7).
- Description, tags, status, start date (owner answer 1).
- Heatmap or calendar in Projets, streaks, reminders, notifications (owner answer 5).
- Several progress entries per day, durations or time tracking.
- Commit or editor integration that records progress automatically.
- A `code` goal metric in Objectifs (older clients reject an unknown metric; a later spec can add it).
- A « Projet » chip in quick add (projects are created rarely; the one-tap progress is the frequent capture).
- Project ↔ project links, sharing projects, collaborators.
- Links to people and places before 017 is on `main`.

## References

- [016 Refonte « Aube »](../016-refonte-aube/spec.md): Aujourd'hui, ListRow, Liés, LinkPicker
- [015 Souvenirs & progression](../015-memories-growth/spec.md): souvenir links, réalisations, fil de vie
- [011 Récap](../011-periodic-recap/spec.md): récap contributors
- [012 Pratique musicale](../012-music-practice/spec.md): practice logs, `practicedAt`
- [017 Personnes & Lieux](../017-personnes-lieux/spec.md): typed links, canonical owner
- [Constitution](../../.specify/memory/constitution.md)
