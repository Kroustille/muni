# Contract: Séances & progression — routes and screens

**Applies to**: FR-001 to FR-091. French UI with « tu ». Aube tokens and the 016 UI kit (`Button`, `IconButton`, `Sheet`, `SegmentedTabs`, `Chip`, `TextField`, `Toast`, `Card`, `ListRow` with swipe), as in the [design specification](../../../docs/design-specification.md). **One primary (aube) action per screen.** No red except real errors. The sport domain colour (`--sport`) is used small only. It amends [008 ui-routes](../../008-fitness-training/contracts/ui-routes.md), [session-library](../../008-fitness-training/contracts/session-library.md) and [workout-log-ui](../../008-fitness-training/contracts/workout-log-ui.md).

## Routes

| Route | Screen | Status | Entry points |
|---|---|---|---|
| `/fitness` | Sport home | changed | Plus › Sport; sidebar |
| `/fitness/sessions` | Tes séances (list) | changed (was the batch editor) | home « Tes séances › Tout voir » |
| `/fitness/sessions/[id]` | Séance page | **new** | séance rows; « Nouvelle séance » |
| `/fitness/workout/[id]` | Workout (in progress or finished) | changed | Commencer, Reprendre, history rows, Aujourd'hui |
| `/fitness/history` | Historique | changed | home « Récent › Historique » |
| `/fitness/exercises` | Exercices (logged exercises) | **new** | home « Récent › Exercices » |
| `/fitness/exercises/[exerciseId]/progression` | Progression | changed | exercise names (workout, séance page, history detail), Exercices |
| `/fitness/settings` | Réglages du sport | changed | gear in the Sport header |

Add `/fitness/sessions/[id]` and `/fitness/exercises` to `ROUTE_ENTRY_POINTS` (016 route-map test). The bottom-bar slot stays **Plus**.

## Sport home (`/fitness`, `data-testid="fitness-home"`)

From top to bottom. A block appears only when it has something to show.

1. Header « Sport » with the gear IconButton (existing `fitness-settings-link`).
2. **Séance en cours** card (`fitness-resume-card`): « Séance en cours », title, « depuis 18 h 05 » and **Reprendre**, the screen's primary action (aube). If there is none, **today's planned séance** (`fitness-today-planned`): « Prévu aujourd'hui · Haut du corps » with **Commencer** (primary) and **Passer** (quiet).
3. **Prévu** (`fitness-planned-section`): the next 7 days (« Demain · Jambes », « Samedi 12 déc. · Haut du corps »). Each row's « ⋯ » offers **Retirer du planning**.
4. **Tes séances** (`fitness-session-list`): up to 5 rows, `ListRow` style: title, summary (« 3 exercices · il y a 3 jours »), and a quiet **Commencer** button (`fitness-start-session-{id}`). « Tout voir » links to `/fitness/sessions`. When empty: « Crée ta première séance : un titre, quelques exercices, et c'est parti. » with **Nouvelle séance** (primary).
5. **Séance libre** (quiet button, `fitness-free-workout`).
6. **Cette semaine** strip (`fitness-week-strip`): 7 cells L M M J V S D, each with the date number and a state mark: filled `--sport` dot = fait, ring = prévu, short dash = passé, nothing = rien. The caption reads « 2 séances cette semaine » (tPlural). Each cell has an `aria-label` such as « Mardi 8 déc. : 1 séance faite ».
7. **Récent**: 3 workouts (title, « 8 déc. », « 5 exercices · 16 séries · 45 min »), then links **Historique** and **Exercices**.

**Busy sheet** (FR-062, `fitness-busy-sheet`): « Une séance est en cours » / « Haut du corps, depuis 18 h 05 » / **Reprendre** (primary) / **Supprimer et commencer** (quiet; deletes with undo, then starts).

## Tes séances (`/fitness/sessions`)

- Header « Tes séances » with a quiet **Nouvelle séance** (IconButton `Plus`). It opens a Sheet with one field « Titre » (« Créer »), then goes to the new séance page.
- Rows (`fitness-session-row`): title; summary of the first targets (« 3 × 15 pompes · 3 × 8–12 développé couché »); « il y a 3 jours » or « jamais faite ». Tap → séance page. **Swipe left** = **Supprimer** with undo (`fitness-session-row-delete`). « ⋯ » offers **Monter**, **Descendre**, **Dupliquer** and **Supprimer**.
- Toast messages: « Séance supprimée » (existing `fitness.sessions.deleted`) and « Séance dupliquée ».

