import './style.css';
import * as M from './model';
import { Board } from './board';
import * as S from './storage';
import { sampleTree } from './sample';
import { hydrateIcons, icon } from './icons';
import { avatar } from './avatar';

// ------------------------------------------------------------ Petits outils DOM

type Child = Node | string | null | undefined | false;
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Record<string, unknown> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined) continue;
    if (k === 'class') el.className = String(v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v as EventListener);
    else (el as unknown as Record<string, unknown>)[k] = v;
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}
const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector(sel) as T;

const panel = $('#panel');
const menu = $('#menu');
const banner = $('#banner');
const toastEl = $('#toast');

let toastTimer = 0;
function toast(msg: string, error = false, action?: { label: string; run: () => void }): void {
  toastEl.replaceChildren(msg);
  if (action) {
    toastEl.append(
      h('button', { onclick: () => ((toastEl.hidden = true), action.run()) }, action.label),
    );
  }
  toastEl.classList.toggle('error', error);
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toastEl.hidden = true), error || action ? 5000 : 2500);
}

// ------------------------------------------------------------------- État

let tree = M.emptyTree();
// L'arbre ouvert. Il n'existe sur le disque qu'à partir de sa première personne.
let treeId: string | null = null;
// Le nom vit hors de l'historique : annuler une modification ne le fait pas oublier.
let treeName = '';
let trees: S.TreeInfo[] = [];
const saver = new S.AutoSaver();
let selected: string | null = null;
let undoStack: M.Tree[] = [];
let redoStack: M.Tree[] = [];
let pick: { onPick: (id: string) => void } | null = null;

const name = (id: string) => M.displayName(tree.people[id]);

const board = new Board($('#viewport'), {
  plus: (id, button) => openMenu(id, button),
  photo: (id, file) => void setPhoto(id, file),
  click: (id) => onNodeClick(id),
  dblclick: (id) => board.focus(id),
  background: () => {
    if (!pick) select(null);
  },
});

/** Affiche un nouvel état de l'arbre (sans toucher à l'historique). */
function show(next: M.Tree, anchor?: string): void {
  tree = next;
  if (selected && !tree.people[selected]) selected = null;
  board.setTree(tree, anchor);
  board.setSelected(selected);
  board.setMain(M.mainPerson(tree));
  if (softPanel) refreshPanelHead();
  else renderPanel();
  renderToolbar();
  $('#empty').hidden = Object.keys(tree.people).length > 0;
}

const DEFAULT_NAME = 'Mon arbre';
function uniqueName(base: string): string {
  const taken = new Set(trees.filter((t) => t.id !== treeId).map((t) => t.name));
  let n = base;
  for (let i = 2; taken.has(n); i++) n = `${base} ${i}`;
  return n;
}

/** Enregistrement automatique, invisible. */
function persist(): void {
  if (!treeId) {
    if (!Object.keys(tree.people).length) return; // un arbre vide n'est pas encore un arbre
    treeId = S.newTreeId();
    treeName ||= uniqueName(DEFAULT_NAME);
    renderToolbar();
  }
  saver.schedule(treeId, { ...tree, name: treeName });
}

/** Applique une modification : historique, autosauvegarde, rendu. */
function commit(next: M.Tree, anchor?: string): void {
  undoStack.push(tree);
  if (undoStack.length > 200) undoStack.shift();
  redoStack = [];
  show(next, anchor);
  persist();
}

/** Lance une opération ; une erreur métier devient un message, l'arbre reste intact. */
function run(op: () => M.OpResult, anchor?: string): string | undefined {
  try {
    const r = op();
    commit(r.tree, anchor);
    return r.created ?? anchor;
  } catch (e) {
    if (e instanceof M.TreeError) {
      toast(e.message, true);
      return undefined;
    }
    throw e;
  }
}

/** Affiche un autre arbre (l'historique repart de zéro). */
function openTree(t: M.Tree, id: string | null, name = t.name ?? ''): void {
  undoStack = [];
  redoStack = [];
  treeId = id;
  treeName = name;
  selected = null;
  closeMenu();
  cancelPick();
  tree = t;
  board.load(t);
  show(t);
}

function undo(): void {
  const prev = undoStack.pop();
  if (!prev) return;
  redoStack.push(tree);
  show(prev);
  persist();
}
function redo(): void {
  const next = redoStack.pop();
  if (!next) return;
  undoStack.push(tree);
  show(next);
  persist();
}

