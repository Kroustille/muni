# Implementation Plan: Tout se modifie dans la fiche (028)

**Spec**: [spec.md](spec.md) · **Tasks**: [tasks.md](tasks.md) · **Created**: 2026-12-22

## Summary

A text is read as plain text. A tap puts a real field **over that same text**, in the same type and box, with the cursor where the finger was. Leaving saves. One toast undoes.

Four pieces carry every page:

1. a **text session**, pure: what was stored, what is typed, what leaving does;
2. **unfinished texts**, a synchronous copy in the browser's local storage, for a crash or a killed app;
3. **direct edits**, one door for every save, which returns the exact values it replaced;
4. **undo plans**, plain data that put those values back without any side effect.

The patterns of FR-006 sit on top as a dozen small components. There is no form engine and no schema of fields: a page is still ordinary JSX.

**No migration, no IndexedDB version change, no new synced data, no server change.** Version 15 stays free.

**Depth of this plan**: the foundation, stage 1 and stage 2 are ready to brief. Stages 3 to 6 are coarser on purpose. Refine each one when it starts, with what the earlier ones taught.

## Technical context

Checked in the code on 2026-12-22 (main 37a7f0e). iOS statements marked **(iPhone)** can't be checked here: the trial of T2822 answers them before any page depends on them.

- **Souvenir page**: `src/components/memories/souvenir-detail.tsx`, with its own toast and its own 5 s timer. `src/components/memories/souvenir-sheet.tsx` serves both creation and « Modifier ». Only `souvenir-detail.tsx` passes it a `souvenir`.
- **Item page**: `src/components/items/item-detail-screen.tsx` holds the read and edit modes, the guard and `?edit=1`. `src/components/items/item-read-view.tsx` is one view for every type but ideas. `ItemDetailPanel.tsx` shows the same view in the split panel.
- **Saves**: `updateItem` (`src/application/items.ts`) runs one write at a time and stamps only what changed. `updateSouvenir` (`src/application/memories-growth/souvenir-use-cases.ts`) stamps only what changed too, but it **reads, then writes the whole row, without a queue or a transaction**. Two quick saves on one souvenir can lose one of them. This is rare today. With « leaving a text saves, and the tap lands on the heart », it becomes ordinary.
- **Undo**: `src/components/UndoToast.tsx` is mounted in `src/app/(app)/layout.tsx`, above the pages, so it already survives an in-app navigation. It has no pause, and sits under the iPhone keyboard. Nine other components show their own `Toast`.
- **« Annuler » of a status** passes `reading: { kind: "undo" }` only from the lists (`src/components/lists/use-list-row-actions.ts`). The fiche has no undo for a status.
- **Celebrations** wait while a toast is up (`src/components/celebration/celebration-toast.tsx`). `itemChange` (`src/application/celebrations/triggers.ts`) retracts one when a book leaves « Lu », and would celebrate again when « Annuler » puts « Lu » back. A **goal** reached is never retracted, and is remembered as announced.
- **Réalisations** are evaluated 2 s after a local write (`src/application/memories-growth/achievement-triggers.ts`), so **inside** the 5 s of « Annuler ». They are insert-only: a deleted one never comes back.
- **Keyboard**: `src/adapters/browser/visual-viewport.ts` already writes `--keyboard-inset` and `--vv-height`. Only sheets read them.
- **Typed text protected today**: `QuantityControl` and `PagesStepper` hold a `typing` ref that ignores a new stored value until the commit. The plant page has no such ref: `refresh()` writes over `titleDraft` and `notesDraft` at each change or sync.
- **Sign-out** (`src/adapters/browser/local-data-wiper.ts`) deletes the databases, then clears local and session storage, except the theme.
- **Another tab**: the `blocking` callback in `src/composition/client.ts` reloads the page when another tab upgrades **or** deletes the database.
- **Next.js** (`node_modules/next/dist/docs/app/getting-started/linking-and-navigating.md` § Native History API): `window.history.replaceState` updates `useSearchParams` without a request, in a React transition.
- **Service worker**: `/items/[id]` can't be stored in advance. A page opened as a document is kept under its **exact** URL, so `/items/x?edit=1` doesn't open offline from a stored `/items/x`.
- **Headings** use `text-wrap: balance` (`src/app/globals.css`). A textarea can't balance: its words would move.
- **Unit tests** run in Node without a DOM. Components are checked with `renderToStaticMarkup`, so behaviour must live in pure modules.

### Two defects of the spec's table are already fixed

| Defect | Fixed by | What is left |
|---|---|---|
| Recipe: an empty author and ISBN written on the shared ouvrage | 4909760 | the form goes in stage 3; FR-020 keeps the rule |
| Workout: « Modifier l'objectif » throws its note away | e63ed84 | nothing |

## Decisions

