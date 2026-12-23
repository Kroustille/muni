# Contract: DJ set workflow UI

**Applies to**: User stories B1–B4, FR-002, FR-005, FR-007–FR-009.

## List

- Quick-add: title → default status **Prévu**.
- Filters: Prévu / Joué (P1).
- Row: title, status, `performedAt` when joué.

## Detail

- Status: Prévu → Joué / Annulé.
- When **Joué**: **performedAt** required (date picker; backdate OK).
- **Setlist**: ordered lines; add/remove/reorder; free text per line (P1).
- **P2**: per-line optional track link via [track-link-picker.md](track-link-picker.md).
- **externalUrl**: recording link opens externally.

> **Amended by [028](../../028-edition-directe/spec.md), 2026-12-23.** The page is edited where it is read; every change is saved at once, offline too, with « Annuler ».
>
> - **Title**: touched where it is read (it had no way to be changed).
> - **Status**: the same list of choices, with « Marquer joué » and « Annuler le set ». « Joué » dates the set of today; another status takes its day away; « Annuler » brings both back.
> - **`performedAt`**: shown once the set is « Joué », as « Joué le … », and touched to open the small date sheet (« Aujourd'hui », « Hier », « Autre jour… », never in the future). The date field, whose day was never saved once the set was played, is gone. A planned set has no day.
> - **Setlist**: a tap opens one line; Return saves it and opens the next; several pasted lines make several; an emptied line goes, as with « Retirer la ligne », under the open line. The arrows show beside a line that is read, and give no toast. A line keeps its place and its track when its words change.
> - **Track of a line**: a link to the track, then « Changer »; « + Piste liée » under the open line when it has none.
> - **« Supprimer »** has « Annuler »; a deleted set still offers « Restaurer ».
> - Lieu, durée, style, BPM, humeur, notes and the recording link have no screen yet; nothing here erases them.

## Validation (French)

- « Indiquez la date du set » when Joué without date.
- Future `performedAt` rejected.

## Planned → performed

Preserve title, venue, notes; user fills date and setlist after event (US B2).
