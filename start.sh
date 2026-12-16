#!/bin/bash
# Linux: run this file (or double-click it) to start Banyan.
# Linux : lancez ce fichier (ou double-cliquez dessus) pour démarrer Banyan.
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Banyan needs Node.js. Install it from https://nodejs.org, then try again."
  echo "Banyan a besoin de Node.js. Installez-le depuis https://nodejs.org puis relancez."
  exit 1
fi
node server/index.mjs
