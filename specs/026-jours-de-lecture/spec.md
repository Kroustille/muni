# Feature Specification: Jours de lecture — « J'ai lu aujourd'hui »

**Feature directory**: `specs/026-jours-de-lecture/`

**Feature Branch**: `026-jours-de-lecture`

**Created**: 2026-12-22

**Status**: Built on 2026-12-22 (« Construite »): it is live, and the owner confirmed the rollout check T2647 the same day. The owner locked the product decisions on **2026-12-22** ([Clarifications](#clarifications)) and accepted every proposal of the former open points the same day ([Accepted proposals](#accepted-proposals)): they are locked too. See the [plan](plan.md) and the [tasks](tasks.md).

**Deviations kept from the build**: at an equal stamp a removal wins over a record, in the merge itself; on the first opening of a device that already holds books, keeping the past waits 2 s, and so does its first sync (a second sync is then scheduled when days were kept, and suggestions read the books' stamps meanwhile); emptying a book's page field clears the page instead of saving 0, and leaving an empty field saves nothing; picking today in « Autre jour… » behaves like the button (same toast, the book moves to « En cours »); « Voir plus » adds 30 days at a time after the first 10; « Annuler » of a mark leaves the status alone if it is no longer « En cours ». Accepted limits: a status « Annuler » on the account's update day can lose or add that one day on `/books/insights`, and marking a day that only `/books/insights` showed, then « Annuler », removes it there too.

If the change needs a schema migration, it takes the **next free migration number at merge time** (**0033** today, after 025's 0032). If an IndexedDB store is needed, it takes the next IndexedDB version (**14** today; the code is at 13).

**Input**: The owner, in their words: « J'aimerais un moyen de pouvoir indiquer que j'ai lu aujourd'hui. »

**Depends on**: **001** foundation (offline store, per-field HLC LWW, soft delete and undo); **002** books (statuses, pages read, `/books/insights`); **011** and **015** (« Ta semaine » data, Fil de vie, goals, réalisations); **016** « Aube » (Aujourd'hui tiles, the fiche's read view, « Terminé quand ? », toasts, 44 px targets); **020** (« Avancé aujourd'hui »: the same gesture and wording); **023** (an older build can run until it reloads).

**Used by**: [027 — Le Récap dans le Fil de vie](../027-recap-fil-de-vie/spec.md), whose squares and summary count reading days. **026 can ship alone**, and so can 027. Building 026 first is better: the days start to add up at once.

**Amends**:

| Spec item | What 026 changes |
|---|---|
| 002 Q&A « reading activity », FR-D02, US11, `contracts/book-insights-ui.md` | A reading day is now something the owner **records** (a tap or a page change), or the day a book was finished. A status change alone no longer makes one. Past activity stays (FR-019 to FR-022). |
| 011 Out of scope (« reading activity days that are not finished read ») | Reading days become visible outside `/books/insights`: « Ta semaine » and the Fil de vie here, the squares and the summary in 027. |
| 014 book suggestions (« resume_reading », 14 days without activity) | « Activity » includes the recorded reading days (FR-023). |
| 015 FR-007 and the Fil de vie « Livres » chip | The thread gains a slim « Lecture » line (FR-015). |
| 016 US7, FR-041, ui-routes « Aujourd'hui » (« En cours » tiles) | A book tile is no longer one single link: it holds a link **and** a button (FR-006). |
| 016 FR-042, ui-routes « Ta semaine » | A new part « **{n} jours** de lecture » (FR-017). |
| 016 fiche (book read view) | A « J'ai lu aujourd'hui » button and a « Jours de lecture » section (FR-007, FR-008). |

## Clarifications

### Session 2026-12-22 (the owner, locked)

| # | Topic | Decision |
|---|---|---|
| 1 | **The gesture** | **One tap** records « I read this book today ». The page reached is **optional**. **Changing the page** of a book also records that day by itself. |
| 2 | **Always a book** | A reading day always belongs to **a book of the library**. There is no « autre lecture ». |
| 3 | **Where** | On **each in-progress book's tile on Aujourd'hui** and in **the book's fiche**. The fiche also lets the owner **correct a past day**. **Not in quick add.** |

### What exists today (checked in the code, 2026-12-22)

- Reading days are **derived** from field stamps (`reading-activity.ts`): the last change of the status, of the pages, and of « Lu ». A stamp keeps only the **latest** change, so a book read on 20 evenings tells one or two days. That is why a real record is needed.
- **Any** status stamp counts, « À lire » and « En pause » included. Leaving « En cours » or « En pause » clears the page, and that also stamps the pages.
- `/books/insights` shows « Série actuelle : {n} jours » only when today is active, and a one-colour yearly grid. 014 reads the same days to suggest a book left for 14 days.
- Book goals (015), the year goal (002) and the réalisation `books_read` count events of the `book` domain. **Reading days must not become such events**, or « Lire 12 livres » would count evenings (FR-018).
- Recipes' `cookedDates` only ever **grow** (merged as a union, a cook is never removed). Reading days must be removable, so 020's model fits better: one record per book and day, with an identity derived from both.

### Interpretation (follows from the answers; the owner can veto any line)

- **A reading day** is a pair (book, calendar day). It happened or it did not: no duration, no session, no count of pages read.
- **The day** is the Europe/Paris calendar day, as for the reading statistics, the récap and Aujourd'hui.
- **The page of a day** is the last page known on that day. It is a memory (« mercredi 16 décembre · p. 212 »), not a measure.
- **Any page change counts**, up or down, from the fiche's − / + or number field and from the edit form. Clearing the page because the status changed does not.

*Amended by [028](../028-edition-directe/spec.md), 2026-12-23: a book has no edit form: the page read is changed on its fiche only (− / + or the number). FR-003 stays as it is; the same holds for US1 scenario 4.*

## User Scenarios & Testing

### User Story 1 — « J'ai lu aujourd'hui », in one tap (Priority: P1)

In the evening, the owner opens Aujourd'hui. Under « En cours », the « Le Nom de la rose » tile has a button **J'ai lu aujourd'hui**. They tap it: it becomes « ✓ Lu aujourd'hui », and a toast says « Lecture notée pour « Le Nom de la rose ». » with « Annuler ». They tap « ✓ Lu aujourd'hui »: a small sheet « Où en es-tu ? » lets them type « 212 », if they want to.

**Why this priority**: this is the request.

**Independent test**: offline, with two books and a series in progress, tap the button on one book: one reading day exists for that book today, the tile did not open the fiche, no network request was made. Tap again: no second day. « Annuler » removes it.

**Acceptance scenarios**:

1. **Given** a book « En cours » on Aujourd'hui, **When** the owner taps « J'ai lu aujourd'hui », **Then** today is recorded for that book, the button reads « ✓ Lu aujourd'hui », and the toast offers « Annuler », which removes exactly that day.
2. **Given** a day already recorded, **When** the owner taps « ✓ Lu aujourd'hui », **Then** nothing is added or removed: the sheet « Où en es-tu ? » opens, with an optional page and « Retirer ce jour ».
3. **Given** the tile, **When** the owner taps anywhere but the button, **Then** the fiche opens, as today. A series tile has no such button.
4. **Given** the fiche of a book « En cours », **When** the owner changes the page (− / +, typing, or the edit form), **Then** today is recorded with that page, with no extra tap or toast, and the button reads « ✓ Lu aujourd'hui ». Ten taps on + make one day.
5. **Given** the fiche of a book « À lire » or « En pause », **When** the owner taps « J'ai lu aujourd'hui », **Then** the book also moves to « En cours », the toast says « Lecture notée. « Dune » est en cours. », and « Annuler » restores both.
6. **Given** the day changes while the app is open, **When** the date rolls over, **Then** the buttons are ready for the new day.

*Amended by [028](../028-edition-directe/spec.md), 2026-12-23: in scenario 4, « or the edit form » goes.*

---

### User Story 2 — See and correct my reading days (Priority: P1)

The owner forgot to mark last night. In the fiche, under « Jours de lecture », they tap **Hier**: done. For Saturday, they tap **Autre jour…** and pick it. A day marked by mistake leaves with « Retirer ce jour ».

**Why this priority**: the owner asked to correct a past day, and forgetting to mark is the normal case.

**Independent test**: record « Hier », then a day 10 days ago; try tomorrow (impossible); pick yesterday again (nothing added). Remove the older day, undo, remove again. Reload offline: one day is left.

**Acceptance scenarios**:

1. **Given** the fiche, **When** the book has reading days, **Then** « Jours de lecture » lists them newest first, grouped by month, each with its page when known (« mercredi 16 décembre · p. 212 »), under « {n} jours de lecture ».
2. **Given** the section, **When** the owner taps « Hier », or picks a day with « Autre jour… », **Then** that day is recorded with « Annuler ». Future days cannot be picked. A day already recorded is left as it is, and Muni says « Déjà noté. ».
3. **Given** a day in the list, **When** the owner chooses « Retirer ce jour », **Then** it leaves everywhere, with « Annuler ». This also works for a day a page change recorded; **the book's page does not change**.
4. **Given** the day the book was finished, **When** the list shows it, **Then** it reads « Terminé » and has no « Retirer ce jour »: it follows « Terminé quand ? ».
5. **Given** a past day is added, **When** it is saved, **Then** the book's status and page stay as they are.

---

### User Story 3 — My reading shows where I look back (Priority: P2)

« Ta semaine » reads « 1 livre terminé, **5 jours** de lecture et 2 séances de sport. ». In the Fil de vie, each evening shows a slim line « Lecture · Le Nom de la rose · p. 212 ». `/books/insights` shows the real days at last.

**Why this priority**: noting a day is worth it because it comes back later.

**Independent test**: seed 5 days on one book and 2 on another, one day shared, and a finished book. Check « Ta semaine », the thread and `/books/insights`. The goal « Lire 12 livres » and « {n} livres lus » do not move.

**Acceptance scenarios**:

1. **Given** reading on 5 distinct days this week, two books on one of them, **When** « Ta semaine » shows, **Then** it can say « **5 jours** de lecture » (days, not books), within its three-part rule.
2. **Given** a day with two books read, **When** the thread shows it, **Then** there is one slim line per book, after that day's other lines, under the « Livres » chip.
3. **Given** a book finished on a day it was also read, **When** the thread shows it, **Then** only « Livre terminé » shows for that book, and it counts **once**.
4. **Given** the owner did not read yesterday, **When** any screen shows, **Then** nothing says so: no reminder, no lost streak, no « 0 jour ».

---

### User Story 4 — Nothing from before is lost (Priority: P2)

After the update, `/books/insights` still shows every day it showed the day before. The iPad, still on the older build, changes a page: that evening counts too.

**Acceptance scenarios**:

1. **Given** the days `/books/insights` showed before the update, **When** 026 opens for the first time, **Then** they all still show.
2. **Given** a past day known only from the stamp of a page, **When** the owner later marks a new day on that book, **Then** the past day is still there.
3. **Given** an older build that changes a page, **When** a 026 device syncs it, **Then** that day counts as a reading day, unless the owner removed it.

### Edge cases

- **Two devices offline, different days**: both days survive the sync. **Same book, same day**: one day.
- **Removed on one device, recorded on another**: the later gesture wins.
- **A page changed again after its day was removed**: the day comes back. It is a new gesture.
- **Marked by mistake just after midnight**: « Hier » and « Retirer ce jour » fix it.
- **More than four books in progress**: Aujourd'hui keeps its four tiles (016). The others are marked from their fiche. A tap never reorders the tiles under the finger.
- **A deleted book**: its days disappear everywhere, and come back when it is restored.
- **A finished book, read again**: the button is there and leaves the book « Lu », with its finish day. Setting it back to « En cours » clears the finish day, as today; the reading days stay.
- **A book finished on an unknown day** (« Je ne sais plus »): no reading day comes from the finish.
- **An old book catalogued as « Lu » on a past day**: the finish day alone is told, never today.
- **Days before the book was added to Muni** can be picked.

## Requirements

### Functional requirements

**Recording**

- **FR-001**: Muni MUST record a **reading day**: a book, a calendar day, and optionally the page reached. There is at most one per book and day. The day MUST never be in the future.
- **FR-002**: One tap on « J'ai lu aujourd'hui » MUST record today, saved on the device at once, and show the toast with « Annuler ».
- **FR-003**: Saving a new, non-empty page on a book MUST record today with that page, silently. A page cleared by a status change MUST NOT record anything.
- **FR-004**: On a book « À lire » or « En pause », marking **today** with the button MUST also set « En cours », in one gesture that « Annuler » undoes as a whole. Marking a past day, or marking a « Lu » book, MUST NOT change the status.
- **FR-005**: A tap on a day already recorded MUST NOT add or remove it. It opens « Où en es-tu ? »: an optional page (saved as the book's page when the book is « En cours » or « En pause », with today's rules), and « Retirer ce jour ». Muni MUST never open this sheet by itself.

**Where**

- **FR-006**: Each book tile of « En cours » MUST show the button **beside** the link, never inside it, at least 44 × 44 px, with its state readable without colour (« ✓ », `aria-pressed`) and the accessible name « J'ai lu aujourd'hui : {titre} ». Series and workout tiles do not change.
- **FR-007**: The fiche's read view MUST show the same button for every status.

  *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: the button is there until the book is « Lu ». A day already marked stays in « Jours de lecture », where « Hier » and « Autre jour… » still add days.*

- **FR-008**: The fiche MUST show « Jours de lecture » (User Story 2): the count, the days by month, « Hier », « Autre jour… » and « Retirer ce jour ». It shows the latest 10 days, then « Voir plus ». Without any day, only « Hier » and « Autre jour… » show, with no « 0 jour ».
- **FR-009**: Quick add MUST NOT offer reading days.
- **FR-010**: Marking a book MUST count as touching it for the order of the « En cours » tiles, from the next opening of Aujourd'hui.

**Removing and finishing**

- **FR-011**: Removing a day MUST be a soft delete with undo, whatever recorded it, and MUST NOT change the book's page or status.
- **FR-012**: The day a book was finished (« Terminé quand ? », or the legacy day 011 uses) MUST count as a reading day **without being recorded**. It follows the finish day when that changes.

  *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: on the fiche, the finish day is changed by touching « Lu le … » in the header; « Terminé quand ? » shows only right after « Lu ».*

- **FR-013**: For one book and one day, the finish and the reading day MUST count **once** in every total, and show as « Livre terminé ».
- **FR-014**: Marking a day MUST NOT celebrate, and no réalisation counts reading days.

**Looking back**

- **FR-015**: The Fil de vie MUST show one slim line per book and reading day: « Lecture », the title, the page when known, opening the fiche. It sits after the day's other lines and belongs to the « Livres » chip.
- **FR-016**: Totals in words MUST count **distinct days**, two books on one day being one day: « {n} jour(s) de lecture ». The part is left out when the only reading days are finish days, so « 1 livre terminé » is never followed by « 1 jour de lecture » for the same evening.
- **FR-017**: « Ta semaine » MUST gain that part after « livre(s) terminé(s) », under its existing rules (three parts at most, no comparison).
- **FR-018**: Reading days MUST NOT count as books read: goals, the year goal, `books_read`, the statistics by month and the « Livres lus » figures do not change.

**Statistics and the past**

- **FR-019**: `/books/insights` (grid, « Série actuelle », « Plus longue série ») MUST read the reading days, finish days included.
- **FR-020**: Once, when 026 first runs on the account, the days the stamps still tell about real reading (the last page change of a book that has a page, and the day an « En cours » book was started) MUST be kept as reading days, so later changes no longer erase them. This MUST be safe to run on several devices, and MUST NOT bring back a removed day.
- **FR-021**: The other days the old rule told before the update (moves to « À lire » or « En pause ») MUST keep showing on `/books/insights`, and nowhere else: they are not reading, so they get no thread line and no square. After the update, a status change alone MUST NOT make a reading day.
- **FR-022**: A page change made by an older build MUST count as a reading day once synced. The later gesture wins: a day removed **after** that change stays removed. An older build MUST keep working without errors while 026 devices sync.
- **FR-023**: 014's book suggestion MUST measure « 14 days without reading » from the last reading day.
- **FR-024**: A streak MUST only ever be shown when it exists. While today is not marked, « Série actuelle » counts up to yesterday. When it ends, the line disappears; nothing announces it, on any screen.

**Offline and sync**

- **FR-025**: Everything here MUST work offline and converge after sync, as in the edge cases. The same book and day MUST be one record on every device. _(Storage is the plan's choice; it must allow removal, unlike `cookedDates`.)_

### Key entities

- **Reading day**: a book, a calendar day (its identity, never changed), an optional page reached, removable and restorable. Per user, synced.
- **Finish day** (existing): counts as a reading day of its book, derived, never stored as one.

## Success Criteria

- **SC-001**: From the opening of Aujourd'hui, marking a book in progress takes **one tap**, offline, with the new state on screen within **100 ms** at 4× CPU.
- **SC-002**: Marking last night from the fiche takes **one tap** (« Hier »); any other past day takes at most **three**.
- **SC-003**: In a property test over mark, change page, remove, undo and finish on two offline devices, both end with the same days, no day is lost or doubled, and no removed day comes back without a new gesture.
- **SC-004**: **100 %** of the days `/books/insights` showed before the update still show after it.
- **SC-005**: On a seeded library, every goal, réalisation and « livres lus » figure is **identical** with and without 300 reading days.
- **SC-006**: Aujourd'hui stays under **1 s** offline at 4× CPU (016 SC-010) with 2 000 reading days.
- **SC-007**: At 320 px and at 200 % text, every tile shows its whole title area and its whole button, and axe reports no serious violation, in light and dark.
- **SC-008**: Every string passes the 009 tone check: « tu », no lost streak, no « tu n'as pas lu ».

## Accepted proposals

The former open points. The owner accepted them all on **2026-12-22** (« OK pour tout »). They are written into the requirements.

| # | Question | Decision |
|---|---|---|
| P1 | **An already-marked day, and undoing it** | « ✓ Lu aujourd'hui ». « Annuler » right after the tap; later, a second tap opens « Où en es-tu ? » with « Retirer ce jour ». A second tap never removes by itself (as « Avancé aujourd'hui »). |
| P2 | **« À lire » or « En pause » books** | Marking **today** moves them to « En cours », undone by the same « Annuler ». A past day changes nothing else. |
| P3 | **Which past days** | Any past day, from « Hier » or a date picker. No future day. A past day asks for no page. |
| P4 | **A day recorded by a page change** | Removable like any other; the page stays. |
| P5 | **Finishing a book** | The finish day is a reading day by itself, and the same book counts **once** that day. |
| P6 | **Reading a finished book again** | The button stays in its fiche; the book stays « Lu » until the owner says otherwise. |
| P7 | **Not flooding** | One slim line per book and day in the thread; « {n} jours de lecture » in « Ta semaine » and in 027's summary. |
| P8 | **Streaks** | Only on `/books/insights`, never announced as lost; the current one still shows in the morning before today is marked. |
| P9 | **Past status changes** (found in the code) | Today, putting a book in « À lire » or « En pause » lights a reading day. Keep those already shown on `/books/insights`; from now on, a status change alone is not reading. |

## Assumptions

- The owner reads one to three books at a time, and marks most days in the evening on the installed iPhone PWA.
- A few hundred reading days a year; 2 000 is the stress case.
- French UI terms: **J'ai lu aujourd'hui**, **Lu aujourd'hui**, **Jours de lecture**, **Lecture**, **Hier**, **Autre jour…**, **Retirer ce jour**, **Où en es-tu ?**, **Déjà noté.**

## Out of scope

- Reading without a book of the library (magazines, articles).
- Duration, a timer, pages per day, reading speed, a daily goal, reminders.
- A note per reading day; notes and quotes stay on the book.
- Reading days in quick add, in goals or as réalisations.
- Keeping several finish days for a book read again.
- The same gesture for series, music or anything else.
- The squares and the summary (027).
