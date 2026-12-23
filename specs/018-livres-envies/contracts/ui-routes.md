# Contract: Livres — envies, « Conseillé par » and the share link (screens)

**Applies to**: FR-001–FR-017, FR-024–FR-034, FR-039, FR-041 (app side). French UI, tutoiement, Aube components and rules ([016 ui-routes](../../016-refonte-aube/contracts/ui-routes.md), [design spec](../../../docs/design-specification.md)): one aube-filled control per screen, no red except real errors, calm offline lines, real plurals.

## Routes

| Route | Screen | Notes |
|---|---|---|
| `/lists/books` (existing) | Livres, new tab **Pas chez moi** | tab id `not_owned`, remembered like the other tabs |
| `/items/[id]` (existing) | Book read and edit views | hero chip, « Conseillé par » line, « Je l'ai », edit switch |
| `/settings` (existing) | Réglages, new section **Liste d'envies** | opens the share sheet |
| `/envies/{token}` | **Public page** (Route Handler, outside `(app)`) | no session, no JavaScript |
| `/envies/{token}/cover` | Public cover images | see [wishlist-share-api.md](wishlist-share-api.md) |

No new in-app route: the share sheet and the preview are sheets, so `ROUTE_ENTRY_POINTS` (016 route-map test) is unchanged.

---

## Quick add — after adding a book

Under a book row in state « added » (catalog hit, ISBN scan, « Livre « … » sans fiche »), below the existing status choice (and « Terminé quand ? » when Lu):

1. **Pas encore chez moi** — a toggle chip (`aria-pressed`, `data-testid="quick-add-not-owned"`); one tap writes `notOwned: true`, a second tap writes `false`.
2. **Conseillé par…** — quiet button (`quick-add-recommended-by-open`) revealing the recommender field (`RecommenderField`, label « Conseillé par », suggestions from names already used, `quick-add-recommended-by`); Enter or « OK » saves `recommendedBy`; the button then reads « Conseillé par Camille ».
3. « Compléter » (existing) stays last.

Only for books; other types are unchanged.

**Existing book rows** (local match or a catalog hit that dedupes to an existing book): when the book carries the mention, the meta reads « Pas encore chez moi » instead of « Déjà dans ta bibliothèque » and a small secondary button **Je l'ai** (`quick-add-got-it`) clears it; the row then reads « Déjà dans ta bibliothèque » and the live region announces « « {titre} » est chez toi. ».

## Book read view (`/items/[id]`)

- **Hero**: under the creator line, « Conseillé par {nom} » (`text-sourdine`, 0.8125rem, `data-testid="detail-recommended-by"`) when set; a neutral chip « Pas encore chez moi » (`detail-not-owned`, no domain swatch, never aube) next to the status chip when the mention is set.
- **Quick actions**: when the mention is set, a secondary button **Je l'ai** (`detail-got-it`) after the status choice; tapping it clears the mention with the undo toast.
- **Informations**: for books, « Conseillé par » is no longer repeated there (it is in the hero); other types keep the row, now labelled « Conseillé par ».

## Book edit form (`?edit=1`)

> **Amended by [028](../../028-edition-directe/spec.md), 2026-12-23.** This form is gone. Title and author are touched on the page; « Conseillé par » is the line under the author, or « + Conseillé par », and opens the person sheet; « Pas encore chez moi » is « + Pas encore chez moi » behind « Autres… », cleared by « Je l'ai », with « Annuler » both ways. No switch, no « Enregistrer ».

« L'essentiel »: Titre · Auteur · **Conseillé par** (`RecommenderField`, moved from « Rangement ») · **Pas encore chez moi** (`role="switch"`, `aria-checked`, `data-testid="edit-not-owned"`, hint « Il apparaît dans « Pas chez moi » et sur ton lien de partage. »). « Rangement » no longer holds the recommender field. Saved with « Enregistrer » like the other fields.

## « Conseillé par » on every type

The recommender reads **« Conseillé par »** wherever it appears, for books, films/séries, artistes and morceaux (owner answer 8):

| Place | Before | After | Through |
|---|---|---|---|
| Edit form field label (every type) | « Recommandé par » | « Conseillé par » | `field.recommendedBy` via `recommendedByLabel()` / `RecommenderField` |
| List row meta (every list) | « Recommandé par Camille » | « Conseillé par Camille » | `list.meta.recommendedBy` via `recommenderLabel(name)` in `row-parts.tsx` |
| Read view « Informations » row (films, music) | « Recommandé par » | « Conseillé par » | `field.recommendedBy` via `recommendedByLabel()` |
| Book hero line, quick-add extra, « Pas chez moi » meta | — | « Conseillé par Camille » | `recommenderLabel(name)` |

