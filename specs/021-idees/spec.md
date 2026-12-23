# Feature Specification: Idées — noter vite, retrouver, faire revenir

**Feature directory**: `specs/021-idees/`

**Feature Branch**: `021-idees`

**Created**: 2026-12-10

**Status**: Implemented on 2026-12-11 (T2101–T2156; the rollout check T2157 is the owner's). Every product decision was locked by the owner on **2026-12-10** ([Clarifications](#clarifications)); no open question is left. [Plan](plan.md), [research](research.md), [data model](data-model.md), [contracts](contracts/) and [tasks](tasks.md) (T2101–T2157) were written on 2026-12-10. The migration landed as **0027** (`0027_idea_items`) at merge time ([research R17](research.md#r17--migration-numbering)).

**Amended by**: [024 — Idées de projet](../024-idees-projets/spec.md) (2026-12-17): an idea can belong to one code project (a home, not a « Liés » link). Such a **project idea** lives on its project's page: the Idées list and its Bibliothèque count, resurfacing, the « Idées » récap section and the `ideas_realized` rule keep **free ideas** only (an idea whose project is not live on the device counts as free); a realized project idea counts in the récap's « Code » line and as a day of code instead. Quick add's « Idée » chip gains an optional « Projet ». See the [024 amendments table](../024-idees-projets/spec.md).

**Amended by (028)**: [028 — Tout se modifie dans la fiche](../028-edition-directe/spec.md) (2026-12-23): the idea's text is edited where it is read. No « Modifier », no edit mode (US2 scenarios 8 and 9, FR-016).

**Input**: The owner, in their words: « J'aimerais noter des idées : des choses qui me traversent l'esprit et que j'ai envie de noter rapidement pour ne pas les oublier. »

**Depends on**: 001 foundation (offline store, items sync, per-field HLC LWW, soft delete and undo); **016** « Aube » (quick add, Aujourd'hui, calm lists with tabs and swipes, read and edit views, celebrations); 011 récap; 015 réalisations (achievement rules); 014 activity suggestions (its Aujourd'hui block is renamed).

**Coexists with**:
- The **navigation rework**, on `main` since 2026-12-10. The bottom bar reads Aujourd'hui · Bibliothèque · (+) · Souvenirs · Pratiques; `/more` redirects to `/pratiques`; Récap and statistics live in Souvenirs (« Regarder en arrière »); search sits at the top of Bibliothèque. `LIBRARY_ENTRIES` in `src/components/nav-config.ts` kept its shape, and 021 only adds one entry to it ([research R15](research.md#r15--navigation-one-library-entry-after-the-nav-rework)).
- Specs **018**, **019** and **020** (020 is on `main`), which reserve migrations 0025, 0026 and 0027. 021 takes **0028**. 020 also plans a « Projets » block on Aujourd'hui; both orders are given in [contracts/ui-routes.md](contracts/ui-routes.md#aujourdhui-amends-016).
- The music-practice branch (012), which also adds lines to Aujourd'hui and the récap. 021 touches neither its blocks nor its domain.

**Amends**:

| Spec item | What 021 changes |
|---|---|
| 016 FR-020, FR-024, ui-routes « Quick add » | New chip **Idée**, second after « Tout »; new « Autre » row « Idée « … » » under « Tout »; the field becomes a one-line auto-growing text area, so an idea can hold line breaks (FR-002 to FR-007) |
| 016 FR-041, ui-routes « Aujourd'hui » | The capture field gains an **Idée** shortcut; a new block « Il y a un mois, tu as noté… » sits between « Ta semaine » and the 014 block (FR-008, FR-033) |
| 016 FR-043 | The 014 block « Une idée » becomes **« Une suggestion »**, with its code ids renamed, so that « idée » only ever means the owner's own ideas (FR-061) |
| 016 FR-045 | Celebrations add « Idée réalisée » (FR-046) |
| 011 récap | The récap gains an « Idées » section: « 8 idées notées, 2 réalisées » (FR-049) |
| 015 réalisation rules | A new rule `ideas_realized` (FR-048) |
| Design spec § 3.2 | Ideas use `plume` and the `Lightbulb` icon, like people and places use `plume` (017) |

## Clarifications

### Session 2026-12-10 (the owner — locked)

| # | Topic | Decision |
|---|---|---|
| 1 | **Capture** | An **« Idée » type in quick add** (+), chosen in one tap. The **Aujourd'hui capture field** (`today-capture`) also takes an idea, and the way to say « this is an idea » must not slow the other captures. Capture works **offline**, and the **iPhone keyboard dictation** works naturally. The time from the tap to the saved idea is **measurable and tiny**. |
| 2 | **Content** | **Free text only.** The **first line serves as the title** in the list. No other field to fill: no tags, no date, no category. |
| 3 | **Afterwards** | A simple list where each idea can be marked **« Réalisée »** or **« Archivée »**. Both are **kept**, so the owner keeps a record of the ideas they had even when they never came true. The list shows **open ideas first**, then « Réalisées » and « Archivées ». Undo exists, and an idea can always go **back to open**. **No « Transformer en… »**. Deleting is a **soft delete with undo**. |
| 4 | **Resurfacing** | Now and then, Aujourd'hui **gently shows an open idea noted a few weeks ago** (« Il y a un mois, tu as noté… ») with quick **« Réalisée » / « Archiver » / « Plus tard »**. **No notifications.** The selection rule (age window, **at most one per day**, **not the same idea twice in a row**, **« Plus tard » snoozes**) is deterministic and testable, and there is **no naming clash** with the 014 « Une idée » block. |
| 5 | **Navigation** | The ideas list lives in **Bibliothèque**, as an **« Idées » entry** next to the collections (`LIBRARY_ENTRIES`). *Amended 2026-12-17 by 024 (FR-010): the list and its count hold free ideas only; a project's ideas live on its page.* |
| 6 | **Links** | **None.** No « Liés » and no LinkPicker for ideas. *Amended 2026-12-17 by 024 (FR-001): an idea can belong to one code project. It is a home, not a link: ideas still have no « Liés » and no LinkPicker.* |
| 7 | **Récap and achievements** | The récap says « **8 idées notées, 2 réalisées** ». Marking an idea « Réalisée » gives a **discreet celebration** that follows the existing achievement and celebration rules, **with no spam** (for example, nothing more when the owner toggles réalisée, ouverte, réalisée). |

### Defaults set by this spec

The owner's decisions leave a few parameters to the spec. They come from the code and from the owner's words; [research.md](research.md) gives the reasons. They can be changed before Batch 1 without touching the decisions above. None of them is an open question.

| ID | Topic | Default |
|---|---|---|
| D1 | Domain | An idea is a **new item type `idea`** in the existing items model, not a separate synced domain ([R1](research.md#r1--an-idea-is-a-new-item-type)) |
| D2 | Text storage | The **full text** is kept verbatim (ends trimmed) in the item's `notes`. The **title** is derived from it: the first line, at most 120 characters. Both are always written together with one HLC stamp, so the text merges as one unit ([R2](research.md#r2--the-text-lives-in-notes-the-title-is-derived-and-both-are-stamped-together)) |
| D3 | States | `open` « Ouverte » (default), `realized` « Réalisée », `archived` « Archivée ». Any state can move to any other, with undo ([R3](research.md#r3--three-states-every-transition-allowed)) |
| D4 | The « Idée » chip | Second chip, right after « Tout », so it is visible without scrolling at 390 px ([R4](research.md#r4--capture-in-quick-add-a-chip-a-text-area-and-the-raw-text)) |
| D5 | Aujourd'hui | An **« Idée » shortcut** button at the end of the capture field opens quick add on the « Idée » chip. No prefix syntax ([R5](research.md#r5--aujourdhui-a-shortcut-not-a-prefix)) |
| D6 | Return key | In the « Idée » chip, Return inserts a line break. **« Noter l'idée »** saves (⌘/Ctrl + Return on a keyboard). The field clears and keeps focus, so ideas can be chained ([R4](research.md#r4--capture-in-quick-add-a-chip-a-text-area-and-the-raw-text)) |
| D7 | Quick-add matches | Ideas never appear in « Déjà chez toi »; search and the list find them ([R4](research.md#r4--capture-in-quick-add-a-chip-a-text-area-and-the-raw-text)) |
| D8 | Resurfacing constants | Eligible from **21 days** old; ideas aged 21–90 days come first; a new idea at most **every 3 days**; an idea shown and left unanswered waits **14 days**; « Plus tard » snoozes it **30 days** ([contracts/resurfacing-rule.md](contracts/resurfacing-rule.md)) |
| D9 | Resurfacing state | Two synced item fields, `resurfacedOn` and `snoozedUntil`, so every device agrees and « Plus tard » holds everywhere ([R8](research.md#r8--resurfacing-state-two-synced-fields-on-the-idea)) |
| D10 | Block placement | Between « Ta semaine » and « Une suggestion » (also when 020's « Projets » block exists, since it sits above « Ta semaine ») |
| D11 | The 014 block | Renamed **« Une suggestion »** (visible title), with its code ids renamed from `idea` to `suggestion` ([R6](research.md#r6--the-naming-clash-with-the-014-block)) |
| D12 | List | Tabs **« Ouvertes · Réalisées · Archivées »**; the list always opens on « Ouvertes » ([R9](research.md#r9--the-ideas-list-tabs-swipes-and-order)) |
| D13 | Récap | A dedicated « Idées » summary in the récap. Ideas are not a récap domain event, so Fil de vie, « Ta semaine », the heatmap and goals do not change ([R12](research.md#r12--the-récap-a-summary-not-a-domain-event)) |
| D14 | Réalisations | One new rule, `ideas_realized`, thresholds 1, 10, 25, 50, 100 ([R13](research.md#r13--celebration-and-réalisations-no-spam)) |
| D15 | Look | Colour `plume`, icon `Lightbulb`; the text shows in Newsreader italic (the owner's own words) ([R14](research.md#r14--colour-icon-and-voice)) |

No open question remains.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Note an idea in a few seconds (Priority: P1)

In the metro, an idea crosses the owner's mind. They open Muni on Aujourd'hui and tap **Idée** at the end of the capture field. Quick add opens on the « Idée » chip with the keyboard up. They tap the microphone and dictate « Repeindre le banc du jardin en bleu, demander des chutes de peinture au voisin. » Then they tap **Noter l'idée**. The field clears and stays ready for another idea; the footer says « 1 idée notée ». There is no network: nothing changes, and the idea syncs later.

Another day, on Livres, the owner taps +, then the **Idée** chip, types two lines and taps **Noter l'idée**. They can also type first under « Tout », then pick the chip: the text stays.

**Why this priority**: Noting fast is the owner's request. Without capture there is nothing to list, resurface or celebrate.

**Independent Test**: Offline, on a 390 × 844 phone viewport: from Aujourd'hui, save one idea through the shortcut (2 taps plus typing); from Livres, save a three-line idea with an empty line through + and the chip (3 taps plus typing); under « Tout », type text, then choose the chip and save it. Reload offline: the three ideas are in the device store with their exact text. Go online: a second device signed in to the same account shows them after one sync.

**Acceptance Scenarios**:

1. **Given** Aujourd'hui, **When** the owner taps **Idée** (`today-capture-idea`), **Then** quick add opens with the « Idée » chip pressed, the field focused, the placeholder « Écris ou dicte ton idée… » and the hint « La première ligne sert de titre. ».
2. **Given** any screen, **When** the owner taps + and then **Idée** (`quick-add-chip-idea`), **Then** the field keeps its text and focus, switches to idea mode (Return adds a line, autocorrect and capitalisation on), and no catalog search runs.
3. **Given** the « Idée » chip with text in the field, **When** the owner taps **Noter l'idée**, **Then** the idea is saved on the device with status « Ouverte », the field clears and keeps focus, the footer reads « 1 idée notée » with the idea's title, and a polite live region says « Idée notée ».
4. **Given** text with several lines, blank lines and spaces around, **When** it is saved, **Then** the stored text keeps every inner line break, its leading and trailing blank lines and spaces are removed, and the title is its first line.
5. **Given** the « Idée » chip with an empty field (or only spaces and line breaks), **Then** there is no save row, and the hint stays.
6. **Given** « Tout » with « pain au levain » typed, **Then** the « Autre » group lists « Idée « pain au levain » » (`data-manual="idea"`) right after the souvenir row, and one tap saves it.
7. **Given** no network, **When** the owner saves ideas, **Then** each one is saved at once and reaches the server at the next sync. The capture never waits for the network and never shows a network message.
8. **Given** the owner dictates with the iPhone keyboard, **Then** the field never rewrites its value while they speak. Text is trimmed only when it is saved.
9. **Given** the Idées list, **When** the owner taps +, **Then** quick add opens directly on the « Idée » chip.
10. **Given** a keyboard, **When** the owner presses ⌘ + Return (Ctrl + Return elsewhere) in the « Idée » chip, **Then** the idea is saved; Return alone adds a line.

---

### User Story 2 - My ideas: open first, then réalisées and archivées (Priority: P1)

In Bibliothèque, the owner taps **Idées** (« 14 idées »). The list opens on **Ouvertes**: each row shows the idea's first line and « notée le 3 nov. ». A swipe right on « Repeindre le banc… » marks it **Réalisée**, and the toast offers « Annuler ». From the row's actions the owner **archives** an idea that no longer speaks to them. In **Réalisées** and **Archivées**, a swipe right **reopens** an idea. Tapping a row opens the idea in full, in the owner's handwriting style. **Modifier** edits the text, and **Supprimer** deletes it with « Annuler ». Search finds an idea by any word in it.

**Why this priority**: Without the list, noted ideas are lost in the device. The owner asked for the two end states and for the record of everything they once had in mind.

**Independent Test**: Seed six ideas (four open, one réalisée, one archivée). The list opens on « Ouvertes » with four rows, newest first. Swipe one right: it moves to « Réalisées » and « Annuler » brings it back. Archive one from the action sheet, reopen it from « Archivées », edit one so its first line changes (the row title follows), delete one and undo. Search a word that only appears on the fourth line of an idea: it is found in the global search and in the list's search. Everything works offline and syncs.

**Acceptance Scenarios**:

1. **Given** Bibliothèque, **Then** an **Idées** entry (`library-entry-ideas`, `Lightbulb` icon in `plume`) shows « {n} idées » (the existing « Liste vide » when empty) and opens `/lists/ideas`.
2. **Given** the Idées list, **When** it opens, **Then** it shows the tabs **Ouvertes · Réalisées · Archivées** and selects « Ouvertes », whatever tab was used before.
3. **Given** « Ouvertes », **Then** rows are sorted newest first; each shows the title (first line, at most 2 lines) and « notée aujourd'hui », « notée hier », « notée il y a 3 jours » or « notée le 3 nov. ». In « Réalisées » rows are sorted by realisation date under « Récemment réalisées », with « réalisée … » in the same wording. In « Archivées » they show « archivée … ».
4. **Given** a row in « Ouvertes », **When** the owner swipes it right (« Réalisée ») or picks « Réalisée » in its action sheet, **Then** it moves to « Réalisées », and the toast « « {titre} » : Réalisée » offers « Annuler ».
5. **Given** a row in « Réalisées » or « Archivées », **When** the owner swipes it right (« Rouvrir ») or picks « Ouverte », **Then** it goes back to « Ouvertes », with « Annuler ».
6. **Given** any row, **When** the owner opens its action sheet (long press, or the Actions button revealed on focus), **Then** it offers « Ouverte », « Réalisée », « Archivée » (the current one marked) and « Supprimer ».
7. **Given** any row, **When** the owner swipes it left, **Then** it is soft-deleted, and the existing toast offers « Annuler », which restores it with its state.
8. **Given** an idea's page (`/items/{id}`), **Then** it shows the state, the full text in Newsreader italic with its line breaks, « Notée le 3 nov. » (or « Notée hier »…), and the actions: **Réalisée** and **Archiver** for an open idea, **Rouvrir** otherwise; **Modifier** and **Supprimer** (quiet, never red). There is no « Liés », no link, no tag and no rating.
9. **Given** **Modifier**, **Then** one text area holds the full text; **Enregistrer** saves it, and the title follows the new first line. With an empty text, « Enregistrer » is disabled and the hint reads « Écris quelque chose, ou supprime l'idée. ». Leaving with unsaved changes asks first (existing edit guard).
   *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: in scenarios 8 and 9 there is no « Modifier » and no « Enregistrer ». The text is touched and edited in place, and saved when it is left, with « Annuler » for 5 s; the title follows the first line in the same write, and both come back. An emptied text brings the old one back: « Une idée garde quelques mots : la tienne est revenue. »*
10. **Given** the global search (« Chercher dans ta bibliothèque », at the top of Bibliothèque) or the list's search field, **When** the owner types a word that appears anywhere in an idea, **Then** the idea is found; the global search labels it « Idée ».
11. **Given** no idea at all, **Then** the list shows the calm empty state « Note une idée dès qu'elle te traverse l'esprit : une ligne suffit. ».
12. **Given** any of these actions offline, **When** the owner reconnects, **Then** a second device shows the same result after one sync.

---

### User Story 3 - An old idea comes back on Aujourd'hui (Priority: P2)

A month after noting « Essayer la randonnée du lac », the owner opens Aujourd'hui. Between « Ta semaine » and « Une suggestion », a card says « Il y a un mois, tu as noté… » followed by the idea in Newsreader italic, with **Réalisée**, **Archiver** and **Plus tard**. The owner taps **Plus tard**: the card leaves, the toast says « Ton idée reviendra plus tard. » with « Annuler ». Three days later another open idea comes back. The first one does not come back for a month. No notification is ever sent.

**Why this priority**: The owner wants ideas not to be forgotten. Resurfacing turns a list they might never reopen into a gentle reminder. It needs US1 and US2 first.

**Independent Test**: With the clock fixed, seed open ideas aged 10, 35 and 50 days, one réalisée aged 40 days, and one deleted aged 60 days. Aujourd'hui shows the 50-day idea (« Il y a un mois, tu as noté… »). Reload: the same idea. Tap « Plus tard »: the card leaves and does not come back that day. Move the clock 1 and 2 days: no card. At 3 days: the 35-day idea, not the 50-day one. Tap « Réalisée » on it: a celebration, and the card leaves. The rule's decision table passes in unit tests ([contracts/resurfacing-rule.md](contracts/resurfacing-rule.md)).

**Acceptance Scenarios**:

1. **Given** at least one open idea at least 21 days old, no idea shown in the last 2 days, and the idea not snoozed and not shown in the last 14 days, **When** Aujourd'hui opens, **Then** the card `today-idea-resurfacing` shows the idea picked by the rule, and the idea's `resurfacedOn` becomes today.
2. **Given** today's idea was already picked (on this device or another one), **When** Aujourd'hui opens again the same day, **Then** the same idea shows while it stays open and is not snoozed; otherwise no card shows that day. Never two ideas in one day.
3. **Given** the card, **Then** its heading reads the idea's age, « Il y a 3 semaines, tu as noté… », « Il y a un mois, tu as noté… », « Il y a 5 mois, tu as noté… » or « Il y a 1 an, tu as noté… », followed by the text clamped to 4 lines. A tap on the text opens the idea.
4. **Given** the card, **When** the owner taps **Réalisée** or **Archiver**, **Then** the idea changes state, the card leaves for the day, and the toast offers « Annuler », which brings the card back. « Réalisée » celebrates (US4).
5. **Given** the card, **When** the owner taps **Plus tard**, **Then** the idea is snoozed for 30 days, the card leaves for the day, and the toast « Ton idée reviendra plus tard. » offers « Annuler », which removes the snooze and brings the card back.
6. **Given** an idea was shown on a resurfacing day, **Then** the next resurfacing day shows another idea when one is eligible, and the same idea is never shown again within 14 days. When it is the only eligible idea, it can come back after 14 days.
7. **Given** only ideas younger than 21 days, réalisées, archivées, deleted or snoozed, **Then** no card shows and nothing takes its place.
8. **Given** any card state, **Then** Muni sends no notification, shows no badge and writes nothing outside Aujourd'hui.
9. **Given** the 014 block, **Then** its heading reads « Une suggestion », never « Une idée ».

---

### User Story 4 - A discreet bravo when an idea comes true (Priority: P3)

The owner marks « Repeindre le banc du jardin en bleu » réalisée. A toast says « Idée réalisée : Repeindre le banc du jardin en bleu. » for 4 seconds, as when a book is finished. For the first realised idea, the 015 réalisation « Première idée réalisée » follows, as for the first book read. When the owner, unsure, taps « Ouverte » and then « Réalisée » again, nothing more is shown.

**Why this priority**: The owner asked for it, and Muni wants to help the owner feel happy, but the feature is useful without it.

**Independent Test**: Mark an idea réalisée from the list: one toast. Undo: the toast is withdrawn. Mark it réalisée, then ouverte, then réalisée in the same session: exactly one toast in total. A change received through sync or a bulk action never celebrates. After the first realised idea, « Première idée réalisée » appears in Réalisations.

**Acceptance Scenarios**:

1. **Given** an open or archived idea, **When** the owner marks it réalisée through a single-item action (swipe, action sheet, idea page, Aujourd'hui card), **Then** the celebration toast « Idée réalisée : {titre}. » shows (016 FR-045 component, 4 s, polite live region, no confetti, no sound).
2. **Given** that toast is queued or visible, **When** the owner undoes or reopens the idea, **Then** the celebration is withdrawn.
3. **Given** an idea already celebrated in this browser session, **When** it becomes réalisée again, **Then** no new toast shows.
4. **Given** a realised state received through sync, or a bulk action, **Then** nothing celebrates.
5. **Given** the 1st, 10th, 25th, 50th or 100th realised idea, **Then** the réalisation « Première idée réalisée » or « {n} idées réalisées » is earned, with the existing deterministic id and celebration rules. It has no link (FR-064), and reopening the idea later never removes it.

---

### User Story 5 - The récap counts my ideas (Priority: P3)

In Souvenirs › Récap, for November, an « Idées » section reads « 8 idées notées, 2 réalisées » and lists the two realised ideas, each opening its page.

**Why this priority**: Requested by the owner; it reads data that US1 and US2 already produce.

**Independent Test**: Seed 8 ideas noted in November, 2 of them realised in November, 1 idea noted in October and realised in November, and 1 deleted idea noted in November. The November récap reads « 8 idées notées, 3 réalisées » and lists 3 lines. A month with 3 ideas noted and none realised reads « 3 idées notées ». A month with only realisations reads « 2 idées réalisées ».

**Acceptance Scenarios**:

1. **Given** a récap period with ideas noted or realised, **Then** an « Idées » section shows the sentence and one line per realised idea (title, « Réalisée », a link to the idea), newest first.
2. **Given** no realised idea in the period, **Then** the sentence names only the ideas noted, never « 0 réalisée ». **Given** no idea noted, **Then** it reads « {n} idée(s) réalisée(s) » with real plurals.
3. **Given** a period with only ideas, **Then** the récap is not empty.
4. **Given** deleted ideas, **Then** they are counted nowhere.
5. **Given** Fil de vie, « Ta semaine », the activity heatmap or goals, **Then** they are unchanged by ideas (D13).

---

### Edge Cases

- **Only spaces or line breaks**: nothing can be saved (no save row, « Enregistrer » disabled). An idea can never have an empty text; to remove one, delete it.
- **Leading blank lines**: removed with the trim; the title is the first non-blank line.
- **A very long first line** (a long dictated paragraph without a line break): the title is its first 120 characters, cut at the last space and followed by « … ». The full text stays intact. The cut never splits an emoji or another character outside the basic plane.
- **Windows line endings** (pasted text): stored as `\n`.
- **Very long ideas**: up to 50 000 characters (the item text cap). Beyond that, saving is disabled and a calm line explains it. The page breaks long words, so nothing scrolls sideways at 320 px.
- **Text pasted under another chip**: outside the « Idée » chip the field stays one logical line, and pasted line breaks become spaces (`trimQuery`, as today).
- **Concurrent edits on two devices offline**: the last edit wins the whole text. Title and text always carry the same stamp, so the title always matches the text. The other device's edit of the text is lost; its state change, if any, is kept (separate field).
- **State changed on one device, text edited on another**: both are kept.
- **Réalisée on one device, archivée on another, offline**: the later change wins.
- **Deleted on one device, realised on another**: the idea stays deleted. A restore brings it back réalisée.
- **Resurfaced idea deleted, realised, archived or snoozed during the day**: the card leaves and no other idea comes that day.
- **Resurfaced idea edited**: the card shows the new text.
- **Two devices offline pick different ideas the same day**: after sync both carry `resurfacedOn` = today. The day's idea is the one noted first (then the smaller id); the other counts as shown. The device that showed the other idea switches once, so that device shows two ideas that day: the only case where it can happen.
- **Clock or time zone changes**: days are Europe/Paris calendar days, as everywhere on Aujourd'hui. An idea dated in the future by a skewed device is never eligible until it is old enough. A `resurfacedOn` in the future delays the next card until it is 3 days in the past.
- **New account**: no card for at least 21 days after the first idea.
- **An older app tab still open** when 021 deploys: it cannot read idea rows and stops pulling item changes until it reloads; nothing is lost, and the existing « Une nouvelle version de Muni est prête. » bar offers « Recharger » ([research R16](research.md#r16--rollout-strict-wire-old-tabs-and-the-deploy-order)).
- **Bulk selection** in the Idées list: delete only (with undo), as on other lists without bulk tools.
- **Undo after leaving the screen**: the toast lives in the app shell, so undo still works.
- **Large text (200 %)**: rows grow, the card and the page wrap, nothing is clipped.

## Requirements *(mandatory)*

### Functional Requirements

**Capture (US1)**

- **FR-001**: Muni MUST offer an item type **Idée** whose only content is free text. Saving needs only that text; nothing else is ever asked.
- **FR-002**: Quick add MUST offer an **Idée** chip (`quick-add-chip-idea`), second after « Tout ». Choosing it MUST keep the field's text and focus, MUST start no catalog search and MUST show no local match.
- **FR-003**: The quick-add field MUST be one auto-growing text area for every chip (one line, up to 6 lines, then it scrolls), with the same test id and label. Outside « Idée » it behaves as the current field: Return never adds a line, pasted line breaks become spaces, autocorrect stays off. In « Idée », Return adds a line, ⌘/Ctrl + Return saves, autocorrect, spell check and sentence capitalisation are on, the placeholder reads « Écris ou dicte ton idée… », and the hint « La première ligne sert de titre. » is linked to the field.
- **FR-004**: The field MUST never transform its value while the owner types or dictates (no trimming, no collapsing, no rewriting during composition). The Return handler MUST ignore composition events.
- **FR-005**: In « Idée », one save row **Noter l'idée** MUST appear as soon as the text holds a non-blank character. Saving MUST pass the raw text to the idea use case, then clear the field and keep focus. A footer MUST read « {n} idée(s) notée(s) » with the titles, and a polite live region MUST announce « Idée notée ».
- **FR-006**: Under « Tout », the « Autre » group MUST list « Idée « {texte} » » right after the souvenir row. One tap saves the field's text as an idea.
- **FR-007**: Quick add opened from the Idées list MUST preset the « Idée » chip.
- **FR-008**: Aujourd'hui's capture field MUST keep opening quick add on « Tout », and MUST show an **Idée** shortcut (`today-capture-idea`, `Lightbulb` icon and label « Idée », accessible name « Noter une idée », ≥ 44 × 44 px) that opens quick add on « Idée ». The two are sibling buttons; no prefix syntax exists.
- **FR-009**: Capture MUST work offline, with no network call and no network message on the « Idée » chip.
- **FR-010**: Capture MUST be instrumented with performance marks: `muni:idea-capture-open` (tap on the shortcut or the chip), `muni:idea-capture-ready` (field focused in idea mode), `muni:idea-save-start` (tap on « Noter l'idée ») and `muni:idea-saved` (local write resolved). The measures `muni:idea-capture` and `muni:idea-save` are recorded for e2e (SC-002).

**Content and editing (US1, US2)**

- **FR-011**: The idea's text MUST be stored verbatim except that line endings become `\n` and leading and trailing whitespace (blank lines included) is removed. Inner line breaks, blank lines and spaces are kept.
- **FR-012**: A text that is empty after trimming MUST never be saved, on capture or on edit. A text longer than 50 000 characters MUST be refused with « Ton idée est trop longue : 50 000 caractères au plus. ».
- **FR-013**: The title MUST be derived from the text: the first line, inner whitespace runs collapsed to one space, at most 120 characters. A longer line is cut at the last space within the first 119 characters (or at character 119 when there is none) and followed by « … ». Characters are counted as code points, so an emoji is never split.
- **FR-014**: Every write of the text MUST write the title and the text together with one HLC stamp, even when the title did not change, so that LWW resolves both from the same device.
- **FR-015**: Wherever an idea's title is displayed, Muni MUST derive it from the text when the text is present, as a defence against an inconsistent row.
- **FR-016**: An idea's page MUST offer **Modifier**: one text area (≥ 16 px) with the full text, **Enregistrer** and **Annuler**, and the existing unsaved-changes guard. Editing never changes the state, `createdAt`, `resurfacedOn` or `snoozedUntil`.
  *Amended by [028](../028-edition-directe/spec.md), 2026-12-23: no « Modifier », no text area apart, no guard: the text on the page is the field (028 FR-006, long text). FR-012 (never empty, 50 000 characters) and FR-014 (title and text together) stay, and so does the last sentence.*
- **FR-017**: An idea's page MUST show the full text in Newsreader italic with line breaks preserved and long words wrapped, the state, and « Notée {quand} » (plus « Réalisée {quand} » or « Archivée {quand} », dated from the state change), where `{quand}` comes from the shared `formatDaysAgoFr` (« aujourd'hui », « hier », « il y a 3 jours », « le 3 déc. »). It shows no « Liés », link, tag, rating or other field.

**List and lifecycle (US2)**

- **FR-018**: Bibliothèque MUST list **Idées** (`library-entry-ideas`) with its count, below the search entry and after the existing collections, through `LIBRARY_ENTRIES`; the desktop sidebar follows the same list.
- **FR-019**: `/lists/ideas` MUST show the calm list (title « Idées », count, search field, tabs) with the tabs **Ouvertes · Réalisées · Archivées**, and MUST always open on « Ouvertes ». *Amended 2026-12-17 by 024 (FR-010): the list, its tabs, its search and the FR-018 count hold free ideas only.*
- **FR-020**: « Ouvertes » MUST sort by date noted, newest first. « Réalisées » MUST sort by realisation date, newest first, under « Récemment réalisées ». « Archivées » MUST sort by date noted, newest first. The list's sort choice still applies.
- **FR-021**: A row MUST show the title (at most 2 lines) and one meta line: « notée {quand} », « réalisée {quand} » or « archivée {quand} », depending on the tab, where `{quand}` comes from the shared `formatDaysAgoFr` on the noted day or the day of the state change.
- **FR-022**: Swipe right MUST mark an open idea **Réalisée** and reopen a réalisée or archivée idea (**Rouvrir**). Swipe left MUST soft-delete it with « Annuler ». The row action sheet MUST offer the three states and « Supprimer ». Every state change shows « « {titre} » : {état} » with « Annuler ».
- **FR-023**: Every state can move to every other state. A state change MUST write only the state field. Undo writes the previous state with a new stamp.
- **FR-024**: Deleting an idea MUST be a soft delete with the existing undo toast, from the list (swipe, action sheet, bulk delete) and from the page; restoring keeps its state and text.
- **FR-025**: The global search (`/search`, opened from the top of Bibliothèque) MUST index an idea's whole text, label results « Idée » and open the idea's page. The list's search field MUST match the whole text too.
- **FR-026**: The empty list MUST show « Note une idée dès qu'elle te traverse l'esprit : une ligne suffit. ». An empty tab shows the existing « Rien dans cet onglet pour l'instant. ».
- **FR-027**: There MUST be no « Transformer en… » action anywhere.

**Resurfacing on Aujourd'hui (US3)**

- **FR-033**: Aujourd'hui MUST show at most one resurfaced idea per Europe/Paris calendar day, in the card `today-idea-resurfacing`, placed after « Ta semaine » and before « Une suggestion ».
- **FR-034**: The idea MUST be chosen by the pure rule in [contracts/resurfacing-rule.md](contracts/resurfacing-rule.md). Its inputs are today's date and every idea row on the device (deleted rows included). Its output is either an idea to show, with whether it must be claimed, or nothing. *Amended 2026-12-17 by 024 (FR-011): the ideas of a live project, archived or not, are left out of the input, so they are never resurfaced; the rule itself is unchanged.*
- **FR-035**: Eligible ideas MUST be open, not deleted, noted at least **21** days ago, not snoozed (`snoozedUntil` absent or ≤ today), and not shown in the last **14** days (`resurfacedOn` absent or ≥ 14 days ago).
- **FR-036**: A new idea MUST NOT be picked when any idea's `resurfacedOn` is less than **3** days before today (or later than today).
- **FR-037**: Among eligible ideas, those aged **21–90** days MUST come first. Within each group, never-shown ideas come first, then the one shown longest ago, then the one noted first, then the smaller id.
- **FR-038**: When an idea is picked, the device MUST claim it by writing `resurfacedOn` = today (one field, synced). An idea whose `resurfacedOn` is today is the day's idea; with several, the one noted first wins (then the smaller id). It shows only while it is open, not deleted and not snoozed. Otherwise no card shows that day.
- **FR-039**: The card heading MUST read « {Il y a …}, tu as noté… », where the age comes from a new shared helper `formatLongAgoFr` in `src/i18n/format.ts`, in whole calendar units: « il y a {n} semaines » under one calendar month, « il y a un mois », « il y a {n} mois » up to 11 months, then « il y a 1 an » / « il y a {n} ans » (the existing `formatYearsAgoFr`, as in Ce jour-là). The existing `formatDaysAgoFr` does not fit here: from 7 days on it reads « le 3 déc. ». The text follows in Newsreader italic, clamped to 4 lines, as a link to the idea.
- **FR-040**: The card MUST offer **Réalisée** (secondary), **Archiver** and **Plus tard** (quiet). Réalisée and Archiver change the state with undo; « Plus tard » writes `snoozedUntil` = today + **30** days and shows « Ton idée reviendra plus tard. » with « Annuler ». After any of them, the card leaves for the day; « Annuler » brings it back.
- **FR-041**: Resurfacing MUST never send a notification, set a badge, or appear outside Aujourd'hui.
- **FR-042**: The card MUST join Aujourd'hui's first-read gate, so that it never pushes another block down after the first paint, and `muni:today-ready` still marks all blocks.
- **FR-043**: The selection MUST be computed from the items Aujourd'hui already reads, with no extra network call. The claim and the snooze are ordinary item writes (offline, synced).

**Celebrations, réalisations, récap (US4, US5)**

- **FR-046**: Entering the réalisée state through a local single-item action MUST queue one celebration `idea_realized` (« Idée réalisée : {titre}. », tap opens the idea), key `idea_realized:{id}`. Leaving the state retracts it. A bulk action or a synced change never celebrates. The session dedupe of the celebration queue applies, so toggling within a session never shows a second toast.
- **FR-047**: The celebration MUST have no second line.
- **FR-048**: A réalisation rule `ideas_realized` (version 1, thresholds 1, 10, 25, 50, 100, titles « Première idée réalisée » / « {count} idées réalisées ») MUST count the non-deleted réalisée ideas, each on the Europe/Paris day of its last state change, oldest first. It follows the existing rules: deterministic ids, evaluation after local writes, silent after sync, never revoked. *Amended 2026-12-17 by 024 (FR-021): it counts free ideas only; a project idea's realization counts as a day of code (`code_progress_days`). When a realization reaches a réalisation, that celebration replaces « Idée réalisée » (FR-022).*
- **FR-049**: The récap MUST show an « Idées » section for any period in which ideas were noted (by `createdAt` day) or realised (by the day of the state stamp of a réalisée idea), with deleted ideas excluded. It shows « {n} idée(s) notée(s), {m} réalisée(s) », only the non-zero part when one count is 0, and one line per realised idea. *Amended 2026-12-17 by 024 (FR-021): the section counts free ideas only, so a period with only project ideas has no « Idées » section; the « Code » line counts realized project ideas instead (« 4 jours de code, 4 idées réalisées »), archived projects included.*
- **FR-050**: A period that only has ideas MUST NOT be reported as empty.
- **FR-051**: Ideas MUST NOT become récap domain events: Fil de vie, « Ta semaine », the heatmap, goals and the 014 suggestions are unchanged.

**Data, sync, migration, rollout**

- **FR-053**: The item type `idea` MUST be added to the shared item domain and wire, with statuses `open`, `realized` and `archived` (null reads as open). Its allowed fields are the text (`notes`), the state, `resurfacedOn` and `snoozedUntil`; every other type-specific field MUST be null, and `notes` MUST be non-blank.
- **FR-054**: `resurfacedOn` and `snoozedUntil` MUST be optional calendar dates on the wire, allowed only on ideas, and merged per field like every item field (the merge list derives from the wire schema).
- **FR-055**: Every write path (create, edit, state, delete, restore, claim, snooze) MUST work offline and sync on the existing items channel.
- **FR-056**: The migration (`0027_idea_items`, number fixed at merge time) MUST be additive and safe while the previous release serves: a new `item_type` value, two nullable date columns, a replaced `items_type_fields` check that accepts every row old code writes and adds the idea branch, and a check that keeps the new columns null outside ideas. There is no data migration and no IndexedDB version change.
- **FR-057**: Server push validation MUST reject an idea with another type's field, a blank text or an unknown status, and any non-idea row with `resurfaced_on` or `snoozed_until` (422 for the batch, as today). The database checks MUST reject the same rows.
- **FR-058**: Per-user isolation MUST hold for ideas; automated tests prove another account can neither pull nor overwrite them.
- **FR-059**: The rollout MUST follow [research R16](research.md#r16--rollout-strict-wire-old-tabs-and-the-deploy-order): one release, the migration before the new app, and no rollback past 021 once ideas exist (roll forward instead).

**Naming, navigation, links**

- **FR-061**: The 014 Aujourd'hui block MUST be renamed « Une suggestion »: visible heading `today.suggestion.title`, « Plus tard » `today.suggestion.later`, component `SuggestionCard`, test ids `today-suggestion` and `today-suggestion-subject`. `suggestions.intro` MUST no longer say « idées ». No `today.idea.*` key may remain.
- **FR-062**: In code and copy, « idée » MUST only name the owner's ideas. The music-practice composition stage « Idée » (`musicPractice.status.composition.idea`) is a different domain and stays.
- **FR-063**: The nav entry MUST be one more `libraryEntry("ideas", "/lists/ideas", "list.ideas", "idea")` in `LIBRARY_ENTRIES`, with `LibraryEntryKey` widened by `"ideas"`. Ideas never appear in the Pratiques hub or in Souvenirs.
- **FR-064**: Ideas MUST NOT have « Liés », MUST NOT be offered by the LinkPicker or the link search, and the `ideas_realized` réalisation MUST NOT link to an idea.

**Accessibility and quality**

- **FR-066**: Every control MUST be ≥ 44 × 44 px with a visible focus. The text areas MUST use ≥ 16 px text. Swipes MUST have the action-sheet equivalent. The card MUST be a labelled region with a heading. State chips MUST not rely on colour.
- **FR-067**: Every string MUST go through `t()` / `tPlural()`, with « tu », real plurals, no guilt words (the tone test covers `ideas.*`, `recap.ideas.*`, `quickAdd.idea*`, `today.capture.*`), and dates through `src/i18n/format.ts`. Red is only for real errors.

### Key Entities

- **Idée** (item, type `idea`): the full text (`notes`), the derived title, the state (`open`, `realized`, `archived`), the date noted (`createdAt`), soft delete (`deletedAt`) and HLC field stamps. The realisation and archive dates are read from the state's stamp.
- **Resurfacing marks** (fields of the idea): `resurfacedOn` is the last Aujourd'hui day it came back; `snoozedUntil` is the day before which it stays asleep after « Plus tard ».
- **Today's resurfaced idea** *(derived, never stored)*: the output of the rule for today's date.
- **Ideas summary of a récap period** *(derived)*: ideas noted, ideas realised, and the realised ideas.
- **Réalisation `ideas_realized`** (015 achievement row, existing table): earned at the thresholds.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: An idea is saved in **≤ 2 taps** plus typing from Aujourd'hui (shortcut, « Noter l'idée ») and from the Idées list (+, « Noter l'idée »), and in **≤ 3 taps** from any other main screen (+, « Idée », « Noter l'idée »). The e2e test counts the taps.
- **SC-002**: On a 390 × 844 viewport with 4× CPU throttling, offline, over 10 consecutive captures: tap → field ready (`muni:idea-capture`) **≤ 500 ms** at p95, and « Noter l'idée » → stored (`muni:idea-save`) **≤ 150 ms** at p95.
- **SC-003**: Three ideas captured offline (one with 5 lines and a blank line) are found byte for byte (after the trim rule) after an offline reload, and on a second device after **one** sync once online.
- **SC-004**: On at least 20 text fixtures (multi-line, CRLF, emoji, a 2 000-character single line, leading and trailing blank lines, a 50 001-character text), the stored text and the derived title match FR-011 to FR-013 in **100 %** of cases (unit).
- **SC-005**: In **100 %** of concurrent text edits of one idea by two devices (unit property test over interleavings, and an integration test through the sync routes and PostgreSQL), the merged title equals the title derived from the merged text.
- **SC-006**: Every transition (open ↔ réalisée, open ↔ archivée, réalisée ↔ archivée, delete, restore) takes **≤ 2 taps** from the list or the page, and « Annuler » restores the previous state in **100 %** of e2e cases.
- **SC-007**: The resurfacing rule matches the decision table of [contracts/resurfacing-rule.md](contracts/resurfacing-rule.md) in **100 %** of at least 30 unit cases. A seeded 365-day simulation with 40 ideas, random owner answers and two devices that sync between openings shows **0** days with two ideas, **0** pairs of consecutive resurfacing days with the same idea while another idea was a candidate, **0** showings within 14 days of the previous one or during a snooze, and **0** resurfacing days closer than 3 days. Two devices that each claimed a different idea offline return the same idea after **one** sync.
- **SC-008**: In e2e with a fixed clock, the card shows the expected idea and age sentence, « Plus tard » keeps it away for 30 days, the next resurfacing day shows another idea, and « Réalisée » moves it to « Réalisées ».
- **SC-009**: Toggling réalisée → ouverte → réalisée on one idea in one session shows exactly **1** celebration; bulk and sync changes show **0** (unit and e2e).
- **SC-010**: A month seeded with 8 ideas noted and 2 realised reads exactly « 8 idées notées, 2 réalisées » and lists **2** lines; a month without realisations reads « 3 idées notées » (unit and e2e).
- **SC-011**: Aujourd'hui still shows all its blocks in **< 1 s** offline with 1 000 items, 300 of them ideas, with 4× CPU throttling (016 SC-010 extended).
- **SC-012**: axe reports **0** serious or critical violations on the Idées list (each tab), the idea page (read and edit), quick add on « Idée », and Aujourd'hui with the card, in light and dark. Every control is ≥ 44 px, and both text areas use ≥ 16 px text (e2e).
- **SC-013**: `fr.json` holds **0** `today.idea.*` keys, the 014 block's heading reads « Une suggestion », and **0** idea strings fail the tone deny list (unit).
- **SC-014**: An idea is found by a word that only appears on its fourth line, in the global search and in the list's search (e2e).
- **SC-015**: The migration round trip (`up`, `down`, `up`) passes; pre-021 rows are untouched; a book with `resurfaced_on` and an idea with a blank text are rejected by the push validation (422) and by the database (integration).

## Assumptions

- 016 (quick add, Aujourd'hui, lists, read and edit views, celebrations), 011, 014 and 015 are on `main`. They are.
- One owner, a few hundred ideas at most (constitution scale).
- The owner mostly uses an installed iPhone PWA, and sometimes a desktop browser.
- iOS dictation inserts text into any focused text field; Muni only has to leave the field alone while the owner speaks.
- French UI terms: **Idée**, **Idées**, **Noter l'idée**, **Ouverte / Ouvertes**, **Réalisée / Réalisées**, **Archivée / Archivées**, **Archiver**, **Rouvrir**, **Plus tard**, **Une suggestion** (the 014 block).

## Out of Scope (v1)

- « Transformer en… » (into a book, a recipe, a souvenir…) (owner decision 3).
- Tags, categories, dates, priorities, reminders or any other field (owner decision 2).
- Links, « Liés » and the LinkPicker (owner decision 6).
- Notifications of any kind (owner decision 4).
- A Réglages switch to turn resurfacing off (Ce jour-là has one; it can be added later the same way).
- Ideas in Fil de vie, « Ta semaine », the heatmap, goals or 014 suggestions (D13).
- Photos, voice notes or attachments (dictation types text).
- Sharing ideas.
- Merging two ideas, or keeping several versions of an idea's text.

## References

- [016 Refonte « Aube »](../016-refonte-aube/spec.md) and its [ui-routes](../016-refonte-aube/contracts/ui-routes.md)
- [014 Activity suggestions](../014-activity-suggestions/), [015 Memories & growth](../015-memories-growth/), [011 Periodic recap](../011-periodic-recap/)
- [018 Livres envies](../018-livres-envies/spec.md) (rollout of a new item wire key)
- [Design specification](../../docs/design-specification.md)
- [Constitution](../../.specify/memory/constitution.md)