function select(id: string | null, focusFirstField = false): void {
  selected = id;
  board.setSelected(id);
  renderPanel();
  if (focusFirstField) panel.querySelector<HTMLInputElement>('[data-key="firstName"]')?.focus();
}

// ------------------------------------------------------------ Menu d'ajout

const RELATIONS: { rel: M.Relation; label: string; m: string; f: string; x: string; word: string }[] = [
  { rel: 'parent', label: 'Parent', m: 'Père', f: 'Mère', x: 'Parent non binaire', word: 'parent' },
  { rel: 'sibling', label: 'Frère / sœur', m: 'Frère', f: 'Sœur', x: 'Adelphe non binaire', word: 'frère ou sœur' },
  { rel: 'child', label: 'Enfant', m: 'Fils', f: 'Fille', x: 'Enfant non binaire', word: 'enfant' },
  { rel: 'spouse', label: 'Conjoint·e', m: 'Conjoint', f: 'Conjointe', x: 'Conjoint·e non binaire', word: 'conjoint·e' },
];
type What = M.Sex | 'link';

let menuFor: string | null = null;
let menuAnchor: HTMLElement | null = null;

function openMenu(id: string, anchor: HTMLElement | null = menuAnchor): void {
  menuFor = id;
  menuAnchor = anchor;
  const full = M.parentsOf(tree, id).length >= 2;
  menu.replaceChildren(
    h('div', { class: 'menu-title' }, 'Ajouter à ', h('b', {}, name(id))),
    ...RELATIONS.map((r) => {
      const disabled = r.rel === 'parent' && full;
      return h(
        'div',
        { class: 'menu-row' + (disabled ? ' disabled' : '') },
        h('span', { class: 'label' }, r.label),
        h('button', { class: 'm', disabled, onclick: () => choose(id, r.rel, 'M') }, r.m),
        h('button', { class: 'f', disabled, onclick: () => choose(id, r.rel, 'F') }, r.f),
        h('button', { class: 'x', disabled, title: r.x, onclick: () => choose(id, r.rel, 'X') }, icon('nonBinary', 14)),
        h(
          'button',
          { disabled, title: 'Relier à une personne déjà présente dans l’arbre', onclick: () => choose(id, r.rel, 'link') },
          icon('link', 15),
        ),
      );
    }),
  );
  const rect = anchor?.getBoundingClientRect() ?? new DOMRect(innerWidth / 2, innerHeight / 2);
  menu.hidden = false;
  const x = Math.min(rect.left, innerWidth - menu.offsetWidth - 10);
  const y = Math.min(rect.top, innerHeight - menu.offsetHeight - 10);
  menu.style.left = `${Math.max(10, x)}px`;
  menu.style.top = `${Math.max(10, y)}px`;
}

function closeMenu(): void {
  menu.hidden = true;
  menuFor = null;
}

function choose(id: string, rel: M.Relation, what: What, unionId?: string): void {
  if (rel === 'child' && unionId === undefined) {
    const choices = M.childUnionChoices(tree, id);
    if (choices) return showUnionChoices(id, what, choices);
  }
  closeMenu();
  const word = RELATIONS.find((r) => r.rel === rel)!.word;
  if (what === 'link') {
    startPick(`Cliquez sur la personne à relier comme ${word} de ${name(id)}`, (target) => {
      if (run(() => M.addRelative(tree, id, rel, { existing: target }, unionId), id)) select(target);
    });
    return;
  }
  const created = run(() => M.addRelative(tree, id, rel, what, unionId), id);
  if (created) select(created, true);
}

function showUnionChoices(id: string, what: What, choices: M.UnionChoice[]): void {
  menu.replaceChildren(
    h('div', { class: 'menu-title' }, 'Enfant de ', h('b', {}, name(id)), '…'),
    h(
      'div',
      { class: 'menu-choices' },
      ...choices.map((c) => h('button', { onclick: () => choose(id, 'child', what, c.id) }, c.label)),
      h('button', { class: 'with-icon', onclick: () => openMenu(id) }, icon('back', 15), 'Retour'),
    ),
  );
}

document.addEventListener('pointerdown', (e) => {
  if (!menu.hidden && !menu.contains(e.target as Node)) closeMenu();
});

// ------------------------------------------- Mode « cliquez sur une personne »