Only the wording changes on films and music: same field, same position, same suggestions. 017 swaps `RecommenderField` and `recommenderLabel` for its person field and person link.

## Livres — tab « Pas chez moi »

- Tabs: « En cours · À lire · Lus · **Pas chez moi** · Tous » (`list-tab-not_owned`); the bar scrolls sideways on narrow phones (existing).
- Content: every non-deleted book with the mention, any status; the list's Filtres and sort apply.
- **Share card** at the top of the tab (`wishlist-share-card`, `Card` with one line and one secondary button **Partager la liste**, `wishlist-share-open`):
  - no link: « Crée un lien privé pour tes proches : ils verront ces livres, rien d'autre. »
  - active: « Lien actif · valable jusqu'au {date} »
  - expired: « Ton lien a expiré le {date}. »
  - invalidated: « Ce lien ne marche plus. »
  - sharing disabled on the server: « Le partage par lien n'est pas activé sur ce serveur. » (the button still opens the sheet, which shows the preview)
  - offline or status not loaded yet: the no-link line without a state (the card never guesses)
- **Rows**: meta « {auteur} · Conseillé par {nom} » (either part when only one is known); trailing indicator unchanged.
- **Swipe right** = **Je l'ai** (label « Je l'ai », icon `PackageCheck`), with the toast « « {titre} » est chez toi. » and « Annuler »; swipe left = delete (unchanged).
- **Row action sheet** (every book, every tab): « Pas encore chez moi » (`row-action-not-owned`) when absent, « Je l'ai » (`row-action-got-it`) when set.
- **Empty state** (`wishlist-empty`): « Note ici les livres qu'on t'a conseillés et que tu n'as pas encore. Tu pourras partager la liste à tes proches. » (no raven, no hint).

## Share sheet (`wishlist-share-sheet`)

Title « Partager tes envies ». One primary at most (the sheet hides the bottom bar, as other sheets do). The sheet reads `GET /api/wishlist-share` each time it opens; the URL stays in component state while the sheet is open and is dropped when it closes — never written to IndexedDB, `localStorage` or the outbox. Every signed-in device gets the same states and the same URL. States:

| State | Content | Actions |
|---|---|---|
| **Loading** | the sheet's title and a quiet « Un instant… » (`wishlist-share-loading`) | the preview stays available |
| **No link** | « Qui reçoit le lien voit les livres de « Pas chez moi » : titre, auteur, couverture, édition et ISBN. Ni tes notes, ni qui te les a conseillés. Le lien marche 3 mois. » · field **Nom affiché** (`wishlist-share-name`, prefilled « Mes envies de lecture », 1–60) | primary **Créer le lien** (`wishlist-share-create`) · quiet **Voir comme tes proches** |
| **Active** (any device) | the URL in a read-only field (`wishlist-share-url`) · « Valable jusqu'au {date} » · « Toute personne qui a le lien voit ces livres. » | primary **Partager…** (`wishlist-share-share`, Web Share API; hidden when unavailable, then **Copier** becomes primary) · secondary **Copier** (`wishlist-share-copy`, toast « Lien copié. ») · quiet **Voir comme tes proches** (`wishlist-share-preview`), **Modifier le nom** (`wishlist-share-rename`), **Nouveau lien** (`wishlist-share-regenerate`), **Arrêter le partage** (`wishlist-share-revoke`) |
| **Expired** | « Ton lien a expiré le {date}. Personne ne peut plus l'ouvrir. » | primary **Générer un nouveau lien** (`wishlist-share-regenerate`) · quiet **Voir comme tes proches**, **Arrêter le partage** |
| **Invalidated** (the server secret changed) | « Ce lien ne marche plus. Génère un nouveau lien pour partager ta liste. » (`wishlist-share-invalidated`) | primary **Générer un nouveau lien** · quiet **Voir comme tes proches**, **Arrêter le partage** |
| **Sharing disabled on the server** (`available: false`) | « Le partage par lien n'est pas activé sur ce serveur. Tes envies restent dans Muni. » (`wishlist-share-unavailable`) | quiet **Voir comme tes proches**; quiet **Arrêter le partage** only when a link row exists; no create, copy or share — never a fallback |
| **Offline** (no status yet, or the network drops) | calm line « Il faut être en ligne pour afficher et gérer le lien. » (`wishlist-share-offline`) | showing, create, rename, regenerate and stop disabled; a URL already on screen keeps **Copier** and **Partager…** until the sheet closes; the preview stays enabled |