| # | Decision | Rationale |
|---|---|---|
| D1 | **A real `<textarea>` over the read text**, which stays in the page as its size. No `contenteditable`. | Same box, no jump, native caret, autocorrect, dictation and undo. `contenteditable` brings HTML pastes and a caret React fights with. |
| D2 | **Titles use a textarea too**, where Return validates. | A title wraps on two lines when read. An `<input>` would shrink it to one and move the page (FR-008). |
| D3 | **An editable text is read at 16 px or more.** The author line grows from 13 to 16 px. | iOS zooms on a smaller field, and FR-006 and FR-008 ask for the same size read and edited. |
| D4 | **The unfinished copy lives in local storage**, not in IndexedDB 15. | It is written **synchronously**, so it is there when iOS kills the app. A version bump would also reload every other open tab, typing included. Sign-out already clears it. |
| D5 | **A save returns what it replaced**, read inside the same queue or transaction. | FR-023: « Annuler » restores the value held just before the save, a synced one included. |
| D6 | **Undo is data** (`UndoPlan`), not a closure. | It can be tested, merged (a whole sheet undone at once), and handed to the next page after a full navigation. |
| D7 | **Réalisations wait for the toast.** Their evaluation is held while « Annuler » is offered. | FR-018 asks to remove a réalisation the change created, but deleting one forbids it forever (015 FR-021, R7). Not creating it is the only way to satisfy both. |
| D8 | **An undo never celebrates**: the item runs without celebrations, and the goal evaluation knows it is an undo, retracts what it queued and forgets it was announced. | FR-018, and « If undone, nothing is celebrated ». |
| D9 | **Leaving saves at once and folds later.** The write starts at the blur. The field closes only once the tap in progress has landed. | « Leaving must not move the page under the finger. » |
| D10 | **One open field for the whole app**, held in one module like `sheet-stack.ts`. | FR-007, the split panel, sign-out and the background all ask « is a text open? ». |
| D11 | **Books and films get a new view, `work-read-view.tsx`.** `item-read-view.tsx` keeps serving the types not moved yet. | FR-043: no page is half old. The old view goes with stage 3. |
| D12 | **The e2e helpers learn both kinds of page first**, on `main`, before any item page changes. | The 21 specs that fill the book or film form move once, on green, instead of together with the page. |
| D13 | **Each field's limits are in one table** (`text-rules.ts`), read by the field and by the recovery. | A copy found after a crash is checked with the same rule, without its page. |
| D14 | **« Ajouter une citation » keeps its sheet.** | It creates something (FR-034). Only editing a citation moves into the page. |
| D15 | **A mood opened from « + » opens above the line**, and one touched in the header opens in the header. | FR-012 and US2: the choices show where the owner tapped, then the mood joins the header. |
| D16 | **While a text is open, the bottom bar hides but its room stays.** | Removing the padding shortens the page and moves it when the owner is at its end. |

## Text editing in place

`src/components/direct-edit/direct-text.tsx`, with its pure part in `direct-text-logic.ts`.

### The two states

```html
<!-- read -->
<div data-field="title" data-pattern="line">
  <h1 class="…">Dîner chez Lea</h1>
  <button class="sr-only focus-visible:not-sr-only">Modifier le titre</button>
</div>
<!-- edited: a one-cell grid; the read text gives the size, the field covers it -->
<div data-field="title" data-pattern="line" data-open>
  <h1 class="… invisible">Dîner chez Léa</h1>
  <textarea class="…" rows="1" enterkeyhint="done" aria-label="Titre"></textarea>
</div>
```

- The hidden text shows the draft, plus a zero-width space after a last line break. The box grows with the words, without measuring anything.
- Both take the **same class string**. The textarea has no padding, border or margin of its own, and inherits font, italic, size, spacing and colour. So Newsreader stays Newsreader.
- Both use `white-space: pre-wrap`, `overflow-wrap: anywhere` and `text-wrap: wrap`. `souvenir-body` uses `pre-line` today and must change.
- The `plume` ring is an outline on the wrapper, outside the box.
- The stored text is shown as it is stored. `item-read-view.tsx` trims impressions today, which would shift the caret.
- **Targets** (FR-033): the wrapper of each text is at least 44 px high. Gaps between two editable lines come out of that height, so they never overlap.

### Opening

1. `pointerdown` puts the `brume` ground. `pointercancel` (the finger scrolls) removes it.
2. **`click`** opens, and nothing else does. A scroll or a long press gives no click. It is ignored when words are selected, or were when the finger went down, and when it lands on a link.
3. In the handler: read the caret offset at the point (`caretPositionFromPoint`, else `caretRangeFromPoint`, else the end), then `flushSync` the open state, then `focus({ preventScroll: true })` and `setSelectionRange(offset, offset)`. All of it in the gesture's own task, so the keyboard comes up **(iPhone)**.
4. Once the keyboard is there (`visualViewport` resize), scroll only if the caret's line is covered. The line is measured on the hidden text with a `Range`, so a 10 000 character text stays at the touched place.

« + » buttons, « Reprendre » and the field's own button go through the same `open()`. From the keyboard, the caret goes to the end.

No detail page turns addresses into links inside a text today. If one ever does, step 2 covers it.

### Leaving

