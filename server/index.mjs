#!/usr/bin/env node
// Starts Banyan: serves the app (banyan.html), saves trees in `trees/`, then
// opens the browser. Only listens on this machine (127.0.0.1).
//
//   node server/index.mjs            (or the start.* scripts)
//   node server/index.mjs --no-open  (without opening the browser)
//   BANYAN_PORT=5000 node server/index.mjs
//
// If the port is taken by another program, the next ones are tried.
// Terminal messages follow the system language (French or English).

import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createApi } from './api.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIRST_PORT = Number(process.env.BANYAN_PORT) || 7474;
const urlOf = (port) => `http://localhost:${port}/`;
const api = createApi(path.join(root, 'trees'));

const locale =
  process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || Intl.DateTimeFormat().resolvedOptions().locale || '';
const french = /^fr/i.test(locale);
const MESSAGES = {
  running: ['Banyan is running: {url}', 'Banyan est lancé : {url}'],
  where: [
    'Your trees are saved in the "trees" folder. Close this window to stop Banyan.',
    'Vos arbres sont enregistrés dans le dossier « trees ». Fermez cette fenêtre pour arrêter Banyan.',
  ],
  already: ['Banyan is already running: {url}', 'Banyan est déjà lancé : {url}'],
  noPort: ['No free port between {from} and {to}. Try: BANYAN_PORT=5000', 'Aucun port libre entre {from} et {to}. Essayez : BANYAN_PORT=5000'],
  noHtml: ['banyan.html is missing. Run "npm run build" to generate it.', 'banyan.html est introuvable. Lancez « npm run build » pour le générer.'],
};
const msg = (key, vars = {}) =>
  MESSAGES[key][french ? 1 : 0].replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

function openBrowser(url) {
  if (process.argv.includes('--no-open')) return;
  const [cmd, args] =
    process.platform === 'darwin' ? ['open', [url]]
    : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
    : ['xdg-open', [url]];
  try {
    spawn(cmd, args, { stdio: 'ignore', detached: true }).unref();
  } catch {
    /* no browser found: the address is shown in the terminal */
  }
}

const server = http.createServer(async (req, res) => {
  if (await api(req, res)) return;
  const { pathname } = new URL(req.url ?? '/', 'http://localhost');
  if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
    try {
      const html = await fs.readFile(path.join(root, 'banyan.html'));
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
    console.log(msg('where'));
    openBrowser(urlOf(port));
  });
}

listen(FIRST_PORT);
