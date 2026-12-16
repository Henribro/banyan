#!/usr/bin/env node
// Starts Banyan: serves the app (banyan.html), saves the trees, then opens the
// browser. Only listens on this machine (127.0.0.1).
//
//   node server/index.mjs            (or the start.* scripts)
//   node server/index.mjs --no-open  (without opening the browser)
//   BANYAN_PORT=5000 node server/index.mjs
//   BANYAN_DATA=/some/folder node server/index.mjs
//
// Two ways to run it:
// - from the repository: banyan.html and the `trees/` folder sit next to the code;
// - packaged as a single executable (scripts/build-app.mjs): banyan.html is
//   inside the executable, and trees go to the user's application data folder.
//
// If the port is taken by another program, the next ones are tried.
// Terminal messages follow the system language (French or English).

import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import sea from 'node:sea';
import { fileURLToPath } from 'node:url';
import { createApi, openPath } from './api.mjs';

const packaged = sea.isSea();
// In the executable there is no source tree (and no import.meta): only compute it from the repository.
const root = packaged ? '' : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Where an installed app keeps its data, per system. */
function userDataDir() {
  const home = os.homedir();
  if (process.platform === 'darwin') return path.join(home, 'Library', 'Application Support', 'Banyan');
  if (process.platform === 'win32') return path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), 'Banyan');
  return path.join(process.env.XDG_DATA_HOME || path.join(home, '.local', 'share'), 'banyan');
}

const dataDir = process.env.BANYAN_DATA || (packaged ? userDataDir() : path.join(root, 'trees'));
const FIRST_PORT = Number(process.env.BANYAN_PORT) || 7474;
const urlOf = (port) => `http://localhost:${port}/`;
const api = createApi(dataDir);
const readHtml = () => (packaged ? Promise.resolve(sea.getAsset('banyan.html', 'utf8')) : fs.readFile(path.join(root, 'banyan.html')));

const locale =
  process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || Intl.DateTimeFormat().resolvedOptions().locale || '';
const french = /^fr/i.test(locale);
const MESSAGES = {
  running: ['Banyan is running: {url}', 'Banyan est lancé : {url}'],
  where: ['Your trees are saved in: {dir}', 'Vos arbres sont enregistrés dans : {dir}'],
  stop: ['Close this window to stop Banyan.', 'Fermez cette fenêtre pour arrêter Banyan.'],
  already: ['Banyan is already running: {url}', 'Banyan est déjà lancé : {url}'],
  noPort: ['No free port between {from} and {to}. Try: BANYAN_PORT=5000', 'Aucun port libre entre {from} et {to}. Essayez : BANYAN_PORT=5000'],
  noHtml: ['banyan.html is missing. Run "npm run build" to generate it.', 'banyan.html est introuvable. Lancez « npm run build » pour le générer.'],
};
const msg = (key, vars = {}) =>
  MESSAGES[key][french ? 1 : 0].replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

function openBrowser(url) {
  if (!process.argv.includes('--no-open')) openPath(url); // if it fails, the address is in the terminal
}

const server = http.createServer(async (req, res) => {
  if (await api(req, res)) return;
  const { pathname } = new URL(req.url ?? '/', 'http://localhost');
  if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
    try {
      const html = await readHtml();
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(html);
    } catch {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(msg('noHtml'));
    }
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

/** Is Banyan already running on this port? */
async function isBanyan(port) {
  try {
    const r = await fetch(`${urlOf(port)}api/ping`);
    return (await r.json()).app === 'banyan';
  } catch {
    return false;
  }
}

function listen(port) {
  server.once('error', async (e) => {
    if (e.code !== 'EADDRINUSE') {
      console.error(e);
      process.exit(1);
    }
    if (await isBanyan(port)) {
      console.log(msg('already', { url: urlOf(port) }));
      openBrowser(urlOf(port));
      process.exit(0);
    }
    if (port - FIRST_PORT >= 20) {
      console.error(msg('noPort', { from: FIRST_PORT, to: port }));
      process.exit(1);
    }
    listen(port + 1); // port taken by another program: try the next one
  });
  server.listen(port, '127.0.0.1', () => {
    console.log(msg('running', { url: urlOf(port) }));
    console.log(msg('where', { dir: dataDir }));
    console.log(msg('stop'));
    openBrowser(urlOf(port));
  });
}

listen(FIRST_PORT);
