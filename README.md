# Banyan

See and build a family tree, card by card. The app is available in English and French.

The banyan is a fig tree whose branches grow roots down to the ground that become
new trunks: it reconnects with itself, like a family over the long run.

> **En français** — Installez [Node.js](https://nodejs.org) (version 20 ou plus), puis
> double-cliquez sur `start.command` (Mac ; si le Mac refuse : clic droit > Ouvrir),
> `start.bat` (Windows) ou `start.sh` (Linux). Banyan s'ouvre dans le navigateur ; laissez
> la petite fenêtre ouverte pendant que vous travaillez. Tout est enregistré
> automatiquement dans le dossier `trees/`. L'app s'affiche en français si votre navigateur
> est en français ; le bouton **EN / FR** en haut change de langue.

## Using Banyan

You need [Node.js](https://nodejs.org) (version 20 or later) installed on the machine, once.

1. Clone this repository (or download it as a zip).
2. Double-click the start script:
   - **macOS**: `start.command` (if the Mac refuses, right-click > Open)
   - **Windows**: `start.bat`
   - **Linux**: `start.sh`

The browser opens on Banyan. Keep the script's small window open while you work;
close it to stop Banyan.

- **Drag**: move around · **wheel**: zoom
- **Hover a card** then **+**: add a parent, a sibling, a child or a partner
- **Link** in that menu: connect to someone already in the tree (cousin marriage, etc.)
- **Click** a card: its details · **double-click**: center it
- **Photo**: in the details panel, click the frame; or drop an image straight onto a
  card. It is cropped to a square automatically.
- **Main person** (gold border): the first person entered by default; change it from their details
- **Bottom right**: center on the main person · show the whole tree
- **Delete** asks no confirmation: "Undo" in the message, or Ctrl+Z, brings the person back
- **Ctrl+Z / Ctrl+Shift+Z**: undo / redo
- **Sun / moon** (top bar): light or dark theme; the system's by default, then the last one chosen
- **EN / FR** (top bar): language; the browser's by default, then the last one chosen
- **Tree name** (top): click it to rename; the arrow next to it lists your trees and lets
  you create, import, export or delete one

### Your data

Everything is saved automatically, on every change: there's nothing to save by hand.
Each tree is a file in the project's **`trees/`** folder, and all photos are in a
single file, `trees/photos.jsonl`.

- `trees/.backups/`: one copy of each tree per day, just in case.
- `trees/.trash/`: deleted trees; nothing is ever permanently erased.
- The `trees/` folder is ignored by git: your family data doesn't end up in the
  repository by accident. To pass a tree on, use "Export this tree" (the exported
  file contains its photos), then "Import a file" on the other side.
- Earlier versions used an `arbres/` folder: it is moved into `trees/` automatically
  on startup.

### Storage format

- `trees/<id>.json`: one tree (people and families). A person with a photo only keeps
  the photo's id (`"photo": "a9839f…"`).
- `trees/photos.jsonl`: all photos, one per line (`{ id, type, data }`, image in
  base64). The id is derived from the image content: a given photo is stored only once.
  Lines are only ever appended, never rewritten, so renaming someone doesn't touch the
  photos and an interruption can only damage a single line. Removing a photo from a
  person doesn't erase it from the file.

## Principles

- **Tolerant of the unknown**: only gender is required (male, female or non-binary, the
  latter offered more discreetly). A person without a name shows as a dashed card with a "?".
- **No stored "sibling" links**: we store families (0 to 2 parents, N children), like
  GEDCOM. Siblings and partners are derived from them.
- **Endogamy and pedigree collapse**: each person exists only once, and loops can be
  closed (link to an existing person, or merge two duplicate records). The app only
  refuses the impossible: being your own ancestor, or having two sets of parents.
- **One row per generation**: each child sits under their parents, partners stay side
  by side, and cards on a row never overlap.

## Development

```bash
npm install
npm run dev     # development server (also saves to trees/)
npm run build   # regenerates banyan.html, to be committed: it's what the scripts serve
npm start       # starts Banyan the way the start scripts do
```

Code: `src/model.ts` (data and rules), `src/layout.ts` (generations and placement),
`src/board.ts` (cards, links, panning and zoom), `src/storage.ts` (autosave),
`src/i18n.ts` (English and French texts), `src/icons.ts` ([Lucide](https://lucide.dev) icons),
`src/main.ts` (UI), `server/` (dependency-free local server, storage API).

Code and comments are in English; every user-facing string goes through `t()` in
`src/i18n.ts`. To add a language, add a dictionary there.
