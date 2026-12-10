# Research: Idées

**Feature**: [spec.md](spec.md) · **Plan**: [plan.md](plan.md) · **Date**: 2026-12-10

Each entry gives the **Decision**, the **Rationale** and the **Alternatives rejected**. The owner locked the product decisions on 2026-12-10 ([spec Clarifications](spec.md#clarifications)); this file explains how the code turns them into a design, and sets the defaults D1–D15.

---

## R1 — An idea is a new item type

**Decision**: Add `idea` to `ITEM_TYPES` (`src/domain/item.ts`). An idea is an item row like a book or a recipe. It is synced on the existing items channel and stored in the existing `items` IndexedDB store and PostgreSQL table.

**Rationale**:
- Almost everything the owner asked for already exists for items, keyed by item type:
  - quick add (chips, « Autre » rows, chaining, live region);
  - the calm list at `/lists/[type]` with tabs, swipes, the row action sheet, the status toast with « Annuler », bulk delete and the list search;
  - soft delete and `deleteWithUndo` / `deleteManyWithUndo`;
  - the global search;
  - the Bibliothèque entry and its count (`LIBRARY_ENTRIES` takes an item type; `items.counts()` counts per type);
  - the read and edit page at `/items/[id]`;
  - sync, with a per-field merge that **derives its field list from `itemWireSchema`** (`merge.ts`), so new fields merge without merge code;
  - the celebration wrapper around `updateItem` (`item-celebrations.ts`).
- An idea has one piece of content and one state. That fits the item model better than a dedicated aggregate.
- The constitution's Principle III (typed lists, shared engine) asks for exactly this.

**Costs, accepted and planned**:
- About ten `Record<ItemType, …>` maps and several exhaustive `switch (item.type)` statements must gain an `idea` entry. TypeScript lists them all at compile time (R21).
- PostgreSQL: a new `item_type` enum value, and a replacement of the `items_type_fields` check, whose CASE ends with `ELSE false` (R18).
- `itemWireSchema` is strict, so older tabs must reload after the release (R16).
- Generic consumers must be told what to do with ideas: the link search, quick-add matches, the récap, « En cours » (R11, R12, R21).

**Alternatives rejected**:
- **A separate synced domain** (like souvenirs, 009/015). It needs a new table, a new sync channel and endpoints, an IndexedDB version bump, two repositories, its own list, search and page screens, and new merge code. Everything R1 reuses would be rebuilt, for a record that is one text and one state.
- **A device-local store** (like 014 suggestions). Ideas must reach every device and the server (Principle I, owner decision 1).
- **Souvenirs with a « type idée »**. A souvenir is dated, has photos, people and places, and lives in Souvenirs. An idea is the opposite: no date to choose, no field, lives in Bibliothèque.

---

## R2 — The text lives in `notes`, the title is derived, and both are stamped together

**Decision**:
- The full text is stored in the item's **`notes`** field: line endings normalised to `\n`, leading and trailing whitespace removed, inner line breaks kept. The cap is the existing `ITEM_TEXT_MAX_LENGTH` (50 000).
- The item's **`title`** is derived: `ideaTitleFromText(text)` takes the first line, collapses whitespace runs, and clips to `IDEA_TITLE_MAX_LENGTH = 120` code points. A longer line is cut at the last space within the first 119 code points (or at 119 when there is no space) and followed by « … ».
- Two new use cases write the text: `createIdea({ text })` and `updateIdeaText(id, text)`. Each writes `title` and `notes` **with one HLC stamp**, even when the title did not change.
- The read side derives the displayed title from `notes` when it is present (`ideaDisplayTitle(item)`), as a defence against a row whose title and text came from different devices.
- The domain rule « an idea needs a non-blank `notes` » is a single-field rule, checked in `itemSchema` with the cross-type check.

**Rationale**:
- `title` is required by `itemSchema` (`z.string().trim().min(1).max(500)`) and is what every list row, the search, the celebration copy and the récap already display. Storing a derived title keeps all of them working unchanged.
- A dictated idea is often one long line with no break. Storing « first line = title, rest = notes » would put a 500+ character paragraph in a field capped at 500, and the split could not be undone.
- `patchItem` (`src/application/items.ts`) **stamps only the fields whose value changed**. Editing the end of an idea leaves the title unchanged, so a generic patch would stamp `notes` only. If another device had edited the first line meanwhile, the merge would keep that device's title and this device's text: a title that no longer matches the text. Stamping both with one stamp makes LWW pick both from the same write. In effect, the text merges as one unit.
- Whole-text LWW is the item model's rule for every text field (book notes, recipe steps). Concurrent offline edits of one idea are rare for one owner; the later edit wins, and the spec says so (Edge Cases).
- No new column and no new wire key are needed for the text.

**Alternatives rejected**:
- **Title = first line, notes = the rest**: breaks on long first lines (500 cap), splits the owner's words in two fields, and needs a reconstruction rule for display and edit.
- **A new `body` column**: duplicates `notes`, needs a migration column, a wire key and its rollout, for no gain.
- **Title = the whole text**: violates the 500 cap and makes rows, search hits and toasts unreadable.
- **A cross-field rule « title = ideaTitleFromText(notes) » in the domain schema**: it would reject rows produced by a legitimate merge of two old clients or a future title rule change, and `wireToItem` would then throw during a pull (R16). The display derivation is the safe defence.

---

## R3 — Three states, every transition allowed

**Decision**: Statuses `open` (default, « Ouverte »), `realized` (« Réalisée ») and `archived` (« Archivée ») in `STATUSES.idea`. `null` reads as `open`, as other types read null as their first status. Every state can move to every other state:

| From \ To | open | realized | archived |
|---|---|---|---|
| open | — | swipe right, sheet, page « Réalisée », card « Réalisée » | sheet, page « Archiver », card « Archiver » |
| realized | swipe right « Rouvrir », sheet, page « Rouvrir » | — | sheet |
| archived | swipe right « Rouvrir », sheet, page « Rouvrir » | sheet | — |

Delete (soft) and restore are orthogonal to the state. Undo of a state change writes the previous state with a fresh stamp. `realized` joins `DONE_STATUSES` so the « Réalisées » tab sorts by the status stamp, like listened tracks.

**Rationale**:
- The owner asked for two kept end states and for a way back to open.
- A status change is one field (`status`), so it merges cleanly against a text edit on another device.
- The realisation and archive dates are the day of the status stamp, the same pattern as `listenedStamp` for tracks. No date field is added.
- Status ids are English and generic, like `to_read` or `listened`, so i18n keys follow `status.${status}`. `realized` avoids `done`, which reads as a generic list concept elsewhere.

**Alternatives rejected**:
- **`done`** as the id: ambiguous next to `DONE_STATUSES` and the « Récemment lus » vocabulary.
- **Archived as a boolean next to the status**: two fields that can disagree after a merge.
- **No direct réalisée ↔ archivée transition**: forces two moves for a natural correction.

---

## R4 — Capture in quick add: a chip, a text area and the raw text

**Decision**:
- A new chip **Idée** (`quick-add-chip-idea`) in `QUICK_ADD_CHIPS`, second after « Tout » (D4). A new `ManualKind` `idea`.
- The quick-add field becomes one `<textarea rows={1}>` for every chip, growing with its content up to 6 lines, then scrolling. The test id, label and styling stay.
  - **Outside « Idée »**: Return never inserts a line (it keeps today's behaviour: add for courses, recettes and souvenirs, nothing otherwise); pasted line breaks become spaces through the existing `trimQuery`; `autoCorrect="off"`, `spellCheck={false}`, `enterKeyHint="done"` as today.
  - **In « Idée »**: Return inserts a line break; ⌘ + Return / Ctrl + Return saves; `autoCorrect="on"`, `spellCheck`, `autoCapitalize="sentences"`, `enterKeyHint="enter"`; placeholder « Écris ou dicte ton idée… »; hint « La première ligne sert de titre. » linked with `aria-describedby`.
- The field value is never rewritten while the owner types or dictates. The idea path reads the **raw** value; `trimQuery` is used only by the other chips, and the trim rule of R2 applies only on save.
- One save row **Noter l'idée** (`quick-add-idea-save`) appears when the text holds a non-blank character. After saving, the field clears and keeps focus, the footer counts « {n} idée(s) notée(s) », and the live region says « Idée notée ».
- Under « Tout », an « Autre » row « Idée « {texte} » » (`data-manual="idea"`) comes right after the souvenir row.
- The « Idée » chip runs no catalog search and shows no « Déjà chez toi » matches; ideas are also excluded from local matches under « Tout » (D7). The list search and the global search find them.
- Quick add opened from `/lists/ideas` presets « Idée » (`itemTypeFromPath`).

**Rationale**:
- The owner asked for one tap to choose « Idée ». At 390 px the chips row scrolls; the second slot is visible without scrolling. Ideas are the most frequent quick capture after courses, so the slot is earned.
- Switching an `<input>` for a `<textarea>` when the chip changes would remount the element: focus and the iOS keyboard would be lost, the dictation session would stop. One text area for every chip avoids it.
- iOS dictation inserts text through composition events. A controlled field that trims or collapses its value on every change fights the dictation and moves the caret. Keeping the raw value fixes it.
- Return must insert a line for ideas (owner decision 2 allows multi-line text), so saving needs its own control. The row pattern is the one quick add already uses (« Autre » rows), so there is still one primary action per screen.
- Chaining (clear and keep focus) is the courses pattern: several ideas often come together.
- Matches would show the owner's own ideas while they type a new one: noise, and a « Déjà chez toi » row for a free-text note makes no sense.

**Alternatives rejected**:
- **A separate idea sheet**: a second capture surface to maintain, and one more tap.
- **Return saves, Shift + Return adds a line**: iOS keyboards have no Shift + Return; multi-line ideas would be impossible on the phone.
- **Keeping an `<input>` and a separate `<textarea>`**: the remount problem above.
- **Showing the « Idée » chip last**: hidden behind the scroll at 390 px.

---

## R5 — Aujourd'hui: a shortcut, not a prefix

**Decision**: The capture field stays a button that opens quick add on « Tout » (`today-capture`). A sibling button **Idée** (`today-capture-idea`, `Lightbulb` icon and the visible label « Idée », accessible name « Noter une idée », ≥ 44 × 44 px) sits at its trailing edge, inside a shared wrapper styled as one field. It opens quick add on « Idée ». No prefix syntax exists.

**Rationale**:
- One tap to choose « Idée » from Aujourd'hui, with no cost for the other captures: the main button is unchanged.
- A `<button>` cannot contain another button; two siblings in one visual field keep valid HTML and two clear tab stops.
- Tap counts: Aujourd'hui shortcut or Idées list = 2 taps plus typing (SC-001); any other screen = +, « Idée », « Noter l'idée ».

**Alternatives rejected**:
- **A prefix (« idée : … »)**: hidden syntax nobody remembers; dictation writes « Idée deux points »; false positives (« Idée cadeau pour… » is a shopping note or an idea?); and it only works on Aujourd'hui.
- **A chip row inside the Aujourd'hui field**: duplicates quick add on the home screen and adds visual weight; one primary action per screen.
- **Making the Aujourd'hui field open on « Idée » by default**: slows the other captures, against owner decision 1.

---

## R6 — The naming clash with the 014 block

**Decision**: Rename the 014 Aujourd'hui block from « Une idée » to **« Une suggestion »**: `today.idea.*` keys become `today.suggestion.*`, `IdeaCard` becomes `SuggestionCard`, test ids `today-idea` and `today-idea-subject` become `today-suggestion` and `today-suggestion-subject`, and `suggestions.intro` drops the word « idées » (« Deux suggestions pour te remettre en route — sans obligation. »). The e2e specs `today.spec.ts` and `activity-suggestions.spec.ts` follow. The new block's test id is `today-idea-resurfacing` and its keys live under `ideas.resurface.*`.

**Rationale**:
- With ideas in Muni, « Une idée » on Aujourd'hui would read as one of the owner's ideas, and two blocks named « idée » would sit next to each other.
- 014 offers activities to do (« Lire 20 pages de… »); « suggestion » is what they are.
- Renaming code ids with the copy prevents the next contributor from wiring `today-idea` to the wrong block.
- It is a pure rename with no behaviour change, done first as its own commit, so later diffs stay readable.

**Alternatives rejected**:
- **Keeping « Une idée » for 014 and naming the new block differently** (« Une pensée »): the owner calls them « idées »; the domain must keep the word.
- **Renaming only the copy**: leaves `today-idea` meaning « suggestion » in code next to `idea` items.

---

## R7 — The resurfacing rule

**Decision**: A pure function `pickResurfacedIdea(input)` in `src/domain/ideas/resurfacing.ts`, specified in [contracts/resurfacing-rule.md](contracts/resurfacing-rule.md), with constants `MIN_AGE_DAYS = 21`, `PREFERRED_MAX_AGE_DAYS = 90`, `RESURFACE_EVERY_DAYS = 3`, `REPEAT_GAP_DAYS = 14`, `SNOOZE_DAYS = 30`. In short, for today's Europe/Paris day D:

1. An idea whose `resurfacedOn` is D is today's idea (first by noted instant, then id); it shows while open, not deleted and not snoozed, otherwise nothing shows today.
2. Otherwise, nothing shows when any idea was shown less than 3 days ago.
3. Otherwise the candidates are open, live, ≥ 21 days old, not snoozed, and not shown in the last 14 days. The idea shown most recently is dropped when another candidate exists.
4. They are sorted: aged ≤ 90 days first, never shown first, then shown longest ago, then noted first, then id. The first is picked and claimed (`resurfacedOn = D`).

**Rationale**:
- **Deterministic and testable** (owner decision 4): the inputs are the date and the idea rows; no randomness, no clock inside, no device-local state.
- **At most one per day**: rule 1 makes the claim the day's answer, on every device after sync.
- **Not the same idea twice in a row**: the 14-day gap and the « drop the latest » rule. The latest is only shown again when it is the only candidate, after 14 days.
- **« Plus tard » snoozes**: rule 3 skips snoozed ideas; 30 days matches « later » without losing the idea.
- **Gentle**: one card every 3 days at most, so it stays a surprise and never a chore. The owner said « de temps en temps ».
- **« A few weeks ago »**: 21 days minimum. Ideas aged 21–90 days come first because « Il y a un mois, tu as noté… » is the owner's example; older ideas still come back once the recent ones are used up.
- **Oldest first inside the window**: every idea gets its turn before it leaves the preferred window.
- **Two devices converge**: rule 1's tie-break is total, so devices that claimed different ideas offline agree after sync. The device that showed the other idea switches once; the spec states it (Edge Cases).

**Alternatives rejected**:
- **Random pick with a daily seed**: deterministic per day, but tests need the hash; « not twice in a row » and the rotation become probabilistic.
- **Every day**: too insistent for a « gentle » reminder.
- **A device-local « shown » log** (like 014 dismissals): « Plus tard » on the phone would not hold on the computer, and the « once per day » rule would break across devices.
- **Exact « one month » anniversary** (like Ce jour-là): misses ideas whose day passed while the app was closed, and gives many ideas the same day.

---

## R8 — Resurfacing state: two synced fields on the idea

**Decision**: Two new item fields, allowed only on ideas (in `FIELDS_BY_TYPE.idea` and `TYPE_SPECIFIC_FIELDS`):
- `resurfacedOn: string | null` (wire `resurfaced_on`, `YYYY-MM-DD`): the last Aujourd'hui day the idea was shown. Written by the claim.
- `snoozedUntil: string | null` (wire `snoozed_until`, `YYYY-MM-DD`): the idea sleeps while `snoozedUntil > D`. Written by « Plus tard » (D + 30) and cleared by its undo.

Both are ordinary field writes through `patchItem` (one stamp each), merged per field by HLC LWW. On the wire both are `.optional()` with no default, like `finished_on`.

**Rationale**:
- « Plus tard » must hold on every device; the once-a-day rule must hold across devices. Both need synced state.
- One field per fact keeps merges clean: a claim on one device and a text edit on another never conflict.
- Dates, not instants: the rule works in calendar days.
- Fields on the idea need no new table or channel (R1).

**Alternatives rejected**:
- **A per-account « resurfacing log » table**: a new synced aggregate for two dates.
- **Storing the snooze in the status (`snoozed`)**: a snoozed idea is still open; it would leave the « Ouvertes » tab.
- **Reusing `watchedAt`, `loanedAt` or another existing column**: misleading names and type-specific checks.

---

## R9 — The ideas list: tabs, swipes and order

**Decision**:
- `TABS.idea = ["open", "realized", "archived"]` with labels « Ouvertes », « Réalisées », « Archivées ». No « Toutes ». The list always opens on « Ouvertes »: `defaultListTab` ignores the remembered tab for ideas.
- Order: « Ouvertes » and « Archivées » by `createdAt`, newest first; « Réalisées » by the status stamp, newest first, under the group header « Récemment réalisées » (the done-tab pattern). The sort sheet still offers date ascending / descending; ideas have no rating sort.
- Row: the display title (2 lines max), and the meta « notée {quand} » / « réalisée {quand} » / « archivée {quand} » with the shared `formatDaysAgoFr` (R20).
- Swipe right: « Réalisée » in « Ouvertes », « Rouvrir » in the other tabs (`advanceAction`). Swipe left: delete with undo. Action sheet: the three states (`statusOptionsFor`) and « Supprimer ». The toast « « {titre} » : {état} » with « Annuler » is the existing `list.statusChanged`.
- Bulk selection keeps only « Supprimer » (books and films keep their own actions).
- Empty states: the list « Note une idée dès qu'elle te traverse l'esprit : une ligne suffit. »; an empty tab uses the existing tab-empty copy.

**Rationale**:
- The owner asked for open ideas first, then « Réalisées » and « Archivées », as filters or sections. Tabs are the list engine's filter, so no new component is needed.
- Always opening on « Ouvertes » matches « open first »; remembering « Archivées » would hide new ideas.
- Swipe right is « the next natural step » everywhere (016). For an open idea that is « Réalisée »; archiving stays one more tap in the sheet, which avoids archiving by accident.

**Alternatives rejected**:
- **One list with three sections**: the archive grows forever and pushes nothing useful; tabs keep « Ouvertes » short.
- **Swipe right = archive**: archiving is the less joyful outcome; « Réalisée » deserves the gesture.

---

## R10 — The idea page and editing

**Decision**: `/items/[id]` renders an idea-specific view (`IdeaDetail`) instead of the generic field list:
- **Read**: back link « ← Idées »; state chip (icon + label, never colour alone); the full text in Newsreader italic (`--f-voix`), `white-space: pre-wrap`, `overflow-wrap: anywhere`; « Notée {quand} » and, when relevant, « Réalisée {quand} » / « Archivée {quand} »; actions: **Réalisée** (secondary) and **Archiver** (quiet) for an open idea, **Rouvrir** (secondary) otherwise; **Modifier** and **Supprimer** (quiet).
- **Edit** (`?edit=1`, existing History API mode and dirty guard): one text area (≥ 16 px, autocorrect on), **Enregistrer** (primary) and **Annuler**. Empty text disables « Enregistrer » with the hint « Écris quelque chose, ou supprime l'idée. »; above 50 000 characters a calm line explains the limit. Saving calls `updateIdeaText`.
- No « Liés », no rating, no tags, no cover.

**Rationale**:
- The generic detail shows a title field and a notes field; for an idea that would expose the derived title as editable and contradict R2.
- Newsreader italic means « you wrote this » in the design system: exactly an idea.
- Reusing the route keeps search hits, celebration taps and the card link working without a new route.

**Alternatives rejected**:
- **A new route `/ideas/[id]`**: every item link (search, celebrations, récap lines) would need a special case.
- **Inline editing in the read view**: the existing read/edit split protects against accidental edits.

---

## R11 — Search and links

**Decision**:
- `src/application/search.ts` indexes `notes` for ideas (whole text, normalised like titles); results label « Idée ». `filterItemsForListLocalSearch` (`src/domain/list-local-search.ts`) also matches `notes` for ideas.
- `SEARCHABLE_ITEM` in `src/application/links/link-search.ts` excludes `idea` next to `shopping`, so the LinkPicker never offers ideas. The idea page renders no « Liés ».
- Quick-add local matches exclude ideas (R4).

**Rationale**: Owner decision 6 (no links) and the need to find an idea by any word in it. The list search must match the global search, or the owner gets two answers.

**Alternatives rejected**: Indexing only the title (misses words after the first line).

---

## R12 — The récap: a summary, not a domain event

**Decision**: The récap snapshot gains an optional **ideas summary**, computed by a dedicated function, not a new `RecapDomainId`:
- `noted` = ideas, not deleted, whose `createdAt` local day is in the period;
- `realized` = ideas, not deleted, with status `realized`, whose status-stamp local day is in the period (an idea noted before the period counts);
- `realizedIdeas` = those ideas, newest first.

It renders as an « Idées » section with « {n} idée(s) notée(s), {m} réalisée(s) », only the non-zero part when one count is 0 (« 3 idées notées », « 2 idées réalisées »), and one line per realised idea. A period with only ideas is not empty.

**Rationale**:
- `RecapDomainId` feeds Fil de vie, goals, the heatmap, « Ta semaine », timeline filters, recap accents and réalisation event domains (R21 lists them). Adding ideas there would put « idée notée » events in Fil de vie and the heatmap, which the owner did not ask for, and would touch 10+ files.
- The owner's sentence counts two things (noted, realised); a domain section counts one.

**Alternatives rejected**:
- **A full récap domain**: blast radius above, and a semantic shift (an idea noted is not an activity).
- **Counting archived ideas**: the owner's sentence names only noted and realised ideas.

---

## R13 — Celebration and réalisations, no spam

**Decision**:
- A new `CelebrationKind` **`idea_realized`**. `itemChange` celebrates when an idea's status enters `realized` and retracts when it leaves it. Key `idea_realized:{id}`. Copy « Idée réalisée : {titre}. » (`celebration.ideaRealized`), with the display title (R2). A tap opens the idea.
- It fires only through the existing local single-item wrapper (`item-celebrations.ts`): swipe, action sheet, page and the Aujourd'hui card. Bulk actions and synced changes never celebrate (existing rule).
- The session-scoped `CelebrationSeenStore` shows a key once per browser session: réalisée → ouverte → réalisée shows one toast.
- A new réalisation rule **`ideas_realized`** (version 1, thresholds 1, 10, 25, 50, 100) in `achievement-rules.ts`. It counts realised, live ideas from a new rule input `realizedIdeas` (like `souvenirs`), each on the local day of its status stamp, oldest first. Its metric widens the rule metric union like `"goals_completed"`. Titles « Première idée réalisée » / « {count} idées réalisées ». No link to the idea (owner decision 6).

**Rationale**:
- « Discreet » and « following the existing rules »: the celebration toast and the réalisation engine are the existing tools; nothing new is invented.
- The no-spam requirement is already the celebration queue's behaviour (dedupe per key per session, retract on undo).
- The first realised idea gives two toasts in sequence (the celebration, then « Première idée réalisée »). That is today's behaviour for the first book read; the queue shows them one at a time.
- Earned réalisations are never revoked, so reopening an idea later never takes one back (015 rule).

**Alternatives rejected**:
- **A celebration for each idea noted**: noting must stay instant and quiet.
- **Counting realisations through domain events**: ideas are not récap domain events (R12).

---

## R14 — Colour, icon and voice

**Decision**: Ideas use the existing `--plume` token (light #4c42d6, dark #a69dff) as their domain accent, small only (icon tile, tab underline), and the Lucide `Lightbulb` icon. `LIST_TYPE_VISUAL.idea = { icon: Lightbulb, accent: "plume" }`. The idea text renders in Newsreader italic everywhere it is shown in full (page, Aujourd'hui card).

**Rationale**:
- 017 already uses `plume` for people and places: it is the colour of the owner's own inner world. Its contrast pairs are already checked in both themes, so no new token or audit is needed.
- `Lightbulb` is the universal « idea » sign.
- Newsreader italic means « you wrote this » (design spec § 3.2).

**Alternatives rejected**: A new `--idee` token (new contrast pairs to validate; the palette stays small on purpose); `aube` (reserved for the one primary action).

---

## R15 — Navigation: one library entry after the nav rework

**Decision**: Add `libraryEntry("ideas", "/lists/ideas", "list.ideas", "idea")` as the last entry of `LIBRARY_ENTRIES` in `src/components/nav-config.ts`, and widen `LibraryEntryKey` with `"ideas"`. `ROUTE_TO_TYPE` (`list-page-content.tsx`) gains `ideas: "idea"`; `itemTypeFromPath` gains `/lists/ideas`. The Bibliothèque hint is `library.count.ideas_one/_other` (« {count} idée » / « {count} idées »).

**Rationale**:
- Owner decision 5.
- The nav rework landed on `main` on 2026-12-10: Pratiques replaced Plus, Récap moved to Souvenirs, and search sits at the top of Bibliothèque. `LIBRARY_ENTRIES` kept its shape and helpers (`libraryEntry`, `libraryEntryForItemType`; the Bibliothèque page groups entries with its own `groupEntries`), so the entry is a one-line addition. The desktop sidebar and the Bibliothèque page both map `LIBRARY_ENTRIES`, so they follow without change.
- The route-map unit test (`ROUTE_ENTRY_POINTS`) gains `/lists/ideas`.

**Alternatives rejected**: A Pratiques entry (ideas are not a practice); a Souvenirs tile (ideas are forward-looking, not memories).

---

## R16 — Rollout: strict wire, old tabs and the deploy order

**Decision**: One release. The migration runs before the new app serves (the existing deploy order). After the release:
- **Older cached tabs**: `itemToWire` emits every key, so the new server's pulled rows carry `resurfaced_on` and `snoozed_until` (null for non-ideas). An older tab's `wireToItem` (`itemSchema.parse`, strict) throws on them, and on any `type: "idea"` row. The pull loop then throws before advancing the cursor, so that tab stops receiving item changes until it reloads. **No data is lost**: its pushes still run before the pull, and the server accepts them (new keys are optional). The existing « Une nouvelle version de Muni est prête. » bar offers « Recharger », and `skipWaiting` + `clientsClaim` update the app on the next load. This is the rollout already used by `finished_on` (0024) and planned by 018.
- **Rollback**: once ideas exist, an older server rejects every push containing an idea (unknown type) or the new keys (strict schema), so a new client's pushes would fail. Roll forward with a fix instead of rolling back. The migration's `down` exists for tests and for an immediate rollback before any idea is written.

**Rationale**: It matches the established pattern; the owner is the only user, and the reload is one tap.

**Alternatives rejected**:
- **A tolerant-reader prep release** (019 R13 pattern: ship a client that ignores unknown keys and types first, then the writers). Safer for old tabs, but two releases for a one-tap reload, and an item reader that skips unknown types would silently hide data in other cases.
- **Omitting null keys from pulled rows** to spare old tabs: a special case in `toWire` against the established pattern (018 R20); idea rows would still break them.

---

## R17 — Migration numbering

**Decision**: `0028_idea_items.ts`. Specs 018, 019 and 020 reserve 0025, 0026 and 0027 (020 is on `main`). The number is fixed at merge time if the order changes. No IndexedDB version bump: ideas live in the existing `items` store and its indexes.

---

## R18 — Migration 0028: enum value, columns and the check

**Decision** ([data-model.md](data-model.md#postgres-migration-0028_idea_items)):
1. `ALTER TYPE item_type ADD VALUE IF NOT EXISTS 'idea'` (as 0006 did for music types).
2. Add `resurfaced_on date` and `snoozed_until date`, both nullable, no default.
3. Drop `items_type_fields` and re-add it with every existing branch unchanged plus an `idea` branch: `notes` non-blank, `status` NULL or in ('open', 'realized', 'archived'), every other type-specific column NULL, `checked = false`.
4. Add `items_idea_fields`: `resurfaced_on` and `snoozed_until` are NULL unless `type::text = 'idea'`, and are ≥ 1900-01-01 when present.
5. `down`: the reverse order for the checks and columns. The enum value stays (PostgreSQL cannot drop an enum value); the restored check rejects idea rows, so `down` first refuses to run while idea rows exist.

`db/migrations/shared/item-type-status-sql.ts` gains `IDEA_STATUSES_SQL`. `tests/unit/migration-item-type-fields-check.test.ts` points at 0028 as the latest items-check migration.

**Rationale**:
- `ALTER TYPE … ADD VALUE` cannot be used in the same transaction that inserts the value; the migration only adds it and writes no idea row, which PostgreSQL 16 allows inside a transaction. Branches compare `type::text` (as 0024 does), so the new check never casts the new literal to the enum within the transaction.
- **Safe while the previous release serves**: old code never writes `idea`, never names the new columns (its upsert keeps them), and every row it writes satisfies the re-added check, whose other branches are unchanged. Adding nullable columns without a default does not rewrite the table.
- The `ELSE false` in the existing CASE is why a new type needs the check replaced; a branch per type keeps the check exhaustive.

**Alternatives rejected**: Changing `items.type` to `text` (a type rewrite on a live table, and a change of model for one feature); a separate `idea_fields` table.

---

## R19 — Measuring capture speed

**Decision**: Performance marks `muni:idea-capture-open` (tap on the Aujourd'hui shortcut or the chip), `muni:idea-capture-ready` (the text area is focused in idea mode), `muni:idea-save-start` (tap on « Noter l'idée ») and `muni:idea-saved` (the local write resolved), with measures `muni:idea-capture` and `muni:idea-save`. The e2e test reads them with `performance.getEntriesByName` over 10 captures at 4× CPU throttling (CDP `Emulation.setCPUThrottlingRate`) and checks p95 (SC-002).

**Rationale**: « Measurable and tiny » (owner decision 1). `TODAY_READY_MARK` is the existing precedent. Marks cost nothing in production.

**Alternatives rejected**: Wall-clock timing in Playwright (includes driver latency); no measure (the owner asked for one).

---

## R20 — Relative dates: `formatDaysAgoFr` and a new `formatLongAgoFr`

**Decision**:
- Rows and the idea page reuse the shared **`formatDaysAgoFr(dateKey, todayKey)`** that landed with the nav rework: « aujourd'hui », « hier », « il y a 3 jours », then « le 3 déc. ». So « notée hier », « réalisée il y a 3 jours », « archivée le 3 nov. ».
- The Aujourd'hui card needs « Il y a un mois ». `formatDaysAgoFr` reads « le 3 nov. » from 7 days on, so it does not fit. A new **`formatLongAgoFr(dateKey, todayKey)`** in `src/i18n/format.ts`:
  - under 7 days: delegates to `formatDaysAgoFr`;
  - under one whole calendar month: `tPlural("date.weeksAgo", floor(days / 7))` → « il y a 3 semaines »;
  - 1–11 whole calendar months: `tPlural("date.monthsAgo", months)` → « il y a un mois », « il y a 5 mois »;
  - 12 months and more: the existing `formatYearsAgoFr(yearsBetween(…))` → « il y a 1 an », « il y a 2 ans » (as in Ce jour-là).
  - Whole calendar months: `(Y2 − Y1) × 12 + (M2 − M1)`, minus 1 when the day of month of today is before the noted day.
- New keys `date.weeksAgo_one/_other` (« il y a une semaine » / « il y a {count} semaines ») and `date.monthsAgo_one/_other` (« il y a un mois » / « il y a {count} mois »). 020 planned keys with the same names; whichever lands first adds them, the other reuses them.
- The heading key `ideas.resurface.heading` is « {ago}, tu as noté… »; the card capitalises the first letter of `{ago}`.

**Rationale**: One helper per wording, shared with other features; the owner's own example (« Il y a un mois ») is the month form.

**Alternatives rejected**: Changing `formatDaysAgoFr`'s thresholds (it is already used by Pratiques lines on `main`); a private helper in the card (dates go through `src/i18n/format.ts`).

---

## R21 — Generic consumers of item types

**Decision**: Every `Record<ItemType, …>` and exhaustive switch gets an explicit `idea` entry, decided here:

| Place | `idea` entry |
|---|---|
| `STATUSES`, `FIELDS_BY_TYPE` (`item.ts`) | R3, R8 |
| `TABS`, `nextStatus`, `advanceAction`, `statusOptionsFor`, `rowMetaParts`, `defaultListTab` (`list-view.ts`) | R9 |
| `LIST_TITLE_KEY`, `LIST_COUNT_KEY`, `LIST_SEARCH_PLACEHOLDER_KEY`, `LIST_TAB_KEY` (`list-config.ts`) | « Idées », count, « Chercher dans tes idées », tab labels |
| `EMPTY_MESSAGE_KEY` (`ListEmptyState.tsx`) | R9 empty copy |
| `LIST_TYPE_VISUAL` (`list-type-visual.ts`) | R14 |
| `TYPE_LABEL_KEY` (search page), `TYPE_LABEL` (`quick-add-labels.ts`) | « Idée » |
| `items.counts()` | counted like other types |
| `quick-add-query.ts`, `quick-add-actions.ts`, `cover-src.ts` | no catalog, no cover, `addIdea` |
| `item-read-model.ts`, `item-detail-shared.ts` | the idea view (R10) |
| `list-screen.tsx` | no cover column; title from `ideaDisplayTitle` |
| `link-search.ts` | excluded (R11) |
| `in-progress.ts` (Aujourd'hui « En cours ») | never selected (no « in progress » status) |
| `search.ts`, `list-local-search.ts` | notes indexed (R11) |
| `celebration` triggers and copy | R13 |
| `achievement-rules.ts` | R13 |
| récap | R12 summary only |
| Fil de vie, « Ta semaine », heatmap, goals, 014 suggestions | unchanged: ideas are not `RecapDomainId` |

**Rationale**: TypeScript flags every map and switch; deciding each entry in advance keeps the implementation from inventing behaviour.

---

## R22 — Testing strategy

**Decision**:
- **Unit (Vitest)**: text rules (≥ 20 fixtures, SC-004); the derived title; the domain schema (non-blank notes, idea-only fields, statuses); the merge of the text pair (property test over interleavings, SC-005), extended by `domain-merge-every-field.test.ts` automatically for the two new fields; the resurfacing rule (≥ 30 decision-table cases plus a 365-day simulation, SC-007); `formatLongAgoFr`; list view (tabs, order, swipe actions, meta); quick-add (chip order, idea rows, no matches, raw text); celebration triggers (enter, leave, bulk, sync); the réalisation rule; the récap summary; the i18n audit and the tone test extended to the new keys (SC-013); the migration SQL check test.
- **Integration (PostgreSQL, `scripts/dev/test-db.sh`)**: push and pull of idea rows through `/api/sync/push` and `/api/sync/pull`; the database rejects bad rows (blank notes, foreign fields, `resurfaced_on` on a book); push validation returns 422 for the same; concurrent text edits through the server merge; isolation between accounts; the migration round trip under the schema lock (SC-015), following `item-finish-date-sync.test.ts`.
- **E2E (Playwright, 390 × 844, `scripts/dev/e2e.sh`)**: offline capture through the shortcut, the chip and « Tout », reload and second-device sync (SC-001, SC-003); timing marks (SC-002); the list lifecycle with undo (SC-006); search on a fourth line (SC-014); resurfacing with `page.clock` (SC-008); celebration toggle (SC-009); the récap sentence (SC-010); axe (SC-012); the renamed suggestion block in `today.spec.ts` and `activity-suggestions.spec.ts`.

---

## R23 — Accessibility

**Decision**:
- Every control ≥ 44 × 44 px, the 2 px `plume` focus ring.
- Text areas ≥ 16 px (no iOS zoom), labelled, with the hint linked by `aria-describedby`.
- The Aujourd'hui card is a `<section aria-labelledby>` whose heading is the age sentence.
- Swipes have action-sheet equivalents (existing list engine); the « Actions » button appears on focus.
- State chips carry an icon and a label; colour never carries meaning alone.
- The live region announces « Idée notée » politely; celebrations use the existing polite region.
- Long texts wrap (`overflow-wrap: anywhere`); nothing scrolls sideways at 320 px; 200 % text keeps everything readable.

**Rationale**: Design spec § 10 and 016's existing rules; axe checks at SC-012.

---

## R24 — Constitution check: no amendment needed

**Decision**: 021 complies with constitution v1.4.0 without amendment.
- **I Offline-first**: every write is a local item write, synced later.
- **II Capture speed**: an idea needs only its text (the constitution asks for type + title; for an idea the text gives the title). Two or three taps (SC-001).
- **III Typed lists, shared engine**: a new item type on the shared list engine (R1).
- **IV YAGNI, field-level LWW**: no tags, no links, no « Transformer »; two date fields; per-field merge, with the text pair stamped together (R2).
- **V Privacy**: no external call; ideas never leave the owner's account; no notification.
- **VI Portable backend**: plain PostgreSQL columns and checks.
- **VII Hexagonal**: rules in `src/domain/ideas/`, use cases in `src/application/ideas/`, no adapter import from the domain.
