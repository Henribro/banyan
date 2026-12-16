#!/bin/bash
# macOS: double-click this file to start Banyan.
# macOS : double-cliquez sur ce fichier pour lancer Banyan.
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Banyan needs Node.js. Install it from https://nodejs.org, then try again."
  echo "Banyan a besoin de Node.js. Installez-le depuis https://nodejs.org puis relancez."
  read -n 1 -s -r -p "Press any key to close / Appuyez sur une touche pour fermer."
  exit 1
fi
node server/index.mjs