function startPick(label: string, onPick: (id: string) => void): void {
  pick = { onPick };
  banner.replaceChildren(h('span', {}, label), h('button', { onclick: cancelPick }, 'Annuler (Échap)'));
  banner.hidden = false;
  document.body.classList.add('picking');
}
function cancelPick(): void {
  pick = null;
  banner.hidden = true;
  document.body.classList.remove('picking');
}
function onNodeClick(id: string): void {
  closeMenu();
  if (pick) {
    const p = pick;
    cancelPick();
    p.onPick(id);
    return;
  }
  select(id);
}

// ---------------------------------------------------------- Panneau latéral

function edit(id: string, patch: Partial<Omit<M.Person, 'id'>>): void {
  run(() => M.updatePerson(tree, id, patch));
}

// Saisie dans un champ de la fiche : on enregistre sans reconstruire la fiche,
// sinon le champ suivant (Tab) disparaîtrait sous le curseur.
let softPanel = false;
function editField(id: string, patch: Partial<Omit<M.Person, 'id'>>): void {
  softPanel = true;
  try {
    edit(id, patch);
  } finally {
    softPanel = false;
  }
}

/** Met à jour l'en-tête de la fiche (nom, dates) sans toucher aux champs. */
function refreshPanelHead(): void {
  const p = selected ? tree.people[selected] : undefined;
  if (!p || panel.hidden) return renderPanel();
  panel.querySelector('.panel-head .name')!.textContent = M.displayName(p);
  panel.querySelector('.panel-head .sub')!.textContent = M.lifespan(p) || 'Dates inconnues';
}

/** Recadre, envoie au fichier de photos, puis rattache la photo à la personne. */
async function setPhoto(id: string, file: Blob): Promise<void> {
  try {
    const photo = await S.uploadPhoto(await S.prepareImage(file));
    if (tree.people[id]) edit(id, { photo });
  } catch (e) {
    toast(e instanceof M.TreeError ? e.message : `Impossible d'ajouter la photo : ${(e as Error).message}`, true);
  }
}

function pickPhoto(id: string): void {
  const input = h('input', { type: 'file', accept: 'image/*' });
  input.addEventListener('change', () => {
    const f = input.files?.[0];
    if (f) void setPhoto(id, f);
  });
  input.click();
}

/** Grande photo de la fiche : un clic pour choisir, ou glisser-déposer une image. */
function photoBox(p: M.Person): HTMLElement {
  const box = h(
    'div',
    { class: 'photo-box', title: p.photo ? 'Changer la photo' : 'Ajouter une photo (cliquez ou déposez une image)' },
    avatar(p, 64),
    h('div', { class: 'hover' }, icon('addPhoto', 22)),
  );
  box.addEventListener('click', () => pickPhoto(p.id));
  box.addEventListener('dragover', (e) => {
    e.preventDefault();
    box.classList.add('drop');
  });
  box.addEventListener('dragleave', () => box.classList.remove('drop'));
  box.addEventListener('drop', (e) => {
    e.preventDefault();
    box.classList.remove('drop');
    const f = e.dataTransfer?.files[0];
    if (f) void setPhoto(p.id, f);
  });
  return box;
}

