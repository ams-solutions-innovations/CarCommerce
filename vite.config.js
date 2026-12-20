import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { cpSync, existsSync } from 'node:fs';

// Active platform, selected at build time: VITE_PLATFORM=avto|navtika (default avto).
const PLATFORM = process.env.VITE_PLATFORM || 'avto';
const OUT_DIR = `dist-${PLATFORM}`;

// Compute base path based on environment and platform
const isGitHubActions = process.env.GITHUB_PAGES_BUILD === 'true';
const REPO_NAME = (process.env.GITHUB_REPOSITORY || 'MojAvtoSI').split('/').pop();
const BASE_URL = isGitHubActions
  ? (PLATFORM === 'navtika' ? `/${REPO_NAME}/navtika/` : `/${REPO_NAME}/`)
  : '/';

// Static <title>/<meta> per platform, injected into index.html placeholders.
// (Kept inline here because vite.config runs in plain Node and cannot read the
// ESM src/config/platform.js with import.meta.env.)
const HTML_META = {
  avto: {
    title: 'CarCommerce.net — Nakup in prodaja vozil',
    description: 'CarCommerce.net — spletni oglasnik vozil. Kupujte, prodajajte in predstavite svoje vozilo.',
  },
  navtika: {
    title: 'MojaNavtika.si — Nakup, prodaja in najem plovil',
    description: 'MojaNavtika.si — spletni oglasnik plovil. Čolni, jadrnice, gumenjaki, jet-ski in izvenkrmni motorji za prodajo in najem.',
  },
};

// Replace %APP_TITLE% / %APP_DESCRIPTION% / %APP_BASE_URL% placeholders in index.html.
function injectHtmlMeta() {
  const meta = HTML_META[PLATFORM] || HTML_META.avto;
  return {
    name: 'inject-html-meta',
    writeBundle() {
      if (PLATFORM === 'avto') cpSync('public/views/contact.avto.html', OUT_DIR + '/views/contact.html');
    },
    transformIndexHtml(html) {
      return html
        .replaceAll('%APP_TITLE%', meta.title)
        .replaceAll('%APP_DESCRIPTION%', meta.description)
        .replaceAll('%APP_BASE_URL%', BASE_URL);
    },
  };
}


export default defineConfig({
  base: BASE_URL,
  root: '.',
  define: {
    // Statically inject the active platform so src/config/platform.js can read it.
    'import.meta.env.VITE_PLATFORM': JSON.stringify(PLATFORM),
    '__BUILD_HASH__': JSON.stringify(Date.now().toString(36)),
  },
  plugins: [react(), injectHtmlMeta()],
  build: {
    outDir: OUT_DIR,
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    port: 3000,
    open: true,
  },
});
