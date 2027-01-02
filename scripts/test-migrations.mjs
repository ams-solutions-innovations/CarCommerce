// Applies every migration to a disposable local container, runs the behaviour
// tests, then checks that the newest rollback can be applied and repeated.
// Never connects to a hosted project.
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import auctionConcurrency from './auction-concurrency.mjs';

const image = 'public.ecr.aws/supabase/postgres:17.6.1.159';
// The latest migrations; their rollback is tested as well.
const newest = ['20261224090000_auction_settlement.sql', '20261224100000_catalog_ingest.sql',
  '20261224110000_drop_listing_payment_columns.sql', '20261224120000_personal_data_export.sql',
  '20261224130000_search_prices_and_machinery.sql', '20261227120000_listing_3d.sql', '20270102120000_search_alerts.sql'];
const name = 'carcommerce-migrations-' + process.pid;
const psql = (user, file, single = true) => {
  const result = spawnSync('docker', ['exec', '-i', '-e', 'PGPASSWORD=local', '-e', 'PGOPTIONS=-c client_min_messages=warning', name,
    'psql', '-h', '127.0.0.1', '-U', user, '-d', 'postgres', '-XqAt', '-v', 'ON_ERROR_STOP=1', ...(single ? ['-1'] : [])],
  { input: readFileSync(file), encoding: 'utf8' });
  if (result.status !== 0) throw new Error(file + '\n' + result.stderr);
  return result.stdout.trim();
};

execFileSync('docker', ['run', '-d', '--rm', '--name', name, '--network', 'none', '-e', 'POSTGRES_PASSWORD=local', image]);
try {
  let ready = false;
  for (let i = 0; i < 60 && !ready; i++) {
    await sleep(1000);
    // Initialisation runs a temporary server first; only the final one listens on TCP.
    ready = spawnSync('docker', ['exec', name, 'pg_isready', '-h', '127.0.0.1', '-q']).status === 0;
  }
  if (!ready) throw new Error('Database did not start');
  psql('supabase_admin', 'supabase/tests/local_setup.sql');
  for (const file of readdirSync('supabase/migrations').sort()) psql('postgres', 'supabase/migrations/' + file);
  const test = () => {
    for (const [file, expected] of [['pilot_integrity', 'pilot integrity ok'], ['admin_b2b', 'admin b2b ok'],
      ['auction_settlement', 'auction settlement ok'], ['catalog_ingest', 'catalog ingest ok'], ['personal_data_export', 'personal data export ok'], ['listing_3d', 'listing 3d ok'],
      ['search_alerts', 'search alerts ok']]) {
      const last = psql('postgres', `supabase/tests/${file}.sql`, false).split('\n').at(-1).trim();
      if (last !== expected) throw new Error('Unexpected result: ' + last);
    }
  };
  test();
  for (const file of newest.toReversed()) psql('postgres', 'supabase/rollbacks/' + file);
  for (const file of newest) psql('postgres', 'supabase/migrations/' + file);
  test();
  await auctionConcurrency(name);
  console.log('Migrations, behaviour and rollback passed');
} finally {
  execFileSync('docker', ['stop', '-t', '1', name]);
}
