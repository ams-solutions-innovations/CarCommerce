import { readFileSync, rmSync } from 'node:fs';

for (const portal of ['avto', 'navtika']) {
  const dir = new URL(`../../dist-${portal}/`, import.meta.url);
  const html = readFileSync(new URL('index.html', dir), 'utf8');
  if (!/<base href="\/"\s*\/?>/.test(html)) throw new Error('Expected a standalone build at /');
  // Pages uses its own SPA rewrites. Workers handles navigation via the asset binding.
  for (const file of ['404.html', '_redirects']) rmSync(new URL(file, dir), { force: true });
}
