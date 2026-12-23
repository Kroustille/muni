# Contract: Idées — routes, screens and copy

**Applies to**: US1 to US5. Amends [016 ui-routes](../../016-refonte-aube/contracts/ui-routes.md) for quick add, Aujourd'hui, lists and item detail. Phone layouts are specified at **390 × 844**; desktop follows the existing responsive rules.

## Routes

| Route | Screen | Reached from |
|---|---|---|
| `/lists/ideas` | Idées list | Bibliothèque entry « Idées »; desktop sidebar (Bibliothèque › Idées); the idea page's back link |
| `/items/[id]` (idea) | Idea page (read, `?edit=1` edit) | list rows; search results; celebration toast; Aujourd'hui card; récap lines |
| `/` | Aujourd'hui (shortcut and card) | bottom bar |
| `/recap` | Récap « Idées » section | Souvenirs › « Regarder en arrière » › Récap |

No new route segment: `/lists/[type]` gains `ideas` through `ROUTE_TO_TYPE`.

## Navigation entry (`src/components/nav-config.ts`)

```ts
export type LibraryEntryKey =
  | "books" | "movies" | "artists" | "tracks" | "recipes" | "shopping" | "ideas";

export const LIBRARY_ENTRIES: readonly LibraryEntry[] = [
  // … existing entries unchanged …
  libraryEntry("ideas", "/lists/ideas", "list.ideas", "idea"),   // last
];
```

- Bibliothèque page: the row « Idées » (`library-entry-ideas`) with the `Lightbulb` tile in `plume`, hint `library.count.ideas` (« 14 idées », « 1 idée ») or « Liste vide » (existing `library.empty`), below « Chercher dans ta bibliothèque » and after Courses.
- Desktop sidebar: « Idées » nested under Bibliothèque, after Courses.
- `ROUTE_ENTRY_POINTS` (route-map test) gains `/lists/ideas`. `libraryEntryForItemType("idea")` returns the new entry (detail back link « ← Idées »).
- `quickAddChipFromPath("/lists/ideas")` → `idea`.

## Quick-add sheet (amends 016)

| Element | Contract |
|---|---|
| Field | one `<textarea rows={1}>` (`data-testid="quick-add-input"`, same label), auto-growing to 6 lines then scrolling; ≥ 16 px |
| Chips | **Tout · Idée · Livre · Film · Musique · Recette · Courses · Souvenir**; `quick-add-chip-idea`, `Lightbulb` icon, label « Idée » |
| « Idée » mode | placeholder « Écris ou dicte ton idée… »; hint below the field « La première ligne sert de titre. » (`quick-add-idea-hint`, `aria-describedby`); `autoCorrect="on"`, `spellCheck`, `autoCapitalize="sentences"`, `enterKeyHint="enter"`; Return inserts a line; ⌘/Ctrl + Return saves; no barcode button; no catalog group; no « Déjà chez toi » |
| Save row | « Noter l'idée » (`quick-add-idea-save`, `data-manual="idea"`), the `Lightbulb` tile, the idea's first line as meta; shown when the text holds a non-blank character |
| After save | field cleared, focus kept, keyboard stays up; footer line « 1 idée notée : {titre} » / « 2 idées notées : {titre}, {titre} » (`quick-add-idea-saved`); live region « Idée notée. » |
| Too long | above 50 000 characters the save row is replaced by the `sourdine` line « Ton idée est trop longue : 50 000 caractères au plus. » |
| Other modes | unchanged behaviour: Return never inserts a line; pasted line breaks become spaces; autocorrect off |
| « Autre » rows (Tout) | « Souvenir « {q} » — Avec la date d'aujourd'hui » · **« Idée « {q} » »** (`data-manual="idea"`) · « Ajouter aux courses » · … (the rest unchanged) |
| Offline | the « Idée » chip shows no network line (nothing to fetch) |
| Open from | the existing openers, plus Aujourd'hui « Idée » shortcut (preset Idée) and `/lists/ideas` + (preset Idée) |

Performance marks (FR-010): `muni:idea-capture-open`, `muni:idea-capture-ready`, `muni:idea-save-start`, `muni:idea-saved`; measures `muni:idea-capture`, `muni:idea-save`.

## Aujourd'hui (amends 016)

