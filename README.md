# Banyan

Visualiser et construire un arbre généalogique, carte par carte.

Le banyan est un figuier dont les branches redescendent prendre racine et deviennent
de nouveaux troncs : il se reconnecte à lui-même, comme une famille sur le temps long.

## Utiliser Banyan

Il faut [Node.js](https://nodejs.org) (version 20 ou plus) installé sur la machine, une fois pour toutes.

1. Clonez ce dépôt (ou téléchargez-le en zip).
2. Double-cliquez sur le script de démarrage :
   - **macOS** : `demarrer.command` (si le Mac refuse, clic droit > Ouvrir)
   - **Windows** : `demarrer.bat`
   - **Linux** : `demarrer.sh`

Le navigateur s'ouvre sur Banyan. Laissez la petite fenêtre du script ouverte pendant
que vous travaillez ; fermez-la pour arrêter Banyan.

- **Glisser** : se déplacer · **molette** : zoomer
- **Survoler une carte** puis **+** : ajouter un parent, un frère ou une sœur, un enfant ou un conjoint
- **Lien** dans ce menu : relier à une personne déjà présente (mariage entre cousins, etc.)
- **Clic** sur une carte : la fiche · **double-clic** : la centrer
- **Photo** : dans la fiche, cliquez sur le cadre ; ou déposez une image
  directement sur une carte. Elle est recadrée en carré automatiquement.
- **Personne principale** (liseré doré) : par défaut la première entrée ; à changer depuis la fiche
- **En bas à droite** : centrer sur la personne principale · voir tout l'arbre
- **Supprimer** se fait sans confirmation : « Annuler » dans le message, ou Ctrl+Z, la fait revenir
- **Ctrl+Z / Ctrl+Maj+Z** : annuler / rétablir
- **Soleil / lune** (barre du haut) : thème clair ou sombre ; par défaut celui du système, puis le dernier choisi
- **Nom de l'arbre** (en haut) : cliquez dessus pour le renommer ; la flèche à côté
  liste vos arbres et permet d'en créer, d'importer, d'exporter ou de supprimer

### Vos données

Tout est enregistré automatiquement, à chaque modification : il n'y a rien à sauvegarder.
Chaque arbre est un fichier dans le dossier **`arbres/`** du projet, et toutes les
photos sont dans un seul fichier, `arbres/photos.jsonl`.

- `arbres/.sauvegardes/` : une copie de chaque arbre par jour, au cas où.
- `arbres/.corbeille/` : les arbres supprimés ; rien n'est jamais effacé pour de bon.
- Le dossier `arbres/` est ignoré par git : vos données familiales ne finissent pas
  dans le dépôt par accident. Pour transmettre un arbre, utilisez « Exporter cet arbre »
  (le fichier exporté contient ses photos) puis « Importer un fichier » de l'autre côté.

### Format de stockage

- `arbres/<id>.json` : un arbre (personnes et familles). Une personne avec photo garde
  seulement l'identifiant de sa photo (`"photo": "a9839f…"`).
- `arbres/photos.jsonl` : toutes les photos, une par ligne (`{ id, type, data }`, image
  en base64). L'identifiant est tiré du contenu de l'image : une même photo n'est
  stockée qu'une fois. On ne fait qu'ajouter des lignes à la fin, jamais réécrire,
  donc modifier un nom ne touche pas aux photos et une coupure ne peut abîmer qu'une
  seule ligne. Retirer une photo d'une fiche ne l'efface pas du fichier.

## Principes

- **Tolérant à l'inconnu** : seul le genre est obligatoire (homme, femme ou non binaire,
  ce dernier proposé de façon plus discrète). Une personne sans nom
  apparaît en carte pointillée, avec un « ? ».
- **Pas de liens « frère » stockés** : on stocke des familles (0 à 2 parents, N enfants),
  comme GEDCOM. Frères, sœurs et conjoints s'en déduisent.
- **Endogamie et implexe** : une personne n'existe qu'une fois, et on peut refermer les
  boucles (relier à une personne existante, ou fusionner deux fiches en doublon).
  L'app refuse seulement l'impossible : être son propre ancêtre, ou avoir deux couples
  de parents.
- **Une ligne par génération** : chaque enfant se place sous ses parents, les conjoints
  restent côte à côte, et les cartes d'une même ligne ne se chevauchent jamais.

## Développer

```bash
npm install
npm run dev     # serveur de développement (enregistre aussi dans arbres/)
npm run build   # régénère banyan.html, à committer : c'est lui que servent les scripts
npm start       # lance Banyan comme le font les scripts de démarrage
```

Code : `src/model.ts` (données et règles), `src/layout.ts` (générations et placement),
`src/board.ts` (cartes, liens, déplacement et zoom), `src/storage.ts` (sauvegarde
automatique), `src/icons.ts` (icônes [Lucide](https://lucide.dev)), `src/main.ts` (interface),
`server/` (serveur local sans dépendance, API de stockage).
