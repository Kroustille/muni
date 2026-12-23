# Contract: Projets de code — routes and screens

**Applies to**: FR-001–FR-018, FR-023–FR-025, FR-029–FR-034. French UI, « tu », Aube components ([016 ui-routes](../../016-refonte-aube/contracts/ui-routes.md), [design spec](../../../docs/design-specification.md)). The phone viewport is 390 × 844.

## Routes

| Route | Screen | Entry points |
|---|---|---|
| `/projects` | Projets list | Pratiques hub › « Projets » (one tap from the bottom bar); search group header; desktop sidebar (Pratiques entries) |
| `/projects/[id]` | Project page | list rows, Aujourd'hui « Projets » block, récap and fil de vie lines, « Liés » rows, search results, LinkPicker chips |

- `/projects` is a hub entry, so it is within two taps. `/projects/[id]` is a dynamic segment, which the route-map test reaches from its list. **No `ROUTE_ENTRY_POINTS` entry is needed.**
- The section root `/projects` is added to the Pratiques section roots, so the Pratiques slot is highlighted on both routes.

## Navigation: the single place in `nav-config.ts`

The « Pratiques » branch (owner decision 2026-12-10) provides the Pratiques slot, its hub page and its per-entry activity lines. 020 adds exactly:

```ts
// src/components/nav-config.ts — one constant, used by the Pratiques group and its section roots
export const PROJECTS_HUB_ENTRY = hubLink({
  key: "projects",
  href: "/projects",
  labelKey: "codeProjects.nav",          // « Projets »
  hintKey: "codeProjects.hubHint",       // « Tes projets de code et tes avancées »
  icon: FEATURE_VISUAL.code.icon,        // FolderCode
  domain: "code",
});
```

- It is appended to the Pratiques group after Sport, Musique and Plantes, and `/projects` is appended to the Pratiques section roots.
- The entry's **activity line** is registered wherever the nav branch registers lines per entry key. It is provided by `codeProjectsActivityLine()` from `src/application/code-projects/activity-line.ts` and gives « Avancé aujourd'hui » · « Dernière avancée : il y a 3 jours » · « Pas encore d'avancée » · « Note tes projets de code ».
- If the nav branch's API differs from `hubLink`, only this constant and that registration adapt. No other 020 file references the nav.

Test id: `practice-entry-projects` (the Pratiques hub row for `key`).

## Projets list (`/projects`)

1. Header: H1 « Projets », count « 3 projets » (live, non-archived), and **Ajouter** (quiet `IconButton` with `aria-label="Ajouter un projet"`, `data-testid="projects-add"`).
2. Rows (`ListRow`, `data-testid="project-row"`):
   - leading: icon tile `FolderCode` in `--code` (`domainTint("code")`);
   - title: the name (≤ 2 lines);
   - meta (`sourdine`): « Dernière avancée : il y a 3 jours », or « Ajouté hier » when there is no progress yet;
   - trailing indicator (at most one): a check plus « Aujourd'hui » when today is recorded (`data-testid="project-row-today"`).
3. Gestures (016 ListRow):
   - **swipe right**: « Avancé aujourd'hui » (`plume` reveal). When today is already recorded, the reveal reads « Déjà noté aujourd'hui » and nothing is written;
   - **swipe left**: « Supprimer » (`sourdine` reveal) with the undo toast;
   - long-press, or the focus-revealed **Actions** button, opens a sheet: « Avancé aujourd'hui », « Avancé hier », « Archiver » / « Désarchiver », « Supprimer » (`project-action-{today|yesterday|archive|unarchive|delete}`).
4. Sort: FR-012 (last progress, else creation, then `Intl.Collator("fr")`).
5. « Archivés · {n} » (`data-testid="projects-archived-toggle"`): a collapsed disclosure at the bottom (`aria-expanded`). It lists archived rows with the same layout and sort. It is hidden when n = 0.
6. Empty state (no live project): « Note tes projets de code : un nom suffit. Ensuite, un geste pour dire que tu as avancé. » with **Ajouter un projet** (secondary).

The + of the bottom bar stays the screen's only primary action (one aube per screen). On `/projects*` it presets quick add to « Tout », as on every non-list route.

## Create / edit sheet

*Amended by [028](../../028-edition-directe/spec.md), 2026-12-23: it only creates. A project is edited on its page.*

`Sheet` (native `<dialog>`), `data-testid="project-sheet"`, title « Nouveau projet » or « Modifier le projet ».

| Field | Contract |
|---|---|
| « Nom » | required, 1–100 characters; error « Le nom est obligatoire. »; autofocus; `data-testid="project-name"` |
| « Lien (facultatif) » | `type="url"`, placeholder « https://… », `inputmode="url"`; on blur, a value not starting with `http(s)://` shows « Ce lien doit commencer par https:// ou http:// »; `data-testid="project-url"` |
| Name proposal | when the name is empty and a valid link is entered, the name is prefilled from the link's last non-empty path segment (decoded, `.git` dropped); the owner can change it |
| Actions | « Créer » / « Enregistrer » (primary; the sheet hides the bottom bar) · « Annuler » (quiet) |

