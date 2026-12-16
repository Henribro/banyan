// API de stockage des arbres : un fichier JSON par arbre dans le dossier `arbres/`.
// Utilisée par le serveur de démarrage (server/index.mjs) et par `npm run dev`.
// Aucune dépendance : seulement Node.js.
//
//   GET    /api/ping            → { app: 'banyan' }
//   GET    /api/trees           → [{ id, name, people, updatedAt }], plus récent d'abord
//   GET    /api/trees/:id       → l'arbre
//   PUT    /api/trees/:id       → enregistre l'arbre (écriture atomique)
//   DELETE /api/trees/:id       → déplace l'arbre dans arbres/.corbeille/
//   POST   /api/photos          { type, data (base64) } → { id }
//   GET    /api/photos/:id      → l'image
//
// Photos : toutes dans un seul fichier, arbres/photos.jsonl, une photo par ligne
// ({ id, type, data } en base64). On ne fait qu'ajouter des lignes à la fin : rien
// n'est jamais réécrit. L'id est tiré du contenu (SHA-256), donc une même photo n'est
// stockée qu'une fois, et un arbre ne garde que cet id.
//
// Filets de sécurité : une copie par jour et par arbre dans arbres/.sauvegardes/,
// et rien n'est jamais supprimé définitivement.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

const ID = /^[a-z0-9][a-z0-9-]{0,80}$/;
const MAX_BODY = 50 * 1024 * 1024;
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const PHOTO_ID = /^[a-f0-9]{24}$/;
const PHOTO_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_PHOTO = 8 * 1024 * 1024;

const hostname = (h) => {
  try {
    return new URL(`http://${h}`).hostname;
  } catch {
    return '';
  }
};

