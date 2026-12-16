#!/bin/bash
# macOS : double-cliquez sur ce fichier pour lancer Banyan.
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Banyan a besoin de Node.js. Installez-le depuis https://nodejs.org puis relancez."
  read -n 1 -s -r -p "Appuyez sur une touche pour fermer."
  exit 1
fi
node server/index.mjs