| Way out | What the browser gives | What runs |
|---|---|---|
| Return on a one-line text | `keydown`, or `beforeinput` with a line break (Android) | leave, focus on the field's button |
| « OK », Échap | `click`, `keydown` | the same |
| Tab | `focusout` | leave, focus goes where Tab goes |
| Tap on another control | `pointerdown` → `focusout` → `click` | leave at `focusout`, fold after `click` |
| Tap on empty ground, iPhone | `pointerup`, perhaps no `focusout` **(iPhone)** | leave on a `pointerup` outside that did not move |
| Back, swipe back, a link followed by keyboard | the component unmounts | leave from the cleanup |
| Another app, screen locked | `visibilitychange` → hidden, `pagehide` | copy now, then save **without closing** |
| Reload, full navigation | `pagehide` | copy now, start the save; the next page finishes it |
| The browser window loses focus | `blur`, and the field is still `activeElement` | save without closing |

- **Never twice.** `leave()` keeps its promise: a second call returns the first one's result.
- **Never for nothing.** The typed text is trimmed, then compared with the stored one. Equal means no write, no stamp, no toast.
- Return and Échap are ignored during composition (`isComposing`, key code 229).
- A pasted line break becomes a space in a one-line text.
- **Leaving is decided at `focusout`**: `relatedTarget`, else the target of the pointer going down. This is how a pair knows that moving to its other field isn't leaving, and how « + » on a quantity acts on the number just typed.
- Folding waits for the `click`, a `pointercancel`, or 400 ms.
- « Annuler » in the toast cancels its own `mousedown`, so the field being typed keeps its focus. The toast carries `data-keeps-typing`, which the « tap outside » rule skips.

### Pure parts

```ts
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
  | { kind: "restored" }                                    // required and emptied
  | { kind: "kept"; reason: "too_long" | "failed" | "gone"; error?: unknown };
export type TextSession = {
  readonly text: string;
  readonly touched: boolean;
  type(next: string): void;
  /** The stored value changed: shown when nothing was typed, ignored otherwise (FR-026). */
  follow(stored: string): void;
  /** Background: saves, stays open. */
  checkpoint(): Promise<void>;
  leave(): Promise<LeaveOutcome>;
  /** « Rétablir ». */
  revert(): void;
};
```

`kept` leaves the field open with its message. When the component is already gone, the words stay in the unfinished texts and the page offers them.

**`elsewhere`** is true when the value replaced isn't the one the typing started from. The toast adds « Ce texte avait aussi changé ailleurs. », and the undo plan holds that other version. After a `checkpoint`, the plan keeps the text from before the typing, as FR-023 asks.

## Never losing words

### The copy

`src/application/ports/unfinished-text-store.ts`, `src/adapters/browser/unfinished-text-store.ts`.

- One key per tab and field: `muni.unfinished:{tab}:{owner kind}:{owner id}:{field}`. The value holds the text, the time, the **fingerprint** of the text it started from, and whether it was refused.
- Written at most every **500 ms** while typing, and at once on `visibilitychange`, `pagehide` and unmount. FR-024 allows one second.
- **Cost**: one `setItem` of about 20 KB for 10 000 characters. Budget: under 4 ms at 4× CPU, measured in T2837.
- Removed when the save has **finished**, not when it starts.
- A full or blocked storage doesn't stop the typing: the save on leaving still works, only the crash protection is missing.

### Wiped at sign-out

- The wiper already clears local storage. The hint's key joins the theme in `keepLocalStorageKeys`: the hint « never comes back » (FR-009).
- `close()` on the store refuses any later write. It is called by `closeConnections`, and by `blocking` when the database is being **deleted** (its second argument is null). Otherwise the reload of a second tab would write a copy after the wipe.
- When the database is only upgraded, the copy is written, then the page reloads and finds it.
- « Se déconnecter » first leaves the open text.

### After a crash

At start, once the device's account is known, `recoverUnfinishedTexts()` reads the copies of tabs that are **no longer open**. A tab holds a Web Lock while a text is open in it, so a second tab never saves words still being typed. Without Web Locks, a copy younger than a minute is left alone.

| The field now | The copy | Result |
|---|---|---|
| same fingerprint as at the start | valid | saved through direct edits, copy removed, toast on the last one |
| already equal to the copy | any | copy removed |
| changed, or the copy is refused or too long | any | kept, and the page offers it |
| the thing is deleted | any | kept, and « Restaurer » brings both back |

The offer shows under its field: « Tu avais commencé à écrire ici. », « Reprendre » (opens the field with the words, nothing saved yet), « Oublier ». A field that is empty shows it at the place where it would open.

### A sync while typing, two tabs, a deletion

- The session ignores a new stored value once a key was typed (as `QuantityControl` does). Until then it follows it.
- Two tabs are two devices, as the spec says: each has its own copy.
- **Deleted elsewhere while typing**: the page keeps the last live version while a text is open. On leaving, the save is refused (`gone`), the page says it was deleted and offers « Restaurer », which restores, then saves the words. `useItem` and `SouvenirDetail` both unmount too early for this today.

## Saving: direct edits

`src/application/direct-edit/direct-edits.ts`:

