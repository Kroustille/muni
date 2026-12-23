# Feature Specification: Tout se modifie dans la fiche — édition directe

**Feature directory**: `specs/028-edition-directe/`

**Feature Branch**: `028-edition-directe`

**Created**: 2026-12-22

**Status**: Stage 1 (souvenirs) live since 2026-12-23; stages 2 (books, films, series, citations), 3 (recipes, courses, ideas, artists, tracks), 4 (goals, réalisations, people, places), 5 (code projects, compositions and their sessions, DJ sets, learned pieces, music exercises) and 6 (plants, potager, séances and workouts, reading goal) live since 2026-12-23: every stage is built. Left: the owner's checks on the phone (T2841, T2868, T2878, T2884, T2891, T2899). The owner locked seven product decisions on **2026-12-22** ([Clarifications](#clarifications)). The owner accepted the ten proposals of the former open points the same day ([Accepted proposals](#accepted-proposals)): they are locked too. The [plan](plan.md) and the [tasks](tasks.md) exist (**2026-12-22**). Stage 3 (recipes, shopping lines, artists, tracks, ideas) was built on 2026-12-23: no item page has « Modifier » any more.

No schema migration and no new synced data are expected. Unfinished texts are kept on the device only (FR-024); if they need an IndexedDB store, it takes the next version at merge time (**15** today; the code is at 14).

**Input**: The owner, in their words: « Pourquoi sur un souvenir il y a des champs dans la fiche en elle-même et des champs dans modifier ? » Then: « Oui je veux changer ça et uniformiser l'édition en pensant à faire en sorte que ça soit simple, intuitif et rapide. On peut sûrement enlever la popup modifier pour pouvoir le faire directement dans la fiche ? »

**Depends on**: **001** (offline store, per-field last-write-wins, soft delete), **015** (souvenirs, goals, réalisations), **016** « Aube » (read view, sheets, toasts, 44 px), **017** (people, places), **019** (workouts), **020**, **021**, **022**, **024**, **025**, **026** (pages this spec edits).

**Relation with [027](../027-recap-fil-de-vie/spec.md)**: no conflict. 027 changes the Fil de vie page (`/souvenirs`) and never mentions a souvenir's own page (`/souvenirs/[id]`). Either can land first.

**Amends** (the older specs are edited at build time, each with the stage that needs it):