function send(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(data === undefined ? '' : JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('Arbre trop volumineux.'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const exists = (p) => fs.access(p).then(() => true, () => false);
const today = () => new Date().toISOString().slice(0, 10);

/** Crée le gestionnaire ; il renvoie true s'il a traité la requête. */
export function createApi(dataDir) {
  const file = (id) => path.join(dataDir, `${id}.json`);

  async function list() {
    await fs.mkdir(dataDir, { recursive: true });
    const out = [];
    for (const name of await fs.readdir(dataDir)) {
      if (!name.endsWith('.json')) continue;
      const id = name.slice(0, -5);
      if (!ID.test(id)) continue;
      try {
        const p = file(id);
        const [raw, stat] = await Promise.all([fs.readFile(p, 'utf8'), fs.stat(p)]);
        const t = JSON.parse(raw);
        out.push({
          id,
          name: t.name || 'Arbre sans nom',
          people: Object.keys(t.people ?? {}).length,
          updatedAt: stat.mtimeMs,
        });
      } catch {
        /* fichier illisible : on l'ignore plutôt que de tout bloquer */
      }
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async function save(id, body) {
    const tree = JSON.parse(body);
    if (!tree || tree.app !== 'banyan' || typeof tree.people !== 'object') throw new Error("Ce n'est pas un arbre Banyan.");
    await fs.mkdir(dataDir, { recursive: true });
    const target = file(id);
    if (await exists(target)) {
      const backups = path.join(dataDir, '.sauvegardes');
      const backup = path.join(backups, `${id}-${today()}.json`);
      if (!(await exists(backup))) {
        await fs.mkdir(backups, { recursive: true });
        await fs.copyFile(target, backup);
      }
    }
    const tmp = `${target}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(tree, null, 2) + '\n');
    await fs.rename(tmp, target);
  }

  // ---- Photos
  const photosFile = path.join(dataDir, 'photos.jsonl');
  let photos = null; // Map id → { type, data: Buffer }, chargée à la première demande
  let photoWrites = Promise.resolve();

  async function loadPhotos() {
    if (photos) return photos;
    const map = new Map();
    let raw = '';
    try {
      raw = await fs.readFile(photosFile, 'utf8');
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue;
      try {
        const r = JSON.parse(line);
        if (PHOTO_ID.test(r.id) && PHOTO_TYPES.has(r.type)) map.set(r.id, { type: r.type, data: Buffer.from(r.data, 'base64') });
      } catch {
        /* ligne abîmée (coupure pendant une écriture) : ignorée */
      }
    }
    // Si la dernière ligne a été coupée, on repart sur une ligne propre.
    if (raw && !raw.endsWith('\n')) await fs.appendFile(photosFile, '\n');
    photos = map;
    return map;
  }

  async function addPhoto(body) {
    const { type, data } = JSON.parse(body);
    if (!PHOTO_TYPES.has(type) || typeof data !== 'string') throw new Error('Image JPEG, PNG ou WebP attendue.');
    const buf = Buffer.from(data, 'base64');
    if (!buf.length || buf.length > MAX_PHOTO) throw new Error('Image vide ou trop lourde.');
    const id = createHash('sha256').update(buf).digest('hex').slice(0, 24);
    const map = await loadPhotos();
    if (!map.has(id)) {
      map.set(id, { type, data: buf });
      // Les ajouts passent un par un, pour ne jamais entremêler deux lignes.
      const write = photoWrites.then(async () => {
        await fs.mkdir(dataDir, { recursive: true });
        await fs.appendFile(photosFile, JSON.stringify({ id, type, data: buf.toString('base64') }) + '\n');
      });
      photoWrites = write.catch(() => {});
      try {
        await write;
      } catch (e) {
        map.delete(id); // pas écrite : on ne fait pas croire qu'elle existe
        throw e;
      }
    }
    return id;
  }

  async function remove(id) {
    const trash = path.join(dataDir, '.corbeille');
    await fs.mkdir(trash, { recursive: true });
    await fs.rename(file(id), path.join(trash, `${id}-${Date.now()}.json`));
  }

  return async function handle(req, res) {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith('/api/')) return false;

    // Seules les pages servies par ce serveur, sur cette machine, ont accès aux arbres.
    const host = req.headers.host ?? '';
    const origin = req.headers.origin;
    const sameOrigin = !origin || (URL.canParse(origin) && new URL(origin).host === host);
    if (!LOCAL_HOSTS.has(hostname(host)) || !sameOrigin) {
      send(res, 403, { error: 'Accès refusé.' });
      return true;
    }

    try {
      if (url.pathname === '/api/ping') return send(res, 200, { app: 'banyan' }), true;
      if (url.pathname === '/api/trees' && req.method === 'GET') return send(res, 200, await list()), true;

      if (url.pathname === '/api/photos' && req.method === 'POST') {
        if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) {
          return send(res, 415, { error: 'JSON attendu.' }), true;
        }
        return send(res, 200, { id: await addPhoto(await readBody(req)) }), true;
      }
      const ph = url.pathname.match(/^\/api\/photos\/([^/]+)$/);
      if (ph && req.method === 'GET') {
        const photo = PHOTO_ID.test(ph[1]) ? (await loadPhotos()).get(ph[1]) : undefined;
        if (!photo) return send(res, 404, { error: 'Photo introuvable.' }), true;
        // Une photo ne change jamais (son id est son contenu) : le navigateur peut la garder.
        res.writeHead(200, { 'Content-Type': photo.type, 'Cache-Control': 'private, max-age=31536000, immutable' });
        res.end(photo.data);
        return true;
      }

      const m = url.pathname.match(/^\/api\/trees\/([^/]+)$/);
      if (!m || !ID.test(m[1])) return send(res, 404, { error: 'Introuvable.' }), true;
      const id = m[1];

      if (req.method === 'GET') {
        if (!(await exists(file(id)))) return send(res, 404, { error: 'Arbre introuvable.' }), true;
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(await fs.readFile(file(id)));
        return true;
      }
      if (req.method === 'PUT') {
        if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) {
          return send(res, 415, { error: 'JSON attendu.' }), true;
        }
        await save(id, await readBody(req));
        return send(res, 204), true;
      }
      if (req.method === 'DELETE') {
        if (await exists(file(id))) await remove(id);
        return send(res, 204), true;
      }
      send(res, 405, { error: 'Méthode non permise.' });
    } catch (e) {
      send(res, 500, { error: e instanceof Error ? e.message : String(e) });
    }
    return true;
  };
}
