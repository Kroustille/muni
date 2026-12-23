# Muni — design specification « Aube »

**Status:** locked for implementation (owner 2026-12-09)
**Last updated:** 2026-12-10 (navigation: Pratiques replaces Plus, decision 10)
**Scope:** visual identity, tone of voice and UI system. Behaviour and acceptance live in [`specs/016-refonte-aube`](../specs/016-refonte-aube/spec.md); this document is the reference for tokens, type, motifs and component rules.
**Supersedes:** the « ink + teal / Fraunces » specification of 2026-10-16 (see [§ 14 History](#14-history)).

---

## 1. Why this document

Muni works, but the 2026-12-09 walkthrough (105 screenshots, mobile and desktop) showed a back office: no mobile entry point for half the app, a home screen that counts, dashboard-like lists, five gestures to note a book, ~40 button styles, ISO dates and mixed « vous » / « tu ». The redesign makes the app serve its three goals, in this order:

1. **Noter** — note things so as not to forget them, in two or three gestures.
2. **Accompagner** — be a life partner that helps you feel happy.
3. **Se souvenir** — relive memories and be glad you recorded them.

---

## 2. Product soul

**Name.** Muninn, Odin's raven of memory, leaves at dawn and comes back at night to tell what it saw. The identity plays on those two moments: **blue-black ink** for structure (the raven's feather) and **one warm light, the dawn**, kept for actions and happy moments. When orange appears, something good is happening: an add, a memory resurfacing, a finished book.

**One-sentence goal.** *Ouvrir Muni, c'est retrouver un carnet qui te connaît : noter en un geste, te sentir accompagné, revivre ce qui compte.*

| We are | We are not |
|---|---|
| Warm, calm, personal | Loud, gamified, viral |
| Typographic, with covers and the user's own words | Dashboards, counters, report cards |
| Ink + one dawn light | Many competing accents, purple "AI" gradients |
| Short French sentences, « tu » | Corporate copy, English creep, « vous » |
| Private and self-hosted | Growth-optimised, tracked |

**Design principles**

1. **Capture stays sacred** — the + is always in thumb reach; no visual flourish costs a gesture.
2. **One light per screen** — a single aube action; everything else is ink, plume and quiet.
3. **The user's words are special** — Newsreader italic always means "you wrote this".
4. **Show, don't count** — covers, titles and sentences instead of numbers in boxes.
5. **Accessible first** — AA contrast in both themes, 44 px targets, visible focus, motion that can be turned down.

---

## 3. Colour

Tokens are CSS custom properties in `src/app/globals.css`, exposed as Tailwind utilities through `@theme inline` (`bg-brume`, `text-encre`, `bg-aube`, `text-plume`, `border-trait`…). Light is the default; dark applies with `.dark` on `<html>` or, when the preference is **Système**, with `prefers-color-scheme: dark`. Réglages › Apparence keeps **Clair · Sombre · Système**.

### 3.1 Core tokens

| Token | Role | Light | Dark |
|---|---|---|---|
| `--encre` | Text, structure, selected segmented tab | #171A2F | #EEEDF6 |
| `--brume` | Page ground | #F4F3F8 | #11121E |
| `--carte` | Cards, sheets, bars | #FFFFFF | #1A1C2C |
| `--trait` | Hairlines and dividers (decorative only) | #E3E1EC | #2C2E43 |
| `--sourdine` | Secondary text, inactive nav | #67647D | #A3A0B9 |
| `--aube` | Primary action fill, joyful moments | #FF7A45 | #FF8E5E |
| `--aube-pale` | Moment grounds (Ce jour-là, celebration, added row) | #FFE6DA | #3A2219 |
| `--sur-aube` | Text and icons on `aube` | #1B1310 | #1B1310 |
| `--aube-vif` | Orange graphics needing 3:1 (stars, gauges, thread dots) | #E25A24 | #FF8E5E |
| `--aube-texte` | Orange text (surtitles of moments) | #B5461A | #FF8E5E |
| `--plume` | Selection, links, focus ring | #4C42D6 | #A69DFF |
| `--plume-pale` | Selected chip / quiet button ground | #E7E5FB | #26244A |
| `--controle` | Input borders, empty stars, unchecked boxes | #8E8AA3 | #6F6C86 |
| `--erreur` | Real errors only (text, icon, border) | #B42318 | #FF8A80 |
| `--erreur-pale` | Error banner ground | #FDECEA | #3A1A1A |
| `--ombre` | Sheets, floating +, large covers | `0 1px 2px rgb(23 26 47 / .06), 0 8px 24px rgb(23 26 47 / .08)` | `0 1px 2px rgb(0 0 0 / .3), 0 8px 24px rgb(0 0 0 / .35)` |

`aube-vif`, `aube-texte`, `controle`, `erreur` and `erreur-pale` complete the approved palette: the approved `aube` is 2.59:1 on white, fine as a fill under `sur-aube` text but too light for text or stand-alone graphics.

### 3.2 Domain colours

Used **small only** — icon tile, chip swatch, cover placeholder and spine, fil de vie dot, gauge — always next to a label, never as a large fill or as text colour.

| Token | Domain | Light | Dark | Lucide icon |
|---|---|---|---|---|
| `--livre` | Livres | #C2456B | #E77A9A | `BookOpen` |
| `--film` | Films et séries | #3D6FE0 | #7FA0FF | `Clapperboard` |
| `--musique` | Musique (artistes, morceaux, pratique) | #8B5CF6 | #B49BFF | `Music` |
| `--recette` | Recettes | #C98A12 | #E8B43F | `CookingPot` |
| `--courses` | Courses | #13958F | #3FC2BA | `ShoppingBasket` |
| `--plante` | Plantes, potager | #4E9A2A | #82C95C | `Leaf` |
| `--sport` | Sport | #D24A8E | #F07DB9 | `Dumbbell` |
| `--code` | Projets de code (020) | #5B6B8C | #9AAED0 | `FolderCode` |
| `--souvenir` | Souvenirs (= aube) | #FF7A45 | #FF8E5E | `Feather` |

People and places (spec 017) use `plume` for chips and avatar tiles. Ideas (spec 021) use `plume` and the `Lightbulb` icon too: their row tile, the « Idée » chip and shortcut, and the Aujourd'hui card.

### 3.3 Verified contrast pairs

Checked by `tests/unit/design/tokens-contrast.test.ts` (WCAG 2.x relative luminance). Text needs ≥ 4.5:1 (≥ 3:1 at ≥ 24 px or ≥ 18.66 px bold); non-text UI and meaningful graphics need ≥ 3:1.

| Foreground on background | Use | Light | Dark |
|---|---|---|---|
| `encre` on `brume` | body text | 15.53 | 16.01 |
| `encre` on `carte` | card text | 17.14 | 14.51 |
| `encre` on `aube-pale` | moment card text | 14.35 | 12.71 |
| `sourdine` on `brume` | secondary text | 5.15 | 7.34 |
| `sourdine` on `carte` | meta lines | 5.68 | 6.65 |
| `sourdine` on `aube-pale` | meta in moment cards | 4.76 | 5.82 |
| `sur-aube` on `aube` | primary button label, + icon | 7.08 | 8.09 |
| `aube-texte` on `carte` | orange surtitle | 5.45 | 7.45 |
| `aube-texte` on `aube-pale` | orange surtitle in moment card | 4.56 | 6.52 |
| `plume` on `carte` | links | 6.87 | 7.13 |
| `plume` on `brume` | links on ground | 6.22 | 7.87 |
| `plume` on `plume-pale` | selected chip label | 5.56 | 6.20 |
| `carte` on `encre` | selected segmented tab | 17.14 | 14.51 |
| `erreur` on `carte` | error text | 6.57 | 7.38 |
| `erreur` on `erreur-pale` | error banner | 5.75 | 6.85 |
| `aube-vif` on `carte` / `brume` / `aube-pale` | stars, gauges (non-text) | 3.67 / 3.32 / 3.07 | 7.45 / 8.22 / 6.52 |
| `controle` on `carte` / `brume` | field borders, empty stars (non-text) | 3.33 / 3.01 | 3.34 / 3.69 |
| `plume` on `carte` | focus ring (non-text) | 6.87 | 7.13 |

Never: `aube` as text or as a stand-alone graphic in light (2.59), `trait` as a control boundary (1.29), domain colours as text (several are below 4.5 on `carte`).

### 3.4 Usage rules

- **One action colour per screen.** At most one aube-filled control is visible (`data-variant="primary"`, checked by e2e). On mobile the + tile of the bottom bar *is* that action, so in-page actions (list « Ajouter », empty-state buttons) are secondary or quiet while the bar is visible; views that need their own primary (edit mode « Enregistrer », sheets) hide the bar. On desktop the sidebar « Ajouter » uses the aube fill only when the main column shows no primary of its own.
  *Amended by [028](../specs/028-edition-directe/spec.md), 2026-12-23: a page edited where it is read (souvenirs first) has no edit mode, no « Enregistrer » and no aube control of its own: « OK » under a long text, « Changer » and « + » are quiet or neutral. The bar is hidden while a text is being edited.*
- **Aube means good news.** Use it for adding, finishing, remembering, celebrating — not for warnings, badges or decoration.
- **Plume means "chosen" or "go there".** Links, selected chips, active filters, focus ring.
- **No red except real errors.** Validation messages, failed save, failed sync. Delete actions are quiet text (`sourdine`), low ratings are just fewer stars, offline is a calm `sourdine` line.
- **Never colour alone.** Status, errors and domains always carry text or an icon too.
- **Cover placeholders** (decorative, `aria-hidden`, the real title is always rendered next to them): fill = domain colour; title text = `#FFFFFF` on `livre`, `film`, `musique`, `sport` in light; `sur-aube` on `recette`, `courses`, `plante`, `souvenir` in light and on every domain in dark.

---

## 4. Typography

Three families, self-hosted with `next/font` (no request to Google from the client):

| Role | Family | CSS variable | Used for |
|---|---|---|---|
| **Titres** | Gabarito (600, 700, 800) | `--f-titre` | screen titles, greeting, card titles, big numbers, cover placeholders |
| **Texte** | Figtree (400–700, variable) | `--f-texte` | everything else: UI, lists, forms, navigation |
| **Voix** | Newsreader italic (400, 500) | `--f-voix` | **only the user's own words**: souvenir text, item impressions/notes, quotes, goal reflections |

| Style | Spec (mobile) | Example |
|---|---|---|
| Display | Gabarito 800, 32/1.05, −0.02em | « Bonsoir » |
| H1 (screen) | Gabarito 800, 26/1.1, −0.02em | « Bibliothèque », « Livres » |
| Detail title | Gabarito 800, 24/1.1, −0.01em | « L'Anomalie » |
| H2 (card, section) | Gabarito 700, 18/1.25 | « Ta semaine » |
| Surtitre | Figtree 700, 12/1, uppercase, +0.07em, `sourdine` | « EN COURS » |
| Body | Figtree 400, 16/1.5 | sentences, form values (≥ 16 px avoids iOS zoom) |
| Row title | Figtree 600, 15/1.3, ≤ 2 lines | « Veiller sur elle » |
| Meta | Figtree 500, 13/1.35, `sourdine` | « Jean-Baptiste Andrea · p. 212 » |
| Nav label, chip | Figtree 600, 11–13/1.2 | « Bibliothèque » |
| Voix | Newsreader italic 400, 17/1.45 (15/1.4 in cards) | « Lu d'une traite face à l'océan. » |
| Numbers | Gabarito 700 with `tabular-nums` where aligned | « 18 », « 36 % » |

Rules: never Newsreader for app-authored copy; never more than one Display per screen; quotes use French guillemets « » with no-break spaces inside.

---

## 5. Iconography

- **Lucide**, stroke 1.75, 24 px in navigation, 20 px inline, 16 px in chips.
- Navigation: `Sunrise` Aujourd'hui · `LibraryBig` Bibliothèque · `Plus` Ajouter · `Feather` Souvenirs · `Sprout` Pratiques; `Settings` (gear) for Réglages.
- Domain icons per § 3.2. Avoid `Sparkles` (reads as "AI feature").
- Every icon-only control has a French accessible name; decorative icons are `aria-hidden`.

---

## 6. Shape, space, elevation, motion

| Aspect | Rule |
|---|---|
| Grid | 4 px; screen gutter 16 px (`max(16px, safe-area)`); vertical rhythm 12 px between blocks |
| Radius | buttons 12 px · cards 16 px · moment cards 18 px · sheets 22 px top · chips 999 px · icon tiles 10 px · covers 4 px (`s`) / 8 px (`m`) |
| Borders | cards: 1 px `trait`; fields: 1 px `controle`, 2 px `plume` on focus, 2 px `erreur` on error |
| Elevation | `--ombre` only on sheets, the + tile, large covers; cards are flat with a hairline |
| Targets | ≥ 44×44 px; list rows ≥ 56 px and ≤ 64 px at default text size |
| Motion | 150 ms (feedback) / 250 ms (sheets) with `cubic-bezier(0.16, 1, 0.3, 1)`; sheets slide up, rows follow the finger, celebrations fade and rise 8 px. With `prefers-reduced-motion: reduce`: opacity only, no transforms |

---

## 7. Motifs

- **L'aube** — a `aube-pale` → `carte` gradient (160°) and a light `aube` border mark *moments*: Ce jour-là, moments forts in the fil de vie, celebrations, a just-added row. Nowhere else.
- **Le fil** — the fil de vie is a vertical 2 px `trait` thread with 10 px dots in the entry's domain colour; moments forts get the aube motif.
- **La plume** — the `Feather` icon stands for souvenirs and celebrations; the calm raven illustration (single colour, `encre`/`sourdine`) appears only in empty states. The app icon is « Regard » (`assets/brand/regard.svg`): the raven's bust in profile, in `encre` on an `aube` sky, its eye holding the dawn light.
- **Couvertures** — real covers and posters wherever the catalogs have them (served by Muni's server), otherwise a typographic cover: domain colour, title in Gabarito, a soft inset spine shadow.
- **La voix** — Newsreader italic with a 3 px left rule in the domain colour for quotes and impressions.

---

## 8. Components

All hand-built with Tailwind in `src/components/ui/` (constitution: no component library).

| Component | Rules |
|---|---|
| **Button** | Variants `primary` (aube fill, `sur-aube` label, max one per screen), `secondary` (`carte` + `trait` border, `encre` label), `quiet` (text only, `plume` or `sourdine`). Height ≥ 44 px, radius 12, label Figtree 700. Expose `data-variant`. |
| **IconButton** | 44×44 hit area, 20–24 px icon, accessible name required; the + slot is a 48 px aube tile with radius 15. |
| **Chip** | `filter`/`choice`: `carte` + `trait`, selected = `encre` fill with `carte` label (type chips) or `plume-pale` + `plume` (filters); `entity`: domain swatch + `encre` label, removable with a 44 px target. |
| **Card** | `carte`, 1 px `trait`, radius 16, padding 12–16; moment cards use the aube motif. |
| **Sheet** | Native `<dialog>` + `showModal()`; mobile: bottom, radius 22, grab handle, drag-to-dismiss; desktop: centred, max 560 px. Focus goes to the first field (or title), stays inside, returns to the opener; Esc and backdrop close. |
| **SegmentedTabs** | `carte` track with 1 px `trait`, selected segment `encre` fill + `carte` label; ARIA tabs when switching panels, `aria-current="page"` links when switching routes; horizontal scroll at 320 px keeping the selection visible. |
| **ListRow** | ≤ 64 px: leading (cover `s` 34×51, icon tile or checkbox), title (≤ 2 lines), one meta line, at most one trailing indicator (progress pill, next episode, « Prêté », stars). Swipe right = next status (`plume` reveal), swipe left = delete (`sourdine` reveal) + undo; long-press and a focus-revealed **Actions** button offer the same. No buttons on the row. |
| **Cover** | Fixed 2:3; sizes `s` (rows, results, cards) and `m` (detail hero 92×138); placeholder first, image fades in; `alt=""` because the title is adjacent; same-origin URLs only. |
| **Stars** | 1–5, filled `aube-vif`, empty outline `controle`; read-only (accessible text « 4 étoiles sur 5 ») or interactive radio group (« Ta note »); tapping the current value clears it. |
| **Toast** | Bottom, above the bar; `carte` (info, undo) or `aube-pale` (celebration); `role="status"`; undo toasts last 5 s, celebrations 4 s; one at a time. |
| **Field** | Label above (Figtree 600, 13 px), value 16 px, border `controle`, focus 2 px `plume`, error text + border `erreur` with an icon. |
| **Champ direct** | *(Amended by [028](../specs/028-edition-directe/spec.md), 2026-12-23; souvenirs first.)* A value edited where it is read, with no frame and no pencil. Text: same type and place once touched, 2 px `plume` outline, saved on leaving, quiet « OK » under a long one; pressed or hovered, a light `encre` wash. Choice: all the choices in place, saved on the tap. Date, people: a small sheet without « Enregistrer ». Empty fields: one line of « + » buttons, four then « Autres… ». One hidden « Modifier … » button per field for the keyboard and screen readers; targets ≥ 44 px. On the first three pages, one quiet line: « Touche un texte pour le modifier. » with « Compris ». A number stepped with − and + all day long (« Quantité » of a shopping line) keeps its framed field between them and its unit chips, always open, without a toast; the précision under it is a text to touch, below its own small label. |
| **Empty state** | One short sentence in « tu », one secondary action (the + stays the screen's primary on mobile), optional raven line art. |

---

## 9. Layout and navigation

| | Mobile (< 768 px) | Desktop (≥ 768 px) |
|---|---|---|
| Job | Capture and glance | Browse and curate |
| Navigation | Bottom bar, five slots: **Aujourd'hui · Bibliothèque · + · Souvenirs · Pratiques**; Réglages is a gear at the top right of Aujourd'hui | Sidebar with the same tree (Bibliothèque with Recherche and the lists, Souvenirs with « Regarder en arrière », Pratiques with its practices) and an **Ajouter** button; Réglages as a quiet link at the foot, above the sync line; no floating + |
| Hubs | `/library` (search entry on top, then livres, films et séries, artistes, morceaux, recettes, courses), Souvenirs tabs (fil de vie, souvenirs, objectifs, réalisations) with « Regarder en arrière » (récap, statistiques de lecture, statistiques films et séries) on the fil de vie, `/pratiques` (sport, musique, plantes, projets de code, each with its last-activity line) | same pages, wider column (max ~ 4xl) |
| Lists | Full-width rows, tabs, Filtres sheet | Same, with list + detail split (row click opens the read view on the right) |
| Detail | Read view; « Modifier » → edit mode with a sticky save bar, bottom bar hidden | Read view in the split panel |
| Sheets | Bottom sheets | Centred dialogs |

*Amended by [028](../specs/028-edition-directe/spec.md), 2026-12-23: the « Detail » row. Souvenirs, books, films and series have one mode: the page is edited where it is read, with no « Modifier » and no save bar; the split panel behaves as the page, with « Ouvrir la fiche » to the full one. The other pages keep this row until their stage.*

*Amended by [028](../specs/028-edition-directe/spec.md), 2026-12-23: stage 3. Recipes, shopping lines, artists, tracks and ideas follow: every item page has the one mode, and the item form is gone.*

*Amended by [028](../specs/028-edition-directe/spec.md), 2026-12-23: stage 4, réalisations. One the owner wrote has the one mode; one Muni earned stays read-only, with no field and no hint.*

*Amended by [028](../specs/028-edition-directe/spec.md), 2026-12-23: stage 5, compositions. The page has the one mode; the stage and the checklist keep their own gestures.*

Rule: **no page without an entry point**; every top-level destination is within 2 taps on mobile, and every page lights up exactly one slot (`/settings` lights up Aujourd'hui, where its gear lives) ([016 ui-routes](../specs/016-refonte-aube/contracts/ui-routes.md)).

Pratiques rows say what happened last, read from the device so they work offline: « Dernière séance hier », « Séance en cours · Reprendre », « Pratiqué il y a 3 jours », « Dernier arrosage aujourd'hui », « Dernière avancée : hier ». Facts, never reproaches: no streak, no « en retard », no count of missed days; with nothing to tell, the row keeps its plain hint.

---

## 10. Tone of voice

- **Tutoiement everywhere**: « Qu'est-ce que tu veux retenir ? », « Ta semaine », « Tes impressions ». Never « vous / votre / vos ».
- **Short and warm, never syrupy**: one sentence beats two; no exclamation-mark inflation (one at most, for a celebration).
- **Companion, not coach** (009): no guilt, no streak loss, no comparison, no « en retard », « échec », « raté ». Unmet goals read neutrally: « 8 sur 12 — belle année de lecture ».
- **Celebrate small**: « Bravo, « L'Anomalie » rejoint tes livres lus. » · « Ton 18e livre de l'année. » · « Objectif atteint : 20 livres en 2026. »
- **Plurals are real**: « 0 livre », « 1 livre », « 2 livres » (0 and 1 are singular in French); never « livre(s) ».
- **Dates in French**: « 8 nov. », « 1er nov. », « 8 nov. 2025 » when not this year, « mercredi 9 décembre », « novembre 2026 », « il y a 2 ans », « hier ». Never « 2026-11-08 » outside date inputs.
- **Offline is calm**: « Hors ligne : les catalogues reviendront avec le réseau. » — not an error.
- **Errors say what to do**: « Le titre est obligatoire. », « Impossible d'enregistrer pour l'instant. Tes changements sont gardés sur ce téléphone. »

| Instead of | Write |
|---|---|
| « Aucun élément. Veuillez ajouter un livre. » | « Note ton premier livre : un titre suffit. » |
| « 7 activité(s) » | « 7 activités » |
| « Votre fil de vie se remplit… » | « Ton fil de vie se remplit au fil de ce que tu vis et notes ici. » |
| « Supprimer » in red | « Supprimer » quiet, with « Annuler » in the toast |

*Amended by [028](../specs/028-edition-directe/spec.md), 2026-12-23: every undo is labelled « Annuler ». A change saved on its own says what it did in a few words (« Titre modifié », « Humeur retirée ») with « Annuler », for 5 s.*

---

## 11. Accessibility

- Contrast per § 3.3 in both themes; axe checks on the 8 key screens (016 SC-005).
- Targets ≥ 44×44 px; spacing so adjacent targets do not overlap.
- Visible `:focus-visible` ring: 2 px `plume`, 2 px offset, on every interactive element; never removed.
- Sheets trap focus and return it; toasts and save status use `role="status"`.
- Swipe and long-press always have a single-tap or keyboard equivalent (WCAG 2.5.1).
- Text scales to 200 % without clipping; layouts work at 320 px.
- `prefers-reduced-motion` honoured (§ 6).
- `lang="fr"`; accessible names in French; images of covers are decorative (`alt=""`) because the title is adjacent.

---

## 12. Implementation map and rollout

Tracked in [016 tasks](../specs/016-refonte-aube/tasks.md) (T1601–T1690). Rolled out by **2026-12-13**, music practice included; the legacy token aliases are gone from `globals.css`.

- [x] **Fondations** — tokens and fonts (`globals.css`, `layout.tsx`), components in `src/components/ui/`, five-slot navigation, Bibliothèque and Pratiques, French date/plural helpers (`src/i18n/format.ts`), tutoiement.
- [x] **Noter** — unified quick-add, calm lists with swipe, covers through `/api/covers/*`, read-first detail page with Liés.
- [x] **Accompagner** — Aujourd'hui home, discreet celebrations, daily quote.
- [x] **Personnes & Lieux** — [spec 017](../specs/017-personnes-lieux/spec.md) (plume chips, Liés, « Relier à… »).

---

## 13. Decisions log

| # | Topic | Decision (2026-12-09) |
|---|---|---|
| 1 | Direction | **A « Aube »**; B « Carnet de nuit » (dark, gold, serif) rejected |
| 2 | Accent | One warm accent `aube` for actions and joy; `plume` for selection and links |
| 3 | Fonts | Gabarito · Figtree · Newsreader italic (user's words) |
| 4 | Rules | One action colour per screen; no red except errors; covers wherever available; French dates; tu; correct plurals |
| 5 | Mobile nav | Aujourd'hui · Bibliothèque · + · Souvenirs · Plus *(amended 2026-12-10: Plus → **Pratiques**, see row 10)* |
| 6 | Covers | Open Library and Wikidata/Commons through Muni's server only |
| 7 | Links | Typed links + backlinks (« Liés », « Relier à… »); no graph view, no `[[ ]]` |
| 8 | Themes | Light and dark both designed; Clair · Sombre · Système kept |
| 9 | Contrast tokens | `aube-vif`, `aube-texte`, `controle`, `erreur`, `erreur-pale` added to meet AA |
| 10 | Pratiques *(2026-12-10)* | The fifth slot is **Pratiques** (`/pratiques`, `Sprout`): sport, musique, plantes one tap away with an offline last-activity line. « Plus » is gone: Récap and statistics go to Souvenirs (« Regarder en arrière »), Recherche to Bibliothèque, Réglages to a gear on Aujourd'hui (sidebar foot on desktop); `/more` redirects |

---

## 14. History

- **2026-10-16 — « ink + teal » (superseded 2026-12-09).** Cool ink neutrals (#0f172a on #f4f6f8) with a teal accent (#0d9488 / #14b8a6 dark), Fraunces headings and Source Sans 3 body, Lucide icons, a colour stripe per list type on home cards, airy density, Clair/Sombre/Système theme control and the desktop sidebar shell. Rolled out by spec 005 (phases A–F). Kept from it: Lucide, the theme control, the desktop sidebar and split view, motion tokens and the calm raven. Replaced: palette, fonts, home cards, rating tier colours, bottom navigation.
- **2026-12-09 — « Aube ».** This document.
- **2026-12-10 — Pratiques.** Owner decision: the « Plus » slot becomes « Pratiques » so sport and music practice are one tap from the hub; its other entries move to Souvenirs, Bibliothèque and Aujourd'hui (§ 9, decision 10).

---

## 15. References

- [Spec 016 — Refonte « Aube »](../specs/016-refonte-aube/spec.md) · [research](../specs/016-refonte-aube/research.md) · [UI routes](../specs/016-refonte-aube/contracts/ui-routes.md) · [covers API](../specs/016-refonte-aube/contracts/covers-api.md)
- [Spec 017 — Personnes & Lieux](../specs/017-personnes-lieux/spec.md)
- [Spec 009 — tone (no guilt, no comparison)](../specs/009-experiences-achievements/spec.md)
- [Constitution](../.specify/memory/constitution.md)
- Tokens: `src/app/globals.css`
