# Contract: Vegetable culture UI (P2)

**Applies to**: US5 potager milestones (FR-010).

## List (`/plants/potager`)

| Control | Behavior |
|---------|----------|
| Quick-add | **Titre** only → `vegetable_culture` |
| Row | Title + optional `locationNote` subtitle |

## Detail (`/plants/potager/[id]`)

| Field | Editable |
|-------|----------|
| Title | **1–500** |
| Emplacement / bac | `locationNote` max **300** |
| Variété | `variety` max **200** |
| Notes | max **5000** |

_Amended by 028, 2026-12-23._ The page has no field always open any more. The name is its title, then one line each for **Variété** and **Emplacement** (« / bac » is gone, so that both values line up), then the notes: a tap edits them where they are, and leaving saves (028 FR-006). The empty ones wait on one line, « + Variété · + Emplacement · + Notes ». Each save shows « Annuler » and stamps the changed field alone, no longer the four. A blank name and a text over its limit say so, as on a plant's page. The page follows the device: a sync, « Annuler », and « Restaurer » when the culture was deleted elsewhere. There is still no « Supprimer » here.

## Milestone buttons

| Button (French) | `milestoneType` | Dedupe |
|-----------------|-----------------|--------|
| **Semis** | `sow` | One per culture per calendar day |
| **Repiquage** | `transplant` | same |
| **Éclaircissage** | `thin` | same |
| **Récolte** | `harvest` | same |

Each tap opens date picker (default today; past only) → append `vegetable_milestone`.

Recap subtitle = milestone French label ([research.md](../research.md) table).

## Independent test

[quickstart.md](../quickstart.md) § P2 — Potager.

## FR mapping

| FR | UI |
|----|-----|
| FR-010 | Milestone types + dates |
