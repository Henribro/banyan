// Tree storage, through the local server (server/api.mjs).
// Every change is saved automatically, without the user having to think about
// files: all they see is trees, each with a name.

import { Tree, TreeError, normalize, validate } from './model';
import { t as tr } from './i18n';

export interface TreeInfo {
  id: string;
  name: string;
  people: number;
  updatedAt: number;
}

export type SaveStatus = 'saved' | 'saving' | 'error';

export function parseTree(text: string): Tree {
  let t: Tree;
  try {
    t = JSON.parse(text);
  } catch {
    throw new TreeError(tr('err.notJson'));
  }
  if (!t || t.app !== 'banyan' || typeof t.people !== 'object' || typeof t.families !== 'object') {
    throw new TreeError(tr('err.notTree'));
  }
  normalize(t);
  validate(t);
  return t;
}

const serialize = (t: Tree) => JSON.stringify(t);
const url = (id: string) => `/api/trees/${encodeURIComponent(id)}`;

async function call(input: string, init?: RequestInit): Promise<Response> {
  const r = await fetch(input, init);
  if (!r.ok) {
    const msg = await r.json().then((j) => j.error, () => r.statusText);
    throw new Error(msg || tr('err.http', { status: r.status }));
  }
  return r;
}

export const newTreeId = () => `tree-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export async function serverAvailable(): Promise<boolean> {
  try {
    return (await (await fetch('/api/ping')).json()).app === 'banyan';
  } catch {
    return false;
  }
}

export const listTrees = async (): Promise<TreeInfo[]> => (await call('/api/trees')).json();

export const loadTree = async (id: string): Promise<Tree> => parseTree(await (await call(url(id))).text());

export const deleteTree = async (id: string): Promise<void> => void (await call(url(id), { method: 'DELETE' }));

/** Shows the folder holding the trees in the system's file manager. */
export const revealData = async (): Promise<void> => void (await call('/api/reveal', { method: 'POST' }));

/**
 * Saves in the background, shortly after each change. Writes happen one at a
 * time, in order; on failure, we retry.
 */
export class AutoSaver {
  onStatus: (s: SaveStatus) => void = () => {};
  private pending: { id: string; tree: Tree } | null = null;
  private timer = 0;
  private chain: Promise<void> = Promise.resolve();

  schedule(id: string, tree: Tree): void {
    // Switching trees: the previous one is sent right away.
    if (this.pending && this.pending.id !== id) void this.flush();
    this.pending = { id, tree };
    this.onStatus('saving');
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.flush(), 400);
  }

  /** Saves whatever is waiting, now. */
  flush(): Promise<void> {
    clearTimeout(this.timer);
    const job = this.pending;
    this.pending = null;
    if (!job) return this.chain;
    this.chain = this.chain.then(async () => {
      try {
        await call(url(job.id), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: serialize(job.tree),
        });
        if (!this.pending) this.onStatus('saved');
      } catch {
        this.onStatus('error');
        this.pending ??= job; // keep the most recent version
        clearTimeout(this.timer);
        this.timer = window.setTimeout(() => void this.flush(), 3000);
      }
    });
    return this.chain;
  }

  /** When the page closes: one last send, without waiting for the answer. */
  flushOnExit(): void {
    const job = this.pending;
    if (!job) return;
    this.pending = null;
    void fetch(url(job.id), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: serialize(job.tree),
      keepalive: true,
    });
  }
}

// ------------------------------------------------------------------ Photos

export const photoUrl = (id: string) => `/api/photos/${id}`;

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/** Crops the image to a centered square and shrinks it: light, but sharp on cards. */
export async function prepareImage(file: Blob, size = 480): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new TreeError(tr('err.notImage'));
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new TreeError(tr('err.badImage'));
  }
  const side = Math.min(bitmap.width, bitmap.height);
  const out = Math.min(size, side);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = out;
  canvas.getContext('2d')!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, out, out);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error(tr('err.convert')))), 'image/jpeg', 0.86),
  );
}

/** Adds an image to the photo file; returns its id. */
export async function uploadPhoto(blob: Blob): Promise<string> {
  const r = await call('/api/photos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: blob.type, data: await toBase64(blob) }),
  });
  return (await r.json()).id;
}

// ------------------------------------------------------------ Export, import
// An export is self-contained: it embeds the tree's photos (`photos` field).

/** Downloads a copy of the tree, photos included (to share or archive it). */
export async function exportTree(t: Tree): Promise<void> {
  const photos: Record<string, { type: string; data: string }> = {};
  for (const id of new Set(Object.values(t.people).map((p) => p.photo).filter(Boolean) as string[])) {
    try {
      const blob = await (await call(photoUrl(id))).blob();
      photos[id] = { type: blob.type, data: await toBase64(blob) };
    } catch {
      /* photo not found: export without it */
    }
  }
  const name = `${(t.name || tr('file.defaultName')).replace(/[\\/:*?"<>|]+/g, '-')}.banyan.json`;
  const href = URL.createObjectURL(new Blob([JSON.stringify({ ...t, photos }, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

/** Picks a .json file, reads it as a tree and stores its photos with the others. */
export function importTree(): Promise<{ tree: Tree; fileName: string } | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      try {
        const raw = JSON.parse(await file.text().catch(() => 'null'));
        const photos: Record<string, { type: string; data: string }> = raw?.photos ?? {};
        if (raw) delete raw.photos;
        const tree = parseTree(JSON.stringify(raw));
        const renamed = new Map<string, string>();
        for (const [id, ph] of Object.entries(photos)) {
          const bin = Uint8Array.from(atob(ph.data), (c) => c.charCodeAt(0));
          renamed.set(id, await uploadPhoto(new Blob([bin], { type: ph.type })));
        }
        // A photo missing from the export keeps its reference: it may already be here.
        for (const p of Object.values(tree.people)) if (p.photo && renamed.has(p.photo)) p.photo = renamed.get(p.photo);
        resolve({ tree, fileName: file.name });
      } catch (e) {
        reject(e);
      }
    };
    input.click();
  });
}

// Old in-browser autosave (earlier versions of the prototype).
const LEGACY_KEY = 'banyan.autosave.v1';

export function takeLegacyAutosave(): Tree | null {
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    if (!raw) return null;
    const t = parseTree(JSON.stringify(JSON.parse(raw).tree));
    return Object.keys(t.people).length ? t : null;
  } catch {
    return null;
  }
}
export const dropLegacyAutosave = () => localStorage.removeItem(LEGACY_KEY);