```ts
export type FieldEdit =
  | { owner: { kind: "souvenir"; id: string }; change: (current: Souvenir) => SouvenirPatch }
  | { owner: { kind: "item"; id: string }; change: (current: Item) => ItemPatch }
  | { owner: { kind: "book_quote"; id: string }; change: (current: BookQuote) => BookQuotePatch }
  | { owner: { kind: "movie_quote"; id: string }; change: (current: MovieQuote) => MovieQuotePatch };
export type AppliedEdit = { undo: UndoPlan; before: Readonly<Record<string, unknown>> };
export type DirectEdits = {
  /** Null when nothing changed: nothing was written. */
  apply(edit: FieldEdit): Promise<AppliedEdit | null>;
  remove(owner: OwnerRef): Promise<UndoPlan>;
  undo(plan: UndoPlan): Promise<void>;
  textOf(ref: FieldRef): Promise<{ state: "live" | "deleted"; text: string } | null>;
};
```

`change` receives the thing **as it is now**. A pick in « Avec » keeps the place a sync just brought, and a recipe line applies to the current list. Later stages add their kinds to the union.

The use cases gain one method each. The existing ones don't change:

| Use case | New method | How it is safe |
|---|---|---|
| `src/application/items.ts` | `editItem(id, change, options?): Promise<{ before; after }>` | inside the existing queue |
| `src/application/memories-growth/souvenir-use-cases.ts` | `editSouvenir(id, change): Promise<{ before; after }>` | one IndexedDB transaction, through a new `update` on `SyncedLocalStore` |
| `src/application/books/book-quotes.ts`, `src/application/movies/movie-quotes.ts` | `editQuote`, `restoreQuote` | inside the existing queue |

- `update(id, change)` reads and writes in one transaction with the outbox, as `resolveRemoteRow` does. The stamp is drawn before the transaction opens, because awaiting another store would end it. `updateSouvenir`, `addSouvenirLink` and `removeSouvenirLink` go through it too, which closes the race above for good.
- `editItem` is wrapped like `updateItem`: it schedules the sync, and it celebrates from its own `before` and `after`.

### Grouped fields (FR-016)

| Group | Where the rule lives today | In a direct edit |
|---|---|---|
| Quantity | `STAMPED_TOGETHER` in `items.ts`; its edits in `direct-edit/shopping-edits.ts` (stage 3) | unchanged; the précision's « Annuler » leaves a number changed since |
| Idea text and title | `updateIdeaText` in `idea-use-cases.ts` | an `idea` owner kind that calls it (stage 3) |
| Loan | `loanReturnPatch`, `validateLoanPair` in `book-pause-lending.ts`; « lent today » in `link-actions.ts` (gone since stage 4) | `loanPatch(current, personId, today)` moves next to them |
| Status, page, finish day | `statusChangePatch` in `list-view.ts`, and a second one in `item-read-model.ts` | the one of `list-view.ts`; the other goes in stage 3 |
| Série and tome, saga and ordre | only in the form (`item-detail-shared.ts`) | `seriesPatch`, `sagaPatch`: no number without a name |
| Citation and page | the two quote use cases | one `editQuote` |
| Goal period, follow-up | `goal-use-cases.ts` | stage 4 |
| Recipe source | `resolveRecipeSource` in `items.ts` | stage 3, through `updateRecipe` |
| Composition | `composition.ts` | stage 5 |
| Séries reminder | `release-reminders.ts` (local storage) | outside direct edits; its undo writes the preference back |

## « Annuler »

```ts
export type UndoStep =
  | { kind: "fields"; owner: OwnerRef; values: Readonly<Record<string, unknown>> }
  | { kind: "restore"; owner: OwnerRef }
  | { kind: "remove_if_unused"; entity: "person" | "place"; id: string };
export type UndoPlan = readonly UndoStep[];
/** A whole sheet, undone at once: the first value of each field wins. */
export function mergeUndo(first: UndoPlan, next: UndoPlan): UndoPlan;
```

`undo(plan)` runs the steps in order, inside `withoutCelebrations`:

| Consequence of the change | What « Annuler » does |
|---|---|
| a page put back | `editItem(…, { reading: { kind: "undo" } })`, 026's rule, unchanged |
| a book celebration waiting behind the toast | retracted by `itemChange`, as today |
| « Lu » put back after « En cours » | no celebration, since the write runs as a bulk one |
| a goal reached | the evaluation that follows an undo retracts the celebration and forgets the announcement |
| a réalisation | never created: its evaluation was held (D7) |
| a person created in the sheet | removed if no souvenir, item or manual réalisation holds them (`entityCounts`, plus the réalisations) |

**Holding the réalisations**: `AchievementTriggers.hold()` returns a release function. While held, a local write or a sync pull only marks that an evaluation is due. The provider holds from the toast's first moment to its end. If the app is killed meanwhile, `appStarted` evaluates at the next opening.

**A finish older than « Terminé quand ? »** has its day in its stamps only (`finishDayOf`), and « Annuler » of a status change stamps the status again. So « Annuler », on the page as in a list, writes that day down as the answer (`derivedFinishDayPatch`), or « Je ne sais plus » when nothing dates it.

**Accepted limits**:
- « Vu » then « Annuler » leaves that day as a day of activity in the film insights: any status change of a film counts as one (`watch-activity.ts`), « Annuler » included.

