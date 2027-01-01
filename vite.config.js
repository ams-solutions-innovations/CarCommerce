import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';
import { cpSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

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

// Pages for the CarCommerce mobile app: the robot check it opens, the way back from
// a payment or a sign-in link and the account deletion steps the app stores link to.
// They stand on their own, so the portal neither loads nor links them.
function mobileApp(siteKey = '') {
  return {
    name: 'mobile-app',
    apply: 'build',
    writeBundle() {
      if (PLATFORM !== 'avto') return;
      const page = readFileSync('infra/app/app-preverjanje.html', 'utf8');
      writeFileSync(OUT_DIR + '/app-preverjanje.html', page.replace('%TURNSTILE_SITE_KEY%', () => siteKey.replace(/[^\w-]/g, '')));
      for (const name of ['app-placilo.html', 'app-prijava.html', 'izbris-racuna.html']) cpSync('infra/app/' + name, OUT_DIR + '/' + name);
    },
  };
}

// Replace the %APP_…% placeholders in index.html.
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
        .replaceAll('%APP_BASE_URL%', BASE_URL)
        .replaceAll('%APP_PLATFORM%', PLATFORM);
    },
  };
}

// Views and translations of the active platform, by source path, with the
// hashed name a build gives them. The name ends in .txt because Cloudflare
// redirects every .html address. src/core/staticFiles.js reads this map.
const OTHER_PLATFORM = PLATFORM === 'navtika' ? 'avto' : 'navtika';
function hashedFiles() {
  const files = {};
  for (const folder of ['views', 'lang']) {
    for (const name of readdirSync('public/' + folder)) {
      if (!/\.(html|json)$/.test(name) || name.includes('.' + OTHER_PLATFORM + '.')) continue;
      const source = readFileSync(`public/${folder}/${name}`);
      const hash = createHash('sha256').update(source).digest('hex').slice(0, 10);
      const target = name.replace(/\.html$/, '.txt').replace(/\.(txt|json)$/, `-${hash}.$1`);
      files[`${folder}/${name}`] = { target: `assets/${folder}/${target}`, source };
    }
  }
  return files;
}

// What the most visited addresses need besides the shared start-up files.
const FIRST_PAGES = PLATFORM === 'navtika' ? {
  '/': ['home.navtika', 'home.navtika.js'],
  '/oglasi': ['oglasi.navtika', 'oglasi.navtika.js'],
  '/oglas': ['listing', 'listing.navtika.js'],
  '/iskanje': ['advanced-search.navtika', 'advanced-search.navtika.js'],
} : {
  '/': ['home.avto', 'home.autohub.js'],
  '/oglasi': ['oglasi', 'oglasi.js'],
  '/oglas': ['listing', 'listing.js'],
  '/iskanje': ['advanced-search.avto', 'advanced-search.js'],
};
// The letters every page shows. Known this early, they arrive before the first text.
const FIRST_FONTS = ['inter-latin', 'inter-latin-ext-a', 'manrope-latin', 'manrope-latin-ext-a'];
// Same order as in main.js; it decides which rule wins.
const AUTOHUB_STYLES = ['autohub', 'autohub-workspace', 'autohub-parts', 'autohub-vehicles', 'autohub-accounts',
  'autohub-seller', 'autohub-dashboard', 'autohub-search', 'autohub-detail', 'autohub-mobile'];

// Without this a browser learns about the translations, the view, its code and
// the platform styles only after the start-up code has been downloaded and run.
function earlyLoading(files, database = '') {
  return {
    name: 'early-loading',
    apply: 'build',
    generateBundle() {
      for (const { target, source } of Object.values(files)) this.emitFile({ type: 'asset', fileName: target, source });
    },
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        const output = Object.values(bundle);
        const codeOf = module => {
          const found = new Set();
          const visit = name => {
            if (found.has(name) || !bundle[name]) return;
            found.add(name);
            bundle[name].imports?.forEach(visit);
          };
          const page = output.find(file => file.type === 'chunk' && file.facadeModuleId?.replaceAll('\\', '/').endsWith('/src/pages/' + module));
          if (!page) throw new Error('No code found for ' + module);
          visit(page.fileName);
          return [...found].filter(name => !html.includes(name));
        };
        const pages = {};
        for (const [path, [view, module]] of Object.entries(FIRST_PAGES)) {
          pages[path] = [files[`views/${view}.html`].target, ...codeOf(module)];
        }
        const lang = language => ['', '.' + PLATFORM].map(suffix => files[`lang/${language}${suffix}.json`]?.target).filter(Boolean);
        const script = `(function(b,p,l,f){var c;try{c=localStorage.getItem('${PLATFORM}_lang')}catch(e){}
      var path=location.pathname.slice(b.length-1).replace(/(.)\\/$/,'$1');
      l[c==='en'?1:0].concat(p[path]||[],f).forEach(function(h){var e=document.createElement('link'),m=/\\.js$/.test(h);
      e.rel=m?'modulepreload':'preload';if(!m)e.as='fetch';e.crossOrigin='anonymous';e.href=b+h;document.head.appendChild(e)})
    })(${JSON.stringify(BASE_URL)},${JSON.stringify(pages)},${JSON.stringify([lang('sl'), lang('en')])},${JSON.stringify([files['views/footer.html'].target])})`;
        const asset = (name, extension) => {
          const file = output.find(item => item.type === 'asset' && new RegExp(`^assets/${name}-[^/.]{8}\\.${extension}$`).test(item.fileName));
          if (!file) throw new Error(`No ${extension} file found for ${name}`);
          return BASE_URL + file.fileName;
        };
        const styles = PLATFORM === 'avto' ? AUTOHUB_STYLES.map(name => asset(name, 'css')) : ['css/styles.navtika.css'];
        const fonts = FIRST_FONTS.map(name => `<link rel="preload" as="font" type="font/woff2" href="${asset(name, 'woff2')}" crossorigin>\n  `).join('');
        return html
          .replace('<!-- early-loading -->', () => `${fonts}<script>${script}</script>`
            + (/^https:\/\/[\w.-]+$/.test(database) ? `\n  <link rel="preconnect" href="${database}" crossorigin />` : ''))
          .replace('</head>', () => styles.map(href => `  <link rel="stylesheet" href="${href}">\n`).join('') + '</head>');
      },
    },
  };
}

export default defineConfig(({ command, mode }) => {
  const files = command === 'build' ? hashedFiles() : {};
  const settings = loadEnv(mode, '.', 'VITE_');
  return {
  base: BASE_URL,
  root: '.',
  define: {
    // Statically inject the active platform so src/config/platform.js can read it.
    'import.meta.env.VITE_PLATFORM': JSON.stringify(PLATFORM),
    '__STATIC_FILES__': JSON.stringify(Object.fromEntries(Object.entries(files).map(([path, { target }]) => [path, target]))),
  },
  plugins: [react(), injectHtmlMeta(), earlyLoading(files, settings.VITE_SUPABASE_URL), mobileApp(settings.VITE_TURNSTILE_SITE_KEY)],
  build: {
    outDir: OUT_DIR,
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    port: 3000,
    open: true,
  },
  };
});