After **Créer**, the project page opens.

## Project page (`/projects/[id]`)

*Amended by [028](../../028-edition-directe/spec.md), 2026-12-23:*

- *« ⋯ » keeps Archiver / Désarchiver and Supprimer. The name (`project-title`) is edited where it is read.*
- *The link is in « Rangement », after the summary: its address (`project-link-address`), « Ouvrir » (`project-link`), « Changer ». Without one, « + Lien ».*
- *A row of « Tes avancées » is no longer one button: its note is edited in place (field `note`, one owner for each day), or « + note » (`project-day-add-note`) opens it. « Retirer ce jour » (`project-day-remove`) shows beside « OK » while it is open.*
- *« Avancé aujourd'hui », « Hier » on a day already recorded, « + note » (`project-today-note`) and « Voir la note » open that row's note. Today's note is no longer repeated at the top.*
- *« Relier à… » saves each pick at once.*
- *A day removed on another device while its note is typed stays, says « Ce jour n'est plus dans tes avancées. » and offers « Restaurer ».*

1. Top bar: « ← Projets » · « ⋯ » (`project-menu`: Modifier, Archiver / Désarchiver, Supprimer).
2. Header: name (Gabarito 800, 24 px). An « Archivé » chip shows when archived. When a link exists, it shows as `forge.example/someone/carnet ↗` (scheme and `www.` hidden, ellipsis in the middle when long), `target="_blank"`, `rel="noopener noreferrer"`, accessible name « {lien} (s'ouvre dans un nouvel onglet) », `data-testid="project-link"`.
3. Progress block (`data-testid="project-progress"`):
   - **Avancé aujourd'hui** (secondary `Button`, full width, ≥ 48 px, `aria-pressed`, `data-testid="project-today"`). Done state: « ✓ Avancé aujourd'hui ». A tap in the done state opens the note sheet;
   - beside it, when today is recorded: « + note » (quiet, `project-today-note`), or the note itself in Newsreader italic (a tap edits it);
   - a row of quiet links: **Hier** (`project-yesterday`, done state « ✓ Hier ») · **Autre jour…** (`project-other-day`).
4. Summary (`sourdine`, `data-testid="project-summary"`): « 14 jours d'avancée, dont 5 ce mois-ci » · « 1 jour d'avancée » · hidden when 0.
5. « Tes avancées » (H2), grouped by month (surtitre « DÉCEMBRE 2026 »). Rows (`project-day-row`): the date label (« aujourd'hui », « hier », « mercredi 9 décembre », « 9 déc. 2025 » for other years) and the note in Newsreader italic or « + note » on the row. A tap opens the day sheet. 60 rows at a time, then **Voir plus** (`project-days-more`).
6. « Liés » (016 `LinkedSection`) with **+ Relier à…** (`project-link-picker`).
7. Empty history: « Quand tu avances, un geste suffit : tu retrouveras ici les jours où tu as travaillé dessus. »

## Sheets

*Amended by [028](../../028-edition-directe/spec.md), 2026-12-23: the sheet « Day » is gone, and « Note » opens from Aujourd'hui only.*

| Sheet | Contents | Test id |
|---|---|---|
| Autre jour… | native `<input type="date">` labelled « Quel jour ? », `max` = today, default yesterday; « Noter cette avancée » (primary); a day already recorded switches the button to « Voir la note » | `project-day-picker` |
| Note | title « Une note pour ce jour ? » (« Note du {date} » when editing); a `textarea` of 280 characters max with a live counter from 240, placeholder « Par exemple : refonte du login »; « Enregistrer » (primary) · « Annuler » | `project-note-sheet` |
| Day | date label as the title; the note field (as above); « Retirer cette avancée » (quiet `sourdine`, with undo toast) | `project-day-sheet` |

## Toasts (`role="status"`, one at a time, 5 s for undo)

| Event | Text | Action |
|---|---|---|
| Recorded today | « Avancée notée pour « {projet} ». » | Annuler |
| Recorded yesterday / a day | « Avancée notée pour hier. » / « Avancée notée pour le {date}. » | Annuler |
| Removed a day | « Avancée retirée. » | Annuler |
| Project archived | « « {projet} » rejoint les archives. » | Annuler |
| Project deleted | « Projet supprimé : {nom} » | Annuler |
| Swipe on a recorded day | « Déjà noté aujourd'hui. » | none |

No celebration toast for an ordinary record (réalisations use 015's toast when a threshold is earned).

## Aujourd'hui « Projets » block

Order: greeting · capture · Ce jour-là · En cours · **Projets** · Ta semaine · Une idée · Une citation.

- Surtitre « PROJETS » (`data-testid="today-projects"`), up to 3 rows (FR-024). Each row (`today-project-row`):
  - the name, a link to `/projects/[id]`;
  - meta « Dernière avancée : il y a 4 jours » or « Ajouté hier »;
  - trailing secondary toggle (`today-project-toggle`, 44 px, `aria-pressed`, accessible name « Avancé aujourd'hui sur {projet} »), label « Avancé aujourd'hui », done state « ✓ Aujourd'hui ». A tap in the done state opens the note sheet.
- Hidden when no project qualifies, and for a new account (welcome card).
- The block waits for the first local reads with the other blocks (`TODAY_READY_MARK` unchanged).

## « Ta semaine » part

`today.week.codeProject_one` « **{count} projet** avancé » / `_other` « **{count} projets** avancés », in sentence order after « soins aux plantes ».

## Récap « Code » section

- Heading « Code » (`recap.section.code`). The summary line (`recap-code-summary`) reads « 12 jours de code ce mois-ci », « 3 jours de code cette semaine », « 48 jours de code cette année », « 9 jours de code » (past periods) or « 2 projets avancés » (day).
- Lines: title = the project name; subtitle = the note, or « Avancée »; each a link to the project.
- Heatmap legend and accent: `--code`.

## Fil de vie

The domain filter chip « Code » sits after « Plantes ». Lines use the `--code` dot and « Avancée sur {projet} » with the note as excerpt.

## LinkPicker (016) additions

- Kind chip « Projets » (`links.filter.code_project`, test id `link-picker-kind-code_project`). Rows show the `FolderCode` tile, the name, « Archivé » when archived, and « Dernière avancée : … ».
- Opened on a project, the picker offers Souvenirs and the item kinds (not Courses), plus Personnes and Lieux once 017 is on `main`.
- Opened on a souvenir, a manual réalisation or an item, the « Projets » chip is available.

## Global search

The group « Projets » comes after the items (and after 017's groups when present). Each row (`search-result-project`) opens the page.

## Accessibility

- The toggle uses `aria-pressed`. In Aujourd'hui its accessible name includes the project.
- Every sheet traps focus and returns it to the opener. The date input has a visible label.
- Swipes have the **Actions** equivalent (WCAG 2.5.1). Targets are ≥ 44 × 44 px.
- `--code` reaches ≥ 3:1 as a non-text colour on `carte` and `brume` in both themes (tokens-contrast test) and is always paired with the icon and a label.
- axe runs on `/projects` and `/projects/[id]` in light and dark.

## i18n keys (new, `src/i18n/fr.json`, additive)

`codeProjects.nav`, `codeProjects.hubHint`, `codeProjects.activity.today`, `codeProjects.activity.last`, `codeProjects.activity.noneYet`, `codeProjects.activity.empty`, `codeProjects.list.title`, `codeProjects.list.count_one/_other`, `codeProjects.list.add`, `codeProjects.list.empty`, `codeProjects.list.emptyAction`, `codeProjects.list.archived`, `codeProjects.row.lastProgress`, `codeProjects.row.added`, `codeProjects.row.today`, `codeProjects.row.alreadyToday`, `codeProjects.action.today`, `codeProjects.action.yesterday`, `codeProjects.action.archive`, `codeProjects.action.unarchive`, `codeProjects.action.delete`, `codeProjects.sheet.newTitle`, `codeProjects.sheet.editTitle`, `codeProjects.field.name`, `codeProjects.field.nameRequired`, `codeProjects.field.url`, `codeProjects.field.urlInvalid`, `codeProjects.page.today`, `codeProjects.page.todayDone`, `codeProjects.page.yesterday`, `codeProjects.page.yesterdayDone`, `codeProjects.page.otherDay`, `codeProjects.page.addNote`, `codeProjects.page.summary_one/_other`, `codeProjects.page.summaryMonth_one/_other`, `codeProjects.page.history`, `codeProjects.page.more`, `codeProjects.page.emptyHistory`, `codeProjects.page.archived`, `codeProjects.page.linkNewTab`, `codeProjects.dayPicker.label`, `codeProjects.dayPicker.confirm`, `codeProjects.dayPicker.seeNote`, `codeProjects.note.title`, `codeProjects.note.editTitle`, `codeProjects.note.placeholder`, `codeProjects.day.remove`, `codeProjects.toast.recordedToday`, `codeProjects.toast.recordedYesterday`, `codeProjects.toast.recordedDay`, `codeProjects.toast.removed`, `codeProjects.toast.archived`, `codeProjects.toast.deleted`, `codeProjects.today.title`, `codeProjects.today.toggle`, `codeProjects.today.toggleDone`, `codeProjects.today.toggleA11y`, `today.week.codeProject_one/_other`, `recap.section.code`, `recap.code.line`, `recap.code.days_one/_other`, `recap.code.period.week`, `recap.code.period.month`, `recap.code.period.year`, `recap.code.projects_one/_other`, `memories.timeline.filter.code`, `memories.timeline.codeLine`, `progression.achievement.rule.code_projects_added_one/_other`, `progression.achievement.rule.code_progress_days_one/_other`, `links.filter.code_project` (« Projets »), `memories.links.kind.code_project` (« Projet »), `search.group.codeProjects`, and `date.daysAgo_one/_other`, `date.weeksAgo_one/_other`, `date.monthsAgo_one/_other` (only if the music practice branch has not added them).
