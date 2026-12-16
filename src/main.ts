import './style.css';
import * as M from './model';
import { Board } from './board';
import * as S from './storage';
import { sampleTree } from './sample';
import { IconName, hydrateIcons, icon } from './icons';
import { avatar } from './avatar';
import { Key, LANG_NAMES, Lang, lang, plural, saveLang, t, translatePage } from './i18n';

// ------------------------------------------------------------ Small DOM helpers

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

// ------------------------------------------------------------------- State

let tree = M.emptyTree();
// The open tree. It only exists on disk from its first person on.
let treeId: string | null = null;
// The name lives outside the history: undoing a change doesn't forget it.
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

/** Shows a new state of the tree (without touching the history). */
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

const DEFAULT_NAME = t('tree.defaultName');
function uniqueName(base: string): string {
  const taken = new Set(trees.filter((t) => t.id !== treeId).map((t) => t.name));
  let n = base;
  for (let i = 2; taken.has(n); i++) n = `${base} ${i}`;
  return n;
}

/** Automatic, invisible saving. */
function persist(): void {
  if (!treeId) {
    if (!Object.keys(tree.people).length) return; // an empty tree isn't a tree yet
    treeId = S.newTreeId();
    treeName ||= uniqueName(DEFAULT_NAME);
    renderToolbar();
  }
  saver.schedule(treeId, { ...tree, name: treeName });
}

/** Applies a change: history, autosave, rendering. */
function commit(next: M.Tree, anchor?: string): void {
  undoStack.push(tree);
  if (undoStack.length > 200) undoStack.shift();
  redoStack = [];
  show(next, anchor);
  persist();
}

/** Runs an operation; a domain error becomes a message and the tree stays intact. */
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

/** Shows another tree (the history starts over). */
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

// ------------------------------------------------------------ Add menu

const RELATIONS: M.Relation[] = ['parent', 'sibling', 'child', 'spouse'];
const relText = (rel: M.Relation, part?: M.Sex | 'word') => t((part ? `rel.${rel}.${part}` : `rel.${rel}`) as Key);
type What = M.Sex | 'link';

let menuFor: string | null = null;
let menuAnchor: HTMLElement | null = null;