function renderPanel(): void {
  const open = !!selected && !!tree.people[selected];
  panel.hidden = !open;
  document.body.classList.toggle('panel-open', open);
  if (!selected || !open) return;
  const id = selected;
  const p = tree.people[id];
  const active = (document.activeElement as HTMLElement | null)?.dataset?.key;

  const field = (key: M.PersonField, label: string, placeholder = '') =>
    h(
      'label',
      { class: 'field' },
      h('span', {}, label),
      h('input', {
        value: p[key] ?? '',
        placeholder,
        dataset: { key },
        onchange: (e: Event) => editField(id, { [key]: (e.target as HTMLInputElement).value.trim() }),
      }),
    );
  const chips = (title: string, ids: string[]) =>
    ids.length
      ? h(
          'div',
          { class: 'rel' },
          h('h4', {}, title),
          h(
            'div',
            { class: 'chips' },
            ...ids.map((r) =>
              h(
                'button',
                {
                  class: `chip ${tree.people[r].sex}`,
                  onclick: () => {
                    select(r);
                    board.focus(r);
                  },
                },
                name(r),
              ),
            ),
          ),
        )
      : null;

  panel.replaceChildren(
    h(
      'div',
      { class: 'panel-head' },
      photoBox(p),
      h(
        'div',
        { class: 'title' },
        h('div', { class: 'name' }, M.displayName(p)),
        h('div', { class: 'sub' }, M.lifespan(p) || 'Dates inconnues'),
        M.mainPerson(tree) === id ? h('div', { class: 'main-badge with-icon' }, icon('star', 13), 'Personne principale') : null,
        h(
          'div',
          { class: 'photo-actions' },
          p.photo
            ? h('button', { class: 'with-icon', onclick: () => edit(id, { photo: '' }) }, icon('removePhoto', 14), 'Retirer')
            : null,
        ),
      ),
      h('button', { class: 'icon', title: 'Fermer (Échap)', onclick: () => select(null) }, icon('close')),
    ),
    h(
      'div',
      { class: 'sex-toggle' },
      ...(['M', 'F', 'X'] as M.Sex[]).map((s) =>
        h(
          'button',
          {
            class: `${s === 'X' ? 'nb' : ''} ${s === p.sex ? `on ${s}` : ''}`,
            title: s === 'X' ? 'Non binaire' : undefined,
            onclick: () => s !== p.sex && edit(id, { sex: s }),
          },
          s === 'M' ? 'Homme' : s === 'F' ? 'Femme' : icon('nonBinary', 16),
        ),
      ),
    ),
    h(
      'div',
      { class: 'grid' },
      field('firstName', 'Prénom(s)'),
      field('lastName', 'Nom'),
      field('birthDate', 'Naissance', 'ex. 1850, vers 1850'),
      field('birthPlace', 'Lieu de naissance'),
      field('deathDate', 'Décès'),
      field('deathPlace', 'Lieu de décès'),
    ),
    h(
      'label',
      { class: 'field' },
      h('span', {}, 'Notes'),
      h('textarea', {
        value: p.notes ?? '',
        rows: 4,
        dataset: { key: 'notes' },
        onchange: (e: Event) => editField(id, { notes: (e.target as HTMLTextAreaElement).value.trim() }),
      }),
    ),
    ...[
      chips('Parents', M.parentsOf(tree, id)),
      chips('Conjoint·e·s', M.spousesOf(tree, id)),
      chips('Enfants', M.childrenOf(tree, id)),
      chips('Frères et sœurs', M.siblingsOf(tree, id)),
    ].filter((c): c is HTMLDivElement => c !== null),
    h(
      'div',
      { class: 'actions' },
      h('button', { class: 'with-icon', onclick: () => board.focus(id) }, icon('center', 15), 'Centrer'),
      M.mainPerson(tree) === id
        ? null
        : h(
            'button',
            {
              class: 'with-icon',
              title: 'Le bouton en bas à droite recentre sur elle ; liseré doré sur sa carte',
              onclick: () => run(() => M.setMainPerson(tree, id), id),
            },
            icon('star', 15),
            'Personne principale',
          ),
      h(
        'button',
        {
          class: 'with-icon',
          title: 'Quand deux fiches désignent en fait la même personne',
          onclick: () =>
            startPick(`Cliquez sur le doublon de ${name(id)} : ses informations seront fusionnées dans cette fiche`, (other) => {
              if (run(() => M.mergePeople(tree, id, other), id)) toast('Fiches fusionnées');
            }),
        },
        icon('merge', 15),
        'Fusionner…',
      ),
      h(
        'button',
        {
          class: 'danger with-icon',
          // Pas de confirmation : Ctrl+Z (ou « Annuler » dans le message) rétablit tout.
          onclick: () => {
            const who = name(id);
            run(() => M.removePerson(tree, id));
            if (!tree.people[id]) {
              toast(who === '?' ? 'Personne supprimée' : `${who} supprimé·e`, false, { label: 'Annuler', run: undo });
            }
          },
        },
        icon('trash', 15),
        'Supprimer',
      ),
    ),
  );
  if (active) panel.querySelector<HTMLElement>(`[data-key="${active}"]`)?.focus();
}

// ------------------------------------------------------------ Barre d'outils

const nameInput = $<HTMLInputElement>('#tree-name');
const treesMenu = $('#trees-menu');
const statusEl = $('#status');

function renderToolbar(): void {
  nameInput.value = treeName;
  nameInput.placeholder = treeId ? DEFAULT_NAME : 'Nouvel arbre';
  $<HTMLButtonElement>('[data-act="undo"]').disabled = !undoStack.length;
  $<HTMLButtonElement>('[data-act="redo"]').disabled = !redoStack.length;
}

