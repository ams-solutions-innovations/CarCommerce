// Races between bids, closing, payments and e-mail, in real parallel sessions of
// the disposable database started by test-migrations.mjs. Runs last: it commits.
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const setup = `
insert into auth.users(id, email, email_confirmed_at)
  select ('00000000-0000-4000-8000-00000000000' || n)::uuid, 'race' || n || '@example.invalid', now() from generate_series(1, 3) n;
create function public.qa_auction(n int, kind text, ends interval) returns uuid language plpgsql as $$
declare v uuid := ('00000000-0000-4000-9000-' || lpad(n::text, 12, '0'))::uuid;
begin
  perform public.create_auction('00000000-0000-4000-8000-000000000001', v,
    jsonb_build_object('platform', 'avto', 'title', 'Race auction ' || n, 'description', repeat('description ', 4), 'brand', 'QA', 'model', 'M'),
    jsonb_build_object('type', kind, 'startPrice', 1000, 'durationDays', 7, 'fee', 49.99));
  if ends is not null then
    perform public.test_auction_payment('00000000-0000-4000-8000-000000000001', v, 'listing_fee');
    update public.auctions set ends_at = clock_timestamp() + ends where id = v;
  end if;
  return v;
end $$;`;
const user = n => `'00000000-0000-4000-8000-00000000000${n}'`;
const auction = n => `'00000000-0000-4000-9000-${String(n).padStart(12, '0')}'`;
const bid = (n, who, amount) => `select 'bid ' || (public.place_auction_bid(${user(who)}, ${auction(n)}, ${amount}, true) #>> '{viewer,own_bid}')`;

export default async function auctionConcurrency(container) {
  const connect = () => spawn('docker', ['exec', '-i', '-e', 'PGPASSWORD=local',
    '-e', 'PGOPTIONS=-c client_min_messages=warning -c lock_timeout=30s', container,
    'psql', '-h', '127.0.0.1', '-U', 'postgres', '-d', 'postgres', '-XqAt', '-v', 'ON_ERROR_STOP=1']);
  const run = sql => new Promise((resolve, reject) => {
    const child = connect();
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    child.on('error', reject);
    child.on('close', () => resolve(out.trim()));
    child.stdin.end(sql);
  });
  // Stays connected between statements: starting a program on a busy computer
  // must not use up the time before a deadline. An SQL error ends the session.
  const session = () => {
    const child = connect();
    let out = '';
    let done;
    const read = d => { out += d; if (out.endsWith('~\n')) done(out.slice(0, -2).trim()); };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.on('close', () => done(out.trim()));
    return sql => new Promise((resolve, reject) => {
      if (child.exitCode !== null) return reject(new Error('The session has ended: ' + out));
      out = '';
      done = resolve;
      child.stdin.write(sql + ';\n\\echo ~\n');
    });
  };
  const jobs = () => run(`select public.run_auction_jobs()->>'closed'`);
  assert.equal(await run(setup), '');

  const [first, second] = [session(), session()];
  assert.equal(await first('select 1') + await second('select 2'), '12');

  // A bid taken before the deadline is counted even if it commits after it.
  assert.match(await first(`select public.qa_auction(1, 'silent', interval '3 seconds'); begin; ${bid(1, 2, 1500)}`), /bid 1500/);
  await first('select pg_sleep(3)');
  assert.equal(await jobs(), '0', 'closing must wait for the bid in progress');
  await first('commit');
  assert.equal(await jobs(), '1');
  assert.equal(await run(`select sold || ' ' || final_price from public.auctions where id = ${auction(1)}`), 'true 1500.00');

  // A bid that waited past the deadline is refused.
  await first(`select public.qa_auction(2, 'live', interval '3 seconds'); begin; select from public.auctions where id = ${auction(2)} for update`);
  const late = second(bid(2, 2, 1500));
  const waited = await first(`do $$ begin
      for i in 1..1000 loop
        exit when exists (select from pg_locks where not granted and pg_backend_pid() = any(pg_blocking_pids(pid)));
        perform pg_sleep(0.01);
      end loop;
    end $$; select clock_timestamp() < ends_at from public.auctions where id = ${auction(2)}`);
  assert.equal(waited, 't', 'the bid must be waiting before the deadline');
  await first('select pg_sleep(3); commit');
  assert.match(await late, /Dražba je zaključena/);

  // Several closers: every auction ends once.
  await run(`select public.qa_auction(n, 'live', interval '1 hour') from generate_series(10, 29) n`);
  await run(Array.from({ length: 20 }, (_, i) => bid(i + 10, 2, 1000) + ';').join('\n'));
  await run(`update public.auctions set ends_at = clock_timestamp() where status = 'active'`);
  let closed = (await Promise.all(Array.from({ length: 5 }, jobs))).reduce((sum, n) => sum + Number(n), 0);
  closed += Number(await jobs());
  assert.equal(closed, 21);
  assert.equal(await run(`select count(*) || ' ' || count(distinct auction_id) from private.auction_outbox where kind = 'winner'`), '21 21');
  assert.equal(await run(`select count(*) from public.auction_payments where flow = 'premium_only'`), '21');

  // The same amount at the same moment: one person gets it.
  await run(`select public.qa_auction(3, 'live', interval '1 hour')`);
  const same = await Promise.all([2, 3, 2, 3].map(who => run(bid(3, who, 1000))));
  assert.equal(same.filter(r => r === 'bid 1000.00').length, 1, same.join('\n'));

  // Two different paid events for one fee: one start, the other is reported.
  await run(`select public.qa_auction(4, 'live', null)`);
  const paid = await Promise.all([1, 2, 3].map(n => run(`select public.confirm_auction_payment('evt_race${n}', 'checkout.session.completed',
    (select id from public.auction_payments where auction_id = ${auction(4)}), 'cs', 'pi_race${n}', 4999, 'eur')`)));
  assert.deepEqual(paid.sort(), ['paid', 'second_payment', 'second_payment']);
  const replay = await Promise.all([1, 2, 3].map(() => run(`select public.confirm_auction_payment('evt_race1', 't', gen_random_uuid(), 'cs', 'pi', 4999, 'eur')`)));
  assert.deepEqual(replay, ['duplicate', 'duplicate', 'duplicate']);

  // Several senders never take the same message.
  const claimed = await Promise.all(Array.from({ length: 6 }, () => run(`select x->>'id' from jsonb_array_elements(public.claim_auction_mail(10)) x`)));
  const ids = claimed.flatMap(r => r.split('\n')).filter(Boolean);
  assert.ok(ids.length >= 40);
  assert.equal(new Set(ids).size, ids.length);
}
