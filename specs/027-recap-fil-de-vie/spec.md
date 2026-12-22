# Feature Specification: Le Récap dans le Fil de vie — une page, une couleur

**Feature directory**: `specs/027-recap-fil-de-vie/`

**Feature Branch**: `027-recap-fil-de-vie`

**Created**: 2026-12-22

**Status**: Specified. The owner locked the product decisions on **2026-12-22** ([Clarifications](#clarifications)). The owner accepted every proposal of the former open points on **2026-12-22** ([Accepted proposals](#accepted-proposals)): they are locked too. The [plan](plan.md) and [tasks](tasks.md) were written on **2026-12-22**; nothing is built yet.

No schema migration, no new synced data and no IndexedDB version change are expected: the page is computed from what the device already holds.

**Input**: The owner, in their words: « changer le récap pour afficher les carrés de la même couleur partout mais plus ou moins foncés en fonction du nombre d'évènements arrivés le jour là » and « compter les souvenirs dans le récap. Est-ce une bonne idée de fusionner les pages récap et souvenirs complètement ? »

**Depends on**: **011** récap (contributors, periods, squares) with its additions from **020**, **021**, **022** and **024**; **015** (souvenirs, Fil de vie, « Moments forts »); **016** « Aube » (tabs, « Regarder en arrière », tokens); **017** (« Ton carnet »); **023** (pages open from the device).

**Builds on [026 — Jours de lecture](../026-jours-de-lecture/spec.md)** for reading days, but **does not need it**. Built first, 027 ships everything except what is marked _(with 026)_, and 026 adds that part when it lands. **Either spec can ship alone.** The recommended order is 026, then 027.

**Amends** (the older specs are edited at build time, not now):

| Spec item | What 027 changes |
|---|---|
| 011 US3, FR-001, FR-010, FR-018 (« Récap » screen and entry) | The Récap is no longer a page. `/recap` leads to the Fil de vie, which carries its period, squares and summary. |
| 011 FR-016 (lines grouped by domain) | The domain sections go. The thread shows the lines, by day (FR-018). |
| 011 US7, FR-019, FR-020, « Heatmap accents » and Out of scope (« intensity scale »), `contracts/recap-activity-heatmap.md` | The squares have one colour and five shades, by number of events. The domain segments and their legend go. The windows (84 and 365 days, ending today) stay. |
| 011 FR-021, `contracts/recap-period-controls.md` | The `<select>` and ◀ ▶ stay. The label opens « Aller à… »; ▶ stops at today; changing the granularity keeps the place (FR-012 to FR-014). |
| 011 FR-006 (what counts) | Souvenirs, realised ideas and reading days count in the squares and the summary. |
| 015 US2, FR-007, FR-009, `contracts/timeline-and-progress.md` | The thread starts at the chosen period and gains « Idée réalisée ». « Aller à un mois » joins the period control. |
| 015 US6, FR-024 (« Moments forts » in the monthly and yearly récap) | The section moves to the summary, with at most 5 rows. Its link to the Fil de vie goes. |
| 016 FR-011 (amended 2026-12-10), ui-routes « Regarder en arrière », route table, sidebar, « Ta semaine » | The « Récap » tile and sidebar entry go. « Ta semaine » opens the Fil de vie. |
| 017 ui-routes (« Ton carnet » on the Fil de vie) | The section moves below the summary. |
| 020 FR-026, FR-027 | « {n} jours de code » moves to the summary. The squares count code days instead of colouring them. |
| 021 D13, US5, FR-049 to FR-051, Out of scope (« no heatmap, no Fil de vie line ») | A **realised** idea now gives a thread line and counts in the squares. The « Idées » sentence moves to the summary, and its list of ideas goes. Noted ideas still give neither line nor square. « Ta semaine » and goals do not change. |
| 022 US6, FR-076 | The « Composition » summary moves to the period's summary, folded. |
| 024 FR-013, FR-021 | A realised **project** idea has its own thread line and counts in the squares (FR-006). « {n} jours de code, {m} idées réalisées » does not change. |
| `docs/design-specification.md` §§ 3, 9 (hubs) | New tokens for the shades; the hub description loses « récap ». |

## Clarifications

### Session 2026-12-22 (the owner, locked)

| # | Topic | Decision |
|---|---|---|
| 1 | **One page** | Récap and Fil de vie become **one page**, the « Fil de vie » tab of Souvenirs: the **squares** at the top, then the period's **summary**, then the **thread**. The « Souvenirs » list tab stays separate; « Objectifs » and « Réalisations » stay. `/recap` leads to the Fil de vie. |
| 2 | **Period** | The choice **jour, semaine, mois, année** stays. The summary follows it, the thread **starts at that period**, and scrolling continues into the past. |
| 3 | **Colour** | **One colour**, the « Aube » orange, **darker with more events** that day. |
| 4 | **Intensity** | Relative to the owner's **own maximum**: the busiest day is the darkest. Chosen over fixed thresholds, knowing its drawback: one very busy day lightens the others. |
| 5 | **What counts in a square** | Everything the Récap counts today (finished books, films and episodes, music, recipes, workouts, plants, code), **plus** souvenirs, reading days (each book read that day counts 1) and realised ideas. **Not** goals reached nor réalisations: they stay in the thread. |

### What exists today (checked in the code, 2026-12-22)

- `/recap` shows the squares split into domain colours with a legend, then the period choice (this week by default), then « Moments forts » (month, year), the domain sections, and « Idées ». Each square is 12 px, and tapping it does nothing. Its number of events is computed but never shown.
- The Fil de vie (`/souvenirs`) shows « Regarder en arrière », « Ton carnet », the filter chips (remembered on the device), then the thread by month, from today or from `?month=YYYY-MM`.
- Both already read the same events, so the domain sections repeat the thread.
- Choosing « Semaine » or « Mois » jumps back to today, « Année » → « Mois » too; ▶ goes into the future.

### Interpretation (follows from the answers; the owner can veto any line)

- **An activity** is one counted event. The number of a square is the number of **counted lines** the thread shows for that day with « Tout »: a square can always be checked by reading its day.
- **« Darker » on a dark screen** means **stronger**: on the dark theme, the scale goes from a dim to a bright orange, because a darker orange would vanish into the ground.
- **The squares always end today**, whatever the period, as today. They are the overview, the period is the zoom.
- **The word « Récap » leaves the app.** The tab stays « Fil de vie ».

## User Scenarios & Testing

### User Story 1 — One look at my days (Priority: P1)

The owner opens Souvenirs. At the top of the Fil de vie, twelve weeks of orange squares: pale on quiet days, deep on Saturday, when they cooked, saw two films and wrote two souvenirs. They touch that square: « samedi 19 décembre · 5 activités », with « Voir ce jour ». One more tap, and the thread starts at that Saturday, with its five lines.

**Why this priority**: the squares are the request.

**Independent test**: seed days with 0, 1, 2, 4 and 8 counted events, plus a réalisation and a goal reached. Every square has the shade of FR-008's table. The réalisation and the goal darken nothing. Every square's number equals the counted lines of its day in the thread.

**Acceptance scenarios**:

1. **Given** days with different numbers of activities, **When** the page shows, **Then** all squares share one colour, in a shade given by their number and the busiest day shown, with the legend « moins → plus ».
2. **Given** the busiest day of the last twelve weeks has 2 activities, **When** the squares show, **Then** that day is **not** the darkest shade (FR-008).
3. **Given** a phone, **When** the owner touches the grid, **Then** the nearest day is selected and named under the grid, sliding the finger changes it, and nothing else moves until « Voir ce jour » (at least 44 px high) is tapped.
4. **Given** « Voir ce jour », **When** tapped, **Then** the period becomes « Jour » on that date: the summary and the thread start there.
5. **Given** a screen reader or a keyboard, **When** it reaches the grid, **Then** the grid is one stop, arrows move by day and by week, and each day reads « samedi 19 décembre 2026 : 5 activités ».

---

### User Story 2 — A period, its summary, then the thread (Priority: P1)

The owner chooses « Mois », then ◀ to November. The summary reads « 4 souvenirs · 6 films vus · 2 livres terminés · 9 jours de lecture · 12 jours de code, 5 idées réalisées », then « Moments forts ». The thread starts on 30 November and, as they scroll, goes on into October.

**Why this priority**: this is the merge itself.

**Independent test**: with three months of history, choose each granularity and go back and forward. The summary only counts the period; the first thread day is the latest day of the period with an entry; scrolling reaches the earlier months.

**Acceptance scenarios**:

1. **Given** the page without parameters, **When** it opens, **Then** the period is this week and the thread starts today.
2. **Given** a past period, **When** it is chosen, **Then** no later day shows in the thread, the days before the period follow under a quiet « Plus tôt » mark, and « Revenir à aujourd'hui » is offered.
3. **Given** the year 2025, **When** the owner switches to « Mois », **Then** December 2025 shows: the place is kept.
4. **Given** the summary, **When** the owner taps « 6 films vus », **Then** the thread shows only films and series, as the chip does. A second tap shows everything again.
5. **Given** a period with nothing, **When** it shows, **Then** the calm existing line shows (« Rien de particulier sur cette période — et c'est très bien. »), and the thread continues with what came before.
6. **Given** the owner opens an entry then goes back, **When** the page returns, **Then** the period is the one they left.

---

### User Story 3 — Souvenirs and ideas count (Priority: P1)

A week with three souvenirs and no film is no longer an empty récap: it reads « 3 souvenirs », and its squares are orange. The day the owner realised « Repeindre le banc », the thread shows « Idée réalisée ».

**Independent test**: seed a week with only souvenirs and one realised idea. The squares, the summary and the thread all show them. Reopen the idea: its line and its share of the square go.

**Acceptance scenarios**:

1. **Given** souvenirs in the period, **When** the summary shows, **Then** « {n} souvenirs » comes first.
2. **Given** a realised idea, **When** the thread shows its day, **Then** a line « Idée réalisée » with its title opens the idea, whether it is a free idea or a project's (with the project's name).
3. **Given** « Avancé aujourd'hui » was never tapped and one project idea was realised that day, **When** the day is counted, **Then** it counts **1**, not 2.

---

### User Story 4 — Old links still work (Priority: P2)

« Ta semaine » opens the Fil de vie on this week. An old bookmark `/recap?period=month&date=2026-11-15` opens November, even offline.

**Acceptance scenarios**:

1. **Given** `/recap` with or without `period` and `date`, **When** opened, online or offline, **Then** the Fil de vie opens on the same period.
2. **Given** `/souvenirs?month=2026-03`, **When** opened, **Then** « Mois » on March 2026 shows.
3. **Given** « Regarder en arrière », **When** it shows, **Then** it has two tiles, « Lecture » and « Films et séries », and « Récap » is gone from the sidebar too.

### Edge cases

- **One very busy day** (a series binge of 12 episodes) lightens the others until it leaves the window, by decision 4.
- **Phone and computer** can shade the same day differently: they show 12 weeks and 12 months, each with its own busiest day. The number read is the same.
- **A filter is on**: the squares and the summary still count everything. When the filter hides entries of the period, a line says « {n} moments masqués par le filtre » with « Tout afficher ».
- **A week across two months**: the thread shows both month headings; « Plus tôt » falls inside the older one.
- **A brand-new account**: the existing empty message, without squares or summary.
- **Midnight, or a sync, while the page is open**: squares, summary and thread update together, without moving the reading place.
- **A period older than the squares' window**: no square is selected; the summary and the thread work as usual.
- **Bad or future parameters** in a link: this week opens.
- **A source fails to load**: the others show, as today.

## Requirements

### Functional requirements

**The page**

- **FR-001**: The « Fil de vie » tab (`/souvenirs`) MUST show, in order: the squares, the period choice, the period's summary, « Regarder en arrière » and « Ton carnet », the filter chips, the thread.
- **FR-002**: The tabs MUST stay Fil de vie · Souvenirs · Objectifs · Réalisations.
- **FR-003**: `/recap` MUST lead to the Fil de vie with the same `period` and `date`, offline included. `?month=YYYY-MM` MUST open that month.
- **FR-004**: The « Récap » tile and sidebar entry MUST go. « Ta semaine » MUST open the Fil de vie on this week; its hidden link text reads « Voir ta semaine dans le fil de vie ».

**What counts**

- **FR-005**: A day's number MUST count, one each: every event the Récap counts today; every souvenir dated that day; every idea realised that day; _(with 026)_ every book read that day, a book finished that day counting once for both. Goals reached, réalisations, noted ideas and shopping MUST NOT count.
- **FR-006**: A project's day of code MUST count 1 when the owner recorded it, and each project idea realised that day counts 1. A day held only by its ideas MUST NOT add one more.
- **FR-007**: For every day, the number MUST equal the counted lines the thread shows under « Tout ».

**The squares**

- **FR-008**: A day without activity MUST be neutral. The others MUST have one of **four** shades. With `n` the day's number and `M` the highest number among the **days shown**, or **4** if it is lower, the shade is `n × 4 / M`, rounded up:

  | Busiest day shown | Shade 1 | Shade 2 | Shade 3 | Shade 4 (darkest) |
  |---|---|---|---|---|
  | 4 or fewer | 1 | 2 | 3 | 4 |
  | 8 | 1–2 | 3–4 | 5–6 | 7–8 |
  | 20 | 1–5 | 6–10 | 11–15 | 16–20 |

- **FR-009**: The squares MUST show the last 84 days below 768 px and the last 365 above, in week columns ending today. On a phone they MUST fill the width without scrolling. On a wide screen that cannot fit them, the grid scrolls and opens on today.
- **FR-010**: The squares MUST NOT follow the filter chips nor the period.
- **FR-011**: Touching or clicking the grid MUST select the nearest day and show « {jour} · {n} activité(s) » with « Voir ce jour » under it, in a place kept free so nothing moves. Every action MUST have a target of at least 44 × 44 px: on a phone the grid is **one** large target, never 84 small ones.

**The period**

- **FR-012**: The choice MUST keep « Jour · Semaine · Mois · Année », ◀ and ▶, and « Aujourd'hui » / « Hier » for a day. ▶ MUST be disabled on the current period.
- **FR-013**: The period's label (« novembre 2026 ») MUST open the existing « Aller à… » sheet; picking a month chooses « Mois » on it. The separate calendar button goes.
- **FR-014**: Changing the granularity MUST keep the place: the new period is the one holding the last day of the old one, today at the latest.
- **FR-015**: The period MUST live in the URL (`?period=&date=`), so that back, reload and links restore it. Without parameters, it is this week.

**The summary**

- **FR-016**: The summary MUST count the period by kind, in one flowing line with real plurals and only non-zero parts: souvenirs first, then the kinds of « Ta semaine » in their order (without its three-part limit), with « {n} jours de lecture » right after the finished books _(with 026)_, « {n} jours de code, {m} idées réalisées » (020, 024; « {n} projets avancés » for a single day) and « {n} idées notées, {m} réalisées » (021). Each part that has a chip MUST be a button that applies it.
- **FR-017**: « Moments forts » MUST show for a month or a year, under the counts, with at most **5** rows (favourites first, as in 015), then « et {n} autres dans le fil ». The « Composition » summary (022) MUST show as one folded line « Composition : {n} séances · {durée} » that opens on the rest.
- **FR-018**: The domain sections and the « Idées » list MUST go. Everything they listed MUST be in the thread.
- **FR-019**: The summary MUST NOT compare with another period, and MUST NOT name a busiest or an empty day.

**The thread**

- **FR-020**: The thread MUST start at the latest day of the period with an entry, show nothing later, and continue into the past as today, with « Plus tôt » where the period ends.
- **FR-021**: The thread MUST gain « Idée réalisée » (`Lightbulb`, `plume`), on the day 021 (free ideas) or 024 (project ideas) dates it. A project's « Avancée » line shows when the owner recorded that day; a day held only by ideas shows the ideas.
- **FR-022**: The chips MUST gain « Idées » (free ideas). Project ideas follow « Code », and _(with 026)_ « Lecture » follows « Livres ». A filter saved before 027 with everything on MUST read as « Tout ».
- **FR-023**: Goals, réalisations rules and « Ta semaine » MUST count exactly as before 027.

**Accessibility and look**

- **FR-024**: The shade MUST never be the only channel: each day has an accessible name with its date and number, the selected day's number is written, and the legend reads « moins » and « plus » in words.
- **FR-025**: In light and dark, an active square MUST stand out from the ground and from an empty one at **3:1** at least (its outline can carry it), and each shade MUST differ from the next by **1.3:1** at least. The scale is made of tokens covered by the contrast test: pale to deep in light, dim to bright in dark.
- **FR-026**: The grid MUST be one keyboard stop: arrows move, Enter does « Voir ce jour ». Changing the period MUST be announced politely and MUST NOT steal the focus.

**Offline and speed**

- **FR-027**: The page MUST stay prerendered, the same for every account, stored on the device and usable offline (023). `/recap` MUST stay stored too.

### Key entities

All derived, never stored:

- **Day of activity**: a calendar day (Europe/Paris), its number, its shade.
- **Period**: granularity and date, in the URL.
- **Period summary**: counts by kind, « Moments forts », composition.

## Success Criteria

- **SC-001**: On a seeded year, **every** square's number equals the counted lines of its day in the thread, and its shade matches FR-008.
- **SC-002**: From the open page, any of the last 84 days is reached in **two taps** on a phone.
- **SC-003**: With 5 years of mixed history (015 SC-002's fixtures), offline at 4× CPU, the squares, the summary and the first days of the thread show in **under 1 s**. Changing the period takes **under 300 ms**.
- **SC-004**: The page keeps 023's budget: under **1 s** after the tap with page requests held for 5 s.
- **SC-005**: Every link of a fixed list (`/recap`, with each period, with a bad date, `?month=`) opens the right period, online and offline.
- **SC-006**: Everything the old Récap showed for a seeded month is found on the new page, in the summary or in the thread, except the domain colours of the squares.
- **SC-007**: axe reports no serious violation in light and dark; the contrast test covers every shade; at 320 px and at 200 % text, nothing is cut or scrolls sideways except the filter chips.
- **SC-008**: Goals, réalisations and « Ta semaine » give identical figures before and after 027 on the same data.
- **SC-009**: Every string passes the 009 tone check. No text calls a day empty, weak or better than another.

## Accepted proposals

The former open points. The owner accepted them all on **2026-12-22** (« OK pour tout »). They are written into the requirements.

| # | Question | Decision |
|---|---|---|
| P1 | **Over which days is the maximum taken?** | The days **shown** (12 weeks on a phone, 12 months on a computer). A very busy day stops weighing after 12 weeks on the phone. |
| P2 | **How many shades, and quiet periods** | Four, plus empty. The darkest needs at least **4** activities, so a quiet period stays pale. This is a small exception to « the busiest day is the darkest ». |
| P3 | **Dark theme** | « Darker » becomes « brighter »: dim orange to bright orange. |
| P4 | **Do the squares follow the filter?** | No, nor does the summary. A line says when the filter hides something. |
| P5 | **Tapping a square** | On a phone the grid is one large touch area: touch or slide selects a day, « Voir ce jour » opens it as « Jour ». A missed touch costs nothing. |
| P6 | **Realised ideas in the thread** | One line « Idée réalisée » each, with an « Idées » chip. |
| P7 | **Ideas of a code project** (found in the code) | Each counts 1. The project's day counts 1 more only if the owner also tapped « Avancé aujourd'hui ». |
| P8 | **The domain sections** | Removed: the thread and the chips replace them, and a tap on « 6 films vus » filters the thread. |
| P9 | **Moments forts, composition, code, ideas** | All in the summary: Moments forts with 5 rows at most (month, year), composition folded, code and ideas as counts. |
| P10 | **Souvenirs in the summary** | « {n} souvenirs », first. |
| P11 | **« Aller à un mois »** | Opens from the period's label, which replaces the calendar button. |
| P12 | **Old addresses** | `/recap` and `?month=` open the right period, offline too. |
| P13 | **« Regarder en arrière » and « Ton carnet »** | The « Récap » tile goes; both sections move below the summary, so the squares come first. |
| P14 | **« Ta semaine »** | Opens the Fil de vie on this week. Its sentence does not change (souvenirs and ideas show in the summary, one tap away). |
| P15 | **How the period choice behaves** (found in the code) | The page opens on **this week**. Changing « Semaine » → « Mois » keeps the place, instead of jumping back to today as now, and ▶ stops at the current period, instead of going into the future. |

## Assumptions

- The Fil de vie is mostly read on the installed iPhone PWA.
- A usual day has 0 to 6 activities; a dozen is rare.
- French UI terms: **Fil de vie**, **Voir ce jour**, **Plus tôt**, **Idée réalisée**, **moins**, **plus**, **{n} activité(s)**, **Revenir à aujourd'hui**, **Tout afficher**.

## Out of scope

- The one-colour yearly grid of `/books/insights` and the film statistics.
- Merging the « Souvenirs » list, « Objectifs » or « Réalisations » tabs.
- Goals and réalisations in the squares (decision 5).
- Squares for older years, or following the chosen period.
- Choosing the colour, the shades or what counts, in Réglages.
- Comparing periods, averages, records, streaks of active days.
- Sharing or exporting the page.