**Capture field**: one wrapper styled as the existing field (`rounded-card`, `border-trait`, `bg-carte`, ≥ 56 px tall) holding two sibling buttons:
- `today-capture` (unchanged: `+` tile, « Qu'est-ce que tu veux retenir ? », opens quick add on Tout), taking the remaining width;
- `today-capture-idea`: `Lightbulb` (18 px, `plume`) + « Idée » (13 px, `sourdine`), ≥ 44 × 44 px, separated by a 1 px `trait` divider, `aria-label="Noter une idée"`; opens quick add on Idée.

**Block order** (testids):

```text
today-greeting · today-capture (+ today-capture-idea) · today-welcome · on-this-day-card
· today-in-progress · today-week · today-idea-resurfacing · today-suggestion · today-quote
```

When 020's « Projets » block is on `main`, it sits where 020 puts it (before `today-week`); the resurfacing card stays right after `today-week`.

**Resurfacing card** (`today-idea-resurfacing`), shown only when the rule returns `show` ([resurfacing-rule.md](resurfacing-rule.md)):

```text
┌───────────────────────────────────────────────┐
│ (icon) Il y a un mois, tu as noté…            │  heading (Figtree 600, 15 px), Lightbulb in plume
│                                               │
│ « Essayer la randonnée du lac, en partant     │  Newsreader italic 17 px, ≤ 4 lines,
│   tôt pour voir le lever du soleil »          │  link to /items/{id} (today-idea-resurfacing-text)
│                                               │
│ [ Réalisée ]   Archiver   Plus tard           │  secondary Button + two quiet text buttons
└───────────────────────────────────────────────┘
```

- `<section aria-labelledby>` with the heading as its name; the text is a link (`today-idea-resurfacing-text`).
- Buttons: `today-idea-resurfacing-realize` (secondary, never `aube`-filled: the + slot stays the screen's one primary), `today-idea-resurfacing-archive` and `today-idea-resurfacing-later` (quiet). All ≥ 44 px.
- After an answer the card leaves (no layout jump below it: the gate keeps the order, the card collapses with the standard 150 ms fade, none under reduced motion) and the undo toast shows: « « {titre} » : Réalisée » / « « {titre} » : Archivée » / « Ton idée reviendra plus tard. », each with « Annuler ».
- The card joins the first-read gate and `muni:today-ready` (FR-042).

**Renamed 014 block** (`today-suggestion`, formerly `today-idea`): heading « Une suggestion » (`today.suggestion.title`), subject `today-suggestion-subject`, « Plus tard » `today.suggestion.later`. Behaviour unchanged.

## Idées list (`/lists/ideas`)

| Element | Contract |
|---|---|
| Header | « Idées » + count « 14 idées » (live ideas, every state); trailing « Ajouter » (quiet IconButton on mobile, opens quick add on Idée) |
| Tabs | SegmentedTabs `list-tab-open` « Ouvertes », `list-tab-realized` « Réalisées », `list-tab-archived` « Archivées »; always opens on « Ouvertes » |
| Tools row | search « Chercher dans tes idées » (matches the whole text); « Filtres » keeps Trier par (date) and Ordre only |
| Groups | « Réalisées »: one group « Récemment réalisées », sorted by realisation date |
| Row | `ListRow` (`list-row`): `Lightbulb` icon tile (no cover), title = display title (≤ 2 lines), meta « notée {quand} » / « réalisée {quand} » / « archivée {quand} » (`formatDaysAgoFr`); no trailing indicator |
| Swipe right | « Réalisée » (in Ouvertes) / « Rouvrir » (in Réalisées and Archivées), `plume` background |
| Swipe left | « Supprimer » (`sourdine`) + undo toast |
| Action sheet | « Ouverte » · « Réalisée » · « Archivée » (current one checked) · « Supprimer » |
| Toast | `list.statusChanged` « « {titre} » : {état} » + « Annuler » |
| Bulk | « Sélectionner » keeps only « Supprimer » |
| Empty list | `Lightbulb` illustration tile, « Note une idée dès qu'elle te traverse l'esprit : une ligne suffit. » and the hint line; the + slot stays the only primary |
| Empty tab | « Rien dans cet onglet pour l'instant. » (existing) |

## Idea page (`/items/[id]` for an idea)

**Read mode**, top to bottom:

1. Top bar: « ← Idées » (`detail-back`) · « Modifier » (`detail-edit`).
2. State chip (`idea-state`): `Circle` « Ouverte » / `CheckCircle2` « Réalisée » / `Archive` « Archivée », `plume` tint, icon + label.
3. The text (`idea-text`): Newsreader italic, 19 px, `white-space: pre-wrap`, `overflow-wrap: anywhere`, left rule in `plume`.
4. Dates (13 px, `sourdine`): « Notée {quand} »; plus « Réalisée {quand} » or « Archivée {quand} ».
5. Actions: open → **Réalisée** (`idea-realize`, secondary) + **Archiver** (`idea-archive`, quiet); réalisée or archivée → **Rouvrir** (`idea-reopen`, secondary) + the other end state as a quiet button.
6. « Supprimer » (quiet text, `detail-delete`) → undo toast.

No « Liés », no stars, no cover, no Informations block.

**Edit mode** (`?edit=1`): one text area (`idea-edit-text`, ≥ 16 px, autocorrect on, auto-growing, label « Ton idée »), sticky bar « Annuler » / « Enregistrer » (`idea-edit-save`, primary). Empty → « Enregistrer » disabled + hint « Écris quelque chose, ou supprime l'idée. »; > 50 000 characters → the too-long line. The existing dirty guard and « Modifications enregistrées » status apply.

> **Amended by [028](../../028-edition-directe/spec.md), 2026-12-23.** No « Modifier » (`detail-edit`) and no edit mode: `?edit=1` opens the page and leaves the address. The text (`idea-text`, `data-field="text"`) is touched and edited in place; Return makes a line, « OK » (`edit-ok`), Échap or a tap elsewhere saves it, with « Idée modifiée » and « Annuler ». Emptied, it comes back with « Une idée garde quelques mots : la tienne est revenue. »; over 50 000 characters, the too-long line shows, the field stays open and « Rétablir » is offered. « Réalisée le … » of a project idea (024) is touched too, and opens the small day sheet. The split panel edits as the page does, with « Ouvrir la fiche ».

## Search (`/search`)

Ideas appear in the results with the label « Idée », the `Lightbulb` tile, the display title, and the first matching line as meta when the match is not in the title. A tap opens the idea page. Ideas are not offered in the LinkPicker.

## Récap (`/recap`)

« Idées » section (`recap-ideas`) after the domain sections: the sentence (`recap-ideas-summary`) and up to 10 lines (`recap-ideas-line`: `Lightbulb`, title, « Réalisée {date} », link), then « et {n} autres » when more. Hidden when the period has no idea noted or realised.

## Celebration

Existing toast: « Idée réalisée : {titre}. » (`celebration.ideaRealized`), 4 s, polite, tap opens the idea. Réalisation titles: « Première idée réalisée », « {count} idées réalisées ».

## Copy (`fr.json`)

| Key | French |
|---|---|
| `type.idea` | Idée |
| `list.ideas` | Idées |
| `library.count.ideas_one` / `_other` | {count} idée / {count} idées (Bibliothèque hint and list header, through `LIST_COUNT_KEY`) |
| `list.search.placeholder.idea` | Chercher dans tes idées |
| `list.tab.open` / `list.tab.realized` / `list.tab.archived` | Ouvertes / Réalisées / Archivées |
| `list.group.recentlyDone.idea` | Récemment réalisées |
| `list.empty.idea` | Note une idée dès qu'elle te traverse l'esprit : une ligne suffit. |
| `list.swipe.realize` / `list.swipe.reopen` | Réalisée / Rouvrir |
| `status.open` / `status.realized` / `status.archived` | Ouverte / Réalisée / Archivée |
| `ideas.meta.noted` / `.realized` / `.archived` | notée {when} / réalisée {when} / archivée {when} |
| `ideas.page.noted` / `.realized` / `.archived` | Notée {when} / Réalisée {when} / Archivée {when} |
| `ideas.action.realize` / `.archive` / `.reopen` | Réalisée / Archiver / Rouvrir |
| `ideas.edit.label` | Ton idée |
| `ideas.edit.empty` | Écris quelque chose, ou supprime l'idée. |
| `ideas.text.tooLong` | Ton idée est trop longue : 50 000 caractères au plus. (quick add and the edit mode) |
| `quickAdd.chip.idea` | Idée |
| `quickAdd.idea.placeholder` | Écris ou dicte ton idée… |
| `quickAdd.idea.hint` | La première ligne sert de titre. |
| `quickAdd.idea.save` | Noter l'idée |
| `quickAdd.manual.idea` | Idée « {query} » |
| `quickAdd.idea.saved_one` / `_other` | {count} idée notée : {titles} / {count} idées notées : {titles} || `quickAdd.announce.idea` | Idée notée. |
| `today.capture.idea` | Idée |
| `today.capture.ideaLabel` | Noter une idée |
| `ideas.resurface.*` | see [resurfacing-rule.md](resurfacing-rule.md#copy) |
| `date.weeksAgo_one` / `_other` | il y a une semaine / il y a {count} semaines |
| `date.monthsAgo_one` / `_other` | il y a un mois / il y a {count} mois |
| `today.suggestion.title` (was `today.idea.title`) | Une suggestion |
| `today.suggestion.later` (was `today.idea.later`) | Plus tard |
| `suggestions.intro` (reworded) | Deux suggestions pour te remettre en route — sans obligation. |
| `recap.ideas.title` | Idées |
| `recap.ideas.noted_one` / `_other` | {count} idée notée / {count} idées notées |
| `recap.ideas.realizedShort_one` / `_other` | {count} réalisée / {count} réalisées |
| `recap.ideas.both` | {noted}, {realized} (→ « 8 idées notées, 2 réalisées ») |
| `recap.ideas.realizedOnly_one` / `_other` | {count} idée réalisée / {count} idées réalisées |
| `recap.ideas.more_one` / `_other` | et {count} autre / et {count} autres |
| `celebration.ideaRealized` | Idée réalisée : {title}. |
| `progression.achievement.rule.ideas_realized_one` / `_other` | Première idée réalisée / {count} idées réalisées |

Every key above is checked by the i18n audit; the `ideas.`, `recap.ideas.`, `quickAdd.idea`, `today.capture.` and `today.suggestion.` keys join the tone test's deny list scope.
