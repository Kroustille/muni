# Tasks: Tout se modifie dans la fiche (028)

**Input**: `/specs/028-edition-directe/`

**Prerequisites**: 026 on `main`. 027 can still be running: it shares only the files named in [plan § With 027](plan.md#with-027). Design docs: [spec.md](spec.md), [plan.md](plan.md).

**Task IDs**: **T2801–T2899** (the feature 028 band).
- `[P]` = can run in parallel (different files, no dependency).
- `[S0]` = shared foundation, `[S1]` to `[S6]` = the spec's stages. `[USn]` = user story.
- **Tests come first** and must fail before the task they cover.

**Depth**: phases 1 to 5 (foundation, stages 1 and 2) are ready to brief. **Phases 6 to 9 are coarse: refine each one when its stage starts**, within its own ids.

**A page changes whole, in one push.** `main` deploys on every green push. The swaps are T2838 (souvenir) and T2864 (book and film). Everything before a swap is unmounted, or invisible to the owner.

**E2E rules**: the same as 020–027.
- Run through `scripts/dev/e2e.sh <port> <spec…>` (production build, its own database), viewport **390 × 844** with touch (`PHONE`, `tests/e2e/code-projects-helpers.ts`) unless stated.
- Local seeding uses `seedLocal` (`tests/e2e/today-helpers.ts`). Seeding through the sync API needs a `page.reload()` before the device sees the data.
- Offline steps use `context.setOffline(true)` on a device whose worker is ready (`signInWithWorker`, `tests/e2e/pages-from-device-helpers.ts`).
- Edits to the shared helpers are small and additive.

**Existing test ids stay** where the behaviour stays: `detail-title`, `detail-hero`, `detail-status`, `detail-status-chip`, `detail-stars`, `detail-pages`, `detail-impressions`, `detail-quotes`, `detail-add-quote`, `detail-linked`, `detail-link-picker`, `detail-delete`, `detail-recommended-by`, `detail-not-owned`, `detail-got-it`, `souvenir-date`, `souvenir-mood`, `souvenir-body`, `souvenir-favourite`, `souvenir-with`, `souvenir-where`, `souvenir-entity-chip`, `souvenir-linked`, `souvenir-link-picker`, `souvenir-delete`, `souvenir-gone`. The new ones are fixed in [Interfaces](#interfaces-fixed-between-areas).

---

## Phase 1: Setup (wave 0, one agent)

- [x] T2801 [P] [S0] Write `tests/e2e/direct-edit-taps.spec.ts` (SC-001). It counts the taps of today's pages, keyboard excluded, and **passes on today's code**: a souvenir's title (2), mood (3), person (3), date moved to yesterday (4); a book's title (3), ambiance (4), loan to someone known (4), first impressions (3). Each count is a named constant with its « after » value beside it. If a count differs from the spec's « before », keep the real one and say so in the report.
- [x] T2802 [P] [S0] Write `tests/e2e/direct-edit-helpers.ts` and the aliases of `tests/e2e/affected-map.json`:
  - `openField`, `typeInField`, `leaveField`, `fieldNames`, `outboxIds`, `sendToBackground`, `killAndReopen` ([interfaces](#e2e-helpers));
  - `seedFullSouvenir` and `seedBareSouvenir`, `seedFullBook` and `seedBareBook` (every setting of FR-040, or none);
  - alias `"direct-edit"` → `["direct-edit-*", "memories-souvenirs", "item-detail"]`, checked by `tests/unit/dev-tooling/affected-specs.test.ts`. 027's wave 3 owns that map: add the alias after T2740.
- [x] T2803 [S0] Write the types and stubs that let wave 1 start in parallel, exactly as in [Interfaces](#interfaces-fixed-between-areas):
  - `src/application/direct-edit/types.ts`, `src/application/ports/unfinished-text-store.ts`;
  - stubs that throw `not implemented`: `src/application/direct-edit/text-rules.ts`, `src/application/direct-edit/text-session.ts`, `src/application/direct-edit/unfinished-texts.ts`, `src/application/direct-edit/direct-edits.ts`, `src/components/direct-edit/direct-edit-scope.tsx`;
  - the `edit.*` strings of [plan § French strings](plan.md#french-strings) that belong to no page, in `src/i18n/fr.json`, and the `edit.` prefix in `tests/unit/memories-growth/tone.test.ts`.

  Merge it at once.

---

## Phase 2: Foundation (waves 1 and 2)

### Session, copies and saves (wave 1, agent **edit-core**)

- [x] T2804 [P] [S0] [US1] [US4] Write `tests/unit/direct-edit/text-rules.test.ts` and `tests/unit/direct-edit/text-session.test.ts` (failing first):
  - `readTyped`: trimmed; blank gives null, or `blank` when required; at the limit and one over; a line break in a one-line text becomes a space; every entry of `TEXT_RULES` equals the limit of its use case;
  - leaving: unchanged, unchanged but for spaces, changed, emptied, emptied and required (`restored`), too long (`kept`), failed (`kept`), deleted (`kept`, `gone`);
  - `leave()` called twice writes once; leaving during a `checkpoint()` waits for it;
  - `follow()` before and after the first key; `elsewhere`; `checkpoint()` then `leave()`: undo returns to the text from before the typing, or to the other version when there is one;
  - `revert()`.
- [x] T2805 [S0] [US1] [US4] Implement `src/application/direct-edit/text-rules.ts` and `src/application/direct-edit/text-session.ts` ([plan § Pure parts](plan.md#pure-parts)). Depends on T2803 and T2804.
- [x] T2806 [P] [S0] [US4] Write the tests (failing first) in `tests/unit/direct-edit/unfinished-texts.test.ts` and `tests/unit/browser-local-data-wiper.test.ts`:
  - at most one write every 500 ms, the last one never lost; `flush()` at once; `forget()` cancels a pending write;
  - `leftovers()` skips this tab and the tabs still open; without Web Locks, skips copies younger than a minute; ignores unreadable entries;
  - after `close()`, nothing is written; a full or blocked storage throws nothing;
  - the wiper removes the copies and keeps the theme and the hint.
- [x] T2807 [S0] [US4] Implement `src/application/direct-edit/unfinished-texts.ts`, `src/adapters/browser/unfinished-text-store.ts` and `src/adapters/browser/tab-presence.ts`. In `src/composition/client.ts`: `getUnfinishedTexts()`, `close()` in `closeConnections` and in `blocking` when the database is being deleted, and the hint's key in `keepLocalStorageKeys` ([plan § Wiped at sign-out](plan.md#wiped-at-sign-out)). Depends on T2803 and T2806.
- [x] T2808 [P] [S0] Write the tests of the new use-case methods (failing first), in `tests/unit/memories-growth/souvenir-use-cases.test.ts`, `tests/unit/items.test.ts`, `tests/unit/book-quotes.test.ts`, `tests/unit/movie-quotes.test.ts` and `tests/unit/celebrations/`:
  - `editSouvenir`: **two changes started together both survive**; a sync landing between the read and the write survives; nothing changed writes and stamps nothing (SC-005); a deleted souvenir is refused;
  - `editItem`: `before` is the row the write replaced; an unchanged value isn't stamped; `reading: { kind: "undo" }` passes through; the same stored row as `updateItem` for the same patch (SC-010); « Lu » celebrates;
  - `editQuote`, `restoreQuote`: text and page together; a deleted quote comes back with its words.
- [x] T2809 [S0] Implement them ([plan § Saving: direct edits](plan.md#saving-direct-edits)), depending on T2808:
  - `update(id, change)` in `src/application/ports/memories-growth-repositories.ts` and `src/adapters/indexeddb/memories-growth-repositories.ts`, in one transaction with the outbox; the same method in `src/adapters/indexeddb/people-places-repositories.ts`, which implements the same port; the in-memory stores of the unit tests;
  - `src/application/memories-growth/souvenir-use-cases.ts`: `editSouvenir`, and today's three writes through `update`;
  - `src/application/items.ts`, `src/application/books/book-quotes.ts`, `src/application/movies/movie-quotes.ts`;
  - the wrappers: `src/composition/client.ts` (`wrapLocalWrites`), `src/composition/client-memories-growth-sync.ts`, `src/composition/client-quote-sync.ts`, `src/application/celebrations/item-celebrations.ts`.
- [x] T2810 [P] [S0] Write `tests/unit/direct-edit/direct-edits.test.ts` (failing first):
  - `apply` returns null when nothing changed, else the exact values replaced, per owner kind;
  - `undo` puts them back: status, page and finish day together, with no reading day recorded (026); a citation removed; a list of links;
  - `remove_if_unused`: removed when free; kept when a souvenir, an item, a loan or a manual réalisation holds the person;
  - `mergeUndo`: the first value of each field wins, creations add up;
  - `undo` runs inside the « without celebrations » function it is given.
- [x] T2811 [S0] Implement `src/application/direct-edit/direct-edits.ts` and wire `getDirectEdits()` in `src/composition/client-direct-edits.ts` and `src/composition/client.ts`. Depends on T2805, T2809 and T2810.
- [x] T2812 [S0] [US4] Write `tests/unit/direct-edit/recover-unfinished.test.ts` (failing first), row by row of [plan § After a crash](plan.md#after-a-crash), then implement `src/application/direct-edit/recover-unfinished.ts`. Depends on T2807 and T2811.
- [x] T2813 [S0] [US4] Write the property test `tests/unit/direct-edit/no-lost-words.test.ts` (SC-004): two devices, the real souvenir use cases over in-memory stores and the real merge, random typing, leaving, undo, sync, background, kill and reopen. After each step, the typed words are in the field, in a copy, or were given up by an explicit « Annuler » or « Oublier ». Depends on T2812.

### « Annuler » (wave 1, agent **undo**)

- [x] T2814 [P] [S0] Write the tests (failing first) in `tests/unit/undo/undo-toast-logic.test.ts` and `tests/unit/undo/undo-handoff.test.ts`: 5 s; paused by the pointer, the focus and an open sheet; resumed with the time left; a newer change replaces the older; a plan saved on `pagehide` is taken once by the next page, and refused when it is older than 30 s or unreadable.
- [x] T2815 [S0] Update `src/components/UndoToast.tsx` and `src/components/ui/Toast.tsx` with `src/components/undo-toast-logic.ts` and `src/adapters/browser/undo-handoff.ts` ([plan § The toast](plan.md#the-toast-srccomponentsundotoasttsx)):
  - `showChange(change)` for an `UndoPlan`, beside today's `showUndo`;
  - pause and resume; above the keyboard; a status region always mounted; `data-keeps-typing`, and a `mousedown` that doesn't take the focus.

  Today's callers don't change. Depends on T2803 and T2814.
- [x] T2816 [P] [S0] Write the tests (failing first) in `tests/unit/memories-growth/achievement-triggers.test.ts`, `tests/unit/memories-growth/goal-reached-events.test.ts` and `tests/unit/celebrations/`:
  - `hold()`: a local write and a sync pull wait; one evaluation runs on release; two holds need two releases; app start isn't held;
  - an undo that leaves a goal below its target retracts the waiting celebration, and the goal can be celebrated again later;
  - an undo that puts a goal back above its target celebrates nothing.
- [x] T2817 [S0] Implement them in `src/application/memories-growth/achievement-triggers.ts`, `src/application/memories-growth/goal-reached-events.ts`, `src/application/ports/celebrations.ts`, `src/application/celebrations/triggers.ts` and `src/composition/client.ts` (`holdAchievements()`, `runAsUndo()`), and hold from the toast. Depends on T2815 and T2816.
- [x] T2818 [S0] Change `action.undo` to « Annuler » in `src/i18n/fr.json` (FR-037). Check the specs that press it: `fitness-data-safety`, `fitness-delete`, `fitness-planning`, `fitness-sessions`, `ideas-list`, `lists-calm`, `reading-days-two-devices` and those using `selectors.actionUndo`. Where « Annuler » now matches two buttons, look inside the toast. Depends on T2815.

### The text field (wave 1, agent **text-field**)

- [x] T2819 [P] [S0] [US1] Write the tests (failing first) in `tests/unit/direct-edit/direct-text-logic.test.ts` and `tests/unit/direct-edit/direct-text-view.test.ts` (as `tests/unit/shopping/quantity-control.test.ts` does):
  - which gestures open: a click; not after a scroll, nor with words selected, nor when words were selected at the start, nor on a link;
  - the caret offset for a point, for the end, and for a text with a prefix;
  - which moves leave: `relatedTarget`, the pointer's target, inside a pair, inside the toast, the window losing the focus;
  - when it folds: after the click, a cancelled pointer, 400 ms;
  - Return, Échap and composition; Android's line break;
  - markup: the heading stays a heading, one button named « Modifier le titre », `aria-label` on the field, `data-field`, `data-pattern`, no `maxlength`.
- [x] T2820 [S0] [US1] Implement `src/components/direct-edit/direct-edit-scope.tsx`, `src/components/direct-edit/open-field.ts`, `src/components/direct-edit/direct-text.tsx`, `src/components/direct-edit/direct-text-logic.ts` and `src/components/direct-edit/field-button.tsx` ([plan § Text editing in place](plan.md#text-editing-in-place)). `src/components/settings/sign-out-setting.tsx` leaves the open text first. Depends on T2803 and T2819; uses the stubs until T2805 and T2811 are on `main`.
- [x] T2821 [P] [S0] In `src/components/nav-visibility.ts`, `src/components/AppShell.tsx` and `src/app/globals.css`: `useHideBottomNav(active, { keepRoom: true })` (D16), the pressed and hovered ground, the ring outside the box, the scroll margin above the keyboard.
- [x] T2822 [S0] **Try it on the iPhone.** Add an unlinked trial page `src/app/(app)/settings/essai-saisie/page.tsx` on data kept in memory: a two-line title, a 10 000 character text in Newsreader, a « + » button, a link and a button under the text, the toast. Declare it in `ROUTE_ENTRY_POINTS` (`src/components/nav-config.ts`, after 027's T2740). Depends on T2820 and T2821.
  - **Owner half**, on the installed app, about five minutes: the keyboard on the first touch, for a text and for « + »; no zoom, no jump; the cursor at the touched word, in the middle of the long text; tapping empty ground, the link and the button; scrolling from a text; selecting and copying; autocorrect and dictation; the toast above the keyboard, and « Annuler » without closing the keyboard; the app killed while typing.
  - **Answer (2026-12-23, iOS, installed app)**: good. Keyboard on the first touch (141–460 ms), no zoom, the cursor in 42–73 ms, no move when a text opens; nothing opens by itself while scrolling or on a long press; no jump felt between two texts with the keyboard up. **Not tried: the app killed while typing**, to check on the souvenir page (T2841).
  - **T2838 waits for this answer.** If the keyboard doesn't open, apply the fallback of [plan § Risks](plan.md#risks) in T2820 before anything else.
  - T2832 deletes the page, and its temporary link « Essai de saisie » in Réglages (`src/app/(app)/settings/page.tsx`): an installed app has no address bar.

### The other patterns (wave 2, once wave 1 is on `main`)

Agent **patterns-page**:

- [x] T2823 [P] [S0] Write the tests (failing first) in `tests/unit/direct-edit/patterns-page.test.ts` and `tests/unit/links/link-picker-live.test.ts`:
  - choice: all options, the current one pressed, a second tap removes it when it may be empty;
  - date sheet: chips per field, a future day refused with a message, a wheel turning saves nothing, leaving the input and closing the sheet both save;
  - « + » line: order, four then « Autres… », gone when nothing is empty, names « Ajouter : humeur »;
  - « Rangement »: filled lines only, gone when there is none; label then value;
  - hint: finger and mouse texts; gone after « Compris », after an edit, after three pages; still gone after a sign-out;
  - live picker: each pick is given at once, « Terminé » is absent, every way of closing calls `onClosed` once; without `live`, nothing changes.
- [x] T2824 [S0] [US2] [US3] Implement `src/components/direct-edit/direct-choice.tsx` and `src/components/direct-edit/date-sheet.tsx`. Depends on T2823.
- [x] T2825 [S0] [US2] [US4] Implement `src/components/direct-edit/add-line.tsx`, `src/components/direct-edit/settings-section.tsx`, `src/components/direct-edit/edit-hint.tsx`, `src/components/direct-edit/unfinished-offer.tsx`, and `src/components/direct-edit/unfinished-recovery.tsx` mounted in `src/components/AppShell.tsx`. Depends on T2812 and T2823.
- [x] T2826 [S0] [US3] Add `live` to `src/components/links/link-picker.tsx` and to `src/components/links/souvenir-link-picker.tsx`. Creation sheets and pages not moved yet keep « Terminé ». Depends on T2823.

Agent **patterns-fields**:

- [x] T2827 [P] [S0] Write `tests/unit/direct-edit/patterns-fields.test.ts` (failing first):
  - person sheet: names at once, search, « Nouvelle personne « … » » last, « Retirer » only when there is someone; typing then closing creates nobody (FR-014);
  - number: read text with its unit; not a number and out of range give a message and the previous one; − and + at once;
  - pair: moving inside isn't leaving; both saved in one edit; no number without a name;
  - tags: one save per addition or removal, a half-typed tag added on leaving, no duplicate;
  - web link: opens by itself, « Changer » edits, an invalid address keeps the field open;
  - lines: a change applies to the list as it is now, a line that disappeared comes back at its place, an emptied line goes, Return opens the next one.
- [x] T2828 [S0] [US3] [US5] Implement `src/components/direct-edit/person-sheet.tsx`, `src/components/direct-edit/direct-number.tsx` and `src/components/direct-edit/direct-pair.tsx`. Depends on T2827.
- [x] T2829 [S0] [US5] Implement `src/components/direct-edit/direct-tags.tsx`, `src/components/direct-edit/direct-link.tsx`, `src/components/direct-edit/direct-lines.tsx` and `src/application/direct-edit/line-change.ts`. `DirectLines` and `DirectLink` have no page until stage 3: keep them small. Depends on T2827.

---

## Phase 3: Stage 1 — Les souvenirs (wave 3) 🎯

**Independent test**: offline, change a souvenir's title, story, mood, date and people without « Modifier » nor « Enregistrer »; each « Annuler » gives the exact value back.

Agent **souvenir-page**:

- [x] T2830 [S1] [US1] [US2] [US3] Write e2e `tests/e2e/direct-edit-souvenir.spec.ts` (failing first), covering US1 scenarios 1–6, US2 1–4, US3 1, 2 and 4, FR-003, FR-009 and SC-005:
  - title by Return and by a tap elsewhere; the story with « OK », Return adding a line; the cursor at the touched word; **every other element keeps its position** when a text opens and closes;
  - an emptied title comes back with its message; a text too long stays open, uncut, with « Rétablir »;
  - a touch drag and a selection open nothing;
  - the « + » line from a bare souvenir until it is gone; a field left empty puts its button back; the mood set, changed, removed;
  - the date in two taps; « Autre jour… » saved on leaving; the picker of « Avec » saves at each pick, and one « Annuler » undoes the whole sheet, the person created included; « Changer »;
  - **a tap on the heart while the title is open saves both**;
  - 100 openings without a change leave the outbox empty.
- [x] T2831 [S1] [US1] [US2] [US3] Rewrite `src/components/memories/souvenir-detail.tsx` ([plan § Souvenir page (stage 1)](plan.md#souvenir-page-stage-1)), with `src/components/memories/souvenir-entity-row.tsx` (Avec, Où) and `src/components/memories/souvenir-mood-field.tsx`. The page keeps the last live souvenir while a text is open, and offers « Restaurer » when it was deleted elsewhere. Depends on T2824, T2825, T2826 and T2830.
- [x] T2832 [S1] Clean up behind it, depending on T2831:
  - `src/components/memories/souvenir-sheet.tsx` keeps creation only; `src/components/people-places/souvenir-entity-field.tsx` keeps its form side;
  - the strings of the page in `src/i18n/fr.json`; `memories.saved` and `memories.sheet.edit` go; `memories.error.tooManyLinks` says 20, with a unit test that compares it with `MAX_LINKS`;
  - delete the trial page of T2822 and its route entry.
- [x] T2833 [S1] Update the specs that edited a souvenir the old way: `memories-souvenirs` (« edits and deletes a souvenir offline »), `item-detail` (the picker opened from a souvenir), `people-places-helpers.ts` (`addSouvenirPerson` and `addSouvenirPlace` on a page), and the souvenir rows of `direct-edit-taps`. Run `memories-timeline`, `memories-a11y`, `memories-on-this-day`, `people-souvenirs`, `people-search`, `people-tidy`, `places-souvenirs`, `code-projects-links`, `fitness-linked`, and fix what the page breaks. Depends on T2831.

Agent **edit-checks** (tests only; writes against the interfaces, then rebases on `souvenir-page`):

- [x] T2834 [S1] [US4] Write e2e `tests/e2e/direct-edit-words.spec.ts` (SC-004), 300 typed characters each time: back, a tapped link, « Échap », a reload, the background, a kill, a sync that changes the same text, a deletion on another device, a text too long left by going back, a second tab, a sign-out from a page with an unfinished text (nothing left in local storage). « Annuler » shows on the next page, **offline with a full navigation too**.
- [x] T2835 [S1] Write `tests/e2e/direct-edit-table.ts` (the rows of FR-040, those of later stages marked with their stage) and `tests/e2e/direct-edit-table.spec.ts` (SC-002, SC-003), with the souvenir's rows.
- [x] T2836 [S1] Write e2e `tests/e2e/direct-edit-a11y.spec.ts` (SC-008, SC-009): axe in light and dark, reading, with a text open, the choices open, a date sheet open; 44 px targets; the keyboard alone through every field, with the focus back on the field's button or the next « + »; 320 px and 200 % text, nothing cut, no sideways scroll.
- [x] T2837 [P] [S1] Write `tests/e2e/direct-edit-perf.spec.ts`, tagged `@perf` (SC-007): at 4× CPU, from the touch to the cursor under 100 ms for a title and for a 10 000 character text; no task over 50 ms while typing; one copy written in under 4 ms.
- [x] T2838 [S1] Integrate **both branches in one call**: `scripts/integrate-branch.sh <souvenir-page> <edit-checks>`. Needs T2832–T2837 green on the two branches together, and **the owner's answer to T2822**. Don't run it during 027's page swap (T2740).

---

## Phase 4: Stage 1 — Docs and rollout (wave 4)

- [x] T2839 [P] [S1] Add a dated note (« Amended by 028 ») beside each item stage 1 changes: `specs/015-memories-growth/contracts/ui-routes.md` (souvenir detail) and `specs/015-memories-growth/spec.md` (US1); `specs/016-refonte-aube/spec.md` (FR-009), `specs/016-refonte-aube/contracts/ui-routes.md` (bottom bar), `specs/016-refonte-aube/research.md` (R9); `specs/017-personnes-lieux/contracts/ui-routes.md` (Souvenir detail). In `docs/design-specification.md`: the « Champ direct » component (§ 8), the action colour (§ 3.4), « Annuler » (§ 10).
- [x] T2840 [S1] Take and review screenshots (mobile light, mobile dark, desktop): a full souvenir, a bare one, a title open, a story open with « OK », the mood choices, the date sheet, the toast, an offer after a crash; 320 px and 200 % text.
- [ ] T2841 [S1] Do the rollout check after the deploy (nothing server-specific in the repo):
  - **Server half** (orchestrator, with the private operations notes): the new build serves, no error in the app log. Read the `perf` job's numbers. Update the spec's status line.
    Done 2026-12-23 on 9cbabb4: healthy, no error in the log, SC-007 green in the `perf` job.
  - **Owner half**, on the installed app, after « Recharger »: the title and the story of a real souvenir, corrected in one touch; a mood, a person, « Hier »; « Annuler » after each; a text typed, the app killed, the words still there; the same in airplane mode; VoiceOver finds, changes and undoes the title and the mood.

---

## Phase 5: Stage 2 — Livres, films, séries, citations (waves 5 to 8)

**Independent test**: a book with every setting and one with none. The first shows only filled lines, the second no « Rangement » and four « + » with « Autres… ». « Lu » then « Annuler » puts status, page and finish day back.

### Wave 5: nothing visible (three agents, once T2838 is on `main`)

Agent **e2e-helpers**:

- [x] T2842 [S2] Prepare `tests/e2e/list-helpers.ts` for both kinds of page ([plan § The e2e helpers for old and new pages at once](plan.md#the-e2e-helpers-for-old-and-new-pages-at-once)):
  - `data-testid="item-page"` and `data-editing="form"` on the root of `src/components/items/item-detail-screen.tsx` and `src/components/items/ItemDetailPanel.tsx`;
  - `openItem()` waits for `item-page` instead of `detail-edit`; `addItemAndComplete()` waits for either kind;
  - `setItemFields()` and `expectItemFields()`, with their `form` branch.
- [x] T2843 [S2] Move the 21 specs that fill the book or film form to these helpers, **with the pages unchanged and every spec green**: `books-discovery-filters`, `books-pause-lending`, `books-reading-heatmap`, `books-recommendations`, `books-tags-series`, `books-wishlist`, `capture`, `celebrations`, `global-search-metadata`, `item-detail`, `movies-discovery-filters`, `movies-recommendations`, `movies-status-pause`, `movies-tags-franchise`, `movies-watch-heatmap`, `people-migration`, `people-places-a11y`, `people-places-privacy`, `reading-days-fiche`, `search`, `sync`. `safe-area` and `sync-status` look for `detail-back` instead of `detail-edit`. Steps that test the form itself stay as they are until T2861. Depends on T2842. **Integrate it alone, and wait for a green full CI.**

Agent **work-rules**:

- [x] T2844 [P] [S2] Write the tests (failing first) in `tests/unit/direct-edit/work-edits.test.ts`, `tests/unit/items/finish-date-choice-logic.test.ts` and `tests/unit/sw-runtime-caching.test.ts`:
  - status: « Lu » from « En cours » p. 212 then undo gives the same status, page and finish day, no reading day added; the same for films; a stored row equal to the one the form wrote (SC-010);
  - loan: from today, date changed, returned; the legacy text cleared; no date without a person;
  - série and tome, saga and ordre: no number without a name; an empty name clears both;
  - editions: linking and unlinking undone on every book they wrote;
  - « Terminé quand ? »: with `saveOn="leave"`, only leaving saves;
  - the worker: `/items/x?edit=1` is looked up and stored as `/items/x`; any other query still goes to the network.
- [x] T2845 [S2] Implement `src/application/direct-edit/work-edits.ts` (`statusEdit`, `loanEdit`, `loanReturnEdit`, `seriesEdit`, `sagaEdit`, `recommenderEdit`, `linkEditions`, `unlinkEdition`) over the existing rules. Depends on T2844.
- [x] T2846 [S2] Add `saveOn` to `src/components/items/finish-date-choice.tsx`; quick add keeps the default. Depends on T2844.
- [x] T2847 [S2] [US6] Drop `edit` from the stored address in `src/app/sw-runtime-caching.ts` ([plan § The edit parameter and quick add](plan.md#the-edit-parameter-and-quick-add)). Run `launch-pages-from-device` and `app-update`. Depends on T2844.

Agent **item-sections**:

- [x] T2848 [S2] Split `src/components/items/item-read-view.tsx` without changing anything on screen: `src/components/items/item-hero.tsx`, `src/components/items/item-quick-actions.tsx`, `src/components/items/item-sections.tsx` (impressions, résumé, informations, titled card). `informationRows` in `src/components/items/item-read-model.ts` splits into catalog facts and settings. Its unit tests stay green.

### Wave 6: the new parts, mounted nowhere (two agents)

Agent **work-page**:

- [x] T2849 [P] [S2] [US5] Write `tests/unit/items/work-read-view.test.ts` (failing first): the order of FR-041; « Rangement » with every setting, one, and none; the « + » line in the order of FR-040 for a book, a film and a series; `Informations` holds catalog facts only; « Conseillé par » under the title on films too; each name once, as a `data-field` or a `data-add`.
- [x] T2850 [S2] [US5] Implement `src/components/items/work-read-view.tsx` and `src/components/items/work-header.tsx` ([plan § Book and film page (stage 2)](plan.md#book-and-film-page-stage-2)): title, author at 16 px beside the year, « Conseillé par », status, stars, impressions, « Rangement » (tags, série or saga, ambiance, rythme, prêt, rappel), « + » line, lists, Liés, résumé, informations. Depends on T2845, T2846, T2848 and T2849. The sheets and lists of **work-lists** are imported by the signatures below.
- [x] T2851 [S2] Implement the page field with `DirectNumber` in `src/components/items/item-pages-field.tsx`: − and + at once, no toast, a page above the total refused with « Ce livre a {total} pages. ». Pressing « J'ai lu aujourd'hui » while typing saves the page first. Depends on T2848.

Agent **work-lists**:

- [x] T2852 [P] [S2] [US3] Implement `src/components/items/recommender-sheet.tsx` and `src/components/items/loan-sheet.tsx` over `PersonSheet`, tests first in `tests/unit/items/work-sheets.test.ts`: two taps for someone known, the sheet staying on « Depuis le », « Marquer comme rendu », one undo for the sheet. Depends on T2845.
- [x] T2853 [P] [S2] [US6] Edit citations in place: `src/components/items/item-quotes.tsx` gains `direct` (words and page as one pair, « Supprimer » under the open one, undo), tests first in `tests/unit/items/item-quotes.test.ts`. « Ajouter une citation » keeps its sheet.
- [x] T2854 [P] [S2] Implement `src/components/movies/release-reminder-sheet.tsx`, with a hook that schedules the reminder while the page is open, and adapt `src/components/books/book-editions-section.tsx` (its picker openable from « + Autre édition », undo through `linkEditions`). Depends on T2845.
- [x] T2855 [P] [S2] [US3] Add `direct` to `src/components/links/linked-section.tsx`: live picker, no roles, only `links` written, role holders out of the picker, no « × » on a role's row. Tests first in `tests/unit/links/linked-section-direct.test.ts`. Without `direct`, nothing changes for workouts, plants, projects and the items of stage 3.

### Wave 7: the swap (two agents, one push)

Agent **work-swap**:

- [x] T2856 [S2] [US5] [US6] Write e2e `tests/e2e/direct-edit-book.spec.ts` (failing first), covering US3 scenario 3, US5 1–4, US6 1–3, FR-017, FR-018, FR-035, FR-036, FR-038 and SC-006:
  - 016's finished book: title, cover, status and stars without scrolling; the bare book: four « + » and « Autres… »;
  - série and tome together; ambiance from « Autres… »; tags; a loan in two taps, its date, its return;
  - « Lu » then « Annuler »: status, page, finish day, and **no celebration, no réalisation, no reading day**; « Lu » without « Annuler »: the toast, then the celebration;
  - `?edit=1` online and offline on a stored page, then a clean address; « Compléter » at the top with the « + » line visible;
  - a citation changed, deleted, brought back;
  - at 1280 px, the title edited in the split panel, the list following; « Ouvrir la fiche »;
  - a film, and a series with its reminder.
- [x] T2857 [S2] [US5] [US6] Swap: `src/components/items/direct-types.ts` (`book`, `movie`), `src/components/items/item-detail-screen.tsx`, `src/components/items/ItemDetailPanel.tsx`, `src/components/items/use-item.ts` (the last live item kept while a text is open). `?edit=1` is removed from the address for these types. Depends on T2850–T2855 and T2856.
- [x] T2858 [S2] [US6] « Compléter » for books and films in `src/components/quick-add/quick-add-labels.ts`, with its unit test. Depends on T2857.
- [x] T2859 [S2] Delete what nothing uses any more: `src/components/items/BookDetailSections.tsx`, `src/components/items/MovieDetailSections.tsx`, `src/components/books/not-owned-switch.tsx`, `src/components/books/tag-chip-editor.tsx`, `src/components/books/book-discovery-fields.tsx`, `src/components/movies/movie-discovery-fields.tsx`, `src/components/movies/movie-release-reminder.tsx`, `src/components/fields/book-fields.tsx`, `src/components/fields/movie-fields.tsx`, and their parts of `src/components/items/ItemDetailForm.tsx` and `src/components/items/item-detail-shared.ts`. Search each name first. The rules of `item-detail-finish`, `item-detail-not-owned` and `item-people-values` still true move to `work-edits.test.ts` **before** their tests go. Depends on T2857.

Agent **work-e2e** (rebases on `work-swap` once T2857 is committed):

- [x] T2860 [S2] Add the `direct` branch to `setItemFields()` and `expectItemFields()` in `tests/e2e/list-helpers.ts`, then run the 21 specs of T2843 against the new page.
- [x] T2861 [S2] Rewrite the steps that test the old way: `item-detail` (« Modifier », the guard, the picker's roles), `celebrations` (the toast above the edit bar: now above an open text), `books-wishlist` (form sections), `people-souvenirs` (« T'a conseillé » set on its own line), `people-places-a11y` (the combobox becomes the person sheet), `capture` (`?edit=1`), `books-pause-lending`, `reading-days-fiche`. Run `books-quotes`, `movies-quotes`, `books-desktop`, `movies-episodes`, `finish-date`, `reading-days-*`, `code-projects-links`, `quick-add`.
- [x] T2862 [S2] Add the rows of books, films, series and citations to `tests/e2e/direct-edit-table.ts`, and flip the book rows of `direct-edit-taps`.
- [x] T2863 [S2] [US4] Extend `direct-edit-words` with a book: impressions kept through each way out, a sync on the same text, the panel changing book while a text is open.
- [x] T2864 [S2] Integrate **both branches in one call**: `scripts/integrate-branch.sh <work-swap> <work-e2e>`, after every spec named in T2856–T2863 is green on the two together. Confirm full CI on `main`.

### Wave 8: checks, docs, rollout

- [x] T2865 [P] [S2] Extend `direct-edit-a11y` and `direct-edit-perf` with a full book, a bare book, « Autres… » open, the loan sheet, a citation open; the split panel at 768 px and 1280 px. Fix what they reveal.
- [x] T2866 [P] [S2] Add the dated notes of stage 2: `specs/016-refonte-aube/spec.md` (FR-032, FR-033, FR-034, US6 scenarios 3 and 4: books and films first), `specs/016-refonte-aube/contracts/ui-routes.md` (Read mode, Edit mode); `specs/017-personnes-lieux/` (FR-007, research R6, LinkPicker additions, Person field); `specs/018-livres-envies/` (FR-002, FR-005, FR-008, Book edit form); `specs/026-jours-de-lecture/spec.md` (US1 scenario 4, Interpretation); `docs/design-specification.md` § 9. Also the contracts that mention the edit form and that the spec's table doesn't list: `specs/002-books-library/contracts/book-library-ui.md`, `specs/003-films-tv-library/contracts/movie-library-ui.md`.
- [x] T2867 [S2] Take and review screenshots (mobile light, mobile dark, desktop with the panel): the full book, the bare book, a film, a series, « Rangement », « Autres… », the loan sheet, a citation open; 320 px and 200 % text.
- [ ] T2868 [S2] Do the rollout check after the deploy:
  - **Server half**: as in T2841, plus the `perf` numbers.
  - **Owner half**: a real book's title and impressions, in one touch; « Lu » by mistake, then « Annuler »; a loan; « J'ai lu aujourd'hui » while the page is typed; an old `?edit=1` bookmark; the panel on the computer; VoiceOver on a book.

---

## Phase 6: Stage 3 — Recette, courses, artiste, morceau, idée (coarse)

_Refined 2026-12-23._ `src/components/items/direct-page.tsx` is the one mounting point: a type moves by adding its case there and its entry in `direct-types.ts`. So **each page agent swaps its own type** on its branch, with its older specs, its table rows, its words and accessibility cases, and T2869 needs no push of its own. Agents: **recipe-page** (T2872, `recipe_source` of T2871), **shopping-page** (T2873), **music-page** (T2870, T2874), **idea-page** (T2875, `idea` of T2871); each does its part of T2869. All four go in **one** `integrate-branch.sh` call (T2876), then T2877 and T2878. Design: [plan § Stage 3 — Recette, courses, artiste, morceau, idée](plan.md#stage-3--recette-courses-artiste-morceau-idée).

- [x] T2869 [S3] Teach `setItemFields()` the fields of recipes, courses, music and ideas on today's form, and move `lists`, `recipe-source`, `recipe-source-sync`, `quick-add-nested-forms`, `shopping-quantity-fiche`, `shopping-quantities-a11y`, `ideas-list`, `ideas-a11y`. Alone on `main`, green.
- [x] T2870 [S3] Write the failing tests of the stage's defects: artist and track, clearing impressions, links, album, year or stars does nothing; an invalid link fails in silence. The recipe's shared ouvrage is already fixed (4909760): keep its test.
- [x] T2871 [S3] Add the `idea` and `recipe_source` owner kinds to direct edits, over `updateIdeaText` and `updateRecipe`, with their undo.
- [x] T2872 [P] [S3] Recipe page: ingredients and steps with `DirectLines`, notes, the sheet « Ouvrage source » with its shared part apart (FR-020).
- [x] T2873 [P] [S3] Courses page: the name, « + Précision », the existing quantity control.
- [x] T2874 [P] [S3] Artist and track pages: their fields, links with `DirectLink`, « Conseillé par ».
- [x] T2875 [P] [S3] Idea page: one text and its title together, never empty; project and realised day as today.
- [x] T2876 [S3] Swap the five types in one push, with their table rows, words and accessibility tests.
- [x] T2877 [S3] Delete `ItemDetailForm`, `item-detail-shared`, `item-read-view`, `DiscardSheet`, `IdeaEditMode`, the sticky bar, `beforeunload`, the roles of `LinkPicker`, `editItem` and `saveItem`.
- [ ] T2878 [S3] Amendments (016 FR-032 to FR-034 completed, 017 roles on music, 021, 025 FR-025, and the contracts of 004 and 010), screenshots, rollout check with its owner half.

---

## Phase 7: Stage 4 — Objectif, réalisation, personne, lieu (coarse)

_Refined 2026-12-23._ As in stage 3, **each page agent swaps its own page** on its branch, with its owner kind, its older specs, its table rows, its words and accessibility cases: **goal-page** (T2881, `goal`), **achievement-page** (T2882, `achievement`), **entity-page** (T2883, `person` and `place`); each does its part of T2879 and T2880. All three go in **one** `integrate-branch.sh` call (T2884). Design: [plan § Stage 4 — Objectif, réalisation, personne, lieu](plan.md#stage-4--objectif-réalisation-personne-lieu).

- [x] T2879 [S4] Write the missing e2e of editing a goal and a réalisation on today's pages, and count the taps « before » for a goal's title and a person's name.
- [x] T2880 [S4] Add the `goal`, `achievement`, `person` and `place` owner kinds, each with a safe write through `update`.
- [x] T2881 [P] [S4] Goal page: title, réflexion, the sheets « Période » and « Comment suivre » (groups of FR-016).
- [x] T2882 [P] [S4] Réalisation page (manual ones): title, text, date, Liés; « 20 éléments au plus ».
- [x] T2883 [P] [S4] Person and place pages: name, un mot; « Modifier » leaves « ⋯ ».
- [ ] T2884 [S4] Swap page by page or together, table rows, amendments (015, 017 FR-014 and US2), screenshots, rollout check with its owner half.

---

## Phase 8: Stage 5 — Projets et musique (coarse)

_Refined 2026-12-23._ As in stages 3 and 4, **each agent swaps its own page** on its branch, with its owner kinds and the `update` of its own stores, its older specs, its table rows, its words and accessibility cases: **project-page** (T2887), **composition-page** (T2888 without the sessions, first half of T2885), **session-sheet** (T2888, the sessions), **set-piece** (T2889, second half of T2885), **exercise-page** (T2890); each does its part of T2886. All go in **one** `integrate-branch.sh` call (T2891). Design: [plan § Stage 5 — Projet, composition, set DJ, morceau en apprentissage, exercice](plan.md#stage-5--projet-composition-set-dj-morceau-en-apprentissage-exercice).

- [x] T2885 [S5] Write the failing tests of the stage's defects: a composition's field stamped when unchanged; a DJ set's date typed after « Joué » never saved.
- [x] T2886 [S5] Add the owner kinds of projects, project days, compositions, sessions, DJ sets, pieces and exercises. An undo never adds activity nor celebrates.
- [x] T2887 [P] [S5] Project page: name, link, a day's note where it is.
- [x] T2888 [P] [S5] Composition page: title, prochaine séance, style, tempo, humeur, notes, lien; « Date de sortie » and « Date de fin »; the session sheet saving each field.
- [x] T2889 [P] [S5] DJ set and learning piece: title, statut, setlist lines, date, piste liée.
- [x] T2890 [P] [S5] Music exercise: title, instrument, notes.
- [ ] T2891 [S5] Swaps, table rows, amendments (020, 022), screenshots, rollout check with its owner half.

---

## Phase 9: Stage 6 — Plantes et sport (coarse)

_Refined 2026-12-23._ As in stages 3 to 5, **each agent swaps its own page** on its branch, with its owner kinds and the `update` of its own stores, its older specs, its table rows, its words and accessibility cases: **garden-pages** (T2894), **session-page** (T2895), **workout-page** (T2896), **goal-and-closing** (T2897, the guard of T2898 and the design specification of T2899). Each does its part of T2892 and T2893. All go in **one** `integrate-branch.sh` call. Design: [plan § Stage 6 — Plante, potager, séance, entraînement, objectif de lecture](plan.md#stage-6--plante-potager-séance-entraînement-objectif-de-lecture).

- [ ] T2892 [S6] Write the failing tests of the stage's defects: a sync replacing a plant's text; a culture stamping its four fields; a blank name refused without a word; an invalid reading goal saying nothing. The workout's target note is already fixed (e63ed84): keep its test.
- [ ] T2893 [S6] Add the owner kinds of plants, cultures, séances, workouts and the reading goal.
- [ ] T2894 [P] [S6] Plant and potager pages; both follow their store, as every other page; a deleted plant comes back with « Annuler ». « Conseils de saison » stay as they are.
- [ ] T2895 [P] [S6] Séance page: its title saved on leaving, no longer 400 ms after the last key.
- [ ] T2896 [P] [S6] Workout page: title and « Note du jour » directly, sets, exercises and date behind « Modifier » then « OK ».
- [ ] T2897 [P] [S6] Reading goal on `/books/insights`; without one, the « + » line offers it instead of a made-up « 12 ».
- [ ] T2898 [S6] Close the table: no row left to a later stage, « Modifier » on finished workouts only, no « Enregistrer » to edit (SC-002).
- [ ] T2899 [S6] Swaps, amendments (019, and the contracts of 013), `docs/design-specification.md` as a whole, screenshots, rollout check with its owner half.

---

## Dependencies and order

- **Wave 0**: T2801, T2802, T2803. **T2803 merges before wave 1 starts.**
- **Wave 1**:
  - edit-core: T2804 → T2805; T2806 → T2807; T2808 → T2809; T2810 → T2811 → T2812 → T2813;
  - undo: T2814 → T2815 → T2818; T2816 → T2817;
  - text-field: T2819 → T2820 → T2822; T2821.
- **Wave 2**, once wave 1 is on `main`: T2823 → T2824, T2825, T2826; T2827 → T2828, T2829.
- **Wave 3**, once wave 2 is on `main`: T2830 → T2831 → T2832, T2833; T2834–T2837. **T2838 merges both in one push, after the owner's answer to T2822.**
- **Wave 4**: T2839, T2840 → T2841.
- **Wave 5**, once T2838 is on `main` (it may start before T2841): T2842 → T2843, **integrated alone**; T2844 → T2845, T2846, T2847; T2848, integrated after T2843.
- **Wave 6**, once wave 5 is on `main`: T2849 → T2850, T2851; T2852–T2855.
- **Wave 7**, once wave 6 is on `main`: T2856 → T2857 → T2858, T2859; T2860 → T2861, T2862, T2863. **T2864 merges both in one push.**
- **Wave 8**: T2865 → T2867 → T2868; T2866.
- **Stages 3 to 6** follow in order. Stages 4, 5 and 6 don't depend on each other, only on the foundation. Stage 3 needs stage 2.

**What the owner sees before each swap**: the toast pauses, stays above the keyboard and says « Annuler » (T2815, T2818). Nothing else changes, apart from the unlinked trial page.

## Parallel areas (agents) and fixed interfaces

Each agent owns the files listed, and touches no other file except the shared ones named (`src/i18n/fr.json`, `src/composition/client.ts`), with small additive edits. Signatures are fixed here; an agent that needs a change says so in its report instead of editing another area.

| Wave | Agent | Tasks | Files it owns |
|---|---|---|---|
| 0 | **setup** | T2801–T2803 | `tests/e2e/direct-edit-{taps.spec,helpers}.ts`, `tests/e2e/affected-map.json`, `src/application/direct-edit/types.ts`, `src/application/ports/unfinished-text-store.ts`, the stubs, `tests/unit/memories-growth/tone.test.ts` |
| 1 | **edit-core** | T2804–T2813 | `src/application/direct-edit/**`, `src/adapters/browser/{unfinished-text-store,tab-presence}.ts`, `src/application/ports/memories-growth-repositories.ts`, `src/adapters/indexeddb/{memories-growth,people-places}-repositories.ts`, `src/application/items.ts`, `src/application/memories-growth/souvenir-use-cases.ts`, `src/application/books/book-quotes.ts`, `src/application/movies/movie-quotes.ts`, `src/application/celebrations/item-celebrations.ts`, `src/composition/{client-direct-edits,client-memories-growth-sync,client-quote-sync}.ts`, their tests |
| 1 | **undo** | T2814–T2818 | `src/components/{UndoToast.tsx,undo-toast-logic.ts}`, `src/components/ui/Toast.tsx`, `src/adapters/browser/undo-handoff.ts`, `src/application/memories-growth/{achievement-triggers,goal-reached-events}.ts`, `src/application/ports/celebrations.ts`, `src/application/celebrations/triggers.ts`, their tests, and the e2e specs T2818 names |
| 1 | **text-field** | T2819–T2822 | `src/components/direct-edit/{direct-edit-scope,direct-text,field-button}.tsx`, `src/components/direct-edit/{open-field,direct-text-logic}.ts`, `src/components/nav-visibility.ts`, `src/components/AppShell.tsx`, `src/app/globals.css`, `src/components/settings/sign-out-setting.tsx`, the trial page, `src/components/nav-config.ts` (one entry), their tests |
| 2 | **patterns-page** | T2823–T2826 | `src/components/direct-edit/{direct-choice,date-sheet,add-line,settings-section,edit-hint,unfinished-offer,unfinished-recovery}.tsx`, `src/components/links/{link-picker,souvenir-link-picker}.tsx`, `src/components/AppShell.tsx` (one line), their tests |
| 2 | **patterns-fields** | T2827–T2829 | `src/components/direct-edit/{person-sheet,direct-number,direct-pair,direct-tags,direct-link,direct-lines}.tsx`, `src/application/direct-edit/line-change.ts`, their tests |
| 3 | **souvenir-page** | T2830–T2833 | `src/components/memories/{souvenir-detail,souvenir-sheet,souvenir-entity-row,souvenir-mood-field}.tsx`, `src/components/people-places/souvenir-entity-field.tsx`, the trial page (deleted), e2e `direct-edit-souvenir`, `memories-souvenirs`, `people-places-helpers`, `item-detail` (one step), `direct-edit-taps` (souvenir rows) |
| 3 | **edit-checks** | T2834–T2837 | e2e `direct-edit-words`, `direct-edit-table` (data and spec), `direct-edit-a11y`, `direct-edit-perf` |
| 4 | **stage1-docs** | T2839, T2840 | the older specs it names, `docs/design-specification.md` |
| 5 | **e2e-helpers** | T2842, T2843 | `tests/e2e/list-helpers.ts`, the 23 specs, two attributes in `item-detail-screen.tsx` and `ItemDetailPanel.tsx` |
| 5 | **work-rules** | T2844–T2847 | `src/application/direct-edit/work-edits.ts`, `src/components/items/{finish-date-choice.tsx,finish-date-choice-logic.ts}`, `src/app/sw-runtime-caching.ts`, their tests |
| 5 | **item-sections** | T2848 | `src/components/items/{item-read-view,item-hero,item-quick-actions,item-sections}.tsx`, `src/components/items/item-read-model.ts`, their tests |
| 6 | **work-page** | T2849–T2851 | `src/components/items/{work-read-view,work-header,item-pages-field}.tsx`, their tests |
| 6 | **work-lists** | T2852–T2855 | `src/components/items/{recommender-sheet,loan-sheet,item-quotes}.tsx`, `src/components/movies/release-reminder-sheet.tsx`, `src/components/books/book-editions-section.tsx`, `src/components/links/linked-section.tsx`, their tests |
| 7 | **work-swap** | T2856–T2859 | `src/components/items/{direct-types.ts,item-detail-screen.tsx,ItemDetailPanel.tsx,use-item.ts}`, `src/components/quick-add/quick-add-labels.ts`, the files T2859 deletes, e2e `direct-edit-book` |
| 7 | **work-e2e** | T2860–T2863 | `tests/e2e/list-helpers.ts`, the specs T2861 names, `direct-edit-table` (rows), `direct-edit-taps` (book rows), `direct-edit-words` |
| 8 | **stage2-checks** | T2865–T2867 | e2e `direct-edit-a11y`, `direct-edit-perf`, small fixes, the older specs of T2866 |

- **In wave 1**, text-field and undo work against the stubs of T2803. Merge **edit-core first**, then undo, then text-field: each rebases on the one before.
- **edit-checks and work-e2e need the new page to run.** They write against the test ids below, then rebase on the page's branch once it is committed. The swap merges the page's branch first.
- **`src/components/AppShell.tsx`** changes in wave 1 (text-field) and in wave 2 (patterns-page), never in the same wave.

### Interfaces fixed between areas

```ts
// ---- setup → everyone -----------------------------------------------------------------------
// src/application/direct-edit/types.ts
export type OwnerKind = "souvenir" | "item" | "book_quote" | "movie_quote" | "code_project";   // later stages add theirs
export type OwnerRef = { kind: OwnerKind; id: string };
export type FieldRef = { owner: OwnerRef; field: string };
export type FieldEdit =
  | { owner: { kind: "souvenir"; id: string }; change: (current: Souvenir) => SouvenirPatch }
  | { owner: { kind: "item"; id: string }; change: (current: Item) => ItemPatch }
  | { owner: { kind: "book_quote"; id: string }; change: (current: BookQuote) => BookQuotePatch }
  | { owner: { kind: "movie_quote"; id: string }; change: (current: MovieQuote) => MovieQuotePatch }
  // 2026-12-23: a project's links only (« Relier à… » on an item), until stage 5.
  | { owner: { kind: "code_project"; id: string };
      change: (current: CodeProject) => { links: readonly CodeProjectLink[] } };
export type UndoStep =
  | { kind: "fields"; owner: OwnerRef; values: Readonly<Record<string, unknown>> }
  | { kind: "restore"; owner: OwnerRef }
  | { kind: "remove_if_unused"; entity: "person" | "place"; id: string };
export type UndoPlan = readonly UndoStep[];
export type AppliedEdit = { undo: UndoPlan; before: Readonly<Record<string, unknown>> };
/** `apply` on something deleted meanwhile. Other refusals keep their use case's own error. */
export class EditTargetGoneError extends Error {}

// src/application/ports/unfinished-text-store.ts
export type UnfinishedText = FieldRef & { tab: string; text: string; from: string; at: number; refused: boolean };
export interface UnfinishedTextStore {              // synchronous on purpose (D4)
  write(copy: UnfinishedText): void;
  remove(ref: FieldRef, tab: string): void;
  list(): UnfinishedText[];
  close(): void;
}
export interface TabPresence { readonly id: string; hold(): void; release(): void;
  /** Tabs with a text open; null when the browser can't tell. */
  open(): Promise<ReadonlySet<string> | null> }

// ---- edit-core → undo, text-field, patterns, pages -------------------------------------------
// src/application/direct-edit/text-rules.ts
export type TextRules = { required: boolean; max: number; lines: "one" | "many" };
export const TEXT_RULES: Readonly<Record<OwnerKind, Readonly<Record<string, TextRules>>>>;
export type TextVerdict =
  | { kind: "ok"; value: string | null } | { kind: "blank" } | { kind: "too_long"; max: number };
export function readTyped(raw: string, rules: TextRules): TextVerdict;
export function textFingerprint(text: string): string;
// src/application/direct-edit/text-session.ts
export type LeaveOutcome =
  | { kind: "unchanged" }
  | { kind: "saved"; value: string | null; undo: UndoPlan; elsewhere: boolean }
  | { kind: "restored" }
  | { kind: "kept"; reason: "too_long" | "failed" | "gone"; error?: unknown };
export type TextSession = { readonly text: string; readonly touched: boolean; type(next: string): void;
  follow(stored: string): void; checkpoint(): Promise<void>; leave(): Promise<LeaveOutcome>; revert(): void };
export function createTextSession(deps: { ref: FieldRef; stored: string; rules: TextRules;
  /** « Reprendre »: the words found again, already counted as typed. */
  resumed?: string; unfinished: UnfinishedTexts;
  save(value: string | null): Promise<AppliedEdit | null> }): TextSession;
// src/application/direct-edit/unfinished-texts.ts
export type UnfinishedTexts = {
  keep(ref: FieldRef, text: string, from: string, options?: { refused?: boolean }): void;  // 500 ms
  flush(): void;
  forget(ref: FieldRef): void;
  /** Copies of closed tabs. */
  leftovers(): Promise<UnfinishedText[]>;
  drop(copy: UnfinishedText): void;
  close(): void;
};
// src/application/direct-edit/direct-edits.ts
export type DirectEdits = {
  apply(edit: FieldEdit): Promise<AppliedEdit | null>;
  remove(owner: OwnerRef): Promise<UndoPlan>;
  undo(plan: UndoPlan): Promise<void>;
  textOf(ref: FieldRef): Promise<{ state: "live" | "deleted"; text: string } | null>;
};
export function mergeUndo(first: UndoPlan, next: UndoPlan): UndoPlan;
// src/application/direct-edit/recover-unfinished.ts
export type RecoveredText = { ref: FieldRef; undo: UndoPlan };
export function recoverUnfinishedTexts(deps: { unfinished: UnfinishedTexts;
  edits: Pick<DirectEdits, "apply" | "textOf"> }): Promise<{ saved: RecoveredText[]; offered: UnfinishedText[] }>;
// use cases (additive)
editSouvenir(id: string, change: (current: Souvenir) => SouvenirPatch): Promise<{ before: Souvenir; after: Souvenir }>;
editItem(id: string, change: (current: Item) => ItemPatch,
  options?: Pick<ItemWriteOptions, "reading">): Promise<{ before: Item; after: Item }>;
editQuote(id: string, change: (current: BookQuote) => BookQuotePatch): Promise<{ before: BookQuote; after: BookQuote }>;
restoreQuote(id: string): Promise<void>;               // both quote use cases, MovieQuote alike
// src/application/ports/memories-growth-repositories.ts: SyncedLocalStore<T> gains
/** Reads and writes in one transaction; `change` returns null to write nothing. */
update(id: string, change: (current: T) => T | null): Promise<{ before: T; after: T } | undefined>;
// src/composition/client.ts
export function getDirectEdits(): Promise<DirectEdits>;
export function getUnfinishedTexts(): UnfinishedTexts;  // synchronous, no IndexedDB

// ---- undo → text-field, patterns, pages -------------------------------------------------------
// src/components/UndoToast.tsx: the context gains
showChange(change: { message: string; undo: UndoPlan; note?: string }): void;   // note: « Ce texte avait aussi… »
// src/composition/client.ts
export function holdAchievements(): () => void;         // returns the release
export function runAsUndo<T>(task: () => Promise<T>): Promise<T>;

// ---- text-field → patterns, pages -------------------------------------------------------------
// src/components/direct-edit/open-field.ts
export type OpenField = { ref: FieldRef; leave(): Promise<LeaveOutcome>; checkpoint(): Promise<void> };
export function setOpenField(field: OpenField | null): void;
export function leaveOpenField(): Promise<void>;
export function useAnyFieldOpen(): boolean;
// src/components/direct-edit/direct-edit-scope.tsx
export function DirectEditScope(props: { owner: OwnerRef; onSaved?(): void; children: ReactNode }): ReactNode;
export type DirectEditHandle = {
  owner: OwnerRef;
  openField: string | null;
  /** Call it inside the gesture: it renders the field and gives it the focus before returning. */
  open(field: string, options?: { caret?: number; resumed?: string }): void;
  shut(field: string, options?: { focus?: boolean }): void;
  /** Applies, then shows the toast. False when it failed (an alert was shown). */
  save(edit: FieldEdit, message: string): Promise<boolean>;
  /** Applies without a toast: a sheet shows one when it closes, a page number none. */
  apply(edit: FieldEdit): Promise<UndoPlan | null>;
  show(undo: UndoPlan, message: string): void;
};
export function useDirectEdit(): DirectEditHandle;
// src/components/direct-edit/direct-text.tsx (nothing when empty and closed: the « + » opens it)
export function DirectText(props: {
  field: string; name: string;                          // « le titre »
  value: string | null; rules: TextRules; className: string;
  as?: "h1" | "h2" | "p" | "span"; inputMode?: "text" | "url" | "numeric"; placeholder?: string;
  edit(value: string | null): FieldEdit;
  messages: { changed: string; added?: string; removed?: string; blank?: string; tooLong: string };
  readTestId?: string; frame?(text: ReactNode): ReactNode;   // guillemets, left rule
}): ReactNode;

// ---- patterns-page → pages --------------------------------------------------------------------
export function DirectChoice<T extends string>(props: {
  field: string; name: string; value: T | null; options: readonly { value: T; label: string }[];
  clearable: boolean; children: ReactNode;              // how the value reads
  edit(value: T | null): FieldEdit; messages: { changed: string; removed?: string } }): ReactNode;
export function DateSheet(props: { open: boolean; onClose(): void; title: string; value: string | null;
  today: string; min?: string; max?: string; chips: readonly ("today" | "yesterday")[];
  onPick(day: string): void; testId?: string }): ReactNode;
export type AddField = { field: string; label: string; name: string; onOpen(): void };
export function AddLine(props: { fields: readonly AddField[]; first?: number }): ReactNode;   // 4
export function SettingsSection(props: { children: ReactNode }): ReactNode;
export function SettingsLine(props: { field: string; label: string; children: ReactNode }): ReactNode;
export function EditHint(): ReactNode;
export function UnfinishedOffer(props: { field: string }): ReactNode;   // inside DirectEditScope
export function UnfinishedRecovery(): ReactNode;                         // once, in AppShell
// src/components/links/link-picker.tsx: LinkPickerProps gains
live?: { onPick(selection: readonly LinkCandidate[], created: LinkCandidate | null): Promise<void>; onClosed(): void };

// ---- patterns-fields → pages ------------------------------------------------------------------
export function PersonSheet(props: { open: boolean; onClose(): void; title: string; personId: string | null;
  onPick(person: { id: string; created: boolean }): Promise<void>; onRemove?(): Promise<void>;
  /** Shown once someone is set: the loan's date. With it, a pick doesn't close the sheet. */
  children?: ReactNode; testId?: string }): ReactNode;
export function DirectNumber(props: { field: string; name: string; value: number | null;
  read(value: number): string; parse(text: string): number | null | { error: string };
  onCommit(value: number | null): Promise<void>;
  step?: { less: number | null; more: number | null; lessLabel: string; moreLabel: string } }): ReactNode;
export type PairPart = { value: string; name: string; inputMode?: "text" | "numeric"; suggestions?: readonly string[];
  /** On the first part, a long text (its classes), edited where it is read; the second goes under it. */
  words?: string };
export type SavedMessages = { changed: string; added?: string; removed?: string;
  gone?: string };                                      // deleted elsewhere, when it isn't the whole page
export function DirectPair(props: { field: string; name: string; first: PairPart; second: PairPart;
  children: ReactNode | ((second: string) => ReactNode);
  /** `giveBack`: close on the stored values (a required text, emptied). */
  edit(first: string, second: string): FieldEdit | { error: string; giveBack?: true };
  messages: SavedMessages;
  frame?(parts: ReactNode): ReactNode;                 // around the `words` parts: a left rule
  onRemove?(byKey: boolean): Promise<void> }): ReactNode;   // « Supprimer » under the open pair
export function DirectTags(props: { field: string; name: string; tags: readonly string[];
  suggestions: readonly string[]; edit(change: (current: readonly string[]) => string[]): FieldEdit;
  messages: { changed: string } }): ReactNode;
export function DirectLink(props: { field: string; name: string; url: string | null; children: ReactNode;
  edit(url: string | null): FieldEdit; check(text: string): string | null;
  messages: { changed: string; added: string; removed: string } }): ReactNode;
// src/application/direct-edit/line-change.ts
export type LineChange<T> = { at: number; was: T | null; next: T | null };   // was null: a new line
export function applyLineChange<T>(lines: readonly T[], change: LineChange<T>): T[];
export function DirectLines<T>(props: { field: string; name: string; lines: readonly T[]; ordered: boolean;
  columns: readonly { name: string; text(line: T): string; lines: "one" | "many" }[];
  build(texts: readonly string[]): T | null; edit(change: LineChange<T>): FieldEdit;
  addLabel: string; messages: { changed: string; added: string; removed: string } }): ReactNode;

// ---- work-rules → work-page, work-lists -------------------------------------------------------
// src/application/direct-edit/work-edits.ts
export function statusEdit(id: string, status: ItemStatus, today: string): FieldEdit;
export function loanEdit(id: string, personId: string, since: string): FieldEdit;
export function loanReturnEdit(id: string): FieldEdit;
export function recommenderEdit(id: string, personId: string | null): FieldEdit;
export function finishDateEdit(id: string, choice: FinishDateChoice, today: string): FieldEdit;
export function seriesEdit(id: string, name: string, position: string): FieldEdit | { error: "number" };
export function sagaEdit(id: string, name: string, order: string): FieldEdit | { error: "number" };
export function linkEditions(edits: DirectEdits, books: readonly Item[], id: string, targetId: string,
  newWorkId: string): Promise<UndoPlan>;
export function unlinkEdition(edits: DirectEdits, books: readonly Item[], id: string): Promise<UndoPlan>;
// src/components/items/finish-date-choice.tsx gains: saveOn?: "change" | "leave" (default "change")

// ---- item-sections → work-page ----------------------------------------------------------------
// src/components/items/item-read-model.ts
export function catalogRows(item: Item): InformationRow[];
export type SettingKey = "tags" | "series" | "saga" | "mood" | "pace" | "loan" | "source" | "recommendedBy" | "album";
export function settingRows(item: Item, ctx: ReadContext, extra?: { cookbookTitle?: string | null }):
  (InformationRow & { key: SettingKey })[];
// informationRows = both, in today's order, until stage 3

// ---- work-lists → work-page (all inside DirectEditScope) ---------------------------------------
export function RecommenderSheet(props: { item: Item; open: boolean; onClose(): void }): ReactNode;
export function LoanSheet(props: { item: Item; today: string; open: boolean; onClose(): void }): ReactNode;
export function ReleaseReminderSheet(props: { item: Item; open: boolean; onClose(): void }): ReactNode;
export function useReleaseReminder(item: Item): { enabled: boolean; airDate: string | null };
export const isReminderSet: (prefs: { enabled: boolean; airDate: string | null }) => boolean;  // a switch and a day
export function useHasEditions(item: Item): boolean | null;   // null: not a book, or not read yet
// ItemQuotes gains: direct?: boolean
// BookEditionsSection gains: pickerOpen?: boolean; onPickerClose?(): void (the in-page one is the only one since T2859)
// LinkedSection gains: direct?: boolean

// ---- work-page → work-swap ---------------------------------------------------------------------
export function WorkReadView(props: { item: Item; tagSuggestions: readonly string[]; headingLevel?: 1 | 2;
  onReload(): void; onDelete(): void }): ReactNode;
// src/components/items/direct-types.ts (work-swap)
export function isDirectItemType(type: ItemType): boolean;
```

### Stage 3, as built (2026-12-23)

_Amended by 028, 2026-12-23._ Where this differs from the signatures above, this is the code. `ItemDetailForm` and what served it are gone (T2877).

```ts
// src/application/direct-edit/types.ts
export type OwnerKind = … | "idea" | "recipe_source" | "cookbook";
export type IdeaText = { text: string };
/** What it doesn't name stays. `pendingCookbookTitle` creates that ouvrage and takes it. */
export type RecipeSourceChange = { cookbookId?: string | null; sourcePage?: string | null;
  pendingCookbookTitle?: string };
export type CookbookChange = Partial<Pick<Cookbook, "author" | "isbn">>;
// FieldEdit gains:
//   idea          (current: IdeaText) => IdeaText                text and title written together
//   recipe_source (current: Item) => RecipeSourceChange         a recipe, by its id
//   cookbook      (current: Cookbook) => CookbookChange         shared by all its recipes, never deleted
// DirectEditsDeps gains `ideas` (editIdeaText), `cookbooks` (getCookbook, upsertCookbook) and
// `items.updateRecipe`.

// src/application/direct-edit/row-as-read.ts
/** A stored row as its page shows it: a shopping line from before 025 keeps its quantity in one text. */
export function rowAsRead<Row extends object>(kind: OwnerKind, row: Row): Row;

// src/application/direct-edit/line-change.ts
export type LineChange<T> = { at: number; was: T | null; next: T | null;
  more?: readonly T[] };                              // several lines pasted at once

// src/components/direct-edit/direct-lines.tsx: DirectLinesProps<T> gains
//   on a column: returns?: "next" (a `many` column: Return opens the next line, Maj + Return breaks
//   this one); readClass?: string
refuse?(change: LineChange<T>): string | null;        // the list is too long
readPasted?(line: string): readonly string[];         // a pasted line, as the texts of the columns
lineName?(at: number): string;                        // « l'étape 2 », for the line's button
divided?: boolean;                                    // a rule between lines (default true)
// messages.several?(count: number): string

// src/components/direct-edit/use-sheet-focus.ts
/** Where the focus goes after a sheet, or a yes / no, that filled or emptied its field (FR-031). */
export function useSheetFocus(field: string, filled: boolean): {
  leaves(filled: boolean): void;                      // what the last choice leaves, before it is read back
  closed(): void;
};

// src/components/items/direct-page.tsx: the one mounting point, every item type
export type DirectPageProps = { item: Item; headingLevel: 1 | 2; onReload(): Promise<void>;
  onDelete(): void };
export function DirectPage(props: DirectPageProps): ReactNode;
```

### Stage 4, réalisation, as built (2026-12-23)

```ts
// src/application/direct-edit/types.ts
export type OwnerKind = … | "achievement";
// FieldEdit gains: achievement (current: Achievement) => ManualAchievementPatch   the owner's own;
//   one Muni earned refuses it (`read_only`), and is still removed and restored.
// DirectEditsDeps gains `achievements` (getAchievement, editManualAchievement, delete, restore).

// src/application/memories-growth/achievement-use-cases.ts
editManualAchievement(id: string, change: (current: Achievement) => ManualAchievementPatch):
  Promise<{ before: Achievement; after: Achievement }>;

// src/components/direct-edit/use-last-live.ts: what a page shows of a thing that may be deleted
export function useLastLive<T extends { deletedAt: string | null }>(stored: T | null | undefined): {
  shown: T | null; removedHere: boolean; removedElsewhere: boolean;
  setRemovedHere(removed: boolean): void };

// src/components/memories/souvenir-linked-card.tsx: « Liés » of a souvenir or a réalisation
export function SouvenirLinkedCard(props: { owner: "souvenir" | "achievement";
  links: readonly SouvenirLink[]; shown?: readonly SouvenirLink[];
  resolved: ReadonlyMap<string, ResolvedSouvenirLink>;
  edit?(change: LinkChange): FieldEdit }): ReactNode;    // read only without `edit`

// src/components/memories/souvenir-edits.ts: createLinkPicks takes `edit(change)`, not `souvenirId`
```

### E2E helpers

```ts
// tests/e2e/direct-edit-helpers.ts (setup)
export function openField(page: Page, field: string): Promise<Locator>;      // the gesture of its pattern; returns the input
export function typeInField(page: Page, field: string, text: string): Promise<void>;
export function leaveField(page: Page, how: "enter" | "ok" | "escape" | "tap" | "tab"): Promise<void>;
export function fieldNames(page: Page): Promise<{ fields: string[]; adds: string[] }>;
export function outboxIds(page: Page, outbox: string): Promise<string[]>;
export function sendToBackground(page: Page): Promise<void>;
export function killAndReopen(page: Page): Promise<Page>;
// tests/e2e/list-helpers.ts (e2e-helpers, then work-e2e)
export type ItemFieldValues = Partial<{ title: string; author: string; notes: string; status: ItemStatus;
  pages: string; finishedOn: string; tags: string[]; series: { name: string; position?: string };
  saga: { name: string; order?: string }; mood: string; pace: string; recommendedBy: string;
  loan: { to: string; since?: string } | null; notOwned: boolean }>;
export function setItemFields(page: Page, values: ItemFieldValues): Promise<void>;
export function expectItemFields(page: Page, values: ItemFieldValues): Promise<void>;
```

**Test ids and attributes** (text-field, patterns → pages, edit-checks, work-e2e):

| Element | `data-testid` | Attributes |
|---|---|---|
| A field | — | `data-field`, `data-pattern` (`line`, `text`, `choice`, `number`, `toggle`, `date`, `people`, `person`, `link`, `lines`, `tags`, `pair`), `data-open` while edited |
| Its read text, its input, its button | `edit-read`, `edit-input`, `edit-open` | — |
| « OK », « Rétablir », its message | `edit-ok`, `edit-revert`, `edit-message` | — |
| « Changer » | `edit-change` | — |
| « Supprimer » under an open pair (a citation) | `edit-remove` | — |
| « + » line, one button, « Autres… » | `edit-add-line`, `edit-add`, `edit-add-more` | `data-add` on the button |
| « Rangement », one line | `edit-settings`, `edit-setting` | `data-field` on the line |
| Hint, « Compris » | `edit-hint`, `edit-hint-ok` | — |
| Offer, « Reprendre », « Oublier » | `edit-found`, `edit-found-resume`, `edit-found-forget` | — |
| Deleted elsewhere, « Restaurer » | `edit-gone`, `edit-gone-restore` | — |
| Undo toast, its button | `undo-toast`, `undo-toast-action` | `data-keeps-typing` on the toast |
| Date sheet, person sheet | `date-sheet`, `person-sheet` | `date-sheet-today`, `-yesterday`, `-other`, `-input`; `person-sheet-option`, `-create`, `-remove` |
| Item page, « Ouvrir la fiche » | `item-page`, `detail-open-page` | `data-editing` on the page |

**Field names**: souvenir `title`, `date`, `mood`, `favourite`, `body`, `with`, `where`; book and film `title`, `author`, `recommendedBy`, `status`, `stars`, `page`, `finishedOn`, `notOwned`, `notes`, `tags`, `series`, `saga`, `mood`, `pace`, `loan`, `edition`, `reminder`, `quote:{id}`.

## Size of each stage

| Part | Tasks | Agents |
|---|---|---|
| Setup and foundation | 29 (T2801–T2829) | 1, then 3, then 2 |
| Stage 1 | 12 (T2830–T2841) | 2, then 1 |
| Stage 2 | 27 (T2842–T2868) | 3, 2, 2, then 1 |
| Stage 3 | 10, coarse (T2869–T2878) | — |
| Stage 4 | 6, coarse (T2879–T2884) | — |
| Stage 5 | 7, coarse (T2885–T2891) | — |
| Stage 6 | 8, coarse (T2892–T2899) | — |

The band is full. If a refined stage needs more tasks, reserve a second band before it starts, and write it at the top of this file.

## Parallel opportunities

- Wave 0: T2801 and T2802 alongside T2803.
- Wave 1: three worktrees. `client.ts` is touched by edit-core and undo: merge edit-core first.
- Wave 2: two worktrees, no shared component file.
- Waves 3 and 7: two worktrees, one push each.
- Wave 5: three worktrees. **T2843 goes in alone**, so that a red spec can only come from the helpers.
- Docs tasks (T2839, T2866) at any time after their swap.
