// Stockage des arbres, via le serveur local (server/api.mjs).
// Chaque modification est enregistrée automatiquement, sans que l'utilisateur
// ait à penser à un fichier : il ne voit que des arbres, avec un nom.

import { Tree, TreeError, normalize, validate } from './model';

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
    throw new TreeError("Ce fichier est illisible (ce n'est pas du JSON valide).");
  }
  if (!t || t.app !== 'banyan' || typeof t.people !== 'object' || typeof t.families !== 'object') {
    throw new TreeError("Ce fichier n'est pas un arbre Banyan.");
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
    throw new Error(msg || `Erreur ${r.status}`);
  }
  return r;
}

export const newTreeId = () => `arbre-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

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

/**
 * Enregistre en arrière-plan, peu après chaque modification. Les écritures sont
 * faites une à la fois, dans l'ordre ; en cas d'échec, on réessaie.
 */
export class AutoSaver {
  onStatus: (s: SaveStatus) => void = () => {};
  private pending: { id: string; tree: Tree } | null = null;
  private timer = 0;
  private chain: Promise<void> = Promise.resolve();

  schedule(id: string, tree: Tree): void {
    // Si on change d'arbre, l'ancien part tout de suite.
    if (this.pending && this.pending.id !== id) void this.flush();
    this.pending = { id, tree };
    this.onStatus('saving');
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.flush(), 400);
  }

  /** Enregistre immédiatement ce qui attend. */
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
        this.pending ??= job; // on garde la version la plus récente
        clearTimeout(this.timer);
        this.timer = window.setTimeout(() => void this.flush(), 3000);
      }
    });
    return this.chain;
  }

  /** À la fermeture de la page : dernier envoi, sans attendre la réponse. */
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

/** Recadre l'image en carré (centre) et la réduit : légère, mais nette sur les cartes. */
export async function prepareImage(file: Blob, size = 480): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new TreeError("Ce fichier n'est pas une image.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new TreeError('Image illisible (formats acceptés : JPEG, PNG, WebP…).');
  }
  const side = Math.min(bitmap.width, bitmap.height);
  const out = Math.min(size, side);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = out;
  canvas.getContext('2d')!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, out, out);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Conversion impossible.'))), 'image/jpeg', 0.86),
  );
}

/** Ajoute une image au fichier de photos ; renvoie son identifiant. */
export async function uploadPhoto(blob: Blob): Promise<string> {
  const r = await call('/api/photos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: blob.type, data: await toBase64(blob) }),
  });
  return (await r.json()).id;
}

// ------------------------------------------------------------ Export, import
// Un export est autonome : il embarque les photos de l'arbre (champ `photos`).

/** Télécharge une copie de l'arbre, photos comprises (pour la partager ou l'archiver). */
export async function exportTree(t: Tree): Promise<void> {
  const photos: Record<string, { type: string; data: string }> = {};
  for (const id of new Set(Object.values(t.people).map((p) => p.photo).filter(Boolean) as string[])) {
    try {
      const blob = await (await call(photoUrl(id))).blob();
      photos[id] = { type: blob.type, data: await toBase64(blob) };
    } catch {
      /* photo introuvable : l'export se fait sans elle */
    }
  }
  const name = `${(t.name || 'arbre').replace(/[\\/:*?"<>|]+/g, '-')}.banyan.json`;
  const href = URL.createObjectURL(new Blob([JSON.stringify({ ...t, photos }, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

/** Choisit un fichier .json, le lit comme un arbre et range ses photos avec les autres. */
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
        // Une photo absente de l'export garde sa référence : elle est peut-être déjà ici.
        for (const p of Object.values(tree.people)) if (p.photo && renamed.has(p.photo)) p.photo = renamed.get(p.photo);
        resolve({ tree, fileName: file.name });
      } catch (e) {
        reject(e);
      }
    };
    input.click();
  });
}

// Ancienne sauvegarde dans le navigateur (versions précédentes du prototype).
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
