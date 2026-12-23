# Contract: Music practice UI routes & navigation

**Applies to**: Hub shell, bottom nav or secondary entry, French labels (FR-011).

## Primary entry

| Route | Purpose |
|-------|---------|
| `/music-practice` | Hub default — redirect or default tab **Compositions** |

## Tab routes (nested or query `?tab=` — implementation chooses; e2e uses path below)

| Path | Tab label (fr.json) | Workflow |
|------|---------------------|----------|
| `/music-practice/compositions` | Compositions | A |
| `/music-practice/dj-sets` | Sets DJ | B |
| `/music-practice/apprentissage` | Apprentissage | C |

## Detail routes

| Path | Entity |
|------|--------|
| `/music-practice/compositions/[id]` | `music_composition` |
| `/music-practice/dj-sets/[id]` | `dj_set` |
| `/music-practice/apprentissage/exercises/[id]` | `practice_exercise` |
| `/music-practice/apprentissage/pieces/[id]` | `learning_piece` |
| `/music-practice/apprentissage/plan` | Active `practice_plan` editor |
| `/music-practice/apprentissage/today` | Today planned exercises + mark done |

_Amended by 028, 2026-12-23._ An exercise's page is changed where it is read: a tap on the title (it could not be changed before), on the notes or on the instrument (its chips, in place), and « + Instrument », « + Notes » while they are empty. « Détails » is gone; the category isn't shown. « + Instrument » shows only when there is an instrument to choose: they are added on `/music-practice/apprentissage`. Practice (« Pratiqué aujourd'hui », « Hier », « Autre jour », « + note », « Tes jours de pratique ») is unchanged, and neither an edit nor its « Annuler » adds or removes a day. A day's note is kept in its log as « {title} : {note} »: renaming the exercise renames those lines in the same write. An instrument removed elsewhere reads as none, and a tap on « Pratiqué » no longer records it.

## Navigation placement

- **OD-012-5**: Dedicated typed-domain entry in main shell (same prominence pattern as fitness **Entraînement**).
- Icon + label from i18n keys `musicPractice.nav`, `musicPractice.tabs.*`.

## Apprentissage sub-IA (locked 2026-10-28)

**One screen** at `/music-practice/apprentissage` with vertical **sections** (scroll or in-page anchors — not separate top-level sub-tabs):

1. **Aujourd’hui** (today + recent logs)
2. **Plan** (active plan editor)
3. **Exercices** (library)
4. **Répertoire** (learning pieces)

Optional deep links (e.g. `/music-practice/apprentissage/pieces/[id]`) for detail; hub remains a **single screen** with sections.

## Empty states (copy direction)

- Compositions: « Aucune composition — une idée suffit pour commencer »
- DJ: « Aucun set enregistré »
- Exercises: « Aucun exercice — ajoutez une gamme ou une étude »
- Learning pieces: « Aucun morceau en cours d’apprentissage »

No streak or guilt language (SC-004).

## Deep links from [011](../011-periodic-recap/spec.md)

Recap **Musique** lines MAY deep-link to composition detail, DJ set detail, or apprentissage context via `deepLinkHref` — implemented in **011** recap UI, not **012**.