nameInput.addEventListener('change', () => {
  treeName = nameInput.value.trim() || (treeId ? uniqueName(DEFAULT_NAME) : '');
  renderToolbar();
  persist();
});
nameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') nameInput.blur();
});

// Discret quand tout va bien ; visible seulement si l'enregistrement échoue.
let lastStatus: S.SaveStatus = 'saved';
saver.onStatus = (st) => {
  statusEl.className = st;
  statusEl.replaceChildren(icon(st === 'saving' ? 'loader' : st === 'saved' ? 'check' : 'offline', 15));
  statusEl.title =
    st === 'saving' ? 'Enregistrement…' : st === 'saved' ? 'Enregistré' : 'Enregistrement impossible : Banyan est-il toujours lancé ?';
  if (st === 'error' && lastStatus !== 'error') toast("Impossible d'enregistrer : la fenêtre de Banyan a-t-elle été fermée ? Nouvel essai en cours…", true);
  if (st === 'saved' && lastStatus === 'error') toast('Enregistrement rétabli');
  lastStatus = st;
};

async function refreshTrees(): Promise<void> {
  trees = await S.listTrees();
}

async function switchTo(id: string): Promise<void> {
  await saver.flush();
  try {
    openTree(await S.loadTree(id), id);
  } catch (e) {
    toast(`Impossible d'ouvrir cet arbre : ${(e as Error).message}`, true);
  }
}

async function newTree(): Promise<void> {
  await saver.flush();
  openTree(M.emptyTree(), null, '');
}

/** Crée un nouvel arbre à partir d'un contenu existant (exemple, import). */
async function adopt(t: M.Tree, name: string): Promise<void> {
  await saver.flush();
  await refreshTrees();
  openTree(t, S.newTreeId(), '');
  treeName = uniqueName(name);
  renderToolbar();
  persist();
}

async function deleteCurrent(): Promise<void> {
  const label = treeName || 'cet arbre';
  if (!confirm(`Supprimer « ${label} » ? Il sera rangé dans la corbeille de Banyan (dossier arbres/.corbeille).`)) return;
  await saver.flush();
  if (treeId) await S.deleteTree(treeId);
  await refreshTrees();
  if (trees.length) await switchTo(trees[0].id);
  else await newTree();
}

async function importFile(): Promise<void> {
  try {
    const r = await S.importTree();
    if (r) await adopt(r.tree, r.tree.name || r.fileName.replace(/(\.banyan)?\.json$/i, ''));
  } catch (e) {
    toast((e as Error).message, true);
  }
}

function closeTreesMenu(): void {
  treesMenu.hidden = true;
}

async function openTreesMenu(anchor: HTMLElement): Promise<void> {
  await saver.flush();
  await refreshTrees();
  const people = (n: number) => `${n} personne${n > 1 ? 's' : ''}`;
  const item = (ic: Parameters<typeof icon>[0], label: string, fn: () => void, cls = '') =>
    h('button', { class: `item ${cls}`, onclick: () => (closeTreesMenu(), fn()) }, icon(ic, 15), label);
  treesMenu.replaceChildren(
    ...[
    h('div', { class: 'menu-title' }, 'Mes arbres'),
    ...trees.map((t) =>
      h(
        'button',
        { class: 'item tree' + (t.id === treeId ? ' current' : ''), onclick: () => (closeTreesMenu(), void switchTo(t.id)) },
        t.id === treeId ? icon('check', 15) : h('span', { class: 'ic-space' }),
        h('span', { class: 'tname' }, t.name),
        h('span', { class: 'count' }, people(t.people)),
      ),
    ),
    trees.length ? h('div', { class: 'sep-h' }) : null,
    item('newTree', 'Nouvel arbre', () => void newTree()),
    item('import', 'Importer un fichier…', () => void importFile()),
    treeId ? item('export', 'Exporter cet arbre', () => S.exportTree({ ...tree, name: treeName })) : null,
    treeId ? item('trash', 'Supprimer cet arbre', () => void deleteCurrent(), 'danger') : null,
    ].filter((x) => x !== null),
  );
  const r = anchor.getBoundingClientRect();
  treesMenu.style.left = `${r.left}px`;
  treesMenu.style.top = `${r.bottom + 8}px`;
  treesMenu.hidden = false;
}

