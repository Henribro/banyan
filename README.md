# Banyan

See and build a family tree, card by card. The app is available in English and French.

The banyan is a fig tree whose branches grow roots down to the ground that become
new trunks: it reconnects with itself, like a family over the long run.

> **En français** — Téléchargez le fichier de votre système dans les
> [Releases](https://github.com/Henribro/banyan/releases/latest), décompressez-le et
> double-cliquez sur **Banyan** : rien d'autre à installer. Banyan s'ouvre dans le
> navigateur ; laissez la petite fenêtre ouverte pendant que vous travaillez. Au premier
> lancement sur Mac : Réglages Système → Confidentialité et sécurité → **Ouvrir quand même**.
> Tout est enregistré automatiquement (menu ☰ → Mes arbres → Ouvrir le dossier de mes arbres). L'app s'affiche en français si votre navigateur
> est en français ; le menu **☰** en haut à gauche permet de changer de langue.

## Using Banyan

**Download the app** for your system from the
[latest release](https://github.com/Henribro/banyan/releases/latest), unzip it and
double-click **Banyan**. Nothing else to install: it's a single file with everything inside.

| System | File |
|---|---|
| Mac (Apple Silicon) | `banyan-macos-arm64.zip` |
| Mac (Intel) | `banyan-macos-x64.zip` |
| Windows | `banyan-windows-x64.zip` |
| Linux | `banyan-linux-x64.tar.gz` |

The browser opens on Banyan. Keep the small window open while you work; close it to stop
Banyan. The app isn't signed with a paid certificate, so on first launch:
- **macOS**: System Settings → Privacy & Security → **Open Anyway** (once);
- **Windows**: SmartScreen → **More info → Run anyway**.

**Or run it from the source**, with [Node.js](https://nodejs.org) 20+ installed: clone this
repository and double-click `start.command` (macOS), `start.bat` (Windows) or `start.sh` (Linux).

- **Drag**: move around · **wheel**: zoom
- **Hover a card** then **+**: add a parent, a sibling, a child or a partner
- **Link** in that menu: connect to someone already in the tree (cousin marriage, etc.)
- **Click** a card: its details · **double-click**: center it
- **Photo**: in the details panel, click the frame; or drop an image straight onto a
  card. It is cropped to a square automatically.
- **Details panel**: each list (parents, partners, children, siblings) has quick buttons to
  add one (♂ ♀ non-binary) or link someone already in the tree
- **To check** (switch in the details): flags a person whose information needs confirming;
  an orange flag shows on their card, and ☰ → To check lists them all
- **Main person** (gold border): the first person entered by default; change it from their details
- **Bottom right**: direct ancestors only (hides the siblings and their families) · center on
  the main person · show the whole tree
- **Generations**: one row per generation, with its range of birth years on the left. Rows come
  from the family links; separate trees in one file are aligned using birth years
- **Delete** asks no confirmation: "Undo" in the message, or Ctrl+Z, brings the person back
- **Ctrl+Z / Ctrl+Shift+Z**: undo / redo
- **Tree name** (top): click it to rename
- **☰ menu** (top left):
  - **My trees**: switch tree, create, import, export or delete one
  - **To check**: the flagged people, click one to go to them
  - **Couples**: woman on the left (default), man on the left, or whatever crosses the fewest lines
  - **Direct ancestors only**: same as the bottom-right button
  - **Language**: French or English; the browser's by default, then the last one chosen
  - **Dark theme**: on or off; the system's by default, then the last one chosen

### Your data

Everything is saved automatically, on every change: there's nothing to save by hand.
Each tree is a file in the data folder, and all photos are in a single file, `photos.jsonl`.
Menu ☰ → My trees → **Open my trees folder** shows it.

- Downloaded app: `~/Library/Application Support/Banyan` (macOS), `%APPDATA%\Banyan`
  (Windows), `~/.local/share/banyan` (Linux).
- Run from the source: the `trees/` folder of the repository.
- To use another folder: set the `BANYAN_DATA` environment variable.

- `.backups/`: one copy of each tree per day, just in case.
- `.trash/`: deleted trees; nothing is ever permanently erased.
- The repository's `trees/` folder is ignored by git: your family data doesn't end up in the
  repository by accident. To pass a tree on, use "Export this tree" (the exported
  file contains its photos), then "Import a file" on the other side.
- Earlier versions used an `arbres/` folder: it is moved into `trees/` automatically
  on startup.

### Storage format

- `<id>.json`: one tree (people and families). A person with a photo only keeps
  the photo's id (`"photo": "a9839f…"`).
- `photos.jsonl`: all photos, one per line (`{ id, type, data }`, image in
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
npm run app     # builds the single executable for this system, in release/
```

Releases: pushing a tag (`git tag v0.2.0 && git push origin v0.2.0`) makes the
[Release workflow](.github/workflows/release.yml) build the executables on macOS, Windows
and Linux and publish them. They are Node
[single executable applications](https://nodejs.org/api/single-executable-applications.html):
the Node runtime, the server and `banyan.html` in one file
([scripts/build-app.mjs](scripts/build-app.mjs)).

Code: `src/model.ts` (data and rules), `src/layout.ts` (generations and placement),
`src/board.ts` (cards, links, panning and zoom), `src/storage.ts` (autosave),
`src/i18n.ts` (English and French texts), `src/icons.ts` ([Lucide](https://lucide.dev) icons),
`src/main.ts` (UI), `server/` (dependency-free local server, storage API).

Code and comments are in English; every user-facing string goes through `t()` in
`src/i18n.ts`. To add a language, add a dictionary there.