Existing paths stay as they are: « J'ai lu aujourd'hui » (`undoMark`), ideas, lists, fitness. They already use the same toast slot.

### The toast (`src/components/UndoToast.tsx`)

- **5 s, paused** while the pointer or the focus is on it, and while a sheet is open: a toast behind a sheet would expire unseen.
- **Above the keyboard**: its bottom is the larger of today's value and `--keyboard-inset` + 1 rem. Open fields get a matching `scroll-margin-bottom`.
- The status region stays mounted, so every message is announced.
- **To the next page**: an in-app navigation keeps it, since the provider sits above the pages. Offline, the router often opens a stored page with a **full navigation** (023), which would drop it. On `pagehide`, a pending plan goes to session storage. The next page takes it, removes it and shows it for a fresh 5 s. A plan older than 30 s is dropped, and it never outlives the tab.
- « Annuler la suppression » (`action.undo`) becomes « Annuler ». `getByRole` matches a part of a name, so T2818 checks the specs that would now find two buttons.

## The components

All in `src/components/direct-edit/`, except where noted. Exact signatures are in [tasks § Interfaces](tasks.md#interfaces-fixed-between-areas).

| Pattern (FR-006) | Component | Built on |
|---|---|---|
| One line, long text | `DirectText` | the text session |
| Choice among a few | `DirectChoice` | `FilterChip` |
| Status, stars | none: the control itself | `SegmentedTabList`, `Stars` |
| Number | `DirectNumber` | the text session, `IconButton`; `QuantityControl` stays for courses |
| Yes / no | none: a button calling `save()` | `IconButton`, `FilterChip` |
| Date | `DateSheet` | `Sheet`, `FilterChip`, a date input |
| People, places, linked things | `LinkPicker` with `live` | `src/components/links/link-picker.tsx` |
| One person | `PersonSheet` | `Sheet`, `usePeople`, `rankByName`, `EntityTile` |
| Web link | `DirectLink` | `DirectText` |
| Lines | `DirectLines` | the text session |
| Tags | `DirectTags` | the suggestions of `tag-chip-editor.tsx`, 44 px chips |
| Side by side | `DirectPair` | two fields, one session |
| « + » line, « Autres… » | `AddLine` | `Chip` |
| « Rangement » | `SettingsSection`, `SettingsLine` | `Card` |
| Hint | `EditHint` | local storage |
| Words found again | `UnfinishedOffer`, `UnfinishedRecovery` | the unfinished texts |

Notes:

- **`DirectEditScope`** wraps a page or the panel. It knows the owner, which field is open, and how to save and show the toast. Components get `field`, a name for screen readers, a value and an `edit()` that returns a `FieldEdit`.
- **`PersonSheet` isn't `PersonField`.** The combobox lists nobody until something is typed, keeps typed text as a value, and creates a person on save. The sheet lists names at once (two taps to lend a book), and typed text is only a search (FR-014).
- **`LinkPicker live`**: no « Terminé ». Each pick calls `onPick`; closing in any way calls `onClosed`, which shows one toast for the whole sheet. Creation sheets keep « Terminé ».
- **`DateSheet`**: a chip saves and closes. « Autre jour… » shows the date input, whose value is saved when it is left or when the sheet closes. iOS fires a change at each turn of a wheel, so `change` alone never saves.
- **`DirectPair`** is one session with two inputs. It saves both when the focus leaves the pair.
- **`AddLine`** gives focus to the next « + », or to the field's button, after a keyboard exit (FR-031).

### What the page tells the tests

| Attribute | On | Used by |
|---|---|---|
| `data-editing="direct"` or `"form"` | the page's root | the e2e helpers, for both kinds of page |
| `data-field`, `data-pattern` | each field | SC-002 |
| `data-add` | each « + » button | SC-003: a name is either a `data-field` or a `data-add`, once |

## Souvenir page (stage 1)

`src/components/memories/souvenir-detail.tsx`, top to bottom:

1. Back link, and the **heart** at the top right (`aria-pressed`).
2. Date (opens `DateSheet`: Aujourd'hui, Hier, Autre jour…), title, then mood and an older free-text place.
3. The hint, the first three times.
4. Récit.
5. Avec, Où, when filled: chips that open their page, then « Changer ».
6. « + » line: Quelques mots · Humeur · Avec · Lieu.
7. Liés, as today; its picker becomes `live`.
8. « Supprimer ».

- Liés has no « + »: « Relier à… » is always there, as FR-040's « Everything else stays » asks.
- `souvenir-sheet.tsx` keeps creation only. Its `souvenir` prop, « Enregistrer » and `souvenir-save-status` go.
- The page's own toast and timer go: `remove()` and the shared toast replace them.
- « relié à 10 éléments au plus » becomes 20, which is `MAX_LINKS`.

## Book and film page (stage 2)

`src/components/items/work-read-view.tsx`, in the order of FR-041:

1. **Header**: cover, title, author and year (« Hervé Le Tellier » is touched, « · 2020 » isn't), « Conseillé par », chips, stars.
2. **Quick actions**: status, « Terminé quand ? », « Je l'ai », page, « J'ai lu aujourd'hui », next episode.
3. **Impressions**.
4. **« Rangement »**: filled settings only.
5. **« + » line**, four buttons then « Autres… ».
6. **Lists**: citations, jours de lecture, épisodes, éditions when there is one.
7. **Liés**, **Résumé**, **Informations**, « Supprimer ».

| Point | Design |
|---|---|
| Status | `statusChangePatch` of `list-view.ts` through `apply`. Its plan holds status, page and finish day, so « Annuler » restores all three. The celebration follows the toast, as now. |
| Page | `DirectNumber` with − / +. No toast (FR-022, 026). A typed page above the total gives a message and the previous one back; − and + stay bounded. |
| « J'ai lu aujourd'hui » pressed while the page is typed | the page is saved at `focusout`, before the press. `ReadTodayAction` keeps its rule, and its test in `reading-days-fiche` stays. |
| « Terminé quand ? » | `FinishDateChoice` gains `saveOn="leave"` for its date input. Quick add keeps the default. *Amended 2026-12-23:* only right after « Lu » (`finish-question.ts`); then the header's chip opens `FinishDaySheet`, a `DateSheet` with `unknown`. |
| Loan | `PersonSheet` picks and saves from today, then stays open on « Depuis le » and « Marquer comme rendu ». One toast on closing. |
| « Pas encore chez moi » | a « + » when off, the chip of the header when on. « Je l'ai » stays its reverse. |
| Citations | `DirectText` for the words and an input for the page or context, as one pair. « Supprimer » shows under the open citation, with « Annuler ». The guillemets are drawn around the words, so the first line may wrap differently while it is edited. |
| Éditions | « + Autre édition » when there is none, else the existing section, moved to the lists. Its undo covers every book it wrote. |
| Reminder | a sheet. The timer runs while the page is open; today it only runs while the **form** is open. |
| « Relier à… » | `LinkedSection` gains `direct`: `live`, no roles, and it writes `links` only. Role holders aren't in the picker, or it would be a second place to edit them (SC-003). « Liés » leaves them out since 2026-12-23: the header and « Rangement » name them. |

The view is shared by the page and the split panel. « Modifier » in the panel becomes « Ouvrir la fiche ». Items of the other types keep today's panel until stage 3.

### The edit parameter and quick add

| Address | Book, film | Other items, until stage 3 |
|---|---|---|
| `/items/x?edit=1` | the page; `replaceState` removes the parameter | the form, as today |
| « Compléter » | `/items/x` | `/items/x?edit=1` |

Offline, the worker looks a document up without `edit` (`storedPageUrl`, plus a `cacheKeyWillBeUsed` plugin on the pages cache). Both kinds of page read the parameter in the browser, so the stored HTML is the same.

**Limit, as today**: a fiche never opened on this device as a full page isn't stored, with or without the parameter. (Lifted on 2026-12-23 by 023's page shells: every detail page opens offline, whatever its query.)

## Rollout, page by page

### The e2e helpers for old and new pages at once

31 specs go through the item form, and 35 call `openItem()`, which waits for « Modifier ».

1. **First push (T2842, T2843), no visible change.** The page's root gets `data-testid="item-page"` and `data-editing`. `openItem()` waits for that root. New helpers say **what** to change, not how:

   ```ts
   export async function setItemFields(page: Page, values: ItemFieldValues): Promise<void>;
   export async function expectItemFields(page: Page, values: ItemFieldValues): Promise<void>;
   ```

   On a `form` page they open the form, fill, save. The 21 specs that fill the book or film form move to them **while the page is still old**, so a green CI proves the move lost nothing. Two more (`safe-area`, `sync-status`) only look for « Modifier ».
2. **The page push** adds the `direct` branch: open the field with its gesture, type, leave, wait for the toast or the value.
3. `editItem()` and `saveItem()` stay for recipes, courses and ideas. They go with stage 3.

Only the specs that test the old way itself change in the page's push: « Modifier », the bar, the guard, « Compléter » and the fields of the form.

### Order of merges

`main` deploys on every green push. So:

1. Foundation waves reach `main` one by one. Nothing mounts them, except the toast's improvements and the trial page.
2. A page's swap, its specs and its amendments go in **one** `integrate-branch.sh` call.
3. A stage's cleanup follows once its swap is live.

To go back, revert the swap's commits. No stored data changed, so nothing else is needed.

### Older builds side by side (FR-044)

Same fields, same stamps, same use cases: an older build sees ordinary edits. An older open tab ignores the unfinished copies. An older build may evaluate a réalisation during another device's five seconds (see [Risks](#risks)).

### With 027

027 is being built (waves 2 to 4). It owns `/souvenirs` and `timeline-*`, and 028 touches neither. Shared files: `src/i18n/fr.json`, `src/composition/client.ts`, `src/components/nav-config.ts`, `docs/design-specification.md`, `tests/e2e/affected-map.json`, `tests/e2e/memories-a11y.spec.ts`. Merge small and additive. Two of them belong to 027's wave 3 agents: the aliases of T2802 and the route entry of T2822 wait for 027's page swap (T2740), and no 028 batch is integrated during it.

## French strings

All new keys start with `edit.`, and `tone.test.ts` covers the prefix. Error messages stay the ones of each use case (« Le titre peut compter 200 caractères au plus. »), and a page above the total reuses `readingDays.sheet.tooHigh`.

| Key | Text |
|---|---|
| `edit.hint.touch` / `.mouse` / `.ok` | Touche un texte pour le modifier. / Clique sur un texte pour le modifier. / Compris |
| `edit.ok`, `edit.change`, `edit.more` | OK, Changer, Autres… |
| `edit.open` / `edit.openValue` | Modifier {field} / Modifier {field} : {value} |
| `edit.add` | Ajouter : {field} |
| `edit.revert` | Rétablir |
| `edit.titleBack` | Il faut un titre : l'ancien est revenu. |
| `edit.elsewhere` | Ce texte avait aussi changé ailleurs. |
| `edit.failed` | Impossible d'enregistrer pour l'instant. Réessaie dans un instant. |
| `edit.found` / `.resume` / `.forget` | Tu avais commencé à écrire ici. / Reprendre / Oublier |
| `edit.gone` / `.restore` | Cette fiche a été supprimée. / Restaurer |
| `edit.settings`, `edit.openPage` | Rangement, Ouvrir la fiche |
| `edit.date.today` / `.yesterday` / `.other` | Aujourd'hui / Hier / Autre jour… |
| `edit.person.remove` | Retirer |
| `edit.name.{field}` | le titre, le récit, l'humeur, la date… (for `edit.open`) |
| `edit.label.{field}` | Humeur, Avec, Lieu… (« + » line and « Rangement ») |
| `edit.saved.{field}` / `.added.{field}` / `.removed.{field}` | Titre modifié / Humeur ajoutée / Humeur retirée… |

French agrees with the field, so each message is written whole, never assembled.

## Performance

| Budget | How it is held | Where it is checked |
|---|---|---|
| SC-007: touch to cursor under 100 ms at 4× CPU | one `flushSync` that renders one field; no read from the device | `direct-edit-perf.spec.ts` (`@perf`), title and a 10 000 character text |
| Typing stays fluid | the draft lives in the field, not in the page; the copy is written every 500 ms | the same spec: no task over 50 ms while typing |
| SC-006: header without scrolling | empty fields take one line | `direct-edit-book.spec.ts`, on 016's finished book |
| SC-005: nothing written for nothing | `leave()` compares first | unit test, and an e2e that reads the outboxes |

## Testing strategy

- **Unit, first**: text rules, text session, unfinished texts, undo plans, direct edits, the leaving rules, caret offsets.
- **Property (SC-004)**: random sequences of typing, leaving, undo, sync, background, kill and reopen, on two devices, with the **real** souvenir use cases over in-memory stores. After every step, the typed words are in the field, or in the copy, or replaced by an explicit « Annuler » or « Oublier ». `tests/unit/shopping/seeded-random.ts` gives the seeds.
- **Table (SC-002, SC-003)**: `tests/e2e/direct-edit-table.ts` holds the rows of FR-040 as data: page, field, pattern, how to seed it, a value. One spec walks them: it opens each with the gesture of its pattern, changes it, undoes it, and checks that each name exists once. Each stage adds its rows. A row not built yet is marked with its stage, and the last stage refuses any left.
- **Taps (SC-001)**: `direct-edit-taps.spec.ts` counts the « before » on today's pages in T2801. Each stage flips its own rows.
- **Words (US4)**: `direct-edit-words.spec.ts`, one test per way out, 300 characters each. A kill is `page.close()`, then a new page in the same context.
- **Identical figures (SC-010)**: `tests/unit/memories-growth/figures-unchanged.test.ts` (027) stays green, and a unit test compares the stored rows of the old patch and the direct edit for the same change.
- **Accessibility**: axe light and dark, reading and editing; 44 px; visible focus; 320 px; 200 % text; the keyboard path of SC-009.

**Only the owner can check, on the installed app**: the keyboard on the first touch, no zoom, the caret at the touched word, tapping outside, autocorrect and dictation, the toast above the keyboard, the words after a real kill, VoiceOver.

## Risks

| Risk | Mitigation |
|---|---|
| **The iPhone keyboard doesn't open on the first touch** | focus in the gesture's own task; **T2822 tries it on the owner's iPhone before any page is built on it**. Fallback: keep the textarea always mounted and transparent over the text, so the tap itself lands in it. Same markup, same session. |
| **A tap outside doesn't leave the field on iPhone** | the `pointerup` rule; tried in T2822 |
| **The page jumps or zooms when the keyboard opens** | same box, 16 px, `preventScroll`, one scroll at most; tried in T2822 with a 10 000 character text |
| **iOS kills the app before the save ends** | the synchronous copy, removed only once the save has finished |
| Scrolling opens fields by accident | only `click` opens; a touch-drag e2e covers it |
| The e2e helper change breaks 31 specs | it goes first, alone, on the old pages (D12) |
| A half-changed page reaches production | one call per swap; the table refuses two places for one field |
| A celebration or a réalisation survives « Annuler » | D7, D8, each with a unit test and one e2e |
| **Another device** pulls « Lu » within the five seconds and earns the réalisation itself | accepted: it needs two active devices, and 015 keeps an earned réalisation. Noted for the owner. |
| Local storage is full or blocked | typing and saving still work; only the crash protection is missing |
| A screen reader announces the texts as clickable | the text has no role and the button carries the name; VoiceOver is in the owner's check |
| Two agents need the same component | wave 2 finishes every pattern before a page uses it |

## Stages 3 to 6: design decisions

To be refined when each stage starts.

### Stage 3 — Recette, courses, artiste, morceau, idée

- **Files**: `src/components/items/item-read-view.tsx` (goes), `shopping-quantity-fiche.tsx`, `idea-detail.tsx`, `item-detail-screen.tsx`, `src/components/ideas/idea-project-line.tsx`, `src/components/recipe/`.
- **Lines**: `DirectLines` applies one line's change to the list as it is now. A line that disappeared comes back at its place.
- **Ouvrage source**: a sheet over `CookbookCombobox`'s search, then the page. Author and ISBN apart, written only when changed: `recipeSourcePayloadFromValues` already does it.
- **Idea**: one long text through `updateIdeaText`. Never empty, so emptying brings the old one back.
- **Music**: clearing writes null. This fixes the « clearing does nothing » defects; `musicArtistFieldValuesToExtra` drops empty values today.
- **Goes**: `ItemDetailForm`, `item-detail-shared.ts`, `BookFields`, `MovieFields`, `DiscardSheet`, `IdeaEditMode`, the sticky bar, `editItem`, `saveItem`, and the roles in `LinkPicker`.
- **Risk**: 8 recipe, courses and idea specs still fill the form. The helpers learn their fields first, as in stage 2.

### Stage 4 — Objectif, réalisation, personne, lieu

- **Files**: `src/components/progression/goal-detail.tsx`, `goal-form.tsx`, `goal-sheets.tsx`, `achievement-detail.tsx`, `achievement-sheet.tsx`, `src/components/people-places/entity-page.tsx`, `entity-sheet.tsx`.
- Two sheets of their own, « Période » and « Comment suivre »: both validate as a group in `goal-use-cases.ts`. An incomplete follow-up stays in the sheet, which says the old one still applies.
- Goals and réalisations use the same store code as souvenirs, so `update` gives them the same safe write. People and places have their own adapter (`people-places-repositories.ts`) behind the same port, whose `update` came with the souvenirs'; their use cases now write through it (`edit`).
- `goal-edit` has no e2e today: write one before changing it.

### Stage 5 — Projet, composition, set DJ, morceau en apprentissage, exercice

- **Files**: `src/components/code-projects/project-page.tsx`, `note-sheet.tsx`, `src/components/music-practice/composition-detail.tsx`, `composition-sheets.tsx`, `dj-set-detail.tsx`, `learning-piece-detail.tsx`, `exercise-detail.tsx`.
- Three titles are unlocked. `DjSetPatch`, `LearningPiecePatch` and `PracticeExercisePatch` already accept one: only the pages change.
- A composition's title counts as activity (022 FR-062): « Annuler » must not add activity of its own.
- A session keeps its sheet, where each field saves when it changes. « Début » and « Durée » are one group.
- « Terminée » and « Sorti » celebrate through `composition-celebrations.ts`: undo needs the same treatment as items.

### Stage 6 — Plante, potager, séance, entraînement, objectif de lecture

- **Files**: `src/components/plants/plant-detail.tsx`, `vegetable-culture-detail.tsx`, `src/components/fitness/session-page.tsx`, `workout-screen.tsx`, `src/app/(app)/books/insights/page.tsx`.
- The text session replaces the plant's drafts, which fixes the sync that overwrites typing.
- A finished workout keeps « Modifier » then « OK » for sets, exercises and date. Its title and « Note du jour » leave that mode.
- The live workout has its own save queue: its title must go through it, not beside it.
- The table then has no missing row, and 016's old edit rules are marked as gone.

_Refined 2026-12-23:_

- **Workout stores.** The queue only orders the writes of one screen, and each use case reads the row, then writes it, in two transactions: a title saved between the two is lost. Every write of a workout and of a séance goes through the store's `update`, computed on the row as it is now, in the transaction of its outbox row. The queue stays for the live sets and their debounce.
- **« Note du jour »** is one field per exercise, named by the exercise (its `templateExerciseKey`, else its catalog id and rank), never by its place alone: the order can change on another device. It is written in the row as it is now, so a set corrected elsewhere stays. The page's own copy of the exercises follows, or « Modifier » then « OK » would write the old note back.
- During « Modifier », the title and the notes are not open to a touch: one way of editing at a time. The title and the note leave that mode's form.
- **Live workout.** Only the title changes: touched directly, « Renommer » goes. « Note du jour » keeps its sheet there, as 019 has it.
- **Reading goal.** It lives in one `meta` value and never leaves the device. No goal means no row: the « + » line offers it, and « Annuler » of a first goal removes the row. Changing the number never celebrates by itself.
- **Closing guard.** A unit test lists every « Modifier » and « Enregistrer » left in the detail pages, each with its reason (creating, recording something new, a finished workout): a new one fails the test.
