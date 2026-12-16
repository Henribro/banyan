#!/usr/bin/env node
// Lance Banyan : sert l'app (banyan.html) et enregistre les arbres dans `arbres/`,
// puis ouvre le navigateur. N'écoute que sur cette machine (127.0.0.1).
//
//   node server/index.mjs            (ou les scripts demarrer.*)
//   node server/index.mjs --no-open  (sans ouvrir le navigateur)
//   BANYAN_PORT=5000 node server/index.mjs
//
// Si le port est pris par un autre programme, on essaie les suivants.

import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createApi } from './api.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FIRST_PORT = Number(process.env.BANYAN_PORT) || 7474;
const urlOf = (port) => `http://localhost:${port}/`;
const api = createApi(path.join(root, 'arbres'));

function openBrowser(url) {
  if (process.argv.includes('--no-open')) return;
  const [cmd, args] =
    process.platform === 'darwin' ? ['open', [url]]
    : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]]
    : ['xdg-open', [url]];
  try {
    spawn(cmd, args, { stdio: 'ignore', detached: true }).unref();
  } catch {
    /* pas de navigateur trouvé : l'adresse est affichée dans le terminal */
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
      res.end("banyan.html est introuvable. Lancez « npm run build » pour le générer.");
    }
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Introuvable');
});

/** Banyan tourne-t-il déjà sur ce port ? */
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
      console.log(`Banyan est déjà lancé : ${urlOf(port)}`);
      openBrowser(urlOf(port));
      process.exit(0);
    }
    if (port - FIRST_PORT >= 20) {
      console.error(`Aucun port libre entre ${FIRST_PORT} et ${port}. Essayez : BANYAN_PORT=5000`);
      process.exit(1);
    }
    listen(port + 1); // port pris par un autre programme : on essaie le suivant
  });
  server.listen(port, '127.0.0.1', () => {
    console.log(`Banyan est lancé : ${urlOf(port)}`);
    console.log('Vos arbres sont enregistrés dans le dossier « arbres ». Fermez cette fenêtre pour arrêter Banyan.');
    openBrowser(urlOf(port));
  });
}

listen(FIRST_PORT);
