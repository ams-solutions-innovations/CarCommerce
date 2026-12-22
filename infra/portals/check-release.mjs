import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { loadEnv } from 'vite';

const run = (command, ...args) => execFileSync(command, args, { encoding: 'utf8' }).trim();
const repo = 'ams-solutions-innovations/CarCommerce';
const head = run('git', 'rev-parse', 'HEAD');
assert.equal(run('git', 'status', '--porcelain'), '', 'Release from a clean checkout');
assert.equal(run('gh', 'api', `repos/${repo}/commits/main`, '--jq', '.sha'), head,
  'Check out the current public main commit before releasing');
const result = run('gh', 'api',
  `repos/${repo}/actions/workflows/deploy.yml/runs?branch=main&event=push&head_sha=${head}&per_page=1`,
  '--jq', '.workflow_runs[0].conclusion');
assert.equal(result, 'success', 'Wait for CI, security and Pages checks to pass on this commit');

const env = loadEnv('production', process.cwd());
assert.notEqual(process.env.GITHUB_PAGES_BUILD, 'true');
assert.equal(env.VITE_ENABLE_MOCK_DATA, 'false');
assert.equal(env.VITE_API_BASE_URL, 'https://api.carcommerce.net');
assert.equal(env.VITE_R2_PUBLIC_BASE_URL, 'https://cdn.carcommerce.net');
assert.equal(env.VITE_SUPABASE_URL, 'https://zaxfcooxzbgpfkigpfee.supabase.co');
assert.ok(env.VITE_SUPABASE_ANON_KEY && env.VITE_TURNSTILE_SITE_KEY, 'Missing public site keys');
if (!env.VITE_SENTRY_DSN) console.warn('Warning: VITE_SENTRY_DSN is empty, so browser errors will not be reported');
console.log('Production release checks passed for', head);
