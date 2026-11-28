import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/*
 * Builds one prototype option into prototypes/dist/<option>/. Pick the option with PROTO_OPTION.
 *
 * The Vite root is apps/web (not this folder): Tailwind scans the project root for class names, and
 * the shared components in src/ must be inside it. The HTML entry is prototypes/<option>/app.html,
 * so Vite writes it to dist/<option>/prototypes/<option>/app.html; scripts/inline.mjs flattens that.
 */
const option = process.env.PROTO_OPTION;
if (!option) throw new Error('Set PROTO_OPTION to the option folder name, for example PROTO_OPTION=baseline.');

const webRoot = path.resolve(import.meta.dirname, '..');
const prototypesRoot = import.meta.dirname;
const MOCK_API_URL = 'https://mock.lomi.invalid';
const INLINE_EVERYTHING_LIMIT = 100 * 1024 * 1024;

export default defineConfig({
  root: webRoot,
  base: './',
  publicDir: false,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(webRoot, 'src') },
  },
  define: {
    'import.meta.env.VITE_API_URL': JSON.stringify(MOCK_API_URL),
  },
  build: {
    outDir: path.join(prototypesRoot, 'dist', option),
    emptyOutDir: true,
    assetsInlineLimit: INLINE_EVERYTHING_LIMIT,
    cssCodeSplit: false,
    modulePreload: false,
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      input: path.join(prototypesRoot, option, 'app.html'),
    },
  },
});