## Séance page (`/fitness/sessions/[id]`, `data-testid="fitness-session-page"`)

1. Top bar: « ← Tes séances » · « ⋯ » (`fitness-session-menu`: **Planifier**, **Dupliquer**, **Supprimer**).
2. Title, editable in place (TextField at 16 px or more, saved debounced at 400 ms; a blank title shows « Donne un titre à ta séance » and keeps the last saved title).
   *Amended by 028, 2026-12-23: an `h1` in plain text (`fitness-session-title`, `data-field="title"`) that a tap edits in place, saved when it is left, with « Annuler ». A blank title: « Il faut un titre : l'ancien est revenu. ». The hint `fitness-session-title-hint` and the 400 ms save are gone.*
3. Exercise rows (`fitness-session-exercise-{key}`): name; target summary (« 3 × 8–12 · 60 kg · repos 2 min ») or the quiet link **Ajouter un objectif**; a « Progression possible » chip when a suggestion is pending; note in Newsreader italic. Tap → **Objectif** Sheet. « ⋯ » offers **Monter**, **Descendre**, **Voir la progression** and **Retirer**.
4. **Ajouter un exercice** (quiet, plume) opens the existing `ExercisePicker`.
5. « Prochaines dates » (when planned): « Demain » · « Retirer ».
6. Bottom: **Commencer**, the primary action (aube, full width). When this séance is already in progress: **Reprendre**.

### Objectif Sheet (`fitness-target-sheet`)

| Control | Shown for | Details |
|---|---|---|
| **Séries** | all except cardio and mobility | stepper − / +, 1–20 (`fitness-target-sets`) |
| **Répétitions** | measure = reps | SegmentedTabs « Fixe · Fourchette »; fixed: one number (`fitness-target-reps`); range: two numbers « 8 » « à » « 12 » (`fitness-target-reps-min`, `-max`) |
| **Durée** | measure = time | seconds, with « 45 s » or « 1 min 30 » shown (`fitness-target-duration`) |
| **Charge** / **Lest** / **Assistance** | external / bodyweight / assisted | kg input with − / + by step (`fitness-target-load`); bodyweight shows « Poids du corps » with « Ajouter du lest » folded away |
| **Repos** | all | chips « 1 min · 1 min 30 · 2 min · 3 min · Autre » (`fitness-target-rest`); information only, no timer |
| **Note** | all | TextField, ≤ 500 characters, placeholder « Réglage, prise, sensation… » |
| **Suggestions de progression** | all except `load = none` | switch, on by default |
| Avancé › **Pas de charge** | external, bodyweight, assisted | kg, default from the equipment (« 2,5 kg (barre) ») |

The sheet saves on close. Inline errors appear under the field: « La fourchette va du plus petit au plus grand », « Entre 1 et 20 séries ».

*Amended by 028, 2026-12-23: a number that does not read keeps the target as it was, and no longer takes the note away when the sheet closes. Only what was changed in the sheet is written, on its exercise, even if the order changed elsewhere meanwhile; removed elsewhere, the exercise comes back at its place.*

## Workout (`/fitness/workout/[id]`, `data-testid="fitness-workout-editor"`)

1. Top bar: « ← Sport »; title; « 32 min » (in progress) or « 8 déc. · 45 min » (finished); « ⋯ » (`fitness-workout-menu`): **Renommer**, **Supprimer la séance**. For a finished workout it also offers **Modifier** (also shown as a quiet button) and **Enregistrer comme séance**.
2. Exercise card (`fitness-exercise-block-{exerciseId}`, plus `-{index}` when an exercise repeats):
   - Name (a link to the progression page), the « Record personnel » badge (existing), the target chip « Objectif 3 × 8–12 · 60 kg », the rest information « Repos 1 min 30 » (`fitness-exercise-rest`, plain `sourdine` text, shown only when the target has a rest; no countdown), a suggestion chip « Prêt à progresser : 62,5 kg ? » (`fitness-inline-suggestion`, opens a small sheet with **Appliquer** and **Plus tard**), and the note in Newsreader italic.
   - Column header row (visually small, `sourdine`) according to the layout (FR-021): « Série · Précédent · kg · Rép. · ✓ ».
   - Set rows (`fitness-set-row`): the number (or « É » for a warm-up); « Précédent » (« 60 × 12 » or « — »); inputs (`fitness-set-charge`, `fitness-set-reps`, `fitness-set-duration`) at 16 px or more, `inputmode="decimal"` for weight and `numeric` for reps, with placeholders (FR-022); − / + around the weight (`fitness-set-charge-down`, `-up`), visible on the focused row; ✓ toggle (`fitness-set-done`, `aria-pressed`, label « Valider la série 2 »). A done row gets a `plume-pale` ground. The row's « ⋯ » or swipe left offers **Échauffement** and **Supprimer la série**.
   - **+ Série** (`fitness-add-set`) and « Plus » (RPE, distance note).
   - Exercise « ⋯ »: **Modifier l'objectif**, **Monter**, **Descendre**, **Note du jour**, **Retirer l'exercice**.
