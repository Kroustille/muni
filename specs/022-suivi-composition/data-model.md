# Data model: Suivi de composition (022)

**Spec**: [spec.md](spec.md) | **Research**: [research.md](research.md) | **Sync contract**: [contracts/composition-sync-api.md](contracts/composition-sync-api.md) | **Rules**: [contracts/focus-and-stall-rules.md](contracts/focus-and-stall-rules.md)

022 extends the 012 **composition** and adds one synced entity, the **composition session**. Both follow the 012 conventions: composite key `(user_id, id)`, per-field LWW with HLC stamps in `fields_updated_at` (`mergeLwwWire`), soft delete through `deleted_at`, `server_updated_at` set by the server, snake_case on the wire and in columns, camelCase in the domain.

- Migration: **`db/migrations/0030_composition_tracking.ts`** (017 took 0029, [research R19](research.md#r19--migration-0030-and-the-indexeddb-version)).
- IndexedDB: two new stores in version **13** (017 took 12).
- `localStorage`: nothing new.
- Every day key is a Europe/Paris calendar day (`YYYY-MM-DD`) computed by `compositionDayKey(instant)` ([research R6](research.md#r6--days-midnight-and-the-servers-today)).

---

## Composition (extended)

### Stages and statuses (`src/domain/music-practice/composition-stage.ts`)

```ts
export const COMPOSITION_STAGES = [
  "idea", "development", "sound_design", "arrangement", "mixing", "mastering", "released",
] as const;
export type CompositionStage = (typeof COMPOSITION_STAGES)[number];

export const OPTIONAL_STAGES: ReadonlySet<CompositionStage> = new Set(["sound_design"]);

/** 0 for idea … 6 for released; « closest to release » sorts by rank, descending. */
export function stageRank(stage: CompositionStage): number;

/** The next stage, skipping optional ones; null after mastering (released needs a date). */
export function nextStage(stage: CompositionStage | null): CompositionStage | null;

/** Statuses 022 writes. The stored legacy value "idea" stays valid on the wire and in the database. */
export const LIFE_STATUSES = ["in_progress", "paused", "finished", "archived"] as const;
export type LifeStatus = (typeof LIFE_STATUSES)[number];
```

`musicCompositionStatusSchema` keeps its five values (`idea` included) so every stored and pushed row stays valid.

### Effective read (never stored)

```ts
export function compositionState(row: MusicComposition): {
  status: LifeStatus;                 // "idea" → "in_progress"
  stage: CompositionStage | null;     // row.stage ?? (row.status === "idea" ? "idea" : null)
  started: boolean;                   // has a live session (old notes included), or stage is null or ≠ "idea"
};
```

| Stored `status` | Stored `stage` | Read status | Read stage |
|---|---|---|---|
| `idea` | null (pre-022) | `in_progress` « En cours » | `idea` « Idée » |
| `idea` | `arrangement` (an older tab wrote the status) | `in_progress` | `arrangement` |
| `in_progress` | null | `in_progress` | null « Étape à choisir » |
| `paused` | null | `paused` « En pause » | null |
| `finished` | null | `finished` « Terminée » | null |
| `archived` | null | `archived` « Archivée » | null |
| any of the four | any stage | as stored | as stored |

Nothing is rewritten on read. The first 022 write of the status or the stage writes the read values (never `idea`).

### New fields

| Domain field | Wire / column | Type | Rules |
|---|---|---|---|
| `stage` | `stage` | `CompositionStage \| null` / `varchar(32)` | null only for rows written before 022 (or by older tabs). Written with `releasedOn` under **one stamp** |
| `releasedOn` | `released_on` | `YYYY-MM-DD \| null` / `date` | non-null **iff** `stage = "released"`; past, or up to Paris today + 365 days (client); up to Paris today + 366 (server). After today = a scheduled release (spec FR-007a) |
| `checklist` | `checklist` | `CompositionChecklist` / `jsonb NOT NULL DEFAULT '{"done":[],"own":[]}'` | whole-field LWW; loose object (unknown keys kept); see below |
| `nextObjective` | `next_objective` | `string \| null` / `text` | trimmed, 1–200 characters, empty → null |
| `focusPinnedAt` | `focus_pinned_at` | ISO instant \| null / `timestamptz` | set by « Épingler sur Aujourd'hui »; the latest wins |
| `stallRemindedOn` | `stall_reminded_on` | `YYYY-MM-DD \| null` / `date` | the stall claim; written by the rule's use case only |
| `stallSnoozedUntil` | `stall_snoozed_until` | `YYYY-MM-DD \| null` / `date` | « Plus tard » = today + 30 |

Unchanged 012 fields: `title`, `status`, `startedAt`, `finishedAt`, `lastWorkedAt`, `genreStyle`, `tempoBpm`, `mood`, `notes`, `externalUrl`, `sessionNotes` (kept, **frozen**: 022 never appends), `linkedTrackIds`, `deletedAt`, `fieldsUpdatedAt`.

Rows stored before 022 (IndexedDB or PostgreSQL) lack the new keys: readers default them (`null`, empty checklist). On the wire the keys are **optional on push** and always present on pull ([sync contract](contracts/composition-sync-api.md#release-2--wire-changes)).

### Validation (`validateMusicComposition`, extended)

Existing 012 rules stay (finished ⇔ `finishedAt`, no future dates). Added:

| Rule | Error |
|---|---|
| `stage === "released"` and `releasedOn === null` | `releasedOn required when stage is released` |
| `releasedOn !== null` and `stage !== "released"` | `releasedOn must be null unless stage is released` |
| `releasedOn` more than 365 days after today | `release date too far` |
| `nextObjective` longer than 200 | schema error |
| checklist: more than 5 own items for one stage, an own label outside 1–80 characters after trimming, an own item with an unknown stage, duplicate own ids | `checklist …` |

The server uses `today = parisDay(serverNow) + 1 day` for every « not in the future » rule (release 1, [research R6](research.md#r6--days-midnight-and-the-servers-today)); the client uses its own Paris day.

### Use cases (`src/application/music-practice/composition.ts`, extended)

Every use case writes IndexedDB first; the sync engine pushes later. « One stamp » means every listed field gets the same new HLC stamp.

| Use case | Writes (one stamp) | Notes |
|---|---|---|
| `createComposition({ title })` | `title`, `status = in_progress`, `stage = idea`, `releasedOn = null` | the quick add; the status picker is gone |
| `setStage(id, stage)` (not `released`) | `stage`, `releasedOn = null` | from any stage, forward or back; also normalises a legacy `idea` status to `in_progress` |
| `release(id, { releasedOn })` | `stage = released`, `releasedOn`; and `status = finished`, `finishedAt = releasedOn` when not already finished | `focusPinnedAt = null` when it finishes the composition |
| `setStatus(id, status, { finishedAt? })` | `status`; `finishedAt` (today or given when `finished`, null otherwise); `focusPinnedAt = null` unless `in_progress` | never touches the stage |
| `setFinishedAt(id, date)` | `finishedAt` | 012 behaviour |
| `pin(id)` / `unpin(id)` | `focusPinnedAt` = now / null; pin also writes null on every other pinned composition (one write each) | « Annuler » restores the previous pins |
| `setNextObjective(id, text)` | `nextObjective` | |
| `toggleChecklistItem(id, key)` | `checklist` | adds or removes `key` in `done` |
| `addOwnItem(id, stage, label)` / `removeOwnItem(id, ownId)` | `checklist` | remove also drops its id from `done`; undo writes the previous checklist |
| `claimStallReminder(id, day)` | `stallRemindedOn` | never counts as activity |
| `snoozeStall(id, day)` / `unsnoozeStall(id, previous)` | `stallSnoozedUntil` | day + 30 / previous value |
| `updateComposition` (012) | as today, minus `appendSessionNote` (removed) | |
| delete / restore | `deletedAt`; delete also writes `focusPinnedAt = null` | existing soft delete |

Undo of any of them writes the previous values with a new stamp.

*Amended by [028](../028-edition-directe/spec.md), 2026-12-23: every write reads and writes the row in one IndexedDB transaction, and stamps only the fields whose value changes; nothing changed, nothing written. The pairs `stage` + `releasedOn` and `status` + `finishedAt` are stamped whole when one of them changes. The page writes through `editComposition(id, change)`. Its undo still draws a new stamp, so that it wins over the change on every device, but the stamp ends with the instant the field had really changed: `{wall}-{counter}-{device}@{ms}`, and nothing after `@` when it never had. The activity rules read that instant (`src/domain/music-practice/change-stamp.ts`).*

---

## Checklist

### Stored shape

```ts
type CompositionChecklist = {
  /** Keys of ticked items: default item keys ("development.chorus_loop") or own item ids (uuid). */
  done: string[];
  /** The owner's own items, in the order they were added. */
  own: { id: string; stage: CompositionStage; label: string }[];
  // Loose: keys added by a later version are kept on rewrite.
};
```

- `done` is a set (no duplicates, order not meaningful). A key this version does not know (a retired default or a later version's key) is kept and not shown.
- `own`: at most 5 per stage (not `released`), labels trimmed, 1–80 characters, ids are uuids.
- Progress of a stage = ticked items of that stage (defaults and own) / all items of that stage.

### Checklist catalog (`src/domain/music-practice/composition-checklist.ts`)

Keys are stable forever. Labels live in `fr.json` under `musicPractice.checklist.{key}`.

| Stage | Key | French label |
|---|---|---|
| `idea` | `idea.motif` | Un motif ou un son qui donne envie |
| | `idea.tempo_key` | Tempo et tonalité choisis |
| | `idea.first_loop` | Une première boucle enregistrée |
| `development` | `development.melody` | Mélodie |
| | `development.chords` | Accords |
| | `development.drums` | Rythmique |
| | `development.bass` | Basse |
| | `development.chorus_loop` | Boucle de refrain complète |
| `sound_design` | `sound_design.lead` | Le son principal travaillé |
| | `sound_design.textures` | Textures et ambiances |
| | `sound_design.transition_fx` | Effets de transition |
| `arrangement` | `arrangement.structure` | Structure posée du début à la fin |
| | `arrangement.intro_outro` | Intro et fin |
| | `arrangement.transitions` | Transitions entre les parties |
| | `arrangement.variations` | Variations pour relancer l'écoute |
| `mixing` | `mixing.levels` | Niveaux équilibrés |
| | `mixing.low_end` | Grave net (kick et basse) |
| | `mixing.space` | Espace et profondeur |
| | `mixing.other_speakers` | Écouté sur d'autres enceintes |
| `mastering` | `mastering.loudness` | Volume final ajusté |
| | `mastering.fresh_ears` | Réécouté à tête reposée |
| | `mastering.export` | Fichier final exporté |
| | `mastering.release_info` | Pochette et infos de sortie prêtes |
| `released` | — | (no checklist) |

---

## Composition session (new)

### Fields (`src/domain/music-practice/composition-session.ts`)

| Domain field | Wire / column | Type | Rules |
|---|---|---|---|
| `id` | `id` | uuid | random, or deterministic for a converted old note |
| `compositionId` | `composition_id` | uuid | the user's composition; a session of a missing or deleted composition is hidden |
| `date` | `date` | `YYYY-MM-DD` | timer: Paris day of `startedAt`; manual: chosen; not after Paris today (client) / today + 1 (server) |
| `startedAt` | `started_at` | ISO instant \| null | timer start; null for a manual session or a converted note |
| `endedAt` | `ended_at` | ISO instant \| null | timer stop; requires `startedAt`; ≥ `startedAt`. Written with `durationMinutes` under **one stamp** |
| `durationMinutes` | `duration_minutes` | integer 1–720 \| null | null while running; optional for manual sessions |
| `objective` | `objective` | string \| null | trimmed, 1–200, empty → null |
| `objectiveReached` | `objective_reached` | boolean \| null | true « atteint », false « pas encore », null not answered |
| `stage` | `stage` | `CompositionStage \| null` | the stage worked on; defaults to the composition's stage at start |
| `approach` | `approach` | `CompositionApproach \| null` | from « Je bloque » |
| `note` | `note` | string \| null | trimmed, ≤ 2 000, empty → null |
| `deletedAt` | `deleted_at` | ISO instant \| null | soft delete |
| `fieldsUpdatedAt` | `fields_updated_at` | map of HLC stamps | |
| — | `server_updated_at` | ISO instant | set by the server |

```ts
export const COMPOSITION_APPROACHES = [
  "loop_eight_bars", "reference_track", "other_element", "separate_sound_design", "take_break",
] as const;
```

### Cross-field rules (`validateCompositionSession`)

| Rule | Error |
|---|---|
| `endedAt !== null && startedAt === null` | `endedAt requires startedAt` |
| `endedAt < startedAt` | `endedAt before startedAt` |
| running (`startedAt !== null && endedAt === null`) and `durationMinutes !== null` | `a running session has no duration` |
| `date` after today | `date cannot be in the future` |

### Derived values (never stored)

| Value | Rule |
|---|---|
| Running | `startedAt !== null && endedAt === null && deletedAt === null` |
| Elapsed minutes | `max(0, floor((now − startedAt) / 60 000))` |
| Left running | running and elapsed > `TIMER_LEFT_RUNNING_MINUTES` (240) |
| Proposed duration | `clamp(round((stopInstant − startedAt) / 60 000), 1, 720)`, or none when left running |
| 90-minute line | running, 90 ≤ elapsed ≤ 240 (`SESSION_TARGET_MINUTES = 90`) |
| Order in the history | `date` desc, then `startedAt` desc (nulls last), then `id` |

### Use cases (`src/application/music-practice/composition-session.ts`)

| Use case | Writes | Notes |
|---|---|---|
| `startSession(compositionId, { objective, stage, approach? })` | new session (every field, one stamp) with `startedAt = now`, `date = compositionDayKey(now)`; then `nextObjective = null` on the composition | refuses when a session is already running on this device; the UI offers « Reprendre » or « Terminer et commencer » |
| `endSession(id, { stoppedAt, durationMinutes, objectiveReached?, stage?, note?, nextObjective? })` | `endedAt = stoppedAt` + `durationMinutes` (**one stamp**); each answered field; then the composition's `lastWorkedAt` (when later), `startedAt` (when null) and `nextObjective` | refuses without a duration |
| `logSession(compositionId, { date, durationMinutes?, objective?, objectiveReached?, stage?, approach?, note? })` | new session without timer; composition `lastWorkedAt` / `startedAt` as above | « Noter une séance passée », « Noter un essai » |
| `updateSession(id, patch)` | each changed field; `endedAt` and `durationMinutes` together when either changes | |
| `recordApproach(id, approach)` | `approach` (and `objective` when null) on a running session | « J'essaie » during a session |
| `deleteSession(id)` / `restoreSession(id)` | `deletedAt` | with « Annuler » |
| `convertOldNote(compositionId, oldNoteId)` | new session with the deterministic id, `date`, `note`; then `sessionNotes` without the entry | before an edit or a delete of an old note |

*Amended by 028, 2026-12-23: `updateSession` is now `editSession(id, change, { restoring? })`. `change` gets the session as it is now, in the transaction that queues it, and an old note is converted there, once something really changes. A timing that can't be saved is refused with a `SessionTimingError`. `readSession(id)` reads a stored session or an old note, with the days of its composition; `deleteSession(id)` takes an old note too.*

### Old session notes (read, never migrated)

```ts
export const COMPOSITION_SESSION_NAMESPACE = "c2d4e6f8-0a1b-4c3d-8e5f-022022022022"; // fixed forever

/**
 * Each `sessionNotes` entry as a session: { id, compositionId, date, note, every other field null,
 * legacy: true }. id = deterministicUuid(NAMESPACE, `${compositionId}|${date}|${occurrence}|${text}`),
 * occurrence = 0, 1, … among identical (date, text) pairs in array order.
 * Entries whose id is a stored session (live or deleted) are left out.
 */
export function oldNotesAsSessions(
  composition: MusicComposition,
  storedSessionIds: ReadonlySet<string>,
): Promise<CompositionSessionView[]>;
```

---

## Derived for the rules (never stored)

| Value | Rule |
|---|---|
| Last activity day | max of: live sessions' `date` (old notes included); `lastWorkedAt`; the Paris day of the stamps `title`, `status`, `stage`, `checklist`, `nextObjective`. Never `focusPinnedAt`, `stallRemindedOn`, `stallSnoozedUntil`, `deletedAt` |
| Started | a live session (old notes included), or `stage` null or ≠ `idea` |
| Focus decision | `pickFocusComposition` ([contract](contracts/focus-and-stall-rules.md#focus-rule)) |
| Stall decision | `pickStallReminder` ([contract](contracts/focus-and-stall-rules.md#stall-rule)) |
| Gentle nudges shown | `selectGentleNudges` ([contract](contracts/focus-and-stall-rules.md#gentle-nudge-cap)) |
| First approach shown | `firstApproach(sessions)` ([contract](contracts/focus-and-stall-rules.md#approach-order)) |

---

## Récap and réalisations

### Récap line (011, extended)

- `RecapMusicLineKind` gains `"composition_session"`.
- `RecapAchievement` gains `sourceCompositionSessionId?: string` (part of `recapAchievementKey`).
- One line per live, ended session (or shown old note) of a live composition, on `date`, title = the composition's title, `subtitleKey` / parts: « Séance de composition », the stage label, the duration; `deepLinkHref` = the composition page.
- `MusicPracticeRecapRepository` gains `listCompositionSessions(): Promise<CompositionSessionRecapRow[]>` (old notes included, already filtered).

### Composition summary (récap snapshot, not a domain)

```ts
type CompositionRecapSummary = {
  sessions: number;                          // lines above in the period
  totalMinutes: number;                      // sum of known durations
  minutesByStage: { stage: CompositionStage | null; minutes: number }[]; // stage order, null last, zeros left out
  finished: { id: string; title: string; finishedOn: string }[];         // live, status finished, finishedAt in period
  released: { id: string; title: string; releasedOn: string }[];         // live, releasedOn in period
};
```

`RecapSnapshot` gains `composition: CompositionRecapSummary | null` (null when sessions, finished and released are all empty).

### « Ta semaine »

`WEEK_ACTIVITY_KINDS` gains `"compositionSession"` right after `"composition"`; `weekActivityKind` maps `composition_session` to it (keys `today.week.compositionSession_one` / `_other`).

### Goals

`PRACTICE_LINES` in `goal-progress.ts` gains `"composition_session"`. `PRACTICE_KINDS` of the `practice_sessions` réalisation does not.

### Réalisation rules (015 table, no schema change)

| `ruleId` | Version | Metric | Thresholds | Events | Title key |
|---|---|---|---|---|---|
| `composition_sessions` | 1 | `music_practice` | 1, 10, 50, 100, 250 | `composition_session` lines, first per session id | `progression.achievement.rule.composition_sessions` |
| `compositions_finished` | 1 | `music_practice` | 1, 5, 10, 25, 50 | `composition_finished` lines, first per composition id | `progression.achievement.rule.compositions_finished` |
| `compositions_released` | 1 | `music_practice` | 1, 5, 10, 25 | new input `releasedCompositions`: live compositions with `releasedOn`, on that day, oldest first | `progression.achievement.rule.compositions_released` |

No link. Deterministic ids, silent backfill outside the 7-day window, never revoked (015).

### Celebrations (session queue, no storage)

| Kind | Key | Trigger | Copy |
|---|---|---|---|
| `composition_finished` | `composition_finished:{id}` | a local single action sets `finished` (not through « Sorti ») | `celebration.compositionFinished` « Composition terminée : {title}. » |
| `composition_released` | `composition_released:{id}` | a local single action sets the stage `released` | `celebration.compositionReleased` « Morceau sorti : {title}. » |

Retracted when the state is left or undone. Synced changes never celebrate. A tap opens the composition.

---

## Postgres migration `0030_composition_tracking`

```text
-- up
ALTER TABLE music_composition
  ADD COLUMN stage varchar(32),
  ADD COLUMN released_on date,
  ADD COLUMN checklist jsonb NOT NULL DEFAULT '{"done":[],"own":[]}'::jsonb,   -- constant default: no rewrite
  ADD COLUMN next_objective text,
  ADD COLUMN focus_pinned_at timestamptz,
  ADD COLUMN stall_reminded_on date,
  ADD COLUMN stall_snoozed_until date;

ALTER TABLE music_composition ADD CONSTRAINT music_composition_stage CHECK (
  stage IS NULL OR stage IN ('idea','development','sound_design','arrangement','mixing','mastering','released')
);
ALTER TABLE music_composition ADD CONSTRAINT music_composition_released CHECK (
  (stage IS NOT DISTINCT FROM 'released') = (released_on IS NOT NULL)
);
ALTER TABLE music_composition ADD CONSTRAINT music_composition_next_objective CHECK (
  next_objective IS NULL OR char_length(next_objective) BETWEEN 1 AND 200
);
ALTER TABLE music_composition ADD CONSTRAINT music_composition_checklist CHECK (
  jsonb_typeof(checklist) = 'object'
);
-- music_composition_status is unchanged: 'idea' stays valid.

CREATE TABLE music_composition_session (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id uuid NOT NULL,
  composition_id uuid NOT NULL,
  date date NOT NULL,
  started_at timestamptz,
  ended_at timestamptz,
  duration_minutes integer,
  objective text,
  objective_reached boolean,
  stage varchar(32),
  approach varchar(32),
  note text,
  deleted_at timestamptz,
  fields_updated_at jsonb NOT NULL,
  server_updated_at timestamptz NOT NULL,
  CONSTRAINT music_composition_session_pkey PRIMARY KEY (user_id, id),
  CONSTRAINT music_composition_session_duration CHECK (duration_minutes IS NULL OR duration_minutes BETWEEN 1 AND 720),
  CONSTRAINT music_composition_session_timer CHECK (
    (ended_at IS NULL OR (started_at IS NOT NULL AND ended_at >= started_at))
    AND NOT (started_at IS NOT NULL AND ended_at IS NULL AND duration_minutes IS NOT NULL)
  ),
  CONSTRAINT music_composition_session_stage CHECK (stage IS NULL OR stage IN (/* the seven stages */)),
  CONSTRAINT music_composition_session_approach CHECK (approach IS NULL OR approach IN (/* the five approaches */)),
  CONSTRAINT music_composition_session_objective CHECK (objective IS NULL OR char_length(objective) BETWEEN 1 AND 200),
  CONSTRAINT music_composition_session_note CHECK (note IS NULL OR char_length(note) <= 2000)
);
CREATE INDEX music_composition_session_user_server_updated_at_idx
  ON music_composition_session (user_id, server_updated_at);

-- down
DROP TABLE music_composition_session;
ALTER TABLE music_composition
  DROP CONSTRAINT music_composition_checklist,
  DROP CONSTRAINT music_composition_next_objective,
  DROP CONSTRAINT music_composition_released,
  DROP CONSTRAINT music_composition_stage,
  DROP COLUMN stall_snoozed_until, DROP COLUMN stall_reminded_on, DROP COLUMN focus_pinned_at,
  DROP COLUMN next_objective, DROP COLUMN checklist, DROP COLUMN released_on, DROP COLUMN stage;
```

- No foreign key from `composition_id` ([research R4](research.md#r4--sessions-a-new-synced-table)).
- `db/migrations/index.ts` registers it; `src/adapters/postgres/db-types.ts` is regenerated (`yarn db:codegen`).
- `src/adapters/postgres/music-practice-composition-repository.ts` maps the seven columns in `toDomain`, `toRow` and `doUpdateSet` (dates as `YYYY-MM-DD`, the checklist through `toJsonColumn`).
- New `src/adapters/postgres/music-practice-composition-session-repository.ts` (`findByIds … forUpdate`, `upsert`, `pullSince`, `transaction`), as the other music-practice repositories.

**Safe while the previous release serves**: its `INSERT` leaves the new columns NULL or at the default; its upsert does not name them, so they keep their values; every row it writes passes the new checks (stage and release date null, the checklist default is an object); it never reads the new table ([research R19](research.md#r19--migration-0030-and-the-indexeddb-version)).

---

## IndexedDB

| Store | Key | Index | Value |
|---|---|---|---|
| `musicPracticeCompositionSessions` | `id` | `compositionId` | `CompositionSession` |
| `musicPracticeCompositionSessionOutbox` | `id` | — | `{ id }` |

Added in `DB_VERSION` 13 (after 017's 12). `OUTBOX_OF` in `src/adapters/indexeddb/remote-row.ts` gains the pair. The composition store is unchanged (its rows gain keys).

---

## State transitions

```text
Stage (one tap each, any direction, « Annuler » every time)

  idea ─▶ development ─▶ (sound_design) ─▶ arrangement ─▶ mixing ─▶ mastering ─▶ released
   ▲            ▲               ▲               ▲            ▲           ▲            │
   └────────────┴───────────────┴───────────────┴────────────┴───────────┴── back ───┘
                                                         released: asks the date; finishes when not finished
                                                         leaving released: clears the date

Status (« ⋯ » menu, stall card)

  in_progress ◀──── Reprendre / Rouvrir / Désarchiver ────┐
      │  Mettre en pause ──▶ paused                      │
      │  Marquer comme terminée / Sorti ──▶ finished ────┤
      │  Archiver ──▶ archived ──────────────────────────┘
  (legacy "idea" reads as in_progress)

Session

  (start) ──▶ running ── Terminer + duration ──▶ ended
                 │  └── > 4 h: left running (duration asked, never invented)
                 └── Supprimer ──▶ deleted ── Annuler ──▶ back
  (manual) ─────────────────────────────────────▶ ended (no timer)
  (old note) ── edit or delete ──▶ converted (deterministic id) ──▶ ended or deleted
```
