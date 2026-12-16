import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath } from 'node:url';
import { createApi } from './server/api.mjs'; // partagé avec le serveur de démarrage

// Le build produit un unique fichier HTML autonome (JS + CSS inclus), servi par
// server/index.mjs. En développement, Vite sert la même API de stockage.
export default defineConfig({
  base: './',
  plugins: [
    viteSingleFile(),
    {
      name: 'banyan-api',
      configureServer(server) {
        const api = createApi(fileURLToPath(new URL('./arbres', import.meta.url)));
        server.middlewares.use(async (req, res, next) => {
          if (!(await api(req, res))) next();
        });
      },
    },
  ],
});