3. **Ajouter un exercice** (quiet).
4. Bottom: **Terminer la séance**, the primary action (`fitness-workout-complete`). A finished workout in read-only mode shows no primary action, only **Modifier**. In edit mode it shows **OK** (primary) and **Annuler**.

_Amended by 028, 2026-12-23._ The title is a field of the page (`data-field="title"`), live or finished: « Renommer », its sheet (`fitness-workout-rename-*`) and the title of **Modifier** (`fitness-workout-edit-title`) are gone. A finished workout edits « Note du jour » in each card (`data-field="dayNote:…"`, named by the séance row's key, else by the catalog id, with a rank); without a note, `edit-add` (`data-add="dayNote:…"`) is in the card's corner, where « ⋯ » is while editing. During a workout the note keeps its sheet. **Modifier** holds the sets, the exercises and the date, and neither the title nor a note opens meanwhile. The page follows the device; deleted elsewhere, it shows `fitness-workout-gone` with « Restaurer », except while sets are being logged or corrected. « Liés » saves each pick at once.

### Finish summary (`/fitness/workout/[id]` after Terminer, `fitness-finish-summary`)

- « Séance terminée » (Gabarito), « 45 min · 16 séries ».
- **Records personnels** (when any): « Développé couché · 70 kg, ta meilleure charge ».
- **Pour la prochaine fois** (suggestions, `fitness-suggestion-{key}`): one card per suggestion with the sentence (progression-rules copy), **Appliquer** (quiet plume button; there is one primary on the screen, see below) and **Plus tard**.
- **Bilan récupération** (008 US7, kept): Sommeil, Énergie, Courbatures as 1–5 chip rows, plus a Note. Each field saves on its own (A16, landed before 019 with the quick fix).
- **Retour au sport**, the primary action.

## Historique (`/fitness/history`)

- Search field (existing). Rows (`fitness-history-row`): title; « 8 déc. »; « 5 exercices · 16 séries · 45 min »; a label chip « En cours » or « Abandonnée » when applicable. **Swipe left** = **Supprimer** with undo (delete with undo itself landed before 019 with the A4 quick fix; 019 adds the swipe and the menu). « ⋯ » offers **Refaire**, **Enregistrer comme séance** and **Supprimer**.
- Empty state: « Tes séances terminées apparaîtront ici. »

## Exercices (`/fitness/exercises`)

- Rows: exercise name; « 60 kg × 12 · 3 déc. » (the best work set of the last occurrence) or « 3 × 15 · 3 déc. »; tap → progression. Sorted by last use. Search field.
- Empty state: « Les exercices que tu fais apparaîtront ici, avec leur progression. »

## Progression (`/fitness/exercises/[exerciseId]/progression`, `fitness-progression`)

1. « ← » back (to the previous screen); exercise name (Gabarito) with « exercice archivé » when it is missing from the catalog.
2. SegmentedTabs of the relevant metrics (« Max estimé · Charge · Volume », or « Répétitions · Total », or « Durée », or « Assistance »).
3. Chart (`fitness-progression-chart`): hand-built SVG, about 200 px tall, with points in `--sport`, a line, a stepped target line in `controle` with the current target labelled, and date ticks (« oct. », « nov. »). The label (`fitness-progression-current`) always gives the target as the séance states it, « Objectif 3 × 8–12 · 65 kg », on every metric. On « Max estimé » and « Volume » the line sits at what that target is worth for the metric (65 kg × 12 → 91 kg of estimated max), but that converted figure is never written: the owner read « Objectif 91 kg » as a different target. The hidden table's « Objectif » column uses the same wording. Under it, a text summary (« De 55 à 70 kg depuis le 3 sept. ») and a visually hidden table for screen readers. With a single point it shows « Encore une séance et ta courbe apparaîtra. ».
4. **Records personnels**: up to 3 rows with value and date.
5. **Objectif actuel** for each séance containing this exercise (« Haut du corps · 3 × 8–12 · 62,5 kg ») with any pending suggestion.
6. **Séances**: the newest first, « 3 déc. · 60 × 12, 12, 11 », linking to the workout.

## Réglages du sport (`/fitness/settings`)

- **Suggestions de progression** (switch, on by default) and **Suivi d'assiduité** (existing).
- There is no « Enregistrer » button: each control saves at once, and « Enregistré » flashes quietly. The stamped write comes from the A3 quick fix.
- The kg/lb select is removed (OQ-5). There is no rest timer setting (OQ-8).

## Aujourd'hui (016) — « En cours »

A workout tile (`today-in-progress-workout`) shows a `Dumbbell` icon tile in `--sport`, « Haut du corps », and « Séance en cours » with **Reprendre**, or « Prévue aujourd'hui » with **Commencer**. It sits next to the existing book and series tiles.

## i18n keys (new or changed, `fitness.*`, tone-tested)

`fitness.home.resume*`, `fitness.home.planned*`, `fitness.home.sessions*`, `fitness.home.week*` (tPlural pair `fitness.home.weekCount.one` / `.other`), `fitness.week.*` (each day's label: `dayLabel`, `todayDate`, tPlural pairs `done`, `planned`, `skipped`, and `nothing`), `fitness.todayTile.*` (the Aujourd'hui tile), `fitness.busy.*`, `fitness.sessions.*` (list, page, new, duplicate, delete), `fitness.target.*` (sheet labels, summaries, errors), `fitness.workout.*` (columns, previous, done label, warm-up, add set, remove set, remove exercise, move, note, finish, delete, edit), `fitness.rest.info`, `fitness.summary.*`, `fitness.suggest.*` (setTarget, loadUp, repsUp, variant, assistDown, timeUp, deload, apply, later, applied), `fitness.records.*`, `fitness.progression.*` (metrics, empty, summary), `fitness.exercises.*`, `fitness.history.*` (summary, status labels, redo, saveAsSession), `fitness.settings.*` (suggestions, saved), `fitness.planned.*` (planifier, today, tomorrow, remove). Remove the hard-coded French in `week-strip.tsx` and `"Séance"` / `"Séance libre"` / `"−"` literals in code.

Examples (fr.json values):

| Key | Value |
|---|---|
| `fitness.target.summary.range` | « {sets} × {min}–{max} » |
| `fitness.workout.col.previous` | « Précédent » |
| `fitness.workout.doneLabel` | « Valider la série {n} » |
| `fitness.suggest.loadUp` | « Essaie {load} pour {sets} × {reps}. » |
| `fitness.suggest.repsUp` | « Essaie {sets} × {reps}. » |
| `fitness.suggest.deload` | « {exercise} ne bouge plus depuis {count} séances. Une séance plus légère (−10 %) aide souvent à repartir. » |
| `fitness.suggest.setTarget` | « Garder {summary} comme objectif ? » |
| `fitness.suggest.apply` / `.later` / `.applied` | « Appliquer » / « Plus tard » / « Objectif mis à jour » |
| `fitness.rest.info` | « Repos {duration} » |
| `fitness.workout.deleteSession` | « Supprimer la séance » |
| `fitness.busy.title` | « Une séance est en cours » |

## data-testid summary

Existing ids are kept where the element survives: `fitness-home`, `fitness-free-workout`, `fitness-workout-editor`, `fitness-workout-complete`, `fitness-set-reps`, `fitness-set-charge`, `fitness-set-duration`, `fitness-set-rpe`, `fitness-exercise-block-{exerciseId}`, `fitness-exercise-search`, `fitness-exercise-picker`, `fitness-history`, `fitness-history-search`, `fitness-progression`, `fitness-settings`, `fitness-settings-link`, `fitness-week-strip`. These are removed together with the elements they named: `fitness-session-library-editor`, `fitness-session-library-save`, `fitness-session-template-title` (list rows and the séance page replace them), `fitness-session-picker`, `fitness-start-picked-session` (rows replace them), `fitness-settings-save`. The e2e helpers (`tests/e2e/fitness-helpers.ts`) are updated in the same task.
