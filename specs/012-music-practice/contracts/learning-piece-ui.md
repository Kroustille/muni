# Contract: Learning piece UI

**Applies to**: User stories C3–C4, FR-018, FR-020–FR-021.

## List (Répertoire)

- Quick-add **title** → status **En apprentissage** (`learning`).
- Row: title, instrument name, status badge, `lastPracticedAt`.
- Filter by status (P1); search title locally.

## Detail

- Status picker: En apprentissage, À l’aise, En pause, Archivé.
- Optional instrument, startedAt, notes.
- **Pratiqué** action: opens log form with `learningPieceId` preset (same as logging from today).
- **P2**: **Référence écoute** — [track-link-picker.md](track-link-picker.md); label clarifies this does **not** mark track as écouté.

> **Amended by [028](../../028-edition-directe/spec.md), 2026-12-23.** The title is touched where it is read (it had no way to be changed); the status is the same list of choices. The track is « Piste liée » in « Rangement »: a link to it, then « Changer », or « + Piste liée » when there is none. Each change is saved at once, with « Annuler ». « Fait » is unchanged. Instrument, start day and notes have no screen yet; nothing here erases them.

## Orphan 004 link

Display « Piste supprimée » when linked track missing locally; allow clear link.

## 011 note

Recap-eligible: **each** **`practice_log.practicedAt`** (structured, **Fait**, **improvisation**) — **one 011 line per log**; multiple practice sessions on the same piece → multiple lines. **`learning_piece` → `comfortable`** (or any status) **without** a log is **not** recap-eligible — see [011 spec](../011-periodic-recap/spec.md) clarifications **2026-10-28 (Musique in recap; récap every session)**.