| Spec item | What 028 changes |
|---|---|
| 016 FR-032 | The page still opens for reading. It is now the only mode. |
| 016 FR-033 (list of single-field writes in read mode) | Extended to **every** editable field. The list goes; the table of [FR-040](#per-page) replaces it. |
| 016 FR-034, US6 scenarios 3 and 4, the unsaved-changes edge case, ui-routes « Edit mode » | « Modifier », the full form, the sticky Annuler / Enregistrer bar and « Abandonner les modifications ? » go. `?edit=1` opens the page (FR-036). |
| 016 FR-009, ui-routes (« hidden in edit mode ») | The bottom bar is hidden while a text is being edited on a phone, and while a sheet is open. |
| 016 research R9 | « Edit-in-place everywhere » is no longer rejected. [Why](#why-016-said-no-and-what-changed). |
| 016 ui-routes « Read mode » (order, Informations) | « Rangement » and the « + » line are added. « Informations » keeps catalog facts only (FR-041). |
| 017 FR-007, research R6, ui-routes « LinkPicker additions » | « Relier à… » on an item makes simple links. « Conseillé par » and « Prêté à » are set on their own line only (FR-019). |
| 017 FR-014, US2 (« In edit mode… », scenario 5), ui-routes « Person page », « Person field » | Name and note are edited on the page. « Modifier » leaves « ⋯ ». A person is picked in a small sheet, and typed text alone never creates one. |
| 017 ui-routes « Souvenir detail » | « Ajouter quelqu'un » and « Ajouter un lieu » become « + Avec » and « + Lieu » when empty, « Changer » when filled. |
| 018 FR-002, FR-005, FR-008, ui-routes « Book edit form » | « Pas encore chez moi » and « Conseillé par » are set on the page. The line « Conseillé par {nom} » under the author is used on every type that has it. |
| 019 FR-006, FR-028, ui-routes (workout « ⋯ ») | A finished workout keeps « Modifier » then « OK » for sets, exercises and date. Its title and notes are edited directly; « Renommer » leaves the menu. |
| 019 FR-017 (title saved 400 ms after the last key) | The séance title is saved when leaving it, as everywhere. Its « no batch Enregistrer » becomes the rule of the whole app. |
| 020 US2 scenario 3, US3 scenario 1, ui-routes (project sheet, day note) | Name, link and day notes are edited on the page. « Modifier » leaves « ⋯ ». The sheet stays for « Nouveau projet ». |
| 021 US2 scenarios 8 and 9, FR-016, ui-routes « Edit mode » | The idea's text is edited where it is read. No « Enregistrer », no guard. FR-012 (never empty) and FR-014 (title and text together) stay. |
| 022 US1 scenarios 8 and 10 (« Sorti », « ⋯ »), FR-009, FR-029, FR-031, SC-001, ui-routes | « Renommer », « Prochaine séance · Modifier », « Terminée le … · Modifier » and « Détails » become direct edits. The release date and a session save without « Enregistrer ». |
| 025 FR-025 (« and the edit form ») | The edit form goes. Quantity and unit keep their controls. An empty précision becomes « + Précision », a filled one a text to touch. |
| 026 US1 scenario 4, Interpretation (« the edit form ») | The page read is changed on the fiche only. FR-003 stays as it is. |
| 026 FR-007 (« the same button for every status ») | Not on a « Lu » book. « Jours de lecture » stays, with « Hier » and « Autre jour… ». |
| 015 ui-routes (« detail/edit »), US1 | A souvenir, a goal and a manual réalisation are edited on their page. |
| `docs/design-specification.md` §§ 3.4, 8, 9, 10 | The « Detail » row, « edit mode » in the action-colour rule, a new « Champ direct » component, one label « Annuler » for every undo. |

## Clarifications

### Session 2026-12-22 (the owner, locked)

| # | Topic | Decision |
|---|---|---|
| 1 | **Which pages** | **Every detail page, by stages**, with one rule for the whole app. Souvenirs first, then books, films, recipes, ideas (and the other list items), then the rest. Each stage ships on its own. |
| 2 | **Gesture** | **Touch the text to edit it**, in place. The page stays made for reading: no frame around each field, no pencil per field, no permanent form. |
| 3 | **Saving** | **At once**: a choice on the tap, a text when leaving it. No « Enregistrer ». An « Annuler » shows for a few seconds. |
| 4 | **Empty fields** | **Grouped in one line of small buttons** (« + Humeur », « + Lieu », « + Avec »). A tap opens the field in place. |
| 5 | **Fields that need a choice** | A date, a person, a place, a loan: a **small bottom sheet with that one choice**, saved as soon as it is made. The large « Modifier » form goes. |
| 6 | **Fields that cannot be edited today** | Unlock the **titles only** (DJ set, learning piece, music exercise). Catalog information (year, genres, page count, publisher, synopsis, ISBN) stays read-only. |
| 7 | **Finished workout** | Keeps its protection (« Modifier » then « OK ») for its sets, exercises and date. Its title and note are edited directly. |

### What exists today (checked in the code, 2026-12-22)

- « Changer le titre » has **six forms**: an always-open field (plant, culture, séance), a full form (items, goal), a « Modifier » sheet (souvenir, réalisation), « ⋯ » then a sheet (person, place, project, composition), a mode of the same page (finished workout), and no way at all (DJ set, learning piece, music exercise).
- On a souvenir, Avec, Où and Liés are edited both on the page (saved at once) and in « Modifier » (saved on « Enregistrer »). A shopping item's form holds one field the page does not have: its name.
- Closing any sheet that has an « Enregistrer » **silently drops the typed text**. Only the item form and the idea editor ask first.
- Some text fields already save on leaving. All but the séance title lose the text when the app is killed, and a plant's sync replaces text being typed.
- `maxlength` cuts a pasted text that is too long, without a word.

### Interpretation (follows from the answers; the owner can veto any line)

- **« Leaving » a text** is anything that ends the typing: the keyboard's validation key on a one-line text, « OK », Échap, a tap elsewhere, « retour », another page, the app going to the background. **All of them save.** Nothing is ever dropped because of the way out.
- **Two places** means two places **on the same page**. A swipe on a list row or a status in quick add is another screen: they stay.
- **« Finished workout: its note »**: a workout has no note of its own in the code. It has a « Note du jour » **per exercise**, and a recovery note asked once, at the end. The decision applies to the « Note du jour » (P10).
- **« Catalog information stays read-only »** is about what no page edits today. A track's album and year are edited today, so they stay editable (P9).
- **An automatic réalisation** stays read-only: Muni wrote it.

### Why 016 said no, and what changed

016 R9 rejected « Edit-in-place everywhere » for three reasons:

| 016's reason | Answer of 028 |
|---|---|
| It gave a **2,168 px form** without a title or a cover. | That page showed every field, always open. Here an empty field takes no room (one « + » line for all of them), a filled one looks like text, and only one is open at a time. SC-006 measures it. |
| **Autosave on every key** surprises. | A text is saved once, when leaving it, and « Annuler » brings the old one back. Nothing is saved while typing, except a safety copy on the device. |
| It lost the **explicit save status** users and tests rely on. | Each save says so in a toast (`role="status"`), with « Annuler ». |

Since then the read view gained quantities, reading days, episodes and links that save at once, so the two save models now live side by side. That is the owner's question.

## User Scenarios & Testing

### User Story 1 — Change a text where I read it (Priority: P1)

The owner rereads « Dîner chez Lea » and sees the missing accent. They touch the title: the cursor is there, in the same type, at the same place, and the keyboard is up. They fix it and tap elsewhere. « Titre modifié » shows with « Annuler ». They touch the story, add a sentence, tap « OK ».

**Why this priority**: this is the request.

**Independent test**: offline, on a seeded souvenir, change the title, then the story. No « Modifier », no « Enregistrer », no sheet. Reload: both are kept. « Annuler » after each gives the exact previous text back.

**Acceptance scenarios**:

1. **Given** a page, **When** the owner touches an editable text, **Then** it becomes a field at the same place and size, with the cursor near the touched word, and the rest of the page does not move.
2. **Given** a one-line text being edited, **When** the owner presses the keyboard's validation key or taps elsewhere, **Then** it is saved and « Titre modifié · Annuler » shows for 5 s.
3. **Given** a long text, **When** it is being edited, **Then** Return adds a line, the field grows with the text, and a quiet « OK » under it ends the typing.
4. **Given** a text opened by mistake, **When** the owner leaves it unchanged, **Then** nothing is written and no toast shows.
5. **Given** the owner scrolls or selects words, **When** the finger or the mouse ends on a text, **Then** nothing opens.
6. **Given** a title emptied, **When** the owner leaves it, **Then** the previous one is back, with « Il faut un titre : l'ancien est revenu. ».

---

### User Story 2 — Add what is missing, without a form (Priority: P1)

Under the story, one line reads « + Humeur · + Avec · + Lieu ». The owner taps « + Humeur »: the eight moods show right there. They tap « Joyeux »: it joins the header, and « + Humeur » leaves the line.

**Independent test**: a souvenir with only a title and a date. Fill each field from the line. Each button leaves once its field is filled, and comes back when it is emptied. When everything is filled, the line is gone.

**Acceptance scenarios**:

1. **Given** empty fields, **When** the page shows, **Then** they appear only as « + » buttons, in one group, in the order of FR-040.
2. **Given** « + Humeur », **When** tapped, **Then** the choices open in place. A choice saves and closes them.
3. **Given** a field opened from the line and left empty, **When** the owner leaves it, **Then** the button is back and nothing was written.
4. **Given** a mood is set, **When** the owner touches it, **Then** the same choices open, and tapping the current one removes it.

---

### User Story 3 — Pick a day, a person, a loan in a small sheet (Priority: P1)

The owner touches « dimanche 20 décembre ». A small sheet « Date » offers « Aujourd'hui », « Hier » and « Autre jour… ». They tap « Hier »: the sheet closes, the date is changed, « Annuler » is there.

**Independent test**: change a souvenir's date in two taps. Lend a book in two taps when the person exists. Close each sheet without choosing: nothing changed.

**Acceptance scenarios**:

1. **Given** a sheet with one choice, **When** the owner chooses, **Then** it is saved and the sheet closes. There is no « Enregistrer ».
2. **Given** « Conseillé par », **When** the owner types « Cam » and closes the sheet, **Then** no person is created and nothing changes. Only a tap on a name, or on « Nouvelle personne « Cam » », sets it.
3. **Given** « + Prêté à », **When** the owner picks Léa, **Then** the loan is saved from today at once. The sheet stays open on « Depuis le », which can be changed or left.
4. **Given** people on a souvenir, **When** the owner touches « Camille », **Then** her page opens, as today. « Changer », at the end of the row, opens the picker.

---

### User Story 4 — Never lose a word (Priority: P1)

The owner is writing an evening's story on the iPhone. A call comes, iOS closes Muni. They reopen the souvenir: their words are there.

**Independent test**: type 300 characters, then in turn: press back, tap a link, put the app in the background, kill the tab, receive a sync that changes the same text. Reopen the page each time: the 300 characters are there.

**Acceptance scenarios**:

1. **Given** a text being typed, **When** the owner leaves the page in any way, **Then** it is saved, and « Annuler » shows on the page they reach.
2. **Given** a text being typed, **When** a sync brings another version of it, **Then** the typed text stays on screen untouched. On leaving, it is saved; the toast adds « Ce texte avait aussi changé ailleurs. », and « Annuler » brings **that other version** back.
3. **Given** the app was killed while typing, **When** Muni opens again, **Then** the words are saved in their field. If the field changed in between, the page keeps the newer text and offers « Tu avais commencé à écrire ici. » with « Reprendre » and « Oublier ».
4. **Given** a text over its limit, **When** the owner leaves it, **Then** nothing is cut: the message says the limit, the field stays open, and leaving the page keeps the words as in scenario 3.

---

### User Story 5 — A book with many settings still reads like a page (Priority: P2)

« Dune » has two tags, a série, an ambiance and is lent to Léa. Under the impressions, « Rangement » shows four short lines: « Tags · SF, à relire », « Série · Dune · tome 1 », « Ambiance · Intense », « Prêté à · Léa, depuis le 8 nov. ». Touching a line changes it. « Informations » below holds what the catalog says and does not react.

**Independent test**: a book with every setting and a book with none. The first shows only filled lines. The second shows no « Rangement », and four « + » buttons with « Autres… ».

**Acceptance scenarios**:

1. **Given** a book with no setting, **When** the page shows, **Then** the title, cover, status and stars are visible without scrolling at 390 × 844, and the « + » line shows four buttons and « Autres… ».
2. **Given** « Série », **When** touched, **Then** the name and the number open side by side and are saved **together** when leaving both.
3. **Given** the owner taps « Lu » by mistake, **When** they tap « Annuler », **Then** the status, the page reached and the finish day are exactly as before.
4. **Given** the desktop split panel, **When** the owner clicks a title there, **Then** it is edited in the panel, as on the page.

---

### User Story 6 — Nothing left of the old way (Priority: P2)

« Compléter », after a quick add, opens the book's page: its « + » line is right there. An old bookmark with `?edit=1` opens the same page.

**Acceptance scenarios**:

1. **Given** an item just added, **When** the owner taps « Compléter », **Then** its page opens with the « + » line visible without scrolling, and no field open.
2. **Given** an address with `?edit=1`, **When** opened, online or offline, **Then** the page opens and the address loses the parameter.
3. **Given** a citation or a plant deleted, **When** the toast shows, **Then** « Annuler » brings it back.

### Edge cases

- **The tap that leaves a text lands on something else** (a link, « Supprimer »): the text is saved and that thing receives the tap. Leaving must not move the page under the finger.
- **From one text to another**: the first is saved, then the second opens. The new toast replaces the older one; only the last change can be undone.
- **« Annuler » while another field is being typed**: the undone field changes, the typing goes on.
- **« Lu » from « En cours »**: « Annuler » first, then the celebration, one toast at a time as today. If undone, nothing is celebrated.
- **A mood changed on two devices**: the later one wins, as for every field.
- **A recipe line edited while a sync changes the list**: the edit applies to the list as it is now. A line that disappeared is added back at its place.
- **The page's thing is deleted elsewhere while typing**: the typing goes on; on leaving, the page says it was deleted and offers « Restaurer », which keeps the words.
- **A person created by the gesture being undone** is removed too, if nothing else is linked to it.
- **Sign-out** saves the open text first, then wipes the unfinished texts with everything else.
- **An idea or a goal opened from two tabs**: each tab behaves as another device.
- **A page still on the old model during the rollout** keeps « Modifier », its form and `?edit=1`, whole (FR-043).
- **Notes are long**: a text of 10 000 characters opens at the touched place, not at its end.

## Requirements

### Functional requirements

**The rule**

- **FR-001**: Everything the owner can change on a page MUST be changed on that page, where it is read. No detail page may have « Modifier », except a finished workout (decision 7).
- **FR-002**: One kind of field MUST have one gesture, one look and one way to save on every page: the [patterns](#patterns) below. A page MUST NOT invent another.
- **FR-003**: On one page, a field MUST be editable in **one** place only.
- **FR-004**: Every change MUST be saved on the device at once, offline included, through the existing use cases and their rules.
- **FR-005**: A field left unchanged MUST NOT be written nor stamped. A save MUST write only the field changed, or its group (FR-016).

**Patterns** <a id="patterns"></a>

- **FR-006**: Pages MUST use these patterns:

| Pattern | Read | Opened by | Edited | Saved | « Annuler » restores | Problem |
|---|---|---|---|---|---|---|
| **Text on one line** (title, name, author, variety) | Plain text, its usual style | A tap on it | The same text with a cursor, a `plume` focus ring, at least 16 px | On leaving | The previous text | Empty and required: the previous one is back. Too long: FR-025 |
| **Long text** (récit, impressions, notes, idée, réflexion) | Newsreader italic for the owner's words, line breaks kept | A tap on it | The same, growing, with « OK » under it | On leaving | The previous text | Emptied: the text goes, the « + » is back |
| **Choice among a few** (humeur, ambiance, rythme, emplacement, instrument) | The chosen chip or word | A tap on it, or « + » | All the choices, in place | On the tap, then they close | The previous choice | None |
| **Status, stars** | The control itself, always visible | Nothing to open | Same control | On the tap | The previous one; for a status, with its page, days and dates | None |
| **Number** (page, quantité, tempo, objectif) | The number with its unit | A tap on it | A numeric field, with − / + where they exist today | On leaving, never per digit; − / + on the tap | The previous number | Not a number or out of range: a calm message, the previous one is back |
| **Yes / no** (favori, pas encore chez moi) | A pressed heart, a chip | A tap | None | On the tap | The previous state | None |
| **Date** | The date in French | A tap on it | Small sheet: « Aujourd'hui », « Hier », « Autre jour… » (chips that make sense for the field) | On the chip, or when the date picker is left; never while its wheels turn | The previous date | Future or invalid: not selectable; typed, a message |
| **People, places, linked things** | Chips or rows that open their page | « Changer » at the end of the row, or « + » | Small sheet: the shared picker, which adds and removes | On each pick; every way of closing keeps them | The list as it was when the sheet opened | More than the limit: today's message |
| **One person** (conseillé par, prêté à) | « Conseillé par Camille » | A tap on it, or « + » | Small sheet: search, names, « Nouvelle personne « … » », « Retirer » | On the pick | The previous person | None |
| **Web link** | A button or link that opens it | « Changer » after it, or « + » | One line, in place | On leaving | The previous link | Invalid: the message says what is expected, the field stays open |
| **Lines** (ingrédients, étapes, setlist) | The list as today | A tap on a line; « Ajouter … » under the list | That line only. An ingredient has its quantity and its name | On leaving the line. Return, on an ingredient or a setlist line, saves it and opens a new one below | The list as it was | An emptied line goes |
| **Tags** | Chips | A tap on the row, or « + » | Chips with « × », and a field with suggestions | On each addition or removal; a tag half typed is added on leaving | The previous tags | None |

- **FR-007**: Only one field MUST be open at a time on a page. Opening another leaves the first.
  *Amended 2026-12-23, as built (stage 3): in the « Lines » pattern of FR-006, Return opens the next line on a step too, not only on an ingredient or a setlist line.*
- **FR-008**: Opening and leaving a text MUST NOT move what surrounds it, beyond the lines the text itself gains or loses and the « OK » row.

**Being discovered, without pencils**

- **FR-009**: The first time a page with direct edits is opened on a device, one quiet line MUST show under its header: « Touche un texte pour le modifier. » (« Clique sur un texte… » with a mouse), with « Compris ». It MUST go for good after « Compris », after the first direct edit, or after three pages. It never covers anything and never comes back.
- **FR-010**: Under a finger, an editable text MUST take the `brume` ground while pressed. With a mouse, hovering MUST show the same ground and the text cursor. A text that cannot be edited MUST show neither.
- **FR-011**: The « + » line MUST be one group per page, right after the owner's own fields and before the lists (citations, jours, liés). It shows the empty fields only, in the order of FR-040: at most **four**, then « Autres… », which unfolds the rest in place. When nothing is empty, it does not exist.
- **FR-012**: A field opened from the line MUST open right above it, where it will be read.

**Small sheets**

- **FR-013**: A small sheet MUST hold one choice, or one group (FR-016), under its field's name. It has no « Enregistrer » and no « Annuler » button. Closing it without choosing changes nothing.
- **FR-014**: Text typed to **search** in a sheet is not a value. It MUST never be saved nor create a person, a place or an ouvrage by itself.
- **FR-015**: The toast MUST show once the sheet is closed, and undo everything that sheet changed.

**Fields that go together**

- **FR-016**: These groups MUST be written together, with one stamp where they have one today, only once the group is valid, and undone together:

| Group | How it is edited |
|---|---|
| Quantity: number, unit, précision (025) | Three gestures, one write, as in 025 FR-030 |
| Idea: text and its title (021) | One long text |
| Loan: person and date | Sheet « Prêté à »: the person first, today by default, then « Depuis le ». « Marquer comme rendu » clears both |
| Goal period: kind and dates | Sheet « Période ». « Personnalisée » saves when both dates are valid |
| Goal follow-up: type, metric, target | Sheet « Comment suivre ». A counted type saves once its number is given; until then the goal keeps its old follow-up, and the sheet says so |
| Série and tome, saga and ordre; citation and its page; ingredient quantity and name | Side by side, in place. Moving from one to the other is not leaving |
| Recipe source: ouvrage and page | Sheet « Ouvrage source ». No page without an ouvrage |
| Composition: « Sorti » and its date; « Terminée » and its date (022) | Sheet « Date de sortie », sheet « Date de fin » |
| Status with page and finish day (books, films) | The status control; « Annuler » restores all |
| Series reminder: on / off and date (on this device) | Sheet « Rappel pour le prochain épisode » |

**Saves that have consequences**

- **FR-017**: A direct edit MUST have the same consequences as today's: a new page records a reading day (026 FR-003), « Lu » is dated today and celebrates, goals are counted again.
- **FR-018**: « Annuler » MUST restore, never act: it records no reading day, celebrates nothing, creates nobody. It MUST remove a reading day or a person that the undone change created, unless something else holds it. A réalisation MUST wait until « Annuler » is gone before it is created: a deleted one never comes back (015 FR-021), so an undone change must never have earned it.
- **FR-019**: « Conseillé par » and « Prêté à » MUST be set on their own line only. « Relier à… » on an item no longer offers roles; « Liés » still names them (« Camille · T'a conseillé »).
  *Amended 2026-12-23: on a page edited in place, « Liés » no longer names them. The header and « Rangement » already do, a deleted person included. A plain link to the same person keeps its row, and the person's page still lists the item.*
- **FR-020**: In the sheet « Ouvrage source », the author and ISBN of the ouvrage MUST sit apart, under « Vaut pour toutes les recettes de cet ouvrage. ». They MUST be written only when the owner changed them.

**« Annuler »**

- **FR-021**: Every save MUST show a toast that names the change in a few words (« Titre modifié », « Humeur retirée ») with « Annuler », for 5 s, longer while it has the focus or the pointer. It MUST stay reachable above the keyboard, and follow the owner to the next page.
- **FR-022**: Controls whose reverse is the same button in the same place MUST NOT show one: − / +, « Dans le panier », a checklist tick, an episode chip. As today, a page change shows no toast (026).
- **FR-023**: « Annuler » MUST put back the value the field held **just before the save**, including a version received meanwhile (US4 scenario 2). An app sent to the background keeps the field open; « Annuler » then returns to the text from before the typing.

**Never losing words**

- **FR-024**: While a text is typed, a copy MUST be kept on the device, at most one second old, and at once when the app goes to the background. It is never synced, and is wiped at sign-out and once the text is saved.
- **FR-025**: Typed or pasted text MUST never be cut. Over the limit, the existing message shows (« Le texte peut compter 10 000 caractères au plus. »), the field stays open, and « Rétablir » offers the previous text.
- **FR-026**: A text field with typed words MUST NOT be replaced by a sync, another tab or a save landing on the same page. A field opened and not yet changed follows them.
- **FR-027**: A copy left by a crash MUST be handled as in US4 scenario 3, at the next opening of Muni for the save, and on the page for the offer.
- **FR-028**: A save that fails MUST say so under the field (« Impossible d'enregistrer pour l'instant. Réessaie dans un instant. ») and keep the field open with its text. No write may fail in silence.

**Keyboard and screen reader**

- **FR-029**: The keyboard MUST open with the tap that opens the text, on iPhone included.
- **FR-030**: Each editable field MUST have one real button in the tab order, named with the field (« Modifier le titre », « Modifier l'humeur : Joyeux »), beside the text and visible when focused. The text itself MUST stay plain text or a heading for a screen reader, never a long button. Reading, selecting and copying MUST still work.
- **FR-031**: Enter or Space opens a field with its text ready; Tab leaves and saves. Échap leaves **and saves**, like every way out. After leaving with a key, the focus MUST return to the field's button, or to the next « + ».
- **FR-032**: Saves, errors and the previous title coming back MUST be announced (`role="status"`, `role="alert"` for errors). A « + » button MUST be named « Ajouter : humeur ».
- **FR-033**: Every touchable text, « + », « OK », « Changer » and chip MUST have a target of at least 44 × 44 px that does not overlap its neighbour.

**Creating, deleting, links**

- **FR-034**: Creation MUST NOT change: quick add, « Nouveau souvenir », the goal form, « Nouvelle réalisation », « Nouveau projet », « Nouvelle personne », a new check-in, a new session, « Ajouter une citation » keep their sheet or page and their button.
- **FR-035**: « Compléter » MUST open the page, at its top, with no field open.
- **FR-036**: `?edit=1` MUST open the page and leave the address, online and offline.
- **FR-037**: « Supprimer » and « Archiver » MUST stay quiet, at the place they have today, each with « Annuler » in the toast. This adds it to **citations**, **plants** and **DJ sets**, and to a removed setlist line. The label is « Annuler » everywhere; « Annuler la suppression » goes.
- **FR-038**: The desktop split panel MUST behave as the page. « Modifier » there becomes « Ouvrir la fiche », which opens the full page.
- **FR-039**: « ⋯ » menus MUST keep only what is not a field: Fusionner, Archiver, Épingler, Mettre en pause, Enregistrer comme séance, Supprimer.

**Page by page** <a id="per-page"></a>

- **FR-040**: Each page MUST follow this table. « + » lists the empty fields in order; `|` marks where « Autres… » starts. Everything else the page shows today stays.

| Page | Touched directly | Small sheet | « + » line | Read-only | Goes |
|---|---|---|---|---|---|
| **Souvenir** | titre, récit, humeur, favori (heart, top right) | date · Avec · Où (« Changer ») | Quelques mots · Humeur · Avec · Lieu | an older free-text place, until it is converted | « Modifier », its sheet |
| **Livre** | titre, auteur, statut, étoiles, page, impressions, tags, série + tome, ambiance, rythme, citations | Conseillé par · jour de fin (« Lu le … ») · Prêté à · édition | Impressions · Conseillé par · Tag · Prêté à \| Auteur · Ambiance · Rythme · Série · Pas encore chez moi · Autre édition | année, éditeur, pages, ISBN, genres, résumé | « Modifier », the form |
| **Film, série** | titre, statut, étoiles, épisodes, impressions, tags, saga + ordre, ambiance, rythme, citations | Conseillé par · jour (« Vu le … ») · rappel (séries) | Impressions · Conseillé par · Tag · Saga \| Ambiance · Rythme · Rappel (séries) | année, réalisateur, distribution, note du catalogue, IMDb, résumé, plateformes | same |
| **Recette** | titre, ingrédients, étapes, notes de cuisine | Ouvrage source | Ingrédients · Étapes · Notes de cuisine · Ouvrage | none | same |
| **Courses** | nom, quantité, unité, précision, « Dans le panier » | none | Précision | none | same, and the always-open précision field |
| **Artiste** | nom, étoiles, impressions, liens Spotify et SoundCloud | Conseillé par | Impressions · Conseillé par · Lien Spotify · Lien SoundCloud | none | same |
| **Morceau** | titre, artiste, album, année, statut, étoiles, impressions, liens | Conseillé par | Impressions · Conseillé par · Album · Année \| Lien Spotify · Lien SoundCloud | none | same |
| **Idée** | texte (and so its title), état | projet · jour de réalisation | none (« Rattacher à un projet » stays) | notée le… | « Modifier », the editor |
| **Objectif** | titre, réflexion | Période · Comment suivre | Réflexion | what was counted, check-ins (added, removed as today) | « Modifier », the form in edit |
| **Réalisation** (manual) | titre, texte | date · Liés | Quelques mots | an automatic one: everything | « Modifier », its sheet in edit |
| **Personne, lieu** | nom, un mot | none | Un mot | its linked things, by group | « Modifier » in « ⋯ », its sheet in edit |
| **Projet de code** | nom, lien, note d'un jour | « Autre jour… » as today | Lien | days (removed as today) | « Modifier » in « ⋯ », its sheet in edit, « Enregistrer » of the note |
| **Composition** | titre, étape, checklist, prochaine séance, style, tempo, humeur, notes, lien | date de sortie · date de fin · pistes liées · a session | Prochaine séance · Notes · Lien · Style \| Tempo · Humeur · Piste liée | last activity, durations | « Renommer », both « Modifier », the folded « Détails » |
| **Set DJ** | **titre**, statut, setlist lines | date (once « Joué ») · piste d'une ligne | none | lieu, notes, BPM (no screen today) | the date field that did not save |
| **Morceau en apprentissage** | **titre**, statut | piste liée | Piste liée | notes, instrument (no screen today) | none |
| **Exercice de musique** | **titre**, instrument, notes | none | Instrument · Notes | catégorie | the « Détails » form |
| **Plante** | nom, emplacement, notes | none | Notes | dernier arrosage | the always-open fields |
| **Potager** | nom, emplacement / bac, variété, notes | none | Variété · Emplacement · Notes | none | the always-open fields |
| **Séance (modèle)** | titre, order | an exercise's target and note, as today | none | none | nothing (it follows the shared patterns) |
| **Entraînement terminé** | titre, « Note du jour » of each exercise | none | Note du jour (one per exercise, in the corner of its card) | sets, exercises, date, behind « Modifier » then « OK » | « Renommer », the title in « Modifier » |
| **Entraînement en cours** | titre, and all of 019 | as today | none | none | « Renommer » |
| **Objectif de lecture** (`/books/insights`) | the year's number | none | Objectif (none set yet) | statistics | « Enregistrer » |
| **Progression d'un exercice de sport** | none | none | none | everything | nothing |

*2026-12-23, as built (stage 2):* « + Auteur » shows only on a book without an author (one added by hand), first behind « Autres… ».

*Amended 2026-12-23 (accepted by the owner after stage 2):* « Terminé quand ? » (« Vu quand ? ») shows on the page only right after « Lu » (« Vu ») is touched there, with « Aujourd'hui » already applied. It stays while it is answered, folds behind the next sheet or when the next field opened closes, and doesn't come back. From then on, the status chip of the header is the field: « Lu le 21 déc. », or « Lu » without a known day, opens the « Date » sheet with « Je ne sais plus » after « Autre jour… ». On a work that isn't finished, the chip isn't touched.

*Amended 2026-12-23, as built (stage 5, project):* « Lien » is a line of « Rangement »: its address, « Ouvrir », « Changer ». A day's note is edited in « Tes avancées » only: « Avancé aujourd'hui » and « Hier » on a recorded day, « + note » and « Voir la note » open it there. « Restaurer » on a project deleted elsewhere brings back the ideas deleted with it.

*Amended 2026-12-23, as built (stage 3): the item form is gone; every item page is edited where it is read.*

- *Recette: the notes de cuisine read after the steps. Ingredients and steps are edited line by line, and Return on either opens the next line. A step can hold a line break, typed with Maj + Return on a keyboard; a phone's keyboard has no way to make one. Several lines pasted at once make several lines, undone together; a pasted ingredient's quantity is read from its start. « Ouvrage source » is one line of « Rangement » (title and page); author and ISBN show in its sheet only. An ouvrage created there, then undone, stays in the list: the server refuses a recipe naming a deleted one.*
- *Courses: the précision is a text under its own small label, « + Précision » when there is none. « Quantité », the unit chips and « Dans le panier » show no toast.*
- *Artiste, morceau: album and année are in « Rangement ». A track's artist is typed without suggestions of the known artists.*
- *Idée: « Réalisée le … » of a project idea opens the small date sheet; « Changer de projet » opens the project picker. The state keeps its two buttons.*

*Amended 2026-12-23, as built (stage 4, objectif): the period no longer shows above the title; it reads once, in « Rangement », with « Comment suivre » (« Livres lus · 3 »). A preset period saves and closes its sheet; « Personnalisée » starts with the dates the goal has, so it is complete at once. Both sheets show where the goal stands with what is saved. An edit alone (a lower number, a longer period) celebrates nothing, as with the form. « Annuler » puts a whole group back, even if another device changed part of it since.*

*Amended 2026-12-23, as built (stage 5, set DJ and morceau en apprentissage): « Marquer joué », « Annuler le set » and the arrows of the setlist stay. The arrows show beside a line that is read, and give no toast; « Retirer la ligne » and « + Piste liée » show under the open one. A linked track is a link to its page, then « Changer ». A line has no id in the data: a change finds it by its words, the nearest to its place, so it keeps its track when another device moved it.*

*Amended 2026-12-23, as built (stage 5, exercice de musique): the instrument reads in « Rangement », under the notes; its choices open there, right above the « + » line (FR-012). « + Instrument » shows only when the owner has an instrument. The category was never shown, and still isn't. A new title goes into the notes of its days too, which name the exercise; « Annuler » puts them back.*

*Amended 2026-12-23, as built (stage 6, plante and potager): « Emplacement » of a plant keeps its three chips on screen, so a tap changes it. On a culture, « Variété » and « Emplacement » are two labelled lines under the name, without « Rangement ». A « conseil de saison » is added to those the plant has at that moment.*

*Amended 2026-12-23, as built (stage 6, séance): the title is the only text typed on the page. A tap on an exercise opens its target and note in their sheet, saved by « OK » or by closing it, without a toast, as in 019; its order stays in « ⋯ ». « Restaurer » on a séance deleted elsewhere brings back the dates deleted with it.*

- **FR-041**: Pages MUST follow one order: header (title, author or date, « Conseillé par », chips, stars); quick actions of today; the owner's long texts and lines; « **Rangement** »; the « + » line; lists (citations, jours de lecture, épisodes, éditions, check-ins); « Liés »; « Résumé »; « **Informations** »; « Supprimer ». « Rangement » shows only filled settings, one line each, label then value: tags, série or saga, ambiance, rythme, prêt, ouvrage, rappel, liens. « Informations » holds catalog facts, and nothing in it reacts.

  *Amended 2026-12-23:* « J'ai lu aujourd'hui » is among the quick actions of a book until it is « Lu ». « Jours de lecture » stays on every book.

  *Amended 2026-12-23: « Liés » leaves out who recommended or borrowed the item (FR-019); « Lier à une édition… » is a quiet button, like « Relier à… »; an open citation of a book shows « p. » before its page number.*
  *Amended 2026-12-23 (stage 3): a track's album and année are lines of « Rangement », before the links. A link reads « Ouvrir », which opens Spotify or SoundCloud, then « Changer ».*
- **FR-042**: Entries inside a page (citation, project day, setlist line) MUST be edited where they are, by touching them; « Supprimer » or « Retirer ce jour » shows under the entry while it is open. A **session** of a composition has too many fields for that: it keeps its sheet, where each field is saved when changed, as an exercise's target already is (019). « Début » and « Durée » are one group.

**Rollout**

- **FR-043**: A page MUST change whole, in one stage: never half old, half new. Until its stage, a page keeps « Modifier » and everything behind it.
- **FR-044**: An older build and a new one MUST work side by side on the same account: only the screens change.

### Stages

Each stage ships and is accepted alone. The size compares stages with each other.

| Stage | Pages | Why now | What it removes | Size |
|---|---|---|---|---|
| **1. Les souvenirs** | Souvenir, and **every shared component**: the patterns of FR-006, the « + » line, the copy of FR-024, one toast, the hint | The owner's question. One page that has nearly every pattern. Few e2e specs depend on its « Modifier » | The souvenir's edit sheet | L |
| **2. Livres, films et séries** | Livre, film, série, citations, the split panel | Read and edited most. The heaviest form. The e2e helpers of the item pages change here | Book and film forms, their roles in « Relier à… » | L |
| **3. Les autres listes** | Recette, courses, artiste, morceau, idée | The same page as stage 2. Ends the item form | `ItemDetailForm`, the music roles in « Relier à… », the idea editor, the sticky bar, « Abandonner les modifications ? », `?edit=1` | L |
| **4. Souvenirs et proches** | Objectif, réalisation, personne, lieu | Same family as stage 1; small pages | Edit side of the goal form and of three sheets | M |
| **5. Projets et musique** | Projet, composition, set DJ, morceau en apprentissage, exercice | Unlocks the three titles | « Renommer », « Détails », the project and note sheets in edit | M |
| **6. Plantes et sport** | Plante, potager, séance, entraînement, objectif de lecture | Already edited in place; aligned last | Always-open fields, « Renommer », the last « Enregistrer » | M |

**Defects fixed on the way** (found by reading the code, not reproduced; each gets a failing test first):

| Defect | Stage |
|---|---|
| Artist and track: clearing impressions, links, album, year, or an artist's stars does nothing | 3 |
| Artist and track: an invalid link makes the save fail in silence | 3 |
| Recipe: saving the form before its ouvrage is loaded can write an empty author and ISBN on the **shared** ouvrage | 3 (the form goes; FR-020) |
| Composition: leaving a field stamps it even unchanged | 5 |
| DJ set « Joué »: a date typed afterwards is never saved | 5 |
| Culture: leaving any field stamps all four, and can win over another device's edit. Plant: same, one field at a time | 6 |
| Plant: a sync replaces the text being typed | 6 |
| Plant, culture: a blank name is refused without a word | 6 |
| Workout: « Modifier l'objectif » shows a note and throws it away. It MUST save it with the target, as the séance page does | 6 |
| Reading goal: an invalid number does nothing and says nothing | 6 |
| Souvenir, réalisation: « relié à 10 éléments au plus » while the limit is 20 | 1, 4 |

### Key entities

- **Unfinished text**: the page, the field, the words, the value they started from, the time. On this device only (FR-024).
- **Undo of a change**: the previous value of a field or group, for 5 s. Held by the tab only, so it can follow the owner to the next page; never synced, never kept after.

No synced entity changes.

## Success Criteria

- **SC-001**: Taps, keyboard excluded, counted by e2e on the installed layout (« before » is read from the code and confirmed by a test before stage 1 and 2):

  | Gesture | Before | After |
  |---|---|---|
  | Change a souvenir's title | 2 | **1** |
  | Change a book's title | 3 | **1** |
  | Change a person's name | 3 | **1** |
  | Change a goal's title | 3 | **1** |
  | Change a DJ set's title | impossible | **1** |
  | Set a souvenir's mood | 3 | **2** |
  | Set a book's ambiance | 4 | **3** the first time (« Autres… »), then **2** |
  | Add a person to a souvenir | 3 | saved after **2** |
  | Put a souvenir on yesterday | 4 | **2** |
  | Lend a book to someone known | 4 | **2** |
  | Write the first impressions | 3 | **1** |

- **SC-002**: One gesture for one kind of field: an automated test walks the whole table of FR-040 and opens each field with the gesture of its pattern. At the end of stage 6, **100 %** of the rows pass, « Modifier » exists on finished workouts only, and no detail page has « Enregistrer » to edit.
- **SC-003**: **0** field editable in two places of one page, checked by the same test.
- **SC-004**: **0 lost words**: in a property test mixing typing, saving, undo, sync, background, kill and reopen on two devices, the typed text is always either in its field or offered back. In e2e, each exit of US4 keeps 300 typed characters.
- **SC-005**: Leaving 100 fields unchanged writes **nothing**: same stamps, nothing to sync.
- **SC-006**: On the seeded finished book of 016 US6, the title, cover, status and stars show without scrolling at 390 × 844. A page with only a title is at most **one « + » block** taller than today.
- **SC-007**: From the touch to the cursor in the field: under **100 ms** at 4× CPU. The iPhone keyboard opens on the first touch (owner's check on the installed PWA, at each stage).
- **SC-008**: In light and dark, reading and editing: axe reports no serious violation; every target is at least 44 × 44 px; at 320 px and at 200 % text nothing is cut, overlaps or scrolls sideways.
- **SC-009**: With the keyboard alone, and with VoiceOver (owner's check), each field of a souvenir and of a book is found, changed and undone.
- **SC-010**: After each stage, goals, réalisations, reading days and « Ta semaine » are **identical** for the same changes made the old way.
- **SC-011**: Every string passes the 009 tone check: « tu », no reproach for an empty field.

## Accepted proposals

The former open points. The owner accepted them all on **2026-12-22** (« OK pour tout »). They are written into the requirements.

| # | Question | Decision |
|---|---|---|
| P1 | **How to end a long text?** Return adds a line, so the keyboard cannot say « done ». | A quiet « OK » under the text while it is edited. It only ends the typing. Every other way out saves too, Échap included. |
| P2 | **« Annuler » after every tap?** | Yes for texts, choices, status, stars, favourite, dates, people. No for − / +, « Dans le panier », ticks and episodes: the same button undoes them. |
| P3 | **What the « + » line shows** | The order of FR-040, at most four buttons, then « Autres… » (books, films, tracks, compositions). |
| P4 | **A person, a linked thing or a web link already opens on a tap.** How to change it? | It keeps opening. A quiet « Changer » at the end of its row edits it. |
| P5 | **How to tell the owner the first time** | One line, « Touche un texte pour le modifier. », that goes after the first edit, « Compris » or three pages. |
| P6 | **Words found after a crash** | Saved in their field if it did not change; otherwise the page offers « Reprendre » or « Oublier ». |
| P7 | **Roles in « Relier à… »** (found in the code: « T'a conseillé » and « Prêté à » are also set there, by 017) | Remove them from the picker, so each has one place. « Liés » showed them until 2026-12-23, when the owner chose to name each once. |
| P8 | **Book and film settings** | « Rangement »: filled settings only, one line each. « Informations »: the catalog, never editable. « Conseillé par » under the title on every type. |
| P9 | **A track's album and year** (editable today, while « année » is to stay read-only) | Keep them editable: they are often typed by hand, and the owner asked that they can be cleared. |
| P10 | **The note of a finished workout** (it has none of its own) | The « Note du jour » of each exercise becomes directly editable. The recovery note stays at the end of the workout only. |

## Assumptions

- The owner edits mostly on the installed iPhone PWA, one field at a time, and reads far more often than they edit.
- Changing a page's gesture may break e2e specs, and the owner accepted this for « Aube ». 31 specs go through the item form and 35 wait for its « Modifier » through one shared helper: stage 2 starts by making that helper work for both kinds of page.
- French UI terms: **OK**, **Changer**, **Autres…**, **Compris**, **Reprendre**, **Oublier**, **Rétablir**, **Rangement**, **Ouvrir la fiche**, **Annuler**.

## Out of scope

- Editing catalog facts, a DJ set's place, notes or BPM, a learning piece's notes, an exercise's category, a check-in, a care event.
- « Supprimer » where no button exists today (potager, morceau en apprentissage).
- Reordering ingredients and steps, pasting a whole list as several lines, text formatting.
- A history of versions, or undo after the toast is gone.
- Merging two versions of one text: the later one wins, as in 001.
- Adding a book again from the catalog still replaces a title or an author corrected by hand, as today.
- Réglages, « Partager la liste », quick add and the bulk actions of lists.
- Showing the recovery check-in on a finished workout; a yearly goal for films.

*Amended 2026-12-23, as built (stage 3): several lines pasted into the ingredients or the steps do make several lines.*
