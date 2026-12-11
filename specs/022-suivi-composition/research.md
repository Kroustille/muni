# Research: Suivi de composition (022)

**Date**: 2026-12-11 | **Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Data model**: [data-model.md](data-model.md)

Each entry gives the **Decision**, the **Rationale** and the **Alternatives rejected**. The owner locked the product decisions on 2026-12-11 ([spec Clarifications](spec.md#clarifications)); this file explains how the code turns them into a design and sets the defaults D1–D19.

The production method behind the owner's request (stages, one objective per session, sessions of about 90 minutes, finishing a looped 8-bar section before moving on, a quick reference listen for a weak section) is described in Muni's own words throughout. No source, site, book or person is named in this repository, and none may be added to the copy.

---

## Current state (code read on 2026-12-11)

**Method**: the composition domain, use cases, IndexedDB and PostgreSQL repositories, the music-practice sync channel (client engine, HTTP store, routes, server service), the récap contributor, « Ta semaine », the réalisation rules, the 014 music contributor, the Pratiques hub activity and the two composition screens were read on `main` (`ba74674`).

| ID | Finding | Evidence | Consequence for 022 |
|---|---|---|---|
| **C1** | The composition wire is **strict** on the client pull path: `wireToMusicComposition` parses with `musicCompositionSchema` (`z.strictObject`), and `sessionNoteSchema` is strict too. Any new top-level key makes the parse throw, the music-practice pull throws before it stores its cursor, and that tab stops receiving music-practice changes until it reloads. | `src/domain/music-composition.ts`; `applyRemoteRows` in `src/application/sync/remote-rows.ts`; `music-practice-sync-engine.ts` | Two releases, tolerant readers first, as in 019 (R17) |
| **C2** | The music-practice pull pages **seven tables with one cursor**: each table returns up to `limit` rows and the cursor is the maximum `server_updated_at` of all of them. When one table fills its page, its remaining rows older than another table's newest row are skipped forever on that device. Fitness had the same bug (019 audit A6) and moved to `pullCursor`. | `pull` in `src/application/server/music-practice-sync-service.ts`; `src/application/server/pull-cursor.ts` | Sessions will be the largest music-practice table: page per table in release 1 (R18) |
| **C3** | The server checks « not in the future » against `localCalendarDate()`, the **server process's local day**. The container sets no time zone, so that day is UTC. Between midnight and 1 am (2 am in summer) in Paris, a composition finished « today » or a `lastWorkedAt` of « today » is refused (422) and the client quarantines the row. | `validatePushMusicPractice`; `src/domain/music-practice-dates.ts`; no `TZ` in the Docker files | Producers work late: sessions would hit this nightly. Fixed in release 1 (R6) |
| **C4** | 014's `advance_composition` **never fires**: `wireClientSuggestions` passes no `musicPractice` ports, so the music contributor returns nothing. Its row type also expects `lastSessionAt` and `statusUpdatedAt`, which compositions do not have. | `src/composition/client-suggestions.ts`; `music-practice-stale-contributor.ts`; `MusicPracticeCompositionRow` | Retiring it costs nothing visible (R12) |
| **C5** | The composition screens predate « Aube »: a `<select>` for the status, a red « Supprimer » text link, an « Afficher supprimés » checkbox instead of the undo toast, `lastWorkedAt` printed raw (« 2026-12-10 »), and rows sorted by the title's stamp. | `composition-list.tsx`, `composition-detail.tsx` | The list and page are rebuilt on the UI kit (R20) |
| **C6** | `sessionNotes` is one jsonb array, rewritten whole by `appendSessionNote`. Two devices appending offline keep only the later array. | `appendSessionNote` in `src/application/music-practice/composition.ts` | Sessions become rows of their own (R4); old notes are read, not migrated (R9) |
| **C7** | What already reads compositions: the récap (« Composition terminée » on `finishedAt`), « Ta semaine » (`composition_finished` → « compositions terminées »), the « Musique » goal (`PRACTICE_LINES`), the Pratiques hub (`lastWorkedAt`), the 014 contributor (dead, C4). There is no composition celebration and no composition réalisation. | `music-practice-contributor.ts`, `week-sentence.ts`, `goal-progress.ts`, `practice-activity.ts` | 022 keeps each meaning and adds to it (R15, R16) |
| **C8** | Music practice computes days with the **device's local day** (`localCalendarDate`), while Aujourd'hui, the récap and 021 use **Europe/Paris** (`greetingFor`, `DEFAULT_ACTIVITY_TIMEZONE`). | `music-practice-dates.ts`; `src/application/today/greeting.ts` | 022's day keys follow Aujourd'hui (R6) |
| **C9** | The server merges a pushed composition with `mergeLwwWire` over a fixed field list; stamps of fields outside the list are kept (the latest wins). The PostgreSQL upsert names its columns explicitly, so code that does not know a column leaves it untouched. | `mergeLwwWire` in `src/domain/fitness/merge-lww.ts`; `music-practice-composition-repository.ts` | New columns are safe while the previous release serves (R19) |
| **C10** | 019's tolerant-reader release added `knownFieldStamps` (drop unknown top-level keys and their stamps on pull) and loose nested objects. | `src/domain/fitness/wire-tolerance.ts` (commit `da08c02`) | 022 reuses the helper (R17) |

---

## R1 — Two axes: status for the life of the piece, stage for where it is

**Decision**:
- Keep `status` for the **life of the piece**: `in_progress` « En cours », `paused` « En pause », `finished` « Terminée », `archived` « Archivée ».
- Add `stage` for **where it is**: `idea`, `development`, `sound_design`, `arrangement`, `mixing`, `mastering`, `released`, or null.
- Retire the status `idea` by **reading**, not by rewriting: `effectiveStatus = status === "idea" ? "in_progress" : status`, and `effectiveStage = stage ?? (status === "idea" ? "idea" : null)`. A null stage reads « Étape à choisir ».
- The value `idea` stays valid on the wire, in the server validation and in the database check forever. New code never writes it; any 022 write of the status or the stage writes the effective values.

**Rationale**:
- « Idée » appears in both lists today (status `idea`, owner's first stage). Two axes remove the overlap: a piece can be « En pause » at « Mixage », or « Terminée » at « Master » without being out yet.
- The récap, « Ta semaine », goals and the hub read the status (`finished`, C7). Keeping the status field keeps their meaning untouched.
- **No data rewrite**: a migration that rewrote `status` would need fresh HLC stamps (devices with unsynced edits would otherwise win or lose arbitrarily) and would race with older tabs that still write `idea` during the rollout. Reading `idea` as « En cours » at « Idée » is exact, costs one pure function, and needs no coordination.
- Rows written before 022 at `in_progress`, `paused`, `finished` or `archived` have **no known stage**. Inventing one (« Développement » for everything in progress) would put wrong data in front of the owner and into time per stage. « Étape à choisir » is honest and costs one tap.

**Alternatives rejected**:
- **One field with stages as statuses** (`idea`, `development` … `released`, plus `paused`, `archived`): « En pause » loses the stage it paused at, and « terminée mais pas sortie » cannot be said.
- **A data migration** (`UPDATE … SET status = 'in_progress', stage = 'idea' WHERE status = 'idea'`): stamps and older tabs, above.
- **Defaulting legacy rows to a stage**: wrong data, above.

---

## R2 — Idée, Sorti, Terminée and the récap

**Decision**:
- **« Idée »** is a stage. A new composition starts at « Idée », « En cours ».
- **« Sorti »** records only a release date (`releasedOn`, a calendar day, today by default, never after today). Entering it also sets « Terminée » with `finishedAt = releasedOn`, unless the composition is already « Terminée » (its `finishedAt` is kept).
- **Leaving « Sorti »** clears `releasedOn` and keeps the status.
- **« Terminée »** (« Marquer comme terminée ») never moves the stage. « Rouvrir » clears `finishedAt` (012 rule).
- Every stage write also writes `releasedOn` **with the same stamp**, so the pair always comes from one device (R7 uses the same trick).
- **Moving**: one tap on any stage of the stepper, forward or back, with « Annuler ». « Étape suivante » goes to the next stage and skips `sound_design`, which stays one tap away on the stepper.

**Rationale**:
- « Terminée » keeps its 012 and 011 meaning: the owner considers the piece done. The récap's « Composition terminée » line and « Ta semaine » do not change.
- A released track is, by definition, finished: setting « Terminée » with « Sorti » keeps one source of truth for « finished » and avoids two lines for one track. When the owner had already marked it finished (say, after mastering in November, released in January), the November line stays where it is.
- Many tracks are finished and never released, or released months later: the two axes say both.
- **Amended by the owner (2026-12-11): a future release date is allowed**, up to a year ahead, for a release scheduled with the distributor. It reads « Sortie prévue le {date} » until that day and counts as released only from that day. `finishedAt` takes the earlier of the release date and today, so 012's « not in the future » rule for `finishedAt` holds. The release celebration waits for the day (FR-007a).
- Sound design is optional in the owner's method; making « Étape suivante » skip it keeps the common path one tap, and the stepper reaches it in one tap too.
- Every change is undoable, so one tap is safe.

**Alternatives rejected**:
- **« Sorti » independent of « Terminée »**: a released but « En cours » track would be counted nowhere in the récap.
- **A confirmation sheet for every stage change**: two taps instead of one, against owner decision 2. Undo covers mistakes.

---

## R3 — The checklist: defaults, own items, never a gate

**Decision**:
- A fixed **catalog** of default items per stage, in code (`src/domain/music-practice/composition-checklist.ts`), with stable keys (`development.chorus_loop`) and i18n labels. 3 to 5 items per stage, none for « Sorti » ([data-model § Checklist catalog](data-model.md#checklist-catalog-srcdomainmusic-practicecomposition-checklistts)).
- **Own items: yes, small.** The owner can add up to **5 items per stage** on one composition (label 1–80 characters), and delete them with undo. No editing, hiding or reordering of default items; no reordering of own items.
- Stored as **one field** `checklist = { done: string[], own: { id, stage, label }[] }`, merged as a whole by LWW. `done` holds keys of default items and ids of own items. The object is loose: keys added by a later version survive a rewrite.
- Ticking never changes the stage. When the current stage is all ticked, a calm line says so; nothing moves by itself.

**Rationale**:
- The defaults are the method's shared steps; they help a stage feel finished without pretending to know the track.
- **Why own items**: the method's « finish everything this section needs before moving on » is track-specific (« Voix du refrain calée », « Bruit blanc dans la montée »). Without own items the owner would keep that list in the free note, where it cannot be ticked. Five per stage, text only, is the smallest useful version.
- **Why not more**: renaming or hiding defaults turns a light guide into a template editor (constitution IV). Unticked items cost nothing, since the list is never a gate.
- **Whole-field LWW**: ticks are low-stakes and concurrent offline ticking on two devices is rare for one person; 019 made the same choice for exercise arrays. A per-item merge would need custom merge code for one field.
- Keys, not labels, are stored, so the wording can improve without breaking ticks.

**Alternatives rejected**:
- **No own items**: the track-specific « everything it needs » list has nowhere to live.
- **A free to-do list per composition**: unbounded, and it competes with the one objective per session.
- **Per-item stamps** (a map of item → stamp): a custom merge for little gain.
- **A gate** (« Étape suivante » disabled until all ticked): refused by the owner.

---

## R4 — Sessions: a new synced table

**Decision**: A new entity **`compositionSession`** in a new PostgreSQL table `music_composition_session`, a new IndexedDB store, and an eighth table on the existing music-practice sync channel (`compositionSessions[]`), merged per field with `mergeLwwWire`. No foreign key to `music_composition` (the server pushes tables in parallel transactions, 012 never declared cross-table keys, and references are resolved within the user's own rows); a session of a missing or deleted composition is hidden.

**Rationale**:
- **Two devices** (owner request): a timer started on the phone and stopped on the computer is two writes to the same row; per-field merge keeps both. Two sessions logged offline on two devices are two rows: both kept.
- A jsonb array on the composition (like `sessionNotes`) loses one side of any concurrent edit (C6), and every stop rewrites the whole history.
- The music-practice channel already syncs seven tables through the generic `table()` helper of `music-practice-sync.ts` and `remote-rows.ts`: an eighth is mechanical.
- Sessions will be the biggest music-practice table, which is why the per-table paging (R18) ships first.

**Alternatives rejected**:
- **A jsonb `sessions` array on the composition**: concurrent edits lost (C6), and whole-history rewrites for each stop.
- **Reusing `practice_log`** with a composition id: practice logs mean instrument practice; each one is a récap line « Séance de pratique » and counts for the `practice_sessions` réalisation. Their shape (instrument, exercises, pieces) does not fit objectives, stages and timers, and their `practiceKind` enum is strict on the wire.
- **A device-local session store**: the owner works on two devices (owner decision 3).

---

## R5 — The timer: a stored start instant

**Decision**:
- **Lancer le minuteur** stores `startedAt` (an ISO instant) on a new session. A session is running while it has `startedAt`, no `endedAt` and no `deletedAt`.
- The elapsed time is **computed** from `startedAt` and the device clock whenever it is shown, refreshed at most once a minute while visible. Nothing runs in the background.
- **Terminer la séance** captures the stop instant when tapped; the end sheet proposes the elapsed time rounded to the minute (1 to 720). Saving writes `endedAt` and `durationMinutes`.
- **Left running**: beyond **4 hours** (`TIMER_LEFT_RUNNING_MINUTES = 240`), the card reads « Le minuteur tourne depuis {jour}, {heure} » and the end sheet asks for the duration (chips 30 min, 1 h, 1 h 30, 2 h) instead of proposing it. A session is never closed automatically and no duration is ever invented.
- **The 90-minute session**: from 90 minutes (`SESSION_TARGET_MINUTES = 90`) the card adds « 1 h 30 : une bonne longueur de séance. ». No sound, no notification.
- **No notifications, sounds, vibration, wake lock or service-worker timer** (owner decision 3; 019 R9 explains why an iOS PWA cannot keep a timer alive in the background anyway).

**Rationale**:
- A stored instant survives closing the app, a reload, a device restart and offline use for free; there is no state to keep in memory.
- Four hours is well beyond a 90-minute session and a long evening session, and short enough that a timer forgotten overnight is caught the next morning.
- Asking rather than proposing after 4 hours keeps the time per stage honest (a forgotten timer would otherwise add 14 hours of « Arrangement »).
- 720 minutes caps a typo and a forgotten timer alike.
- The 90-minute line is information in the owner's own vocabulary, never a push to stop or continue.

**Alternatives rejected**:
- **Auto-stop at 4 hours** or at 90 minutes: invents a duration.
- **A countdown with an alert at 90 minutes**: a notification, refused.
- **Storing elapsed seconds while the page is open**: lost when the app closes.

---

## R6 — Days, midnight and the server's today

**Decision**:
- Every 022 day key is the **Europe/Paris** calendar day (`DEFAULT_ACTIVITY_TIMEZONE`), through one helper `compositionDayKey(instant)`, as on Aujourd'hui, in the récap and in 021 (C8).
- A timer session belongs to the **day it started**. A session from 23:40 to 00:50 is dated the first day and lasts 70 minutes. A manual session takes the chosen day.
- **Release 1 fixes the server's « today »** (C3): `validatePushMusicPractice` compares dates with the Europe/Paris day of the server clock **plus one day** of tolerance, for compositions, DJ sets and sessions. The client keeps the strict check against its own Paris day.

**Rationale**:
- One day key everywhere means the focus, the stall rule, the récap and the history agree on « today » and « yesterday ».
- The start day is what the owner remembers (« la séance de mardi soir »), and it is stable while the timer runs.
- The server bug already refuses compositions finished just after midnight; sessions, mostly in the evening, would hit it every week. A one-day tolerance also absorbs a device clock a few hours ahead or a trip in another time zone; the client still forbids the future.

**Alternatives rejected**:
- **Splitting a session across two days**: two lines for one sitting, and time per stage split for no reason.
- **The end day**: the day changes during the session, so the history would jump.
- **Setting `TZ` in the container**: an operations change outside the repository's code, and the domain would still depend on the host.

---

## R7 — Two devices, one session

**Decision**: Per-field LWW on session rows, with **one pair written under one stamp**: `endedAt` and `durationMinutes` (the stop). Every other field (`objective`, `objectiveReached`, `stage`, `approach`, `note`, `date`, `deletedAt`) has its own stamp. A start writes every field of the new row with one stamp.

**Rationale**:
- Timer started on the phone, stopped on the computer: the computer's stop stamps the pair later than the phone's start; after one sync each, both devices hold the same ended session.
- Both devices stop offline: each side writes its own pair with one stamp; the merge resolves both fields from the side with the later stamp, so the duration always belongs to the stop it was computed from (SC-004). This is 021's « text and title under one stamp » trick.
- A note typed on the phone and an « objectif atteint » answer given on the computer are different fields: both are kept.

**Alternatives rejected**:
- **A single `stop` object field** (jsonb `{ endedAt, durationMinutes }`): the same guarantee, but a nested object on a table that is otherwise flat columns.
- **Server-side conflict detection**: constitution IV (field-level LWW only).

---

## R8 — The next objective lives on the composition

**Decision**: A composition field `nextObjective` (text ≤ 200, nullable). It is written by the end sheet (« Prochaine séance »), by « Prochaine séance · Modifier » on the page, and cleared when a session starts with it (the session now carries the objective). After « Pas encore », the end sheet prefills « Prochaine séance » with the same objective.

**Rationale**:
- The owner's method sets one objective per session, decided before the session. The natural moment is the end of the previous one, and Aujourd'hui must show it the next morning (owner decision 4): it has to live on the composition, not on a session that does not exist yet.
- Clearing it at start prevents the focus tile from showing an objective that tonight's session already took. « Annuler » on the start toast restores it.

**Alternatives rejected**:
- **Planned sessions** (session rows with only an objective): a third session state to filter out of every count, and two running/planned/ended rules to test.
- **Reading the last session's objective when not reached**: implicit, and wrong when the owner wants another objective.

---

## R9 — Old session notes, read as sessions

**Decision**:
- `sessionNotes` stays as it is (field, column, wire key). 022 code **never appends** to it.
- Each entry is **read** as a session with only a day and a note, with a deterministic id: `deterministicUuid(COMPOSITION_SESSION_NAMESPACE, "{compositionId}|{date}|{occurrence}|{text}")`, where `occurrence` counts identical (date, text) pairs in array order (`src/domain/deterministic-uuid.ts`, 015's helper).
- An entry whose id matches a stored session (live or deleted) is not shown.
- **Editing or deleting** an old note first stores it as a session with that id, then rewrites `sessionNotes` without the entry.
- Old notes count as sessions in the history, the récap, « Ta semaine », goals and the `composition_sessions` réalisation (backfill silent outside the 7-day window, 015 rule).

**Rationale**:
- « Existing sessionNotes must survive » (owner decision 3). Reading is lossless and needs no migration, no stamps and no coordination with older tabs, which may still append notes during the rollout.
- Deterministic ids make a conversion done on two devices produce one row, and make the « hidden when converted » rule exact even when an older tab re-adds the entry by rewriting the array.
- A note was a working day noted by the owner: counting it as a session is what « read them as sessions with only a note » means, and it keeps the history continuous.

**Alternatives rejected**:
- **A SQL migration** inserting rows from `session_notes`: notes appended by older tabs after the migration would be missed, so the read path is needed anyway.
- **A client-side bulk migration on first open**: rewrites every composition's array at once, races with older tabs, and needs fresh stamps.
- **Hiding old notes from counts**: the owner's past work would vanish from the numbers.

---

## R10 — The focus composition

**Decision**: A pure function `pickFocusComposition` ([contracts/focus-and-stall-rules.md § Focus rule](contracts/focus-and-stall-rules.md#focus-rule)):
1. **Running**: the composition of the most recently started running session (live composition).
2. **Pinned**: the live `in_progress` composition with the latest `focusPinnedAt`.
3. **Automatic**: among live, `in_progress`, **started** compositions (any session, or a stage other than `idea`; no stage counts as started) whose last activity is within **21** days: the most recent activity first, then the stage closest to release, then the title, then the id.
4. Otherwise none.

`focusPinnedAt` is an instant: pinning writes now on the composition and clears every other pin; the latest pin wins if two devices pinned offline. A pin on a composition that is not « En cours » is ignored, and pausing, finishing, archiving or deleting clears it.

**Rationale**:
- **Running first**: when a timer runs, Aujourd'hui must lead back to it (« Terminer »), like 019's « Séance en cours · Reprendre ».
- **Pinned**: the owner decides when they want to push one piece (owner decision 4).
- **Most recent activity**: the tile shows what the owner is actually on, so it never jumps to a piece they have not touched. A rule based on « closest to release » would pick a piece the owner may have put aside.
- **Not untouched ideas**: capturing five ideas tonight must not hijack tomorrow's tile.
- **21 days**: the same threshold as the stall rule. A piece inactive for longer is not « in focus » any more; it can come back through the stall card instead, so the two never show the same piece.
- An instant, not a boolean, gives a deterministic winner across devices.

**Alternatives rejected**:
- **Pin only, no automatic pick**: the tile would stay empty for an owner who never pins.
- **No time window**: a piece untouched for eight months would greet the owner every morning.
- **Random or rotating focus**: not predictable.

---

## R11 — The stall reminder

**Decision**: A pure function `pickStallReminder` ([contracts/focus-and-stall-rules.md § Stall rule](contracts/focus-and-stall-rules.md#stall-rule)) with `STALL_AFTER_DAYS = 21`, `STALL_REST_DAYS = 7`, `STALL_SNOOZE_DAYS = 30`, and two synced fields on the composition: `stallRemindedOn` (the claim, a day) and `stallSnoozedUntil` (« Plus tard », a day). The rule:
1. A composition whose `stallRemindedOn` is today is the day's reminder; it shows while eligible, otherwise nothing shows today.
2. Nothing new within 7 days of the last reminder (any composition).
3. Candidates: live, « En cours », past « Idée » and not « Sorti » (no stage counts), neither the focus nor pinned, no running session, inactive for 21 days, not snoozed.
4. The composition reminded last is dropped when another candidate exists.
5. Order: closest to release, longest inactive, title, id. Claim the first.

The card offers **Reprendre**, **Mettre en pause** and **Plus tard**.

**Rationale**:
- **Deterministic and testable** (owner decision 4): inputs are the day and the rows; no randomness and no device-local state. It mirrors 021's resurfacing rule, already reviewed and tested, so both nudges behave alike.
- **At most one**, and at most once a week: a reminder that comes every day becomes noise, then guilt.
- **21 days**: a few weeks, long enough for the owner to work on another piece without being chased, short enough to catch a piece slipping away.
- **Not « Idée »**: the method produces many ideas on purpose and develops only some. Reminding about every sketch would push against the method. A piece is « stalled » once it has been developed.
- **Closest to release first**: helping to finish (owner decision 4) means the piece with the least left to do.
- **« Mettre en pause »**: an explicit, guilt-free way out; a paused piece is never reminded.
- **Synced fields**: « Plus tard » on the phone must hold on the computer, and one reminder a day must hold across devices (021 R8, same reasoning).
- **Last activity** counts sessions and real edits (title, status, stage, checklist, next objective), never the reminder's own writes, so a reminder never resets its own clock.

**Alternatives rejected**:
- **Reusing 014's slot** (R12).
- **A reminder each day until answered**: insistent.
- **A device-local « shown » log**: breaks across devices.

---

## R12 — Retire 014's `advance_composition`

**Decision**: Remove the composition loop from `musicPracticeStaleContributor` and `listCompositions` from `MusicPracticeSuggestionPorts`. Keep the kind `advance_composition` in `ActivitySuggestionKind` and its `fr.json` key, for stored snapshots only. A unit test asserts that no composition ever yields a 014 candidate.

**Rationale**:
- It never fires today (C4), so nothing visible disappears.
- 014 picks two suggestions a day from a device-local snapshot, with its own generic copy and a 14-day threshold. It cannot know the focus, cannot snooze across devices, and would compete with the stall card about the same piece.
- Two mechanisms for one need would double the reminders the owner asked to keep discreet.

**Alternatives rejected**:
- **Reuse it** (wire the ports, feed it stages): it would still be device-local, still daily, and still separate from the focus. Its candidate model has no snooze.
- **Keep both**: duplicates.

---

## R13 — Aujourd'hui: placement and the gentle-nudge cap

**Decision**:
- The **focus tile** is the first, full-width tile of « En cours » (`today-in-progress`). The grid of book, series and workout tiles (019) follows; the tile does not count toward the grid's four.
- The **stall card** sits after 021's resurfaced idea and before the 014 block.
- **Gentle nudges** are the cards that bring something up unasked about something left aside: 021's resurfaced idea, 022's stall card and the 014 block. **At most two show at once**, in that precedence; the 014 block yields for the day when the other two show. A yielded nudge writes nothing.
- Not nudges: Ce jour-là (a memory, its own rules), « En cours » with the focus tile, 020's « Projets » (the owner's current work), « Ta semaine », the quote.
- Final order, whatever the merge order of 019, 020 and 021: greeting · capture · welcome · Ce jour-là · « En cours » (focus tile, then the grid) · « Projets » · « Ta semaine » · resurfaced idea · stall card · « Une suggestion » · quote ([contracts/ui-routes.md](contracts/ui-routes.md#aujourdhui-amends-016)).

**Rationale**:
- A composition in progress belongs with the other things in progress; one more section header would lengthen the screen.
- Grouping the nudges after « Ta semaine » keeps the top of the screen for what the owner is doing.
- Three nudges at once would turn a calm screen into a list of things left behind. Two keeps room for both rare nudges (the stall card is at most weekly, the idea card at most every 3 days); 014's block comes back the next day.
- Order: the two rare nudges first; 014 refreshes daily and loses least by yielding.
- Writing nothing when yielding keeps 021's and 022's « one per day » rules exact.

**Alternatives rejected**:
- **A separate « Ta composition » block**: one more header.
- **The stall card inside « En cours »**: it is not in progress.
- **No cap**: up to three nudges plus Ce jour-là.
- **A cap of one**: the rare nudges would starve each other.

---

## R14 — Je bloque: five approaches, one at a time

**Decision**: A fixed list in code (`src/domain/music-practice/composition-approaches.ts`), in this order, each with an id, a short name, two lines of text and the objective it proposes:

| # | Id | Name | Proposed objective |
|---|---|---|---|
| 1 | `loop_eight_bars` | Boucle 8 mesures | Finir 8 mesures en boucle |
| 2 | `reference_track` | Une référence | Comparer la partie qui coince à une référence |
| 3 | `other_element` | Partir d'ailleurs | Repartir d'un autre élément |
| 4 | `separate_sound_design` | Sound design à part | Avancer avec des sons simples |
| 5 | `take_break` | Faire une pause | — (starts nothing) |

- One approach at a time; the first shown follows the last one tried on this composition (the latest session with an approach), wrapping; « Autre approche » steps forward. Nothing random.
- **J'essaie** starts a session with the proposed objective and the approach recorded (`approach` on the session), or records it on the running session. « Faire une pause » starts nothing.
- **Noter un essai** records a session with the approach and a note, without duration.
- Texts are Muni's own words, with « tu », no source named (owner instruction).

**Rationale**:
- The owner listed these five. A short, fixed list is easy to scan when stuck; one at a time avoids a wall of advice.
- Starting after the last one tried means the next « Je bloque » offers something new.
- Recording tries on sessions keeps one history, counts them like any session, and needs no new entity. « Note what they tried » is the session note.

**Alternatives rejected**:
- **A random approach**: not testable, may repeat.
- **All five at once**: a lecture.
- **A separate « essais » log**: a second history for the same evenings.

---

## R15 — Récap: sessions are Musique lines, plus a summary

**Decision**:
- Each ended session (and each shown old note) of a live composition is a **Musique récap line** with the new `musicLineKind: "composition_session"` and a new source field `sourceCompositionSessionId`. Running sessions wait until they end.
- A **« Composition » summary** (`CompositionRecapSummary`, in the récap snapshot, not a new domain): sessions, total time, time per stage, finished compositions (by `finishedAt`) and released tracks (by `releasedOn`, with titles).
- **« Ta semaine »** gains the kind `compositionSession` (« **3 séances** de composition ») after `composition`.
- The **« Musique » goal** counts `composition_session` lines (`PRACTICE_LINES`). The existing réalisation `practice_sessions` does not (it means instrument practice).
- Fil de vie and line subtitles label them « Séance de composition ».

**Rationale**:
- 012 counts every practice log as a Musique line (« every time doing something in music is worth registering »). A composition session is exactly that, and the owner asked for sessions in the counters.
- Without a mapping, `weekActivityKind` would file the new kind under « morceaux écoutés » (its default branch): « Ta semaine » must be updated either way.
- Time per stage is a sum, not an event: it belongs in a summary, like 021's ideas summary.
- Releases are not events in 011 (they share the « terminée » line, R2); the summary names them.

**Alternatives rejected**:
- **A new récap domain « Composition »**: touches every `RecapDomainId` map (heatmap, filters, goals, timeline) for something that is already music.
- **Summary only, no lines**: sessions would be missing from Fil de vie and the heatmap, unlike practice logs.

---

## R16 — Réalisations and celebrations

**Decision**:
- Three réalisation rules, version 1: `composition_sessions` (1, 10, 50, 100, 250; from `composition_session` lines, first per session id), `compositions_finished` (1, 5, 10, 25, 50; from « Composition terminée » lines, first per composition), `compositions_released` (1, 5, 10, 25; from a new rule input `releasedCompositions`, one per live composition with `releasedOn`). No link, like `practice_sessions`.
- Two celebration kinds: `composition_finished` (« Composition terminée : {titre}. ») and `composition_released` (« Morceau sorti : {titre}. »). They fire on a local single action through a celebration wrapper around the composition use cases (like `item-celebrations.ts` for items); « Sorti » that also finishes queues only the release. Retract on undo; synced changes never celebrate; one per key per browser session.

**Rationale**:
- « Discreet celebrations following the existing rules » (owner decision 4): the existing queue, toast, thresholds, deterministic ids and silent backfill.
- A release is the owner's real-world milestone; it deserves its own line and réalisation, once.
- Session thresholds start at 1 (like `practice_sessions`), so the first session is noticed once, then rarely.
- No celebration per session: sessions are frequent; only thresholds speak.

**Alternatives rejected**:
- **Hours réalisations** (10 h, 100 h): the rule engine counts events, not sums; turning minutes into events is contrived.
- **A toast at each session end**: spam.

---

## R17 — Rollout: tolerant readers first, then writers

**Context**: production deploys automatically after green CI on `main`, and an installed PWA keeps an older bundle in an open tab until it reloads. The composition wire is strict on the client pull path (C1).

**Decision**: Two releases. **Release 1 must be live in production before any release-2 code merges.**

| Release | Ships | Data |
|---|---|---|
| **1 — Tolerant** | (a) the pull readers of the seven music-practice entities drop unknown top-level keys **and their stamps** (019's `knownFieldStamps`, moved to `src/domain/wire-tolerance.ts`); (b) per-table paging of the music-practice pull with `hasMore` and a client loop (R18); (c) the server's Paris day with one day of tolerance (R6); (d) a strict push body (unknown top-level keys → 400) | none |
| **2 — Writers** | migration 0029, the composition fields, the session table and store, every writer and screen | new |

- In release 2, new composition wire keys are **optional on push**: a release-1 client pushes rows without them, and the server's merge keeps its stored values (the incoming row has no stamp for them).
- Pulled rows always carry the new keys. A release-1 tab drops them and their stamps, so its next push never claims a stamp for a value it does not hold (the stamp-without-value case would otherwise overwrite the server's value with nothing).
- A release-1 tab ignores the unknown `compositionSessions` array of the pull payload (the payload is not parsed as a whole).
- **No rollback past release 2**: a release-1 server would answer 400 to any push carrying `compositionSessions` (d), so clients keep their outbox instead of losing it, but no new data would sync until release 2 is back. Roll forward.

**Rationale**:
- 019 R13 established this pattern for fitness; 022 changes the same kind of strict wire.
- The strict push body (d) closes a quiet loss: today the route's body schema strips unknown arrays, so a rolled-back server would acknowledge sessions it never stored, and the client would drop them from its outbox (`applyPushedRows` treats an unanswered row as held by the server).
- Paging and the date fix are independent bug fixes with no data; shipping them in release 1 makes release 2 smaller.

**Alternatives rejected**:
- **One release** (021 R16's choice for items): every open tab older than 022 stops syncing music practice until it reloads, at the moment the owner starts using sessions on two devices.
- **Server-side filtering by client version**: more moving parts for one user.

---

## R18 — Per-table paging of the music-practice pull

**Decision**: The music-practice pull returns `{ …tables, cursor, hasMore }` with `pullCursor(pages, limit, since)` (already shared by fitness and memories-growth). The client engine pulls again while `hasMore` is true, up to **20 pages** per run, like fitness.

**Rationale**: C2. With sessions in the same pull, a device catching up after a few weeks would fill the sessions page and skip compositions changed meanwhile. The shared helper is proven (019 A6 regression test).

**Alternatives rejected**: a separate channel for sessions (new routes, new engine, a second cursor for one feature).

---

## R19 — Migration 0029 and the IndexedDB version

**Decision**:
- `db/migrations/0029_composition_tracking.ts` (0025–0028 are reserved by 018–021; **the number is fixed at merge time**):
  - `music_composition` gains `stage varchar(32)`, `released_on date`, `checklist jsonb NOT NULL DEFAULT '{"done":[],"own":[]}'`, `next_objective text`, `focus_pinned_at timestamptz`, `stall_reminded_on date`, `stall_snoozed_until date`, and checks (stage list, released pair, objective length, checklist is an object);
  - new table `music_composition_session` with its checks and the `(user_id, server_updated_at)` index;
  - `down` drops the table, the checks and the columns.
- IndexedDB: the stores `musicPracticeCompositionSessions` (index `compositionId`) and `musicPracticeCompositionSessionOutbox` in the **next free version** (017 takes 11; 020 takes the next; 022 takes the one after, fixed at merge time).
- `src/adapters/postgres/db-types.ts` is regenerated.

**Rationale**:
- **Safe while the previous release serves** (the migration runs before the new app): the previous code's `INSERT` does not name the new columns (they take NULL or the constant default), its upsert's `doUpdateSet` does not name them (they keep their values, C9), every row it writes passes the new checks (stage and release date null), and it never reads the new table. A constant default on a `NOT NULL` column does not rewrite the table in PostgreSQL 11 and later.
- The status check is unchanged: `idea` stays valid (R1).
- `blocking` in `openMuniDb` already closes an older connection when a newer version opens, so the IndexedDB bump is handled (017 and 020 rely on it).

**Alternatives rejected**: a `NOT NULL` stage with a default (it would invent a stage for legacy rows, R1).

---

## R20 — Screens: rebuild the list and the page on the UI kit

**Decision**:
- **List** (`/music-practice/compositions`): `SegmentedTabs` « En cours · En pause · Terminées · Archivées » (always opens on « En cours »), stage groups with `surtitre` headers in « En cours », `ListRow`-style rows (title, stage, last session), a one-field quick add (title, « Ajouter »), the search field. Delete moves to the page with the undo toast; « Afficher supprimés » goes.
- **Page** (`/music-practice/compositions/[id]`): header with « ⋯ »; the stepper and the current checklist; « Prochaine séance »; the primary « Commencer une séance » (or the running card with « Terminer la séance »); quiet « Noter une séance passée » and « Je bloque »; the session history; « Toutes les étapes »; « Détails » (genre, tempo, humeur, notes, lien, morceaux liés, unchanged fields).
- Sheets (`Sheet` from the UI kit) for: start, end, manual session, session edit, « Je bloque », release date, own item. Deep links `?session=start` and `?session=end` open the start and end sheets.
- No new UI-kit component; the stepper and the checklist are music-practice components.

**Rationale**: C5; one primary action per screen (« Commencer une séance » or « Terminer la séance »); sheets keep the owner on the page; deep links let Aujourd'hui open the right sheet without duplicating it.

**Alternatives rejected**: a session route (`/sessions/[id]`): a page for a form of five fields; keeping the `<select>` status picker: two taps and no stage.

---

## R21 — Copy, labels and tone

**Decision**:
- Stage labels are the owner's words: « Idée », « Développement », « Sound design », « Arrangement », « Mixage », « Master », « Sorti ».
- Status labels agree with « composition »: `musicPractice.status.composition.finished` becomes « Terminée », `.archived` « Archivée » (« En cours », « En pause » unchanged). `musicPractice.status.composition.idea` stays in `fr.json` (021 FR-062 names it) but is no longer shown; the stage uses `musicPractice.stage.idea`.
- « idée » names nothing else new (021 FR-062): « Autre approche », not « Une autre idée ».
- Tone: « tu », facts and invitations, never what was missed. The stall card says « au repos », not « abandonnée » or « en retard ». The tone test covers every new key.

**Rationale**: the owner's vocabulary; French agreement; 021's naming rule; the tone rule of 015 FR-025.

---

## R22 — Accessibility

**Decision**: The stepper is a list of seven buttons (≥ 44 px each fits 390 px: 358 px / 7 ≈ 51 px), names like « Arrangement, étape actuelle » and « Sound design, facultatif », `aria-current="step"`. Checklist rows are toggle buttons with `aria-pressed`. The elapsed time updates at most once a minute and is not a live region; the running card has a heading. Toasts use `role="status"`. Sheets trap focus. Inputs are ≥ 16 px. Stage chips carry text. Reduced motion: no animation on the stepper or the card.

**Rationale**: 016 rules; a ticking live region would talk over the owner's screen reader every minute.

---

## R23 — Testing strategy

- **Unit** (Vitest): effective status and stage; stage and status transitions with the release pair; checklist catalog, own items, unknown keys; session validation, running and left-running states, elapsed time, rounding, midnight and DST; the pair-stamp merge (property test); old notes (ids, duplicates, hiding, conversion); the focus table (≥ 20 cases) and the stall table (≥ 30) plus a 365-day simulation; the nudge cap (8 combinations); approaches order; récap lines, summary, « Ta semaine », goals, réalisations, celebrations; wire tolerance and paging; the server's Paris day; merge of every new field; tone and i18n audit.
- **Integration** (Vitest on PostgreSQL through `/api/sync/music-practice/push` and `/pull`, own database via `scripts/dev/test-db.sh composition`): round trip; release-1-shaped rows; a release-1 rewrite keeps new fields; two-device timer; concurrent stops; concurrent sessions; old notes with an older tab; paging over eight tables; 422 and database checks; isolation; migration round trip with the previous code's writes; just-after-midnight pushes.
- **E2E** (Playwright through `scripts/dev/e2e.sh`, 390 × 844, `page.clock`): stages and checklist offline with a second context; the timer across a reload, across midnight and left running; manual sessions; old notes; focus tile; « Je bloque »; stall card; récap; celebrations; axe in both themes; the Aujourd'hui budget.

---

## R24 — Constitution check

| Principle | Status | Note |
|---|---|---|
| I Offline-first | Pass | Every write is local first; the timer is a stored instant; no network call in any rule |
| II Capture speed | Pass | A composition is still a title; a session starts in two taps; every session field is optional |
| III Typed lists | Pass | Compositions keep their own fields and screens |
| IV Simplicity | Pass | Field-level LWW only (two pairs stamped together); a whole-field checklist; no CRDT, no AI, no new dependency |
| V Privacy | Pass | Per-user scoping and isolation tests for the new table; no external call, no notification |
| VI Portable backend | Pass | One additive Kysely migration |
| VII Hexagonal | Pass | Rules in `src/domain/music-practice/*`; use cases in `src/application/music-practice/*`; screens call use cases through `src/composition/client.ts` |
| TDD, coverage ≥ 80 % | Planned | Every task starts with its failing test |

No amendment is needed.

---

## R25 — Ideas considered and left out

| Idea | Verdict | Why |
|---|---|---|
| Reference tracks attached to a composition | Out | Owner decision 5; « Une référence » is advice, not storage |
| Bounces, versions, project files | Out | Owner decision 5; 012 out of scope |
| A weekly session target or streak | Out | Pressure; constitution tone |
| Per-stage deadlines | Out | Pressure; not asked |
| Sessions in a calendar | Later | Not asked; the next objective covers « what's next » |
| A setting to hide the focus tile or the stall card | Later | Can follow Ce jour-là's switch |
| A rest reminder after 90 minutes | Out | A notification by another name; the quiet line is enough |