document.addEventListener('pointerdown', (e) => {
  const t = e.target as Node;
  if (!treesMenu.hidden && !treesMenu.contains(t) && !$('#trees-btn').contains(t)) closeTreesMenu();
});
$('#trees-btn').addEventListener('click', (e) => {
  if (treesMenu.hidden) void openTreesMenu(e.currentTarget as HTMLElement);
  else closeTreesMenu();
});

// ------------------------------------------------------------------- Thème

const themeBtn = $('#theme-btn');
function renderTheme(): void {
  const light = document.documentElement.dataset.theme === 'light';
  themeBtn.replaceChildren(icon(light ? 'moon' : 'sun', 16));
  themeBtn.title = light ? 'Passer au thème sombre' : 'Passer au thème clair';
}
function toggleTheme(): void {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  // Bascule nette : sans transitions, pas d'instant où texte et fond sont mal assortis.
  document.documentElement.classList.add('no-transition');
  document.documentElement.dataset.theme = next;
  requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.remove('no-transition')));
  try {
    localStorage.setItem('banyan.theme', next);
  } catch {
    /* navigation privée : le choix ne sera simplement pas retenu */
  }
  renderTheme();
}
renderTheme();

const actions: Record<string, () => void> = {
  undo,
  redo,
  theme: toggleTheme,
  fit: () => board.fit(),
  focusMain: () => {
    const id = M.mainPerson(tree);
    if (id) board.focus(id, 1);
  },
  import: () => void importFile(),
  sample: () => void adopt(sampleTree(), 'Exemple'),
};
document.querySelectorAll<HTMLElement>('[data-act]').forEach((b) =>
  b.addEventListener('click', () => actions[b.dataset.act!]()),
);
document.querySelectorAll<HTMLElement>('[data-start]').forEach((b) =>
  b.addEventListener('click', () => {
    const id = run(() => M.createRoot(tree, b.dataset.start as M.Sex));
    if (id) select(id, true);
  }),
);

// ------------------------------------------------------------------ Clavier

document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  const typing = (e.target as HTMLElement).matches('input, textarea');
  if (mod && e.key.toLowerCase() === 's') {
    e.preventDefault(); // tout est déjà enregistré automatiquement
    void saver.flush();
  } else if (mod && !typing && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
  } else if (mod && !typing && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    redo();
  } else if (e.key === 'Escape') {
    if (pick) cancelPick();
    else if (!menu.hidden) closeMenu();
    else if (!treesMenu.hidden) closeTreesMenu();
    else if (typing) (e.target as HTMLElement).blur();
    else select(null);
  }
});

// ---------------------------------------------------------------- Démarrage

addEventListener('pagehide', () => saver.flushOnExit());
// Une image lâchée à côté d'une carte ne doit pas remplacer la page par l'image.
for (const t of ['dragover', 'drop']) addEventListener(t, (e) => e.preventDefault());

function showOffline(): void {
  $('#toolbar').classList.add('offline');
  $('#empty').replaceChildren(
    h('h1', {}, 'Banyan'),
    h(
      'p',
      {},
      'Banyan doit être lancé avec son script de démarrage pour pouvoir enregistrer vos arbres : ',
      h('b', {}, 'demarrer.command'),
      ' (Mac), ',
      h('b', {}, 'demarrer.bat'),
      ' (Windows) ou ',
      h('b', {}, 'demarrer.sh'),
      ' (Linux), dans le dossier de Banyan.',
    ),
  );
  $('#empty').hidden = false;
}

async function start(): Promise<void> {
  hydrateIcons();
  if (location.protocol === 'file:' || !(await S.serverAvailable())) return showOffline();
  await refreshTrees();
  // Un arbre resté dans le navigateur (anciennes versions) rejoint les autres.
  const legacy = S.takeLegacyAutosave();
  if (legacy) {
    await adopt(legacy, legacy.name || DEFAULT_NAME);
    await saver.flush();
    S.dropLegacyAutosave();
    return;
  }
  if (trees.length) await switchTo(trees[0].id); // on reprend là où on s'était arrêté
  else openTree(M.emptyTree(), null, '');
}
void start();

// Accès de débogage, uniquement en développement (npm run dev).
if (import.meta.env.DEV) {
  Object.assign(window, {
    banyan: { M, board, get tree() { return tree; }, run, select, nameOf: name, setPhoto, S },
  });
}
