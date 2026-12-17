# Catalogue des produits (025) — à relire

**Spec**: [spec.md](spec.md) (FR-007, FR-008, décisions 5, 6, 19) · **Plan**: [plan.md § Catalog](plan.md#catalog) · **Tâches**: T2509 (relecture), T2517 (génération)

Ce fichier est **la source** du catalogue. Une fois relu, `scripts/dev/grocery-catalog.mjs` le lit et écrit `src/domain/shopping/grocery-catalog.ts`. Un test vérifie que les deux restent identiques.

## Comment Muni s'en sert

- **Familles**. Chaque famille donne les unités proposées en premier. Les autres unités restent derrière « Autre unité » : rien n'est jamais refusé.

  | Famille | Unités proposées |
  |---|---|
  | `liquide` | L · cl · ml |
  | `poids` | kg · g |
  | `pièce` | à la pièce |

- **Reconnaître un nom.** La casse, les accents et le pluriel ne comptent pas :
  - « Œufs », « oeuf » et « OEUFS » se lisent pareil ;
  - le pluriel est retiré mot par mot (un « s » ou un « x » final) ;
  - il est donc inutile d'écrire chaque forme sans accent ou au pluriel régulier. La colonne « formes » liste le singulier, le pluriel et les **variantes** (« patate », « pdt », « sopalin »).
- **Le premier mot connu compte.** « lait d'avoine » se lit « lait », et « tarte aux pommes » se lit « tarte ». À la même position, la forme la plus longue gagne : « pomme de terre » l'emporte sur « pomme ». C'est pourquoi le catalogue contient des **noms de tête** (« sauce », « jus », « tarte », « compote », « confiture », « soupe »…). Sans eux, « sauce tomate » se lirait « tomate », au poids.
- **Ce que Muni retient passe avant.** L'unité retenue pour un nom (la dernière utilisée) passe avant la famille du catalogue. Un produit absent du catalogue propose toutes les unités, « à la pièce » d'abord.
- **Le lot.** Seuls les œufs en ont un (boîtes de 6, décision 19).
- **Les ids** restent stables : un rayon pourra s'y ajouter plus tard sans rien renommer.

## Ce que tu as à faire

1. Regarde les lignes marquées **⚠**. La famille proposée est dans la colonne « famille », l'autre choix possible dans la note. Change la famille si besoin.
2. Raye une ligne inutile, ajoute une forme ou un produit qui te manque.
3. Note la date de relecture dans `tasks.md` (T2509).

## Points d'attention

- **« pâte », « pâtes » et « pâté » ont la même clé** (accents et pluriel retirés : « pate »). Les trois se lisent « pâtes », au poids. Les pâtes à cuire (feuilletée, brisée, à pizza), la pâte à tartiner et le pâté de campagne ont leur propre ligne, plus longue, donc elles ne sont pas touchées. Seul « pâté » tout court se lit « pâtes » ; « Autre unité » permet de corriger.
- **La clé du pluriel est mécanique**, pas grammaticale : « jus » devient « ju » et « radis » devient « radi », des deux côtés, donc tout correspond. Un pluriel irrégulier doit être écrit dans les formes.
- **« mousse »** couvre « mousse au chocolat » et « mousse à raser » : même famille, donc sans conséquence.
- **Les marques** sont seulement des formes d'un produit (Nutella, Coca, Sopalin, Kleenex, Knacki). « Kinder Bueno » n'y est pas : il propose toutes les unités, « à la pièce » d'abord, et vaut 1 par défaut (décision 11).

**242 produits** : 15 liquides, 93 au poids, 134 à la pièce. La spec dit « environ 200 » ; raye ce qui ne te sert pas.

---

## Liquide (L · cl · ml)

| id | nom affiché | formes | famille | lot | note |
|---|---|---|---|---|---|
| lait | Lait | lait, laits | liquide | | « lait demi-écrémé », « lait d'avoine », « lait de coco », « lait de soja » se lisent « lait ». ⚠ « lait en poudre » ou « lait infantile » (boîtes) aussi : passer par « Autre unité ». |
| creme | Crème | crème, crèmes | liquide | | ⚠ Crème fraîche et crème liquide sont vendues en cl (20 cl, 50 cl). Autre choix : à la pièce (pots). « crème dessert », « crème glacée », « crème de marrons », « crème solaire » et « crème hydratante » ont leur ligne. |
| eau | Eau | eau, eaux | liquide | | ⚠ Souvent achetée en packs : à la pièce ? (un lot « pack de 6 » viendra plus tard). « eau gazeuse » et « eau de javel » se lisent « eau ». |
| jus | Jus | jus | liquide | | « jus d'orange », « jus de pomme » : « jus » vient en premier. |
| soda | Soda | soda, sodas | liquide | | ⚠ Canettes : à la pièce ? |
| coca | Coca | coca, cocas, coca-cola | liquide | | ⚠ Comme « soda ». |
| limonade | Limonade | limonade, limonades | liquide | | |
| sirop | Sirop | sirop, sirops | liquide | | « sirop de grenadine ». |
| the-glace | Thé glacé | thé glacé, thés glacés, ice tea | liquide | | Plus long que « thé » (à la pièce), au même départ. |
| boisson | Boisson | boisson, boissons | liquide | | « boisson à l'avoine », « boisson végétale ». |
| huile | Huile | huile, huiles | liquide | | « huile d'olive », « huile de tournesol ». |
| vinaigre | Vinaigre | vinaigre, vinaigres | liquide | | « vinaigre blanc » (ménage) aussi. |
| sauce-soja | Sauce soja | sauce soja, sauces soja | liquide | | ⚠ Petite bouteille : à la pièce, comme « sauce » ? |
| soupe | Soupe | soupe, soupes, velouté, veloutés | liquide | | ⚠ Briques de 1 L. Autre choix : à la pièce (sachets, bocaux). |
| javel | Javel | javel | liquide | | « eau de javel » se lit « eau » : liquide aussi. |

## Au poids (kg · g)

### Fruits

| id | nom affiché | formes | famille | lot | note |
|---|---|---|---|---|---|
| pomme | Pomme | pomme, pommes | poids | | « pomme de terre » a sa ligne (plus longue). |
| poire | Poire | poire, poires | poids | | |
| banane | Banane | banane, bananes | poids | | ⚠ Souvent comptées (« 6 bananes ») : à la pièce ? |
| orange | Orange | orange, oranges | poids | | |
| clementine | Clémentine | clémentine, clémentines | poids | | |
| mandarine | Mandarine | mandarine, mandarines | poids | | |
| raisin | Raisin | raisin, raisins | poids | | « raisins secs » se lit « raisin ». |
| fraise | Fraise | fraise, fraises | poids | | Barquettes de 250 g ou 500 g. |
| framboise | Framboise | framboise, framboises | poids | | |
| myrtille | Myrtille | myrtille, myrtilles | poids | | |
| cerise | Cerise | cerise, cerises | poids | | |
| abricot | Abricot | abricot, abricots | poids | | |
| peche | Pêche | pêche, pêches, nectarine, nectarines | poids | | |
| prune | Prune | prune, prunes, mirabelle, mirabelles | poids | | |
| figue | Figue | figue, figues | poids | | ⚠ Parfois à la pièce. |
| fruit | Fruit | fruit, fruits | poids | | « fruits rouges », « fruits secs », « fruits de mer ». |

### Légumes

| id | nom affiché | formes | famille | lot | note |
|---|---|---|---|---|---|
| tomate | Tomate | tomate, tomates | poids | | « tomates cerises » se lit « tomate ». |
| carotte | Carotte | carotte, carottes | poids | | |
| pomme-de-terre | Pomme de terre | pomme de terre, pommes de terre, patate, patates, pdt | poids | | « patate douce » a sa ligne. |
| patate-douce | Patate douce | patate douce, patates douces | poids | | |
| oignon | Oignon | oignon, oignons | poids | | « oignon rouge ». |
| echalote | Échalote | échalote, échalotes | poids | | |
| courgette | Courgette | courgette, courgettes | poids | | |
| aubergine | Aubergine | aubergine, aubergines | poids | | ⚠ À la pièce ? |
| haricot-vert | Haricot vert | haricot vert, haricots verts | poids | | |
| haricot | Haricot | haricot, haricots | poids | | ⚠ « haricots blancs » ou « rouges » : secs au poids, en boîte à la pièce. |
| petit-pois | Petit pois | petit pois, petits pois | poids | | ⚠ Surgelés au poids, en boîte à la pièce. |
| epinard | Épinard | épinard, épinards | poids | | |
| champignon | Champignon | champignon, champignons | poids | | |
| endive | Endive | endive, endives | poids | | |
| betterave | Betterave | betterave, betteraves | poids | | ⚠ Cuites sous vide : à la pièce ? |
| poireau | Poireau | poireau, poireaux | poids | | ⚠ À la pièce ou en botte ? |
| chou-de-bruxelles | Chou de Bruxelles | chou de Bruxelles, choux de Bruxelles | poids | | L'exemple de la demande. Plus long que « chou » (à la pièce). |
| mache | Mâche | mâche | poids | | ⚠ En sachet : à la pièce ? |
| roquette | Roquette | roquette | poids | | ⚠ En sachet : à la pièce ? |
| asperge | Asperge | asperge, asperges | poids | | ⚠ En botte : à la pièce ? |
| potiron | Potiron | potiron, potirons, citrouille, citrouilles | poids | | « courge » est à la pièce (ligne plus bas). |
| gingembre | Gingembre | gingembre | poids | | |
| legume | Légume | légume, légumes | poids | | « légumes pour soupe ». |

### Viandes

| id | nom affiché | formes | famille | lot | note |
|---|---|---|---|---|---|
| viande | Viande | viande, viandes | poids | | « viande hachée ». |
| boeuf | Bœuf | bœuf, bœufs | poids | | « côte de bœuf » se lit « bœuf ». |
| veau | Veau | veau, veaux | poids | | |
| porc | Porc | porc | poids | | |
| agneau | Agneau | agneau, agneaux | poids | | |
| poulet | Poulet | poulet, poulets | poids | | ⚠ Un poulet entier : à la pièce ? « blanc de poulet » et « cuisse de poulet » ont leur ligne. |
| blanc-de-poulet | Blanc de poulet | blanc de poulet, blancs de poulet | poids | | |
| dinde | Dinde | dinde, dindes | poids | | « blanc de dinde » se lit « dinde ». |
| canard | Canard | canard, canards | poids | | ⚠ « magret » a sa ligne, à la pièce. |
| roti | Rôti | rôti, rôtis | poids | | |
| lardon | Lardon | lardon, lardons | poids | | |
| poitrine | Poitrine | poitrine, poitrines | poids | | « poitrine fumée ». |

### Poissons et fruits de mer

| id | nom affiché | formes | famille | lot | note |
|---|---|---|---|---|---|
| poisson | Poisson | poisson, poissons | poids | | « poisson pané » a sa ligne, à la pièce. |
| saumon | Saumon | saumon, saumons | poids | | ⚠ « saumon fumé » en tranches : à la pièce ? |
| cabillaud | Cabillaud | cabillaud, cabillauds | poids | | |
| truite | Truite | truite, truites | poids | | ⚠ « truite fumée » : à la pièce ? |
| maquereau | Maquereau | maquereau, maquereaux | poids | | ⚠ Frais au poids, en boîte à la pièce. |
| crevette | Crevette | crevette, crevettes | poids | | |
| moule | Moule | moule, moules | poids | | |
| noix-de-saint-jacques | Noix de Saint-Jacques | noix de Saint-Jacques, saint-jacques | poids | | Plus long que « noix ». |
| calamar | Calamar | calamar, calamars, encornet, encornets | poids | | |

### Fromages

| id | nom affiché | formes | famille | lot | note |
|---|---|---|---|---|---|
| fromage | Fromage | fromage, fromages | poids | | « fromage râpé » (sachets de 200 g), « fromage blanc » (pots de 500 g). ⚠ « fromage frais » en pot : à la pièce ? |
| emmental | Emmental | emmental, emmentals | poids | | |
| comte | Comté | comté, comtés | poids | | |
| gruyere | Gruyère | gruyère, gruyères | poids | | |
| parmesan | Parmesan | parmesan | poids | | |
| raclette | Raclette | raclette | poids | | |
| brie | Brie | brie, bries | poids | | ⚠ Entier : à la pièce ? |
| roquefort | Roquefort | roquefort | poids | | |

### Épicerie

| id | nom affiché | formes | famille | lot | note |
|---|---|---|---|---|---|
| farine | Farine | farine, farines | poids | | |
| sucre | Sucre | sucre, sucres | poids | | « sucre glace », « sucre en morceaux ». |
| sel | Sel | sel | poids | | ⚠ Un paquet dure longtemps : à la pièce ? |
| pate | Pâtes | pâte, pâtes | poids | | ⚠ Même clé que « pâté » (voir Points d'attention). Les pâtes à cuire et à tartiner ont leur ligne. |
| riz | Riz | riz | poids | | |
| semoule | Semoule | semoule | poids | | |
| couscous | Couscous | couscous | poids | | ⚠ La graine au poids, un plat préparé à la pièce. |
| quinoa | Quinoa | quinoa | poids | | |
| boulgour | Boulgour | boulgour | poids | | |
| lentille | Lentille | lentille, lentilles | poids | | |
| pois-chiche | Pois chiche | pois chiche, pois chiches | poids | | ⚠ Secs au poids, en boîte à la pièce. |
| flocon | Flocons | flocon, flocons | poids | | « flocons d'avoine ». |
| cafe | Café | café, cafés | poids | | ⚠ Moulu ou en grains (250 g). Les capsules : ligne « capsule », à la pièce. |
| cacao | Cacao | cacao | poids | | |
| amande | Amande | amande, amandes | poids | | |
| noix | Noix | noix | poids | | « noix de coco » et « noix de Saint-Jacques » ont leur ligne. |
| cacahuete | Cacahuète | cacahuète, cacahuètes | poids | | ⚠ En sachet : à la pièce ? |
| spaghetti | Spaghetti | spaghetti, spaghettis | poids | | |
| gnocchi | Gnocchi | gnocchi, gnocchis | poids | | ⚠ En paquet : à la pièce ? |
| lasagne | Lasagne | lasagne, lasagnes | poids | | ⚠ Les feuilles au poids, un plat à la pièce. |
| frite | Frite | frite, frites | poids | | Surgelées. |
| croquette | Croquettes | croquette, croquettes | poids | | ⚠ Pour chat ou chien, au poids. « croquettes de poisson » se lirait pareil. |
| litiere | Litière | litière, litières | poids | | ⚠ Vendue au poids ou en litres. |
| bonbon | Bonbon | bonbon, bonbons | poids | | ⚠ En paquet : à la pièce ? |
| olive | Olive | olive, olives | poids | | ⚠ Au poids au marché, en bocal à la pièce. « huile d'olive » se lit « huile ». |

## À la pièce

### Fruits et légumes

| id | nom affiché | formes | famille | lot | note |
|---|---|---|---|---|---|
| avocat | Avocat | avocat, avocats | pièce | | |
| melon | Melon | melon, melons | pièce | | |
| pasteque | Pastèque | pastèque, pastèques | pièce | | |
| ananas | Ananas | ananas | pièce | | |
| mangue | Mangue | mangue, mangues | pièce | | |
| pamplemousse | Pamplemousse | pamplemousse, pamplemousses | pièce | | |
| citron | Citron | citron, citrons | pièce | | ⚠ Aussi au poids. « citron vert » se lit « citron ». |
| kiwi | Kiwi | kiwi, kiwis | pièce | | ⚠ Aussi au poids. |
| noix-de-coco | Noix de coco | noix de coco | pièce | | Plus long que « noix » (au poids). |
| concombre | Concombre | concombre, concombres | pièce | | |
| salade | Salade | salade, salades, laitue, laitues, batavia, batavias, scarole, scaroles | pièce | | |
| chou | Chou | chou, choux | pièce | | « chou rouge », « chou blanc ». Le chou de Bruxelles (au poids) et le chou-fleur ont leur ligne. |
| chou-fleur | Chou-fleur | chou-fleur, choux-fleurs | pièce | | |
| brocoli | Brocoli | brocoli, brocolis | pièce | | |
| celeri | Céleri | céleri, céleris | pièce | | « céleri-rave », « céleri branche ». |
| artichaut | Artichaut | artichaut, artichauts | pièce | | |
| poivron | Poivron | poivron, poivrons | pièce | | ⚠ Aussi au poids. |
| ail | Ail | ail, aulx | pièce | | Une tête. « tête d'ail » se lit « ail ». |
| radis | Radis | radis | pièce | | Une botte. |
| persil | Persil | persil | pièce | | Un bouquet. |
| coriandre | Coriandre | coriandre | pièce | | |
| basilic | Basilic | basilic | pièce | | |
| ciboulette | Ciboulette | ciboulette | pièce | | |
| menthe | Menthe | menthe | pièce | | |
| herbe | Herbes | herbe, herbes | pièce | | « herbes de Provence », « fines herbes ». |
| courge | Courge | courge, courges, butternut, butternuts, potimarron, potimarrons | pièce | | ⚠ Aussi au poids. « potiron » est au poids. |
| mais | Maïs | maïs | pièce | | ⚠ Épis ou boîte à la pièce, surgelé au poids. |

### Crèmerie et frais

| id | nom affiché | formes | famille | lot | note |
|---|---|---|---|---|---|
| oeuf | Œuf | œuf, œufs | pièce | 6 | **Boîtes de 6** (décisions 19 et 24). « œufs de caille » se lit pareil. |
| yaourt | Yaourt | yaourt, yaourts, yogourt, yogourts, yoghourt, yoghourts | pièce | | « yaourt à la fraise » se lit « yaourt ». Pas de lot pour l'instant (décision 25). |
| skyr | Skyr | skyr, skyrs | pièce | | |
| petit-suisse | Petit-suisse | petit-suisse, petits-suisses | pièce | | |
| creme-dessert | Crème dessert | crème dessert, crèmes dessert | pièce | | Plus long que « crème » (liquide). |
| mousse | Mousse | mousse, mousses | pièce | | « mousse au chocolat », et aussi « mousse à raser ». |
| flan | Flan | flan, flans | pièce | | |
| beurre | Beurre | beurre, beurres | pièce | | ⚠ Plaquettes à la pièce, ou au poids (« 250 g de beurre ») ? |
| margarine | Margarine | margarine, margarines | pièce | | |
| camembert | Camembert | camembert, camemberts | pièce | | |
| mozzarella | Mozzarella | mozzarella, mozzarellas | pièce | | ⚠ Des boules. Au poids ? |
| chevre | Chèvre | chèvre, chèvres | pièce | | ⚠ Bûche ou crottin à la pièce, au poids à la coupe. |
| feta | Feta | feta, fetas, féta | pièce | | ⚠ Un pain de 200 g à la pièce. Au poids ? |
| reblochon | Reblochon | reblochon, reblochons | pièce | | |
| creme-glacee | Crème glacée | crème glacée, crèmes glacées | pièce | | Plus long que « crème » (liquide). |
| glace | Glace | glace, glaces | pièce | | ⚠ Les bacs sont vendus en litres : liquide ? |

### Boulangerie et pâtes à cuire

| id | nom affiché | formes | famille | lot | note |
|---|---|---|---|---|---|
| pain | Pain | pain, pains | pièce | | « pain au chocolat », « pain complet ». |
| baguette | Baguette | baguette, baguettes | pièce | | |
| pain-de-mie | Pain de mie | pain de mie, pains de mie | pièce | | |
| brioche | Brioche | brioche, brioches | pièce | | |
| croissant | Croissant | croissant, croissants | pièce | | |
| biscotte | Biscotte | biscotte, biscottes | pièce | | |
| tarte | Tarte | tarte, tartes | pièce | | « tarte aux pommes » se lit « tarte », pas « pomme ». |
| gateau | Gâteau | gâteau, gâteaux | pièce | | |
| biscuit | Biscuit | biscuit, biscuits | pièce | | Un paquet. |
| crepe | Crêpe | crêpe, crêpes | pièce | | |
| galette | Galette | galette, galettes | pièce | | « galette des rois », « galettes de riz ». |
| wrap | Wrap | wrap, wraps, tortilla, tortillas | pièce | | |
| pate-feuilletee | Pâte feuilletée | pâte feuilletée, pâtes feuilletées | pièce | | Plus long que « pâtes » (au poids). |
| pate-brisee | Pâte brisée | pâte brisée, pâtes brisées | pièce | | |
| pate-a-pizza | Pâte à pizza | pâte à pizza, pâtes à pizza | pièce | | |
| pizza | Pizza | pizza, pizzas | pièce | | |

### Épicerie

| id | nom affiché | formes | famille | lot | note |
|---|---|---|---|---|---|
| confiture | Confiture | confiture, confitures | pièce | | « confiture de fraises » se lit « confiture ». |
| miel | Miel | miel, miels | pièce | | ⚠ Un pot. Au poids ? |
| pate-a-tartiner | Pâte à tartiner | pâte à tartiner, pâtes à tartiner, nutella | pièce | | |
| cereale | Céréales | céréale, céréales, muesli, mueslis | pièce | | ⚠ Une boîte. Le muesli au poids ? |
| chocolat | Chocolat | chocolat, chocolats | pièce | | ⚠ Des tablettes. Au poids (« 200 g de chocolat ») ? « tablette de chocolat » se lit « chocolat ». |
| the | Thé | thé, thés, tisane, tisanes, infusion, infusions | pièce | | Une boîte. « thé glacé » est liquide. |
| capsule | Capsule | capsule, capsules, dosette, dosettes | pièce | | « capsules de café ». |
| sauce | Sauce | sauce, sauces | pièce | | « sauce tomate », « sauce bolognaise ». « sauce soja » est liquide. |
| ketchup | Ketchup | ketchup | pièce | | |
| mayonnaise | Mayonnaise | mayonnaise, mayo | pièce | | |
| moutarde | Moutarde | moutarde, moutardes | pièce | | |
| cornichon | Cornichon | cornichon, cornichons | pièce | | Un bocal. |
| conserve | Conserve | conserve, conserves | pièce | | |
| concentre-de-tomate | Concentré de tomate | concentré de tomate, concentrés de tomate, coulis de tomate | pièce | | « concentré » et « coulis » viennent en premier ; sans cette ligne, « tomate » (au poids) l'emporterait. |
| bouillon | Bouillon | bouillon, bouillons | pièce | | ⚠ Des cubes à la pièce. En brique : liquide ? |
| epice | Épice | épice, épices | pièce | | |
| poivre | Poivre | poivre | pièce | | |
| levure | Levure | levure, levures | pièce | | Des sachets. |
| chips | Chips | chips | pièce | | |
| compote | Compote | compote, compotes | pièce | | « compote de pommes » se lit « compote ». |
| puree | Purée | purée, purées | pièce | | ⚠ Des flocons en paquet. Fraîche au poids ? |
| ravioli | Ravioli | ravioli, raviolis | pièce | | Une boîte. |
| sardine | Sardine | sardine, sardines | pièce | | Une boîte. |
| thon | Thon | thon, thons | pièce | | ⚠ Des boîtes. Frais au poids ? |
| creme-de-marrons | Crème de marrons | crème de marrons | pièce | | Plus long que « crème » (liquide). |

### Boucherie, charcuterie, traiteur

| id | nom affiché | formes | famille | lot | note |
|---|---|---|---|---|---|
| saucisse | Saucisse | saucisse, saucisses, chipolata, chipolatas, knacki, knackis | pièce | | |
| merguez | Merguez | merguez | pièce | | |
| saucisson | Saucisson | saucisson, saucissons | pièce | | |
| chorizo | Chorizo | chorizo, chorizos | pièce | | ⚠ Au poids à la coupe ? |
| jambon | Jambon | jambon, jambons | pièce | | ⚠ Tranches ou paquets à la pièce, ou au poids à la coupe (« 200 g de jambon ») ? |
| bacon | Bacon | bacon | pièce | | ⚠ Un paquet. Au poids ? |
| steak | Steak | steak, steaks | pièce | | « steak haché ». |
| escalope | Escalope | escalope, escalopes | pièce | | ⚠ Au poids ? |
| cuisse-de-poulet | Cuisse de poulet | cuisse de poulet, cuisses de poulet | pièce | | Plus long que « cuisse » (inconnu) ; sans cette ligne, « poulet » (au poids) l'emporterait. |
| magret | Magret | magret, magrets | pièce | | |
| entrecote | Entrecôte | entrecôte, entrecôtes | pièce | | ⚠ Au poids ? |
| pate-de-campagne | Pâté de campagne | pâté de campagne, pâtés de campagne, pâté en croûte | pièce | | « pâté » seul se lit « pâtes » (Points d'attention). |
| rillettes | Rillettes | rillette, rillettes | pièce | | Un pot. |
| poisson-pane | Poisson pané | poisson pané, poissons panés | pièce | | Plus long que « poisson » (au poids). |

### Boissons

| id | nom affiché | formes | famille | lot | note |
|---|---|---|---|---|---|
| vin | Vin | vin, vins | pièce | | ⚠ Des bouteilles. Liquide (75 cl) ? |
| biere | Bière | bière, bières | pièce | | ⚠ Bouteilles ou canettes. Un lot (pack) plus tard (décision 25). |
| cidre | Cidre | cidre, cidres | pièce | | |
| champagne | Champagne | champagne, champagnes | pièce | | |
| rhum | Rhum | rhum, rhums | pièce | | |
| pastis | Pastis | pastis | pièce | | ⚠ Liquide ? « Pastis 51 » garde son nom : un nombre final reste dans le nom (FR-014). |

### Hygiène

| id | nom affiché | formes | famille | lot | note |
|---|---|---|---|---|---|
| papier-toilette | Papier toilette | papier toilette, papier hygiénique, pq | pièce | | Un paquet de rouleaux. |
| essuie-tout | Essuie-tout | essuie-tout, sopalin | pièce | | |
| mouchoir | Mouchoir | mouchoir, mouchoirs, kleenex | pièce | | |
| dentifrice | Dentifrice | dentifrice, dentifrices | pièce | | |
| brosse-a-dents | Brosse à dents | brosse à dents, brosses à dents | pièce | | |
| shampoing | Shampoing | shampoing, shampoings, shampooing, shampooings, après-shampoing | pièce | | |
| gel-douche | Gel douche | gel douche, gels douche | pièce | | |
| savon | Savon | savon, savons | pièce | | |
| deodorant | Déodorant | déodorant, déodorants, déo | pièce | | |
| coton | Coton | coton, cotons, coton-tige, cotons-tiges | pièce | | |
| serviette-hygienique | Serviette hygiénique | serviette hygiénique, serviettes hygiéniques | pièce | | |
| tampon | Tampon | tampon, tampons | pièce | | |
| couche | Couche | couche, couches | pièce | | |
| lingette | Lingette | lingette, lingettes | pièce | | |
| creme-solaire | Crème solaire | crème solaire, crèmes solaires | pièce | | Plus long que « crème » (liquide). |
| creme-hydratante | Crème hydratante | crème hydratante, crèmes hydratantes | pièce | | |

### Entretien

| id | nom affiché | formes | famille | lot | note |
|---|---|---|---|---|---|
| liquide-vaisselle | Liquide vaisselle | liquide vaisselle | pièce | | Une bouteille. |
| pastille | Pastilles lave-vaisselle | pastille, pastilles, tablette lave-vaisselle, tablettes lave-vaisselle | pièce | | |
| eponge | Éponge | éponge, éponges | pièce | | |
| sac | Sacs | sac, sacs | pièce | | « sacs poubelle », « sacs congélation ». |
| papier-aluminium | Papier aluminium | papier aluminium, papier alu, aluminium | pièce | | |
| film-alimentaire | Film alimentaire | film alimentaire, films alimentaires | pièce | | |
| papier-cuisson | Papier cuisson | papier cuisson | pièce | | |
| lessive | Lessive | lessive, lessives | pièce | | ⚠ Bidon à la pièce. Liquide en litres, ou poudre au poids ? |
| adoucissant | Adoucissant | adoucissant, adoucissants | pièce | | ⚠ Liquide ? |
| nettoyant | Nettoyant | nettoyant, nettoyants | pièce | | |
| produit | Produit | produit, produits | pièce | | « produit vaisselle », « produit ménager ». |
| pile | Pile | pile, piles | pièce | | |

### Animaux et bébé

| id | nom affiché | formes | famille | lot | note |
|---|---|---|---|---|---|
| patee | Pâtée | pâtée, pâtées | pièce | | Des boîtes. Les croquettes sont au poids. |
| petit-pot | Petit pot | petit pot, petits pots | pièce | | |