Confirmations (nested `Sheet`):
- **Nouveau lien**: « Créer un nouveau lien ? L'ancien ne marchera plus : ceux qui l'ont devront recevoir le nouveau. » · primary « Créer le nouveau lien » / quiet « Annuler ».
- **Arrêter le partage**: « Arrêter le partage ? Le lien ne marchera plus. » · secondary « Arrêter le partage » (quiet text colour, never red) / quiet « Annuler ».
- **Modifier le nom**: field **Nom affiché** · primary « Enregistrer ».

Server errors other than offline: « Impossible de joindre Muni pour l'instant. Réessaie dans un moment. » (`role="alert"`, `text-erreur`). A `503 sharing_unavailable` answer switches the sheet to the « Sharing disabled » state (not an error).

## Preview sheet (`wishlist-preview-sheet`)

Title « Ce que voient tes proches ». Header: the display name (or « Mes envies de lecture » when no link exists) and « {n} livres ». Entries rendered from `sortWishlistEntries(items.filter(isOnWishlist).map(toWishlistEntry))`: cover (the app's own `/api/covers/*`, same key), title, author, « {éditeur} · {année} », « ISBN {isbn} ». When the outbox holds item writes: « Des changements arriveront sur le lien à la prochaine synchronisation. » (`wishlist-preview-pending`).

## Réglages — « Liste d'envies »

Section `settings-wishlist-share` after « Ce jour-là »: title « Liste d'envies », the share card's status line (including « Le partage par lien n'est pas activé sur ce serveur. » when `available: false`), secondary **Gérer le lien** opening the share sheet.

## Browser share and copy

Through a port `LinkSharer` (`canShare()`, `share({ title, url })`, `copy(text)`), adapter `src/adapters/browser/link-sharer.ts` (Web Share API when `navigator.share` exists; Clipboard API; a dismissed share sheet is not an error). Composed in `src/composition/client.ts`.

---

## Public page (`/envies/{token}`)

Plain HTML (no script), Aube colours from the design tokens as CSS variables, light by default and dark through `prefers-color-scheme: dark`, system font stacks (`ui-rounded, system-ui` for titles, `system-ui` for text), single column max 40rem, 16px side gutter, works at 320px and 200 % text.

1. `<h1>` = display name (Gabarito-like weight 800, 1.5rem).
2. Line: « {n} livres » (real plurals) · « Des livres qui feraient plaisir. L'ISBN aide à trouver la bonne édition. »
3. List `<ul>` of cards (`--carte` on `--brume`, `--trait` hairline, radius 14px): cover 56×84 (`alt=""`, `loading="lazy"`, livre-coloured placeholder when absent) · `<h2>` title (bold) · author · « {éditeur} · {année} » (`--sourdine`) · « ISBN {isbn} » (tabular figures, `user-select: all`).
4. When more than 500: « et {n} autres livres » (`--sourdine`).
5. Footer (`--sourdine`, small): « Cette liste suit les envies du moment : regarde-la juste avant d'acheter. »
6. Empty list: « Cette liste est vide pour l'instant. »

Never on the page: who recommended a book, ratings, notes, status, dates, tags, series, loans, quotes, counts of the library, the owner's email, any id, any link, any button.

**404** (uniform): `<h1>` « Cette liste n'existe pas ou n'est plus partagée. » and « Si quelqu'un te l'a envoyée, demande-lui un nouveau lien. »
**429**: « Trop de visites d'un coup. Réessaie dans une minute. »

Accessibility: `lang="fr"`, one `h1`, `h2` per book, list semantics, contrast per design spec § 3.3 in both themes, no motion.

## Copy (tutoiement, calm)

« Pas encore chez moi », « Pas chez moi », « Je l'ai », « « {titre} » est chez toi. », « Conseillé par », « Conseillé par {nom} », « Partager la liste », « Partager tes envies », « Nom affiché », « Mes envies de lecture », « Créer le lien », « Partager… », « Copier », « Lien copié. », « Valable jusqu'au {date} », « Ton lien a expiré le {date}. », « Générer un nouveau lien », « Nouveau lien », « Modifier le nom », « Arrêter le partage », « Voir comme tes proches », « Ce que voient tes proches », « Liste d'envies », « Gérer le lien », « Il faut être en ligne pour afficher et gérer le lien. », « Ce lien ne marche plus. », « Le partage par lien n'est pas activé sur ce serveur. », « Un instant… ».

New i18n keys live under `books.wishlist.*`, `wishlist.share.*`, `wishlist.public.*`, `list.tab.not_owned`, `settings.wishlist.*` (plural pairs for counts). **Changed values** (no new key): `field.recommendedBy` « Recommandé par » → « Conseillé par »; `list.meta.recommendedBy` « Recommandé par {name} » → « Conseillé par {name} ». The public page strings go through `t()` / `tPlural()` like the app (server-side import of `fr.json`).
