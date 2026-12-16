import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { fileURLToPath } from 'node:url';
import { createApi } from './server/api.mjs'; // shared with the launch server

// The build produces a single self-contained HTML file (JS + CSS inlined), served
// by server/index.mjs. In development, Vite serves the same storage API.
export default defineConfig({
  base: './',
  plugins: [
    viteSingleFile(),
    {
      name: 'banyan-api',
      configureServer(server) {
        const api = createApi(fileURLToPath(new URL('./trees', import.meta.url)));
        server.middlewares.use(async (req, res, next) => {
          if (!(await api(req, res))) next();
        });
      },
    },
  ],
});
