import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

/**
 * The app shell mounts React from a plain module script, not an island, so the
 * built HTML carries no inline loader and a strict `script-src 'self'` holds.
 * In dev that means two things Astro only does for islands:
 * - install React Fast Refresh's preamble;
 * - copy the Worker's SPA fallback: a page navigation that matches no file
 *   gets the app shell, and React Router takes it from there.
 */
const spaShell = {
  name: 'lob:spa-shell',
  hooks: {
    'astro:config:setup': ({ command, injectScript }) => {
      if (command !== 'dev') return;
      injectScript(
        'page',
        `import { injectIntoGlobalHook } from "/@react-refresh";
injectIntoGlobalHook(window);
window.$RefreshReg$ = () => {};
window.$RefreshSig$ = () => (type) => type;`,
      );
    },
    'astro:server:setup': ({ server }) => {
      server.middlewares.use((req, _res, next) => {
        const path = (req.url ?? '/').split('?')[0] ?? '/';
        const isPage =
          req.headers.accept?.includes('text/html') &&
          !path.includes('.') &&
          !path.startsWith('/api/');
        if (isPage && path !== '/') req.url = '/';
        next();
      });
    },
  },
};

const API_ORIGIN = process.env.LOB_API_ORIGIN ?? 'http://localhost:8787';

// Static output into dist/, which the API Worker serves as assets with an
// SPA fallback.
export default defineConfig({
  output: 'static',
  integrations: [react(), spaShell],
  devToolbar: { enabled: false },
  server: { port: Number(process.env.PORT ?? 5173) },
  vite: {
    plugins: [tailwindcss()],
    envPrefix: ['PUBLIC_', 'VITE_'],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    optimizeDeps: {
      include: [
        'motion/react',
        '@hugeicons/react',
        '@hugeicons/core-free-icons',
        'tailwind-merge',
        'tailwind-variants',
        'better-auth/react',
      ],
    },
    server: {
      strictPort: true,
      // One origin for the browser: the Worker answers /api, Better Auth's
      // cookies included.
      proxy: {
        '/api': { target: API_ORIGIN, changeOrigin: false },
      },
    },
    // Never inline scripts or assets: the CSP allows only `script-src 'self'`.
    // React, the router, Query, Better Auth and zod make up most of the app
    // chunk; the club admin is split off on its own.
    build: { assetsInlineLimit: 0, chunkSizeWarningLimit: 650 },
  },
});
