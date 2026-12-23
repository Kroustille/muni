# Contract: Movie / TV library UI (Phase B)

> **Amended by [028](../../028-edition-directe/spec.md), 2026-12-23.** The edit form of films and series is gone: everything below is set on their page, saved at once with « Annuler ». Tags, saga and order (together) and the series reminder (its own sheet) are lines of « Rangement », or « + » buttons when empty. « Vu quand ? » shows only right after **Vu** is touched; afterwards the hero chip (« Vu le … », « Vu ») opens a small sheet: **Aujourd'hui**, **Hier**, **Autre jour…**, **Je ne sais plus**. Episodes are ticked as before, without a toast. A citation is touched to be edited where it is, with « Supprimer » under it while it is open; adding keeps its sheet.

## Film vs série

- **Films**: status **À voir**, **Vu**, **En pause** only — never **En cours**.
- **Séries**: **À voir**, **En cours**, **En pause**, **Vu** (when complete or user marks série vue).

## Tags & franchise

- **Tags**: chip input; filter from list.
- **Franchise / saga**: fields **Saga** (name) + optional **Ordre** within saga; list may group by saga.

## Watch date

- On **Vu**, the watch day is today (one tap, as before). Wherever a film or série becomes **Vu** (quick add, add after search, detail status tabs, edit form), a compact row **Vu quand ?** follows with three choices: **Aujourd'hui** (default, selected), **Une autre date** (native date input **Date de visionnage**, max today) and **Je ne sais plus**. The list swipe and row action sheet stay one tap (today); the day is changed on the detail.
- The detail hero chip says **Vu le 12 mars 2019** (day and month only in the current year) or **Vu, date inconnue**; films marked Vu before this choice keep **Vu en mars 2026**.
- Leaving **Vu** clears the day. A film watched on another day or an unknown day never celebrates and never counts in « Ta semaine », the récap or goals of the current period (data-model Phase E).
- Episodes keep their own day (the day each is ticked).

## Episodes (séries only)

- Section **Épisodes**: grid or list by season; toggle **Épisode vu** per row.
- **Prochain épisode** banner on detail and optional list badge.
- **Rappels**: opt-in notification when next episode air date known (permission).

## Notes & quotes

- **Notes privées**: multiline `notes`.
- **Citations**: child records; add/edit/delete per `movie-quotes-sync.md`.

## FR mapping

| UI | Requirements |
|----|----------------|
| Tags, franchise | FR-B01, FR-B02 |
| Status + watch date | FR-B03–B05 |
| Episodes, next, reminders | FR-B08, FR-B09 |
| Notes, quotes | FR-B06, FR-B07 |
