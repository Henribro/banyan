// Tree storage API: one JSON file per tree in the `trees/` folder.
// Used by the launch server (server/index.mjs) and by `npm run dev`.
// No dependencies: Node.js only.
//
//   GET    /api/ping            → { app: 'banyan' }
//   GET    /api/trees           → [{ id, name, people, updatedAt }], most recent first
//   GET    /api/trees/:id       → the tree
//   PUT    /api/trees/:id       → saves the tree (atomic write)
//   DELETE /api/trees/:id       → moves the tree to trees/.trash/
//   POST   /api/photos          { type, data (base64) } → { id }
//   GET    /api/photos/:id      → the image
//   POST   /api/reveal          → opens the data folder in the file manager
//
// Photos: all in a single file, trees/photos.jsonl, one photo per line
// ({ id, type, data } in base64). Lines are only ever appended: nothing is
// rewritten. The id comes from the content (SHA-256), so a given photo is stored
// once, and a tree only keeps that id.
//
// Safety nets: one copy per tree per day in trees/.backups/, and nothing is
// ever permanently deleted.

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';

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
        reject(new Error('Tree too large.'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const exists = (p) => fs.access(p).then(() => true, () => false);

/** Opens a URL in the browser, or a folder in the file manager. */
export function openPath(target) {
  const [cmd, args] =
    process.platform === 'darwin' ? ['open', [target]]
    : process.platform === 'win32' ? ['explorer', [target]]
    : ['xdg-open', [target]];
  try {
    spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
  } catch {
    /* nothing to open it with */
  }
}
const today = () => new Date().toISOString().slice(0, 10);

/**
 * Earlier versions stored everything in `arbres/` (with `.sauvegardes/` and
 * `.corbeille/`). Moves it all into `dataDir`. If a file exists in both places,
 * the more recent one wins and the other goes to the trash; photos are merged.
 */
async function migrateLegacy(dataDir) {
  const legacy = path.join(path.dirname(dataDir), 'arbres');
  if (!(await exists(legacy))) return;
  const RENAMED = { '.sauvegardes': '.backups', '.corbeille': '.trash' };
  const trash = path.join(dataDir, '.trash');

  async function move(from, to) {
    await fs.mkdir(to, { recursive: true });
    for (const name of await fs.readdir(from)) {
      const src = path.join(from, name);
      const stat = await fs.stat(src);
      if (stat.isDirectory()) {
        await move(src, path.join(to, RENAMED[name] ?? name));
        continue;
      }
      const dst = path.join(to, name);
      if (!(await exists(dst))) {
        await fs.rename(src, dst);
      } else if (name === 'photos.jsonl') {
        // Photos on both sides: append the old lines (duplicates are ignored when reading).
        const [old, cur] = await Promise.all([fs.readFile(src, 'utf8'), fs.readFile(dst, 'utf8')]);
        await fs.appendFile(dst, (cur && !cur.endsWith('\n') ? '\n' : '') + old + (old.endsWith('\n') ? '' : '\n'));
        await fs.rm(src);
      } else {
        await fs.mkdir(trash, { recursive: true });
        const older = stat.mtimeMs > (await fs.stat(dst)).mtimeMs ? dst : src;
        await fs.rename(older, path.join(trash, `${name.replace(/\.json$/, '')}-${Date.now()}.json`));
        if (older === dst) await fs.rename(src, dst);
      }
    }
    await fs.rmdir(from).catch(() => {});
  }
  await move(legacy, dataDir);
}

/** Creates the handler; it returns true if it handled the request. */
export function createApi(dataDir) {
  const file = (id) => path.join(dataDir, `${id}.json`);
  const ready = migrateLegacy(dataDir).catch((e) => console.error('Could not move arbres/ to trees/:', e));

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
          name: t.name || '',
          people: Object.keys(t.people ?? {}).length,
          updatedAt: stat.mtimeMs,
        });
      } catch {
        /* unreadable file: skip it rather than block everything */
      }
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async function save(id, body) {
    const tree = JSON.parse(body);
    if (!tree || tree.app !== 'banyan' || typeof tree.people !== 'object') throw new Error('Not a Banyan tree.');
    await fs.mkdir(dataDir, { recursive: true });
    const target = file(id);
    if (await exists(target)) {
      const backups = path.join(dataDir, '.backups');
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
  let photos = null; // Map id → { type, data: Buffer }, loaded on first use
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
        /* damaged line (interrupted write): ignored */
      }
    }
    // If the last line was cut off, start again on a clean line.
    if (raw && !raw.endsWith('\n')) await fs.appendFile(photosFile, '\n');
    photos = map;
    return map;
  }

  async function addPhoto(body) {
    const { type, data } = JSON.parse(body);
    if (!PHOTO_TYPES.has(type) || typeof data !== 'string') throw new Error('Expected a JPEG, PNG or WebP image.');
    const buf = Buffer.from(data, 'base64');
    if (!buf.length || buf.length > MAX_PHOTO) throw new Error('Image empty or too large.');
    const id = createHash('sha256').update(buf).digest('hex').slice(0, 24);
    const map = await loadPhotos();
    if (!map.has(id)) {
      map.set(id, { type, data: buf });
      // Appends go one at a time, so two lines never interleave.
      const write = photoWrites.then(async () => {
        await fs.mkdir(dataDir, { recursive: true });
        await fs.appendFile(photosFile, JSON.stringify({ id, type, data: buf.toString('base64') }) + '\n');
      });
      photoWrites = write.catch(() => {});
      try {
        await write;
      } catch (e) {
        map.delete(id); // not written: don't pretend it exists
        throw e;
      }
    }
    return id;
  }

  async function remove(id) {
    const trash = path.join(dataDir, '.trash');
    await fs.mkdir(trash, { recursive: true });
    await fs.rename(file(id), path.join(trash, `${id}-${Date.now()}.json`));
  }

  return async function handle(req, res) {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith('/api/')) return false;
    await ready;

    // Only pages served by this server, on this machine, may access the trees.
    const host = req.headers.host ?? '';
    const origin = req.headers.origin;
    const sameOrigin = !origin || (URL.canParse(origin) && new URL(origin).host === host);
    if (!LOCAL_HOSTS.has(hostname(host)) || !sameOrigin) {
      send(res, 403, { error: 'Access denied.' });
      return true;
    }

    try {
      if (url.pathname === '/api/ping') return send(res, 200, { app: 'banyan' }), true;
      if (url.pathname === '/api/trees' && req.method === 'GET') return send(res, 200, await list()), true;
      if (url.pathname === '/api/reveal' && req.method === 'POST') {
        await fs.mkdir(dataDir, { recursive: true });
        openPath(dataDir);
        return send(res, 204), true;
      }

      if (url.pathname === '/api/photos' && req.method === 'POST') {
        if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) {
          return send(res, 415, { error: 'Expected JSON.' }), true;
        }
        return send(res, 200, { id: await addPhoto(await readBody(req)) }), true;
      }
      const ph = url.pathname.match(/^\/api\/photos\/([^/]+)$/);
      if (ph && req.method === 'GET') {
        const photo = PHOTO_ID.test(ph[1]) ? (await loadPhotos()).get(ph[1]) : undefined;
        if (!photo) return send(res, 404, { error: 'Photo not found.' }), true;
        // A photo never changes (its id is its content): the browser may keep it.
        res.writeHead(200, { 'Content-Type': photo.type, 'Cache-Control': 'private, max-age=31536000, immutable' });
        res.end(photo.data);
        return true;
      }

      const m = url.pathname.match(/^\/api\/trees\/([^/]+)$/);
      if (!m || !ID.test(m[1])) return send(res, 404, { error: 'Not found.' }), true;
      const id = m[1];

      if (req.method === 'GET') {
        if (!(await exists(file(id)))) return send(res, 404, { error: 'Tree not found.' }), true;
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(await fs.readFile(file(id)));
        return true;
      }
      if (req.method === 'PUT') {
        if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) {
          return send(res, 415, { error: 'Expected JSON.' }), true;
        }
        await save(id, await readBody(req));
        return send(res, 204), true;
      }
      if (req.method === 'DELETE') {
        if (await exists(file(id))) await remove(id);
        return send(res, 204), true;
      }
      send(res, 405, { error: 'Method not allowed.' });
    } catch (e) {
      send(res, 500, { error: e instanceof Error ? e.message : String(e) });
    }
    return true;
  };
}