function openMenu(id: string, anchor: HTMLElement | null = menuAnchor): void {
  menuFor = id;
  menuAnchor = anchor;
  const full = M.parentsOf(tree, id).length >= 2;
  menu.replaceChildren(
    h('div', { class: 'menu-title' }, t('menu.addTo'), h('b', {}, name(id))),
    ...RELATIONS.map((rel) => {
      const disabled = rel === 'parent' && full;
      return h(
        'div',
        { class: 'menu-row' + (disabled ? ' disabled' : '') },
        h('span', { class: 'label' }, relText(rel)),
        h('button', { class: 'm', disabled, onclick: () => choose(id, rel, 'M') }, relText(rel, 'M')),
        h('button', { class: 'f', disabled, onclick: () => choose(id, rel, 'F') }, relText(rel, 'F')),
        h('button', { class: 'x', disabled, title: relText(rel, 'X'), onclick: () => choose(id, rel, 'X') }, icon('nonBinary', 14)),
        h(
          'button',
          { disabled, title: t('menu.linkExisting'), onclick: () => choose(id, rel, 'link') },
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
  if (what === 'link') {
    startPick(t('pick.link', { word: relText(rel, 'word'), name: name(id) }), (target) => {
      if (run(() => M.addRelative(tree, id, rel, { existing: target }, unionId), id)) select(target);
    });
    return;
  }
  const created = run(() => M.addRelative(tree, id, rel, what, unionId), id);
  if (created) select(created, true);
}

function showUnionChoices(id: string, what: What, choices: M.UnionChoice[]): void {
  menu.replaceChildren(
    h('div', { class: 'menu-title' }, t('menu.childOf'), h('b', {}, name(id)), '…'),
    h(
      'div',
      { class: 'menu-choices' },
      ...choices.map((c) => h('button', { onclick: () => choose(id, 'child', what, c.id) }, c.label)),
      h('button', { class: 'with-icon', onclick: () => openMenu(id) }, icon('back', 15), t('menu.back')),
    ),
  );
}

document.addEventListener('pointerdown', (e) => {
  if (!menu.hidden && !menu.contains(e.target as Node)) closeMenu();
});

// ------------------------------------------- "Click on a person" mode

function startPick(label: string, onPick: (id: string) => void): void {
  pick = { onPick };
  banner.replaceChildren(h('span', {}, label), h('button', { onclick: cancelPick }, t('pick.cancel')));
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

// ---------------------------------------------------------- Side panel

function edit(id: string, patch: Partial<Omit<M.Person, 'id'>>): void {
  run(() => M.updatePerson(tree, id, patch));
}

// Typing in a panel field: save without rebuilding the panel, otherwise the
// next field (Tab) would vanish from under the cursor.
let softPanel = false;
function editField(id: string, patch: Partial<Omit<M.Person, 'id'>>): void {
  softPanel = true;
  try {
    edit(id, patch);
  } finally {
    softPanel = false;
  }
}

/** Updates the panel header (name, dates) without touching the fields. */
function refreshPanelHead(): void {
  const p = selected ? tree.people[selected] : undefined;
  if (!p || panel.hidden) return renderPanel();
  panel.querySelector('.panel-head .name')!.textContent = M.displayName(p);
  panel.querySelector('.panel-head .sub')!.textContent = M.lifespan(p) || t('panel.noDates');
}

/** Crops, sends to the photo file, then attaches the photo to the person. */
async function setPhoto(id: string, file: Blob): Promise<void> {
  try {
    const photo = await S.uploadPhoto(await S.prepareImage(file));
    if (tree.people[id]) edit(id, { photo });
  } catch (e) {
    toast(e instanceof M.TreeError ? e.message : t('photo.error', { msg: (e as Error).message }), true);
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

/** The panel's big photo: click to choose, or drag and drop an image. */
function photoBox(p: M.Person): HTMLElement {
  const box = h(
    'div',
    { class: 'photo-box', title: p.photo ? t('photo.change') : t('photo.add') },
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
        h('div', { class: 'sub' }, M.lifespan(p) || t('panel.noDates')),
        M.mainPerson(tree) === id ? h('div', { class: 'main-badge with-icon' }, icon('star', 13), t('panel.main')) : null,
        h(
          'div',
          { class: 'photo-actions' },
          p.photo
            ? h('button', { class: 'with-icon', onclick: () => edit(id, { photo: '' }) }, icon('removePhoto', 14), t('photo.remove'))
            : null,
        ),
      ),
      h('button', { class: 'icon', title: t('panel.close'), onclick: () => select(null) }, icon('close')),
    ),
    h(
      'div',
      { class: 'sex-toggle' },
      ...(['M', 'F', 'X'] as M.Sex[]).map((s) =>
        h(
          'button',
          {
            class: `${s === 'X' ? 'nb' : ''} ${s === p.sex ? `on ${s}` : ''}`,
            title: s === 'X' ? t('sex.X') : undefined,
            onclick: () => s !== p.sex && edit(id, { sex: s }),
          },
          s === 'X' ? icon('nonBinary', 16) : t(`sex.${s}`),
        ),
      ),
    ),
    h(
      'div',
      { class: 'grid' },
      field('firstName', t('field.firstName')),
      field('lastName', t('field.lastName')),
      field('birthDate', t('field.birthDate'), t('field.birthDate.hint')),
      field('birthPlace', t('field.birthPlace')),
      field('deathDate', t('field.deathDate')),
      field('deathPlace', t('field.deathPlace')),
    ),
    h(
      'label',
      { class: 'field' },
      h('span', {}, t('field.notes')),
      h('textarea', {
        value: p.notes ?? '',
        rows: 4,
        dataset: { key: 'notes' },
        onchange: (e: Event) => editField(id, { notes: (e.target as HTMLTextAreaElement).value.trim() }),
      }),
    ),
    ...[
      chips(t('list.parents'), M.parentsOf(tree, id)),
      chips(t('list.spouses'), M.spousesOf(tree, id)),
      chips(t('list.children'), M.childrenOf(tree, id)),
      chips(t('list.siblings'), M.siblingsOf(tree, id)),
    ].filter((c): c is HTMLDivElement => c !== null),
    h(
      'div',
      { class: 'actions' },
      h('button', { class: 'with-icon', onclick: () => board.focus(id) }, icon('center', 15), t('act.center')),
      M.mainPerson(tree) === id
        ? null
        : h(
            'button',
            {
              class: 'with-icon',
              title: t('act.setMain.title'),
              onclick: () => run(() => M.setMainPerson(tree, id), id),
            },
            icon('star', 15),
            t('act.setMain'),
          ),
      h(
        'button',
        {
          class: 'with-icon',
          title: t('act.merge.title'),
          onclick: () =>
            startPick(t('pick.merge', { name: name(id) }), (other) => {
              if (run(() => M.mergePeople(tree, id, other), id)) toast(t('toast.merged'));
            }),
        },
        icon('merge', 15),
        t('act.merge'),
      ),
      h(
        'button',
        {
          class: 'danger with-icon',
          // No confirmation: Ctrl+Z (or "Undo" in the message) restores everything.
          onclick: () => {
            const who = name(id);
            run(() => M.removePerson(tree, id));
            if (!tree.people[id]) {
              toast(who === '?' ? t('toast.deletedUnknown') : t('toast.deleted', { name: who }), false, { label: t('toast.undo'), run: undo });
            }
          },
        },
        icon('trash', 15),
        t('act.delete'),
      ),
    ),
  );
  if (active) panel.querySelector<HTMLElement>(`[data-key="${active}"]`)?.focus();
}

// ------------------------------------------------------------ Toolbar

const nameInput = $<HTMLInputElement>('#tree-name');
const statusEl = $('#status');

function renderToolbar(): void {
  nameInput.value = treeName;
  nameInput.placeholder = treeId ? DEFAULT_NAME : t('tree.newPlaceholder');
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

// Discreet when all is well; only noticeable when saving fails.
let lastStatus: S.SaveStatus = 'saved';
saver.onStatus = (st) => {
  statusEl.className = st;
  statusEl.replaceChildren(icon(st === 'saving' ? 'loader' : st === 'saved' ? 'check' : 'offline', 15));
  statusEl.title = t(`status.${st}`);
  if (st === 'error' && lastStatus !== 'error') toast(t('toast.saveError'), true);
  if (st === 'saved' && lastStatus === 'error') toast(t('toast.saveRecovered'));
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
    toast(t('toast.openError', { msg: (e as Error).message }), true);
  }
}

async function newTree(): Promise<void> {
  await saver.flush();
  openTree(M.emptyTree(), null, '');
}

/** Creates a new tree from existing content (example, import). */
async function adopt(t: M.Tree, name: string): Promise<void> {
  await saver.flush();
  await refreshTrees();
  openTree(t, S.newTreeId(), '');
  treeName = uniqueName(name);
  renderToolbar();
  persist();
}

async function deleteCurrent(): Promise<void> {
  if (!confirm(t('trees.confirmDelete', { name: treeName || t('tree.this') }))) return;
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

// ------------------------------------------------------------ Main menu
// The ☰ button: trees and language open a submenu to the side; the theme is a switch.

const menuBtn = $('#menu-btn');
const mainMenu = $('#main-menu');
let subMenu: HTMLElement | null = null;
let subFor: string | null = null;

const isDark = () => document.documentElement.dataset.theme !== 'light';

function closeSubMenu(): void {
  subMenu?.remove();
  subMenu = null;
  subFor = null;
  mainMenu.querySelectorAll('.item.open').forEach((el) => el.classList.remove('open'));
}

function closeMainMenu(): void {
  closeSubMenu();
  mainMenu.hidden = true;
  menuBtn.classList.remove('on');
}

/** A menu line: icon, label, then whatever goes on the right (chevron, switch…). */
function menuItem(ic: IconName, label: string, right: Child[], props: Record<string, unknown> = {}): HTMLButtonElement {
  return h('button', { class: 'item', ...props }, icon(ic, 15), h('span', { class: 'grow' }, label), ...right);
}

/** Opens the submenu `key` next to `item`, filled by `fill` (which may load data first). */
async function openSubMenu(item: HTMLElement, key: string, fill: (box: HTMLElement) => Promise<void> | void): Promise<void> {
  if (subFor === key) return;
  closeSubMenu();
  subFor = key;
  item.classList.add('open');
  const box = h('div', { class: 'popover sub' });
  await fill(box);
  if (subFor !== key || mainMenu.hidden) return; // the pointer moved on meanwhile
  subMenu = box;
  $('#app').append(box);
  const m = mainMenu.getBoundingClientRect();
  const r = item.getBoundingClientRect();
  box.style.left = `${m.right + 6}px`;
  box.style.top = `${Math.max(10, Math.min(r.top - 7, innerHeight - box.offsetHeight - 10))}px`;
}

async function fillTreesMenu(box: HTMLElement): Promise<void> {
  await saver.flush();
  await refreshTrees();
  const item = (ic: IconName, label: string, fn: () => void, cls = '') =>
    h('button', { class: `item ${cls}`, onclick: () => (closeMainMenu(), fn()) }, icon(ic, 15), label);
  box.replaceChildren(
    ...[
      ...trees.map((info) =>
        h(
          'button',
          { class: 'item tree' + (info.id === treeId ? ' current' : ''), onclick: () => (closeMainMenu(), void switchTo(info.id)) },
          info.id === treeId ? icon('check', 15) : h('span', { class: 'ic-space' }),
          h('span', { class: 'tname' }, info.name || t('tree.unnamed')),
          h('span', { class: 'count' }, plural('trees.people', info.people)),
        ),
      ),
      trees.length ? h('div', { class: 'sep-h' }) : null,
      item('newTree', t('trees.new'), () => void newTree()),
      item('import', t('trees.import'), () => void importFile()),
      treeId ? item('export', t('trees.export'), () => S.exportTree({ ...tree, name: treeName })) : null,
      item('folder', t('trees.openFolder'), () => void S.revealData().catch((e) => toast((e as Error).message, true))),
      treeId ? item('trash', t('trees.delete'), () => void deleteCurrent(), 'danger') : null,
    ].filter((x) => x !== null),
  );
}

function fillLangMenu(box: HTMLElement): void {
  box.replaceChildren(
    ...(['fr', 'en'] as Lang[]).map((l) =>
      h(
        'button',
        { class: 'item' + (l === lang ? ' current' : ''), lang: l, onclick: () => void switchLang(l) },
        l === lang ? icon('check', 15) : h('span', { class: 'ic-space' }),
        LANG_NAMES[l],
      ),
    ),
  );
}

function renderMainMenu(): void {
  const withSub = (ic: IconName, label: string, key: string, fill: (box: HTMLElement) => Promise<void> | void, hint?: string) => {
    const el = menuItem(ic, label, [hint ? h('span', { class: 'hint' }, hint) : null, icon('chevronRight', 14)]);
    const open = () => void openSubMenu(el, key, fill);
    el.addEventListener('pointerenter', open);
    el.addEventListener('click', open);
    return el;
  };
  const plain = (el: HTMLElement) => (el.addEventListener('pointerenter', closeSubMenu), el);
  mainMenu.replaceChildren(
    withSub('trees', t('trees.title'), 'trees', fillTreesMenu),
    withSub('language', t('menu.language'), 'lang', fillLangMenu, LANG_NAMES[lang]),
    plain(
      menuItem('moon', t('menu.darkTheme'), [h('span', { class: 'switch' + (isDark() ? ' on' : '') })], {
        role: 'switch',
        ariaChecked: String(isDark()),
        onclick: () => {
          toggleTheme();
          renderMainMenu();
        },
      }),
    ),
  );
}

function toggleMainMenu(): void {
  if (!mainMenu.hidden) return closeMainMenu();
  renderMainMenu();
  const r = menuBtn.getBoundingClientRect();
  mainMenu.style.left = `${r.left - 6}px`;
  mainMenu.style.top = `${r.bottom + 12}px`;
  mainMenu.hidden = false;
  menuBtn.classList.add('on');
}

menuBtn.addEventListener('click', toggleMainMenu);
document.addEventListener('pointerdown', (e) => {
  const target = e.target as Node;
  if (mainMenu.hidden || mainMenu.contains(target) || subMenu?.contains(target) || menuBtn.contains(target)) return;
  closeMainMenu();
});

// ------------------------------------------------------------------- Theme and language

function toggleTheme(): void {
  const next = isDark() ? 'light' : 'dark';
  // Clean switch: without transitions, no moment where text and background clash.
  document.documentElement.classList.add('no-transition');
  document.documentElement.dataset.theme = next;
  requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.remove('no-transition')));
  try {
    localStorage.setItem('banyan.theme', next);
  } catch {
    /* private browsing: the choice simply isn't remembered */
  }
}

/** Switches language: saves pending work, then reloads so every text is redrawn. */
async function switchLang(next: Lang): Promise<void> {
  closeMainMenu();
  if (next === lang) return;
  saveLang(next);
  await saver.flush();
  location.reload();
}

const actions: Record<string, () => void> = {
  undo,
  redo,
  fit: () => board.fit(),
  focusMain: () => {
    const id = M.mainPerson(tree);
    if (id) board.focus(id, 1);
  },
  import: () => void importFile(),
  sample: () => void adopt(sampleTree(), t('tree.sample')),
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

// ------------------------------------------------------------------ Keyboard

document.addEventListener('keydown', (e) => {
  const mod = e.ctrlKey || e.metaKey;
  const typing = e.target instanceof Element && e.target.matches('input, textarea');
  if (mod && e.key.toLowerCase() === 's') {
    e.preventDefault(); // everything is already saved automatically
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
    else if (!mainMenu.hidden) closeMainMenu();
    else if (typing) (e.target as HTMLElement).blur();
    else select(null);
  }
});

// ---------------------------------------------------------------- Startup

addEventListener('pagehide', () => saver.flushOnExit());
// An image dropped next to a card must not replace the page with the image.
for (const t of ['dragover', 'drop']) addEventListener(t, (e) => e.preventDefault());

function showOffline(): void {
  $('#toolbar').classList.add('offline');
  $('#empty').replaceChildren(
    h('h1', {}, 'Banyan'),
    h('p', {}, t('offline')),
  );
  $('#empty').hidden = false;
}

async function start(): Promise<void> {
  translatePage();
  hydrateIcons();
  if (location.protocol === 'file:' || !(await S.serverAvailable())) return showOffline();
  await refreshTrees();
  // A tree left in the browser (old versions) joins the others.
  const legacy = S.takeLegacyAutosave();
  if (legacy) {
    await adopt(legacy, legacy.name || DEFAULT_NAME);
    await saver.flush();
    S.dropLegacyAutosave();
    return;
  }
  if (trees.length) await switchTo(trees[0].id); // pick up where we left off
  else openTree(M.emptyTree(), null, '');
}
void start();

// Debug access, in development only (npm run dev).
if (import.meta.env.DEV) {
  Object.assign(window, {
    banyan: { M, board, get tree() { return tree; }, run, select, nameOf: name, setPhoto, S },
  });
}
