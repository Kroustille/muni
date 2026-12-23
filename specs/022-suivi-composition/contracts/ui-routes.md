# Contract: Suivi de composition — routes, screens and copy (022)

**Amends**: [012 composition-workflow-ui](../../012-music-practice/contracts/composition-workflow-ui.md), [012 ui-routes](../../012-music-practice/contracts/ui-routes.md), 016 Aujourd'hui | **Spec**: [../spec.md](../spec.md) | **Rules**: [focus-and-stall-rules.md](focus-and-stall-rules.md) | **Research**: [R13](../research.md#r13--aujourdhui-placement-and-the-gentle-nudge-cap), [R20](../research.md#r20--screens-rebuild-the-list-and-the-page-on-the-ui-kit)

Every screen is built from the UI kit (`src/components/ui`: `Button`, `Card`, `Chip`, `IconButton`, `SegmentedTabs`, `Sheet`, `TextField`, `Toast`) and the rows of `src/components/rows`. No new UI-kit component and no change to a UI-kit API. Music practice keeps its colour `--musique` and its `Guitar` icon (`LIST_TYPE_VISUAL.musicPractice`). Viewport of reference: 390 × 844.

## Routes

| Route | Change |
|---|---|
| `/music-practice/compositions` | Rebuilt list: status tabs, stage groups, one-field quick add |
| `/music-practice/compositions/[id]` | Rebuilt page: stepper, checklist, sessions, « Je bloque ». Query `?session=start` opens the start sheet on arrival, `?session=end` the end sheet of the running session (ignored when none); the query is removed from the URL once the sheet opens (`router.replace`) |
| `/` (Aujourd'hui) | Focus tile in « En cours »; stall card; the gentle-nudge cap |
| `/practices` (Pratiques hub) | Musique row: « Séance de composition en cours » while a session runs |
| `/recap` | « Composition » summary; session lines |

No new route. The music-practice layout and its `HubTabs` are unchanged.

---

## Compositions list (`/music-practice/compositions`)

```text
┌──────────────────────────────────────────────┐
│ Compositions                                 │  page title (existing HubTabs above)
│ ┌──────────────────────────────┐ [Ajouter]   │  TextField (16 px) + secondary Button
│ │ Titre de la composition      │             │  composition-quick-add-title / -submit
│ └──────────────────────────────┘             │
│ [ En cours | En pause | Terminées | Archivées ]  SegmentedTabs (composition-tabs)
│ 🔍 Chercher une composition                  │  existing search, by title
│                                              │
│ MIXAGE                                        │  surtitre per stage group (composition-group-{stage})
│  Nuit claire               📌                │  row: title, pin icon when pinned
│  Dernière séance il y a 2 jours              │  meta (sourdine)
│ ARRANGEMENT                                   │
│  Lumière basse                               │
│  Dernière séance le 10 nov.                  │
│ IDÉE                                          │
│  Grain de sel · Ajoutée hier                 │
│ ÉTAPE À CHOISIR                               │  legacy rows without a stage
│  Vieux morceau · Dernière séance le 3 mars   │
└──────────────────────────────────────────────┘
```

- Tabs: `composition-tab-in_progress`, `-paused`, `-finished`, `-archived`. Always opens on « En cours ». Legacy status `idea` shows under « En cours ».
- « En cours » groups by stage, closest to release first: Sorti (reopened rows), Master, Mixage, Arrangement, Sound design, Développement, Idée, then « Étape à choisir ». Groups without rows are omitted. Inside a group: last activity descending, then French title order.
- The other tabs are flat lists, last activity descending; a row in « Terminées » reads « Sorti le 12 déc. » when released, else « Terminée le 3 déc. ».
- Row (`composition-row-{id}`, a `ListRow` link to the page, ≥ 56 px): title (Figtree 600), meta « {Étape} · Dernière séance {quand} » outside « En cours » / « Dernière séance {quand} » inside (the group already names the stage), or « Ajoutée {quand} » when the composition has no session; « Séance en cours » in `--musique` when running; a `Pin` icon (aria-label « Épinglée sur Aujourd'hui ») when pinned.
- Quick add: title only; creates « Idée », « En cours »; the new row appears in « Idée » and a toast « {titre} ajoutée » offers « Annuler ». The status select (`composition-quick-add-status`) is removed.
- Empty state (`composition-empty`): « Aucune composition pour l'instant. Un titre suffit pour commencer. ». Empty tab: « Rien ici pour l'instant. ».
- « Afficher supprimés » is removed: deletion happens on the page with the undo toast.

---

## Composition page (`/music-practice/compositions/[id]`)

```text
┌──────────────────────────────────────────────┐
│ ‹ Compositions                          ⋯    │  back link + IconButton « Plus d'actions » (composition-menu)
│ Nuit claire                                  │  title (Newsreader 26 px)
│ En cours · dernière séance il y a 2 jours    │  status · meta (composition-status)
│                                              │
│  ●───●───○───◉───○───○───○                    │  stepper (composition-stepper), 7 buttons ≥ 44 px
│ Idée Dév. Sound Arr. Mix Master Sorti        │  short labels under the dots (full names in aria)
│ ARRANGEMENT · 2 sur 4                        │  current stage + progress
│  ☑ Structure posée du début à la fin         │  checklist toggles (composition-check-{key})
│  ☐ Intro et fin                              │
│  ☑ Transitions entre les parties             │
│  ☐ Variations pour relancer l'écoute         │
│  + Ajouter un point                          │  quiet (composition-check-add)
│  [ Étape suivante : Mixage ]                 │  secondary (composition-next-stage)
│                                              │
│ PROCHAINE SÉANCE                    Modifier │  (composition-next-objective)
│ « caler les transitions »                    │  Newsreader italic
│                                              │
│ [ Commencer une séance ]                     │  primary, full width (composition-session-start)
│   Noter une séance passée    Je bloque       │  quiet (composition-session-log / composition-stuck)
│                                              │
│ SÉANCES · 6 séances · 7 h 40                  │  history (composition-sessions)
│  12 déc. · 1 h 25 · Arrangement              │  session row (composition-session-{id})
│  Finir le break — atteint                    │
│  « le break respire mieux sans la nappe »    │
│  …                                            │
│ TOUTES LES ÉTAPES                       ▾    │  disclosure (composition-all-stages)
│ DÉTAILS                                 ▾    │  genre, tempo, humeur, notes, lien, morceaux liés
└──────────────────────────────────────────────┘
```

**While a session runs**, a running card replaces the start row, above the stepper:

```text
┌──────────────────────────────────────────────┐  Card, --musique left rule (composition-running)
│ Séance en cours · 47 min                     │  heading; elapsed refreshed each minute, not live
│ Objectif : finir le break                    │
│ 1 h 30 : une bonne longueur de séance.       │  only from 90 min to 4 h
│ [ Terminer la séance ]          Je bloque    │  primary (composition-session-end) + quiet
└──────────────────────────────────────────────┘
```

After 4 hours the heading reads « Le minuteur tourne depuis hier, 21 h 10 » (or « depuis 14 h 05 » the same day).

- **Stepper**: an `<ol>` of 7 `<button>`s (`composition-stage-{stage}`). Accessible names: « Idée », « Développement », « Sound design, facultatif », … with « , étape actuelle » on the current one, which carries `aria-current="step"`. Done stages (before the current) are filled dots, the current one a ring in `--musique`, later ones empty; the text label is always present. One tap sets the stage (toast « Étape : Mixage », « Annuler »), except « Sorti », which opens the release sheet. A legacy row without a stage shows no current dot and the hint « À quelle étape en es-tu ? » under the stepper.
- **Checklist**: buttons with `aria-pressed`, `Check` icon in a 20 px box, label; own items have a trailing `IconButton` « Supprimer ce point » (`composition-check-remove-{id}`). « Tout est coché pour cette étape. » appears when all are ticked. « + Ajouter un point » is hidden when the stage already has 5 own items, and at « Sorti ».
- **Étape suivante**: hidden at « Master » (Sorti needs its date: the stepper handles it) and at « Sorti ». For a legacy row without a stage it reads « Commencer à l'étape Idée ».
- **Prochaine séance**: shown when set; « Modifier » opens a one-field sheet (`composition-next-objective-sheet`). When empty, a quiet « + Fixer l'objectif de la prochaine séance ».
  *Amended by [028](../../028-edition-directe/spec.md), 2026-12-23: a text touched in place, under « Commencer une séance ». Empty, it is the first button of the « + » line. No sheet. Then come « Notes », « Rangement » (lien, style, tempo, humeur, pistes liées), the « + » line, the history and « Toutes les étapes »; « Détails » is gone.*
- **History**: newest first; each row is a button opening the edit sheet. Row content: day (`formatCalendarDateFr`, short), duration (`formatDurationFr`) or « en cours », stage; the objective with « — atteint » / « — pas encore »; the note in Newsreader italic (2 lines, clamped); « Approche : Boucle 8 mesures ». Old notes look the same, with only the day and the note. More than 10 rows: « Voir les {n} séances » expands.
- **Toutes les étapes**: one block per stage with « {n} sur {total} » and « {durée} » of sessions at that stage, and its checklist (tickable). Closed by default.
- **« ⋯ » menu** (a `Sheet` of quiet buttons, `composition-menu-{action}`): Épingler sur Aujourd'hui / Retirer d'Aujourd'hui · Mettre en pause / Reprendre · Marquer comme terminée / Rouvrir · Archiver / Désarchiver · Renommer · Supprimer. « Supprimer » is not red (it is undoable): toast « {titre} supprimée », « Annuler ». Only the actions valid for the status show.
  *Amended by [028](../../028-edition-directe/spec.md), 2026-12-23: « Renommer » is gone.*
- **Terminée le**: when finished, the header meta reads « Terminée le 3 déc. · Modifier » (date sheet, not after today).
  *Amended by [028](../../028-edition-directe/spec.md), 2026-12-23: the date itself is touched (`composition-finished-sheet`); « Sorti le … » too (`release-sheet`). On a narrow screen or with large text, the seven stages go on several lines.*

### Sheets

All are `Sheet` (focus trap, labelled by their heading, close on « Fermer » and backdrop). Inputs ≥ 16 px. One primary button each.

| Sheet | Test id | Content | Primary |
|---|---|---|---|
| Nouvelle séance | `session-start-sheet` | « Objectif de la séance » (TextField, prefilled, placeholder « Ex. : finir le break »); « Étape travaillée » (chips of the 6 working stages, current selected; `session-stage-{stage}`); « Approche : … » line when it comes from « Je bloque » | **Lancer le minuteur** (`session-start-submit`) |
| Fin de séance | `session-end-sheet` | « Durée » (hours and minutes fields, prefilled; empty after 4 h with « Combien de temps as-tu travaillé ? » and chips `session-duration-30/60/90/120`); « Objectif atteint ? » chips **Oui** / **Pas encore** (`session-reached-yes/no`) when the session has an objective; « Étape travaillée »; « Approche : … » when set; « Note » (textarea, placeholder « Comment ça s'est passé ? », or « Qu'est-ce qui a marché ? » with an approach); « Prochaine séance » (TextField) | **Enregistrer la séance** (`session-end-submit`); quiet **Supprimer la séance** |
| Séance passée | `session-log-sheet` | « Jour » (date, today, not after today), « Durée » (optional), « Objectif », « Objectif atteint ? », « Étape travaillée », « Note » | **Enregistrer** (`session-log-submit`) |
| Modifier la séance | `session-edit-sheet` | every field; for a timer session « Début » and « Durée » | **Enregistrer**; quiet **Supprimer** |
| Une approche à essayer | `stuck-sheet` | approach name (Figtree 600, 17 px), its two lines (`stuck-approach-{id}`), « {n} sur 5 » (sourdine) | **J'essaie** (`stuck-try`); quiet **Autre approche** (`stuck-next`), **Noter un essai** (`stuck-note`, expands a note field and « Enregistrer ») |
| Date de sortie | `release-sheet` | « Date de sortie » (date, today; past dates, or up to a year ahead for a scheduled release; error « La date de sortie doit être dans l'année qui vient. ») | **Enregistrer** (`release-submit`) |
| Ajouter un point | `check-add-sheet` | « Nouveau point pour {étape} » (TextField, 1–80) | **Ajouter** (`check-add-submit`) |
| Une séance est déjà en cours | `session-busy-sheet` | « {titre} : séance en cours depuis {heure}. » | **Reprendre** (opens that page); quiet **Terminer et commencer** (its end sheet, then this start sheet) |

*Amended by [028](../../028-edition-directe/spec.md), 2026-12-23: « Date de sortie » and « Date de fin » have « Aujourd'hui », « Hier » and « Autre jour… », and no « Enregistrer »; « Pistes liées » (`composition-tracks-sheet`) saves each tap.*

*Amended by 028, 2026-12-23: « Modifier la séance » is named « Séance » (`musicPractice.session.editTitle`) and has no « Enregistrer »: each field is saved when it changes, one toast « Séance modifiée » on closing. The objective and the note are read, then typed in place (`data-field="objective"`, `data-field="note"`), and « + Objectif » and « + Note » stand for the empty ones. `session-timing-status` says why « Début » and « Durée » aren't saved, and what the session keeps. « Supprimer » as before (`session-edit-delete`).*

Toasts (all `role="status"`, with « Annuler » where listed): « Séance lancée » (Annuler: deletes the session and restores the next objective) · « Séance enregistrée : {durée} » · « Séance supprimée » (Annuler) · « Étape : {étape} » (Annuler) · « Point ajouté » / « Point supprimé » (Annuler) · « {titre} : en pause » / « : reprise » / « : terminée » / « : archivée » (Annuler) · « Épinglée sur Aujourd'hui » / « Retirée d'Aujourd'hui » (Annuler) · « Bonne pause. Le morceau t'attendra. ».

---

## Aujourd'hui (amends 016)

### Block order

```text
today-greeting · today-capture (+ today-capture-idea, 021) · today-welcome · on-this-day-card
· today-in-progress [ today-composition-focus (022) · grid: workout (019), books, series ]
· today-projects (020)
· today-week
· today-idea-resurfacing (021) · today-composition-stall (022) · today-suggestion (014; « today-idea » before 021)
· today-quote
```

| Merged before 022 | Where 022 puts its blocks |
|---|---|
| none of 019, 020, 021 | focus tile first in `today-in-progress`; stall card between `today-week` and `today-idea` |
| 019 | the focus tile sits above the grid that holds `today-in-progress-workout` |
| 020 | `today-projects` stays after `today-in-progress`; the stall card stays after `today-week` |
| 021 | the stall card goes after `today-idea-resurfacing`, before `today-suggestion` |
| 019, 020 and 021 | the full order above |

The cap ([gentle-nudge cap](focus-and-stall-rules.md#gentle-nudge-cap)) applies to `today-idea-resurfacing`, `today-composition-stall` and `today-suggestion` / `today-idea`. 022 introduces it in `src/application/today/gentle-nudges.ts`; when 021 is not yet merged, it is called with the stall card and the 014 block only.

### Focus tile (`today-composition-focus`)

```text
EN COURS
┌──────────────────────────────────────────────┐  full width, above the grid; Card with a --musique Guitar tile
│ [♪] Nuit claire                         📌   │  title: link to the page (today-composition-focus-title)
│     Arrangement                              │  stage (sourdine)
│     Prochaine séance : caler les transitions │  or « Dernière séance il y a 2 jours »
│     [ Commencer une séance ]                 │  secondary Button (today-composition-focus-start)
└──────────────────────────────────────────────┘
```

Running:

```text
│ [♪] Nuit claire                              │
│     Séance en cours · 32 min                 │  « depuis hier, 23 h 40 » after midnight / 4 h
│     Objectif : finir le break                │
│     [ Terminer ]                             │  secondary (today-composition-focus-end)
```

- `Commencer une séance` → `/music-practice/compositions/{id}?session=start`; `Terminer` → `?session=end`. Both secondary: the + slot stays the screen's one primary action.
- The tile does not count in the grid's four tiles. « En cours » shows when the tile exists, even with an empty grid.
- It joins the first-read gate; the elapsed time refreshes each minute while visible, without a live region.

### Stall card (`today-composition-stall`)

```text
┌──────────────────────────────────────────────┐
│ (♪) Une composition au repos                 │  heading (Figtree 600, 15 px), Guitar in --musique
│                                              │
│ Lumière basse                                │  link to the page (today-composition-stall-title)
│ Arrangement · dernière séance le 10 nov.     │  sourdine
│ « finir le pont »                            │  next objective, Newsreader italic, when set
│                                              │
│ [ Reprendre ]   Mettre en pause   Plus tard  │  secondary + two quiet text buttons
└──────────────────────────────────────────────┘
```

- `<section aria-labelledby>`; buttons `today-composition-stall-resume` (→ `?session=start`), `-pause`, `-later`. All ≥ 44 px.
- After « Mettre en pause » or « Plus tard » the card leaves (150 ms fade, none under reduced motion) and the toast shows « {titre} : en pause » / « {titre} reviendra plus tard. », each with « Annuler ».
- It joins the first-read gate and `muni:today-ready`.

---

## Pratiques hub (`/practices`)

While a session runs, the Musique row's activity line reads « Séance de composition en cours » (`practices.musicPractice.ongoing`) and the row links to the composition (the hub's existing `ongoing` activity, as fitness). Otherwise « Pratiqué {when} » as today, where sessions count through `lastWorkedAt`.

## Récap (`/recap`)

- Musique lines: « Nuit claire » · « Séance de composition · Arrangement · 1 h 25 ».
- « Composition » summary (`recap-composition`), in the Musique part of the récap, after its lines summary:

```text
COMPOSITION
11 séances · 14 h 20
Temps par étape
  Développement  ▇▇▇▇        3 h 10
  Arrangement    ▇▇▇▇▇▇▇▇▇   6 h 40
  Mixage         ▇▇▇▇▇▇      4 h 30
2 compositions terminées · 1 morceau sorti : Nuit claire
```

Bars are `aria-hidden` and drawn in `--musique`; the text values are the content (a `<dl>`). Parts that are zero are omitted; the whole block is omitted when everything is zero.

## Celebrations and réalisations

- Toasts through the existing celebration queue: « Composition terminée : {titre}. » and « Morceau sorti : {titre}. ». Tap opens the composition.
- Réalisations (Progression): « Première séance de composition » / « {count} séances de composition », « Première composition terminée » / « {count} compositions terminées », « Premier morceau sorti » / « {count} morceaux sortis ». Icon `Guitar`, colour `--musique`, no link.

---

## Copy (`fr.json`)

Every key is tone-tested. `{when}` uses `formatRelativeDayFr`, dates `formatCalendarDateFr`, durations the new `formatDurationFr`, times the new `formatClockTimeFr`.

### Changed

| Key | Before | After |
|---|---|---|
| `musicPractice.status.composition.finished` | Terminé | Terminée |
| `musicPractice.status.composition.archived` | Archivé | Archivée |
| `musicPractice.empty.compositions` | Aucune composition — une idée suffit pour commencer | Aucune composition pour l'instant. Un titre suffit pour commencer. |

`musicPractice.status.composition.idea` stays (stored snapshots, 021 FR-062) and is no longer displayed. `musicPractice.sessionNotes.*` stay until the old note form is removed (T2240), then are deleted. `suggestions.kind.advance_composition` stays.

### New

| Key | French |
|---|---|
| `musicPractice.stage.idea` | Idée |
| `musicPractice.stage.development` | Développement |
| `musicPractice.stage.sound_design` | Sound design |
| `musicPractice.stage.arrangement` | Arrangement |
| `musicPractice.stage.mixing` | Mixage |
| `musicPractice.stage.mastering` | Master |
| `musicPractice.stage.released` | Sorti |
| `musicPractice.stage.none` | Étape à choisir |
| `musicPractice.stage.short.development` / `.sound_design` / `.arrangement` / `.mixing` | Dév. / Sound / Arr. / Mix |
| `musicPractice.stage.optional` | {stage}, facultatif |
| `musicPractice.stage.current` | {stage}, étape actuelle |
| `musicPractice.stage.pickHint` | À quelle étape en es-tu ? |
| `musicPractice.stage.next` | Étape suivante : {stage} |
| `musicPractice.stage.startAtIdea` | Commencer à l'étape Idée |
| `musicPractice.stage.changed` | Étape : {stage} |
| `musicPractice.stage.progress` | {done} sur {total} |
| `musicPractice.stage.allDone` | Tout est coché pour cette étape. |
| `musicPractice.stage.all` | Toutes les étapes |
| `musicPractice.checklist.{key}` | the 23 labels of [data-model § Checklist catalog](../data-model.md#checklist-catalog-srcdomainmusic-practicecomposition-checklistts) |
| `musicPractice.checklist.add` | Ajouter un point |
| `musicPractice.checklist.addTitle` | Nouveau point pour {stage} |
| `musicPractice.checklist.remove` | Supprimer ce point |
| `musicPractice.checklist.added` / `.removed` | Point ajouté / Point supprimé |
| `musicPractice.checklist.tooLong` | 80 caractères au plus. |
| `musicPractice.release.title` | Date de sortie |
| `musicPractice.release.tooFar` | La date de sortie doit être dans l'année qui vient. |
| `musicPractice.release.planned` | Sortie prévue le {date} |
| `musicPractice.release.meta` | Sorti le {date} |
| `musicPractice.finished.meta` | Terminée le {date} |
| `musicPractice.composition.tabs.in_progress` / `.paused` / `.finished` / `.archived` | En cours / En pause / Terminées / Archivées |
| `musicPractice.composition.quickAdd.placeholder` | Titre de la composition |
| `musicPractice.composition.added` | {title} ajoutée |
| `musicPractice.composition.emptyTab` | Rien ici pour l'instant. |
| `musicPractice.composition.lastSession` | Dernière séance {when} |
| `musicPractice.composition.addedMeta` | Ajoutée {when} |
| `musicPractice.composition.pinned` | Épinglée sur Aujourd'hui |
| `musicPractice.composition.menu` | Plus d'actions |
| `musicPractice.composition.menu.pin` / `.unpin` | Épingler sur Aujourd'hui / Retirer d'Aujourd'hui |
| `musicPractice.composition.menu.pause` / `.resume` / `.finish` / `.reopen` / `.archive` / `.unarchive` / `.rename` / `.delete` | Mettre en pause / Reprendre / Marquer comme terminée / Rouvrir / Archiver / Désarchiver / Renommer / Supprimer |
| `musicPractice.composition.toast.paused` / `.resumed` / `.finished` / `.archived` / `.deleted` | {title} : en pause / {title} : reprise / {title} : terminée / {title} : archivée / {title} supprimée |
| `musicPractice.composition.toast.pinned` / `.unpinned` | Épinglée sur Aujourd'hui / Retirée d'Aujourd'hui |
| `musicPractice.nextObjective.title` | Prochaine séance |
| `musicPractice.nextObjective.set` | Fixer l'objectif de la prochaine séance |
| `musicPractice.nextObjective.edit` | Modifier |
| `musicPractice.session.start` | Commencer une séance |
| `musicPractice.session.startTitle` | Nouvelle séance |
| `musicPractice.session.objective` | Objectif de la séance |
| `musicPractice.session.objectivePlaceholder` | Ex. : finir le break |
| `musicPractice.session.stage` | Étape travaillée |
| `musicPractice.session.launch` | Lancer le minuteur |
| `musicPractice.session.launched` | Séance lancée |
| `musicPractice.session.running` | Séance en cours · {duration} |
| `musicPractice.session.runningNow` | Séance en cours · à l'instant |
| `musicPractice.session.runningSince` | Le minuteur tourne depuis {when}, {time} |
| `musicPractice.session.runningSinceToday` | Le minuteur tourne depuis {time} |
| `musicPractice.session.goodLength` | {duration} : une bonne longueur de séance. |
| `musicPractice.session.objectiveLine` | Objectif : {objective} |
| `musicPractice.session.end` | Terminer la séance |
| `musicPractice.session.endTitle` | Fin de séance |
| `musicPractice.session.duration` | Durée |
| `musicPractice.session.durationAsk` | Combien de temps as-tu travaillé ? |
| `musicPractice.session.durationRequired` | Indique une durée pour enregistrer la séance. |
| `musicPractice.session.reached` | Objectif atteint ? |
| `musicPractice.session.reached.yes` / `.no` | Oui / Pas encore |
| `musicPractice.session.reached.line.yes` / `.no` | atteint / pas encore |
| `musicPractice.session.note` | Note |
| `musicPractice.session.notePlaceholder` | Comment ça s'est passé ? |
| `musicPractice.session.notePlaceholderApproach` | Qu'est-ce qui a marché ? |
| `musicPractice.session.save` | Enregistrer la séance |
| `musicPractice.session.saved` | Séance enregistrée : {duration} |
| `musicPractice.session.delete` | Supprimer la séance |
| `musicPractice.session.deleted` | Séance supprimée |
| `musicPractice.session.log` | Noter une séance passée |
| `musicPractice.session.logTitle` | Séance passée |
| `musicPractice.session.day` | Jour |
| `musicPractice.session.editTitle` | Modifier la séance |
| `musicPractice.session.startedAt` | Début |
| `musicPractice.session.inProgress` | en cours |
| `musicPractice.session.history` | Séances |
| `musicPractice.session.historySummary_one` / `_other` | {count} séance · {duration} / {count} séances · {duration} |
| `musicPractice.session.showAll` | Voir les {count} séances |
| `musicPractice.session.busyTitle` | Une séance est déjà en cours |
| `musicPractice.session.busyText` | {title} : séance en cours depuis {time}. |
| `musicPractice.session.busyResume` / `.busyEndAndStart` | Reprendre / Terminer et commencer |
| `musicPractice.session.approachLine` | Approche : {approach} |
| `musicPractice.stuck.button` | Je bloque |
| `musicPractice.stuck.title` | Une approche à essayer |
| `musicPractice.stuck.position` | {index} sur 5 |
| `musicPractice.stuck.try` / `.next` / `.note` | J'essaie / Autre approche / Noter un essai |
| `musicPractice.stuck.notePlaceholder` | Qu'as-tu essayé ? |
| `musicPractice.stuck.breakToast` | Bonne pause. Le morceau t'attendra. |
| `musicPractice.approach.loop_eight_bars.name` | Boucle 8 mesures |
| `musicPractice.approach.loop_eight_bars.text` | Choisis 8 mesures, mets-les en boucle et termine-les entièrement avant de passer à la suite : chaque son, chaque détail. |
| `musicPractice.approach.loop_eight_bars.objective` | Finir 8 mesures en boucle |
| `musicPractice.approach.reference_track.name` | Une référence |
| `musicPractice.approach.reference_track.text` | Pour la partie qui coince, écoute un morceau du même style que tu aimes et compare : l'énergie, les sons, la place de chaque élément. |
| `musicPractice.approach.reference_track.objective` | Comparer la partie qui coince à une référence |
| `musicPractice.approach.other_element.name` | Partir d'ailleurs |
| `musicPractice.approach.other_element.text` | Laisse de côté ce qui bloque et pars d'un autre élément : la basse, une percussion, un accord. Le reste viendra autour. |
| `musicPractice.approach.other_element.objective` | Repartir d'un autre élément |
| `musicPractice.approach.separate_sound_design.name` | Sound design à part |
| `musicPractice.approach.separate_sound_design.text` | Si chercher le bon son te freine, garde des sons simples pour avancer. Le sound design aura sa propre séance. |
| `musicPractice.approach.separate_sound_design.objective` | Avancer avec des sons simples |
| `musicPractice.approach.take_break.name` | Faire une pause |
| `musicPractice.approach.take_break.text` | Lève-toi, marche, change d'air. Tu reviendras avec des oreilles reposées. |
| `today.composition.focusAria` | Composition en cours : {title} |
| `today.composition.nextObjective` | Prochaine séance : {objective} |
| `today.composition.start` / `.end` | Commencer une séance / Terminer |
| `today.composition.stall.title` | Une composition au repos |
| `today.composition.stall.meta` | {stage} · dernière séance {when} |
| `today.composition.stall.metaAdded` | {stage} · ajoutée {when} |
| `today.composition.stall.resume` / `.pause` / `.later` | Reprendre / Mettre en pause / Plus tard |
| `today.composition.stall.laterToast` | {title} reviendra plus tard. |
| `today.week.compositionSession_one` / `_other` | **{count} séance** de composition / **{count} séances** de composition |
| `practices.musicPractice.ongoing` | Séance de composition en cours |
| `recap.music.line.compositionSession` | Séance de composition |
| `recap.composition.title` | Composition |
| `recap.composition.sessions_one` / `_other` | {count} séance · {duration} / {count} séances · {duration} |
| `recap.composition.byStage` | Temps par étape |
| `recap.composition.finished_one` / `_other` | {count} composition terminée / {count} compositions terminées |
| `recap.composition.released_one` / `_other` | {count} morceau sorti : {titles} / {count} morceaux sortis : {titles} |
| `celebration.compositionFinished` | Composition terminée : {title}. |
| `celebration.compositionReleased` | Morceau sorti : {title}. |
| `progression.achievement.rule.composition_sessions_one` / `_other` | Première séance de composition / {count} séances de composition |
| `progression.achievement.rule.compositions_finished_one` / `_other` | Première composition terminée / {count} compositions terminées |
| `progression.achievement.rule.compositions_released_one` / `_other` | Premier morceau sorti / {count} morceaux sortis |

Durations (`formatDurationFr(minutes)`): `< 60` → « 45 min »; whole hours → « 2 h »; else « 1 h 05 ». Times (`formatClockTimeFr(instant)`, Europe/Paris): « 21 h 10 », « 9 h 05 ». If 019 has already added equivalent helpers to `src/i18n/format.ts` when 022 starts, 022 reuses them.
