# Contract: Book library UI (Phase B)

> **Amended by [028](../../028-edition-directe/spec.md), 2026-12-23.** The book's edit form is gone: everything below is set on the book's page, saved at once with « Annuler ». Tags, série and tome (together) are lines of « Rangement », or « + » buttons when empty. A citation is touched to be edited where it is, with « Supprimer » under it while it is open; adding keeps its sheet. « + Autre édition » opens the picker.

## Book detail — organization

- **Tags**: chip input; autocomplete from existing tags in library; filter list from tag chip on books list.
- **Series**: fields **Série** (name) and **Tome** (position, optional number).
- **Editions**: section **Autres éditions** when other items share `workId`; tap opens sibling detail. Action **Lier à une édition…** opens picker (search by title); **Dissocier** clears `workId` on this item only when safe (see research.md §9).

## Status & progress

- Status picker includes **À lire**, **En cours**, **Lu**, **En pause** (`paused`).
- When **En pause** or **En cours**, show optional **Pages lues** (integer ≤ `pageCount` when `pageCount` set).

## Finish date — « Terminé quand ? »

- Wherever a book becomes **Lu** (quick add, including after an ISBN scan; detail status tabs; edit form), a compact row **Terminé quand ?** follows with three choices: **Aujourd'hui** (default, selected: one tap as before), **Une autre date** (native date input **Date de fin de lecture**, max today) and **Je ne sais plus**. The list swipe and row action sheet stay one tap (today); the day is changed on the detail.
- The detail hero chip says **Lu le 12 mars 2019** (day and month only in the current year) or **Lu, date inconnue**; books marked Lu before this choice keep **Lu en nov. 2026**.
- Moving back to **En cours**, **À lire** or **En pause** clears the day.
- A book read on another day, or on an unknown day, stays in **Lus** and its counts but never celebrates and never counts in « Ta semaine », the récap or goals of the current period (data-model Phase E). No list has a bulk status action, so none offers the choice.

> **Amended 2026-12-23 (028).** « edit form » no longer counts among the places a book becomes **Lu**; on the book's page, « Terminé quand ? » shows only right after **Lu** is touched. Afterwards the hero chip (« Lu le … », « Lu ») opens a small sheet: **Aujourd'hui**, **Hier**, **Autre jour…**, **Je ne sais plus**.

## Lending

- Section **Prêt** : field **Prêté à** (text) + optional date **Depuis le**.
- Action **Marquer comme rendu** clears `loanedTo` and `loanedAt`.
- No history list in v1.

> **Amended 2026-12-23 (028).** No « Prêt » section with fields: « + Prêté à » opens a small sheet (a person, saved from today at once, then « Depuis le » and « Marquer comme rendu »).

## Notes & quotes

- **Notes privées**: existing notes field (multiline).
- **Citations**: list from quote sync; **Ajouter une citation** (text required, page optional); swipe or menu to edit/delete.

## List filters (Phase B partial)

- Filter by **tag** and **series** (in addition to status).
- Title search remains title-only (FR-013).

## Desktop / mobile

- Full parity for Phase B (unlike Phase A scan boundary).

## FR mapping

| UI area | Requirements |
|---------|----------------|
| Tags, series filters | FR-B01, FR-B02 |
| Work grouping / link edition | FR-B07 |
| En pause, pages lues | FR-B03 |
| Prêt | FR-B04 |
| Notes privées | FR-B05 |
| Citations (list UI) | FR-B06 |
