// Publishes the pushed dev branch to the dev environment: database, API, then the
// car portal (MojaNavtika has no dev portal). Production is never addressed here.
// With --check it only builds and inspects the portal and publishes nothing.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { loadEnv } from 'vite';

const checkOnly = process.argv.includes('--check');
const project = 'gakuvazmltztpevmbmih';
const database = `https://${project}.supabase.co`;
const api = 'https://carcommerce-dev.up.railway.app';
const images = 'https://pub-acb7e997da664c6693773026dd791657.r2.dev';
const portal = 'https://dev.carcommerce-site.pages.dev';
const railway = '--project 5c51aa85-b9d4-4b5f-bcf9-50dbd118a477 --environment dev --service CarCommerce';
const cloudflareAccount = '8df0214c44c257654f7aa054a8ffb9dc';
const production = /zaxfcooxzbgpfkigpfee|api\.carcommerce\.net|cdn\.carcommerce\.net|carcommerce-production/;

// By default Node gives up on an address after a quarter of a second, which stopped an upload halfway.
setDefaultAutoSelectFamilyAttemptTimeout(5000);
process.env.NODE_OPTIONS = `${process.env.NODE_OPTIONS || ''} --network-family-autoselection-attempt-timeout=5000`.trim();

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const commit = git('rev-parse', 'HEAD');
const version = 'dev ' + commit.slice(0, 7);
const uncommitted = git('status', '--porcelain', '--', '.', ':!scratch', ':!test-results', ':!.claude');
if (uncommitted) console.warn(`Not part of ${version}, because it is not committed:\n${uncommitted}\n`);
if (!checkOnly) {
  assert.equal(git('ls-remote', 'origin', 'refs/heads/dev').split('\t')[0], commit,
    'Switch to the dev branch and push it to GitHub before publishing');
}

// The key ends up on a public page, so it has to be the anonymous key of the dev database.
const key = loadEnv('development', process.cwd()).VITE_SUPABASE_ANON_KEY || '';
const { ref, role } = JSON.parse(Buffer.from(key.split('.')[1] || 'e30', 'base64url'));
assert.deepEqual({ ref, role }, { ref: project, role: 'anon' }, 'VITE_SUPABASE_ANON_KEY in .env.development is not the public dev key');
const answer = await fetch(database + '/rest/v1/listings?select=id&limit=1', { headers: { apikey: key } });
assert.ok(answer.ok, `The dev database refused the key (${answer.status})`);

const run = (command, cwd, env = process.env) => {
  console.log('\n> ' + command);
  assert.equal(spawnSync(command, { cwd, env, shell: true, stdio: 'inherit' }).status, 0, 'Stopped at: ' + command);
};
const until = async (what, ready) => {
  console.log(`Waiting for ${what}`);
  for (let i = 0; i < 60; i++) {
    if (await ready()) return;
    await sleep(5000);
  }
  throw new Error(`${what} was not ready after five minutes`);
};

const temporary = mkdtempSync(join(tmpdir(), 'carcommerce-dev-'));
// An export of the commit holds no uncommitted files and no local .env settings.
const unpack = (folder, ...paths) => {
  const target = join(temporary, folder);
  mkdirSync(target);
  execFileSync('git', ['archive', '--format=tar', '-o', join(target, 'source.tar'), commit, '--', ...paths]);
  execFileSync('tar', ['-xf', 'source.tar'], { cwd: target });
  rmSync(join(target, 'source.tar'));
  return target;
};

try {
  const source = unpack('portal', '.', ':!scratch', ':!test-results');
  const clean = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(VITE|GITHUB)_/.test(name)));
  run('npm ci --prefer-offline --no-audit --no-fund', source, clean);
  // The API carries a built copy of the portal's search rules; publish only a current one.
  run('npm run check:matcher', source, clean);
  run('npm run build:avto', source, { ...clean, VITE_SUPABASE_URL: database, VITE_SUPABASE_ANON_KEY: key,
    VITE_API_BASE_URL: api, VITE_R2_PUBLIC_BASE_URL: images, VITE_ENABLE_MOCK_DATA: 'false' });

  const dist = join(source, 'dist-avto');
  // Pages serves index.html for unknown addresses by itself; with these files it would loop.
  for (const file of ['404.html', '_redirects']) rmSync(join(dist, file), { force: true });
  const texts = readdirSync(dist, { recursive: true }).filter(name => /\.(js|css|html|txt|json)$/.test(name))
    .map(name => [name, readFileSync(join(dist, name), 'utf8')]);
  assert.deepEqual(texts.filter(([, text]) => production.test(text)).map(([name]) => name), [], 'The build contains production addresses');
  for (const address of [database, api, images]) {
    assert.ok(texts.some(([, text]) => text.includes(address)), `The build does not use ${address}`);
  }
  const [startFile] = readFileSync(join(dist, 'index.html'), 'utf8').match(/assets\/index-[\w-]+\.js/);
  console.log(`\nThe portal of ${version} uses only dev addresses`);

  if (checkOnly) {
    console.log('Check passed, nothing was published');
  } else {
    // Supabase lists the new migrations and asks before it applies them.
    run('npm run db:push:dev', source);

    run(`npx --yes @railway/cli@5 up . --path-as-root --ci ${railway} --message "${version}"`, unpack('api', 'server'));
    await until('the new API', () => {
      const list = execFileSync(`npx --yes @railway/cli@5 deployment list ${railway} --limit 1 --json`, { shell: true, encoding: 'utf8' });
      const [{ status }] = JSON.parse(list);
      assert.ok(!['FAILED', 'CRASHED'].includes(status), 'Railway could not start the new API, the previous one keeps running');
      return status === 'SUCCESS';
    });
    await until('the database and Redis behind the API', () => fetch(api + '/readyz').then(response => response.ok, () => false));

    run(`npx --yes wrangler@4 pages deploy dist-avto --project-name carcommerce-site --branch dev --commit-hash ${commit} --commit-message "${version}"`,
      source, { ...process.env, CLOUDFLARE_ACCOUNT_ID: cloudflareAccount });
    await until('the new portal', () => fetch(portal).then(async response => (await response.text()).includes(startFile), () => false));
    console.log(`\nPublished ${version}: ${portal}`);
  }
} finally {
  rmSync(temporary, { recursive: true, force: true, maxRetries: 5 });
}
