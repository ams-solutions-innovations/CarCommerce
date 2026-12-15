"""Run bid migration behavior tests in a disposable local Docker database.

No hosted project credentials or network access are used. Requires Docker and
the locally available postgres:16-alpine image. The fixture models the columns,
roles and policies needed by this migration; it is not a full Supabase clone.
"""
from pathlib import Path
import json
import re
import subprocess
import time
import uuid

ROOT = Path(__file__).resolve().parents[2]
FIXTURE = ROOT / 'server/tests/auction-db-fixture.sql'
MIGRATION = ROOT / 'supabase/migrations/20261209104242_auction_bid_security.sql'
ROLLBACK = ROOT / 'supabase/rollbacks/20261209104242_auction_bid_security.sql'
RLS_FIXTURE = ROOT / 'server/tests/rls-db-fixture.sql'
RLS_MIGRATION = ROOT / 'supabase/migrations/20261209104921_optimize_rls_auth_uid.sql'
RLS_ROLLBACK = ROOT / 'supabase/rollbacks/20261209104921_optimize_rls_auth_uid.sql'
PRIVACY_FIXTURE = ROOT / 'server/tests/hidden-email-db-fixture.sql'
PRIVACY_MIGRATION = ROOT / 'supabase/migrations/20261210083658_protect_hidden_listing_email.sql'
PRIVACY_ROLLBACK = ROOT / 'supabase/rollbacks/20261210083658_protect_hidden_listing_email.sql'
AUCTION_WRITES = ROOT / 'supabase/migrations/20261210100000_restrict_auction_writes.sql'
AUCTION_WRITES_ROLLBACK = ROOT / 'supabase/rollbacks/20261210100000_restrict_auction_writes.sql'
name = 'codex-carcommerce-bid-test-' + uuid.uuid4().hex[:12]
owner = '11111111-1111-4111-8111-111111111111'
buyer = '22222222-2222-4222-8222-222222222222'
buyer2 = '33333333-3333-4333-8333-333333333333'
admin = '44444444-4444-4444-8444-444444444444'
auction = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
race = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
closed = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
expired = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
late = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'


def run(sql, *, expect=True, database='postgres'):
    result = subprocess.run(['docker', 'exec', '-i', name, 'psql', '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', database], input=sql, text=True, encoding='utf-8', capture_output=True)
    if (result.returncode == 0) != expect:
        raise AssertionError(f'Unexpected database result: {result.stderr}\n{sql}')
    return result.stdout.strip()


def as_user(uid, sql, claims='{}'):
    return f"set role authenticated; select set_config('request.jwt.claim.sub','{uid}',false); select set_config('request.jwt.claims','{claims}',false); {sql}"


def bid(uid, auction_id, amount):
    return as_user(uid, f"select (public.place_bid('{auction_id}', {amount})).id;")


container_id = None
try:
    started = subprocess.run(['docker', 'run', '--detach', '--rm', '--name', name, '--label', 'purpose=codex-carcommerce-bid-test', '-e', 'POSTGRES_PASSWORD=fixture-only', 'postgres:16-alpine'], check=True, capture_output=True, text=True)
    container_id = started.stdout.strip()
    for _ in range(60):
        ready = subprocess.run(['docker', 'exec', name, 'pg_isready', '-U', 'postgres'], capture_output=True)
        if ready.returncode == 0:
            break
        time.sleep(0.5)
    else:
        raise RuntimeError('Disposable Postgres did not start')
    run(FIXTURE.read_text(encoding='utf-8'))
    run(MIGRATION.read_text(encoding='utf-8'))

    # Anonymous, unsigned, anonymous-auth, owner and invalid inputs are denied.
    run(f"set role anon; select public.place_bid('{auction}',100);", expect=False)
    run(as_user('', f"select public.place_bid('{auction}',100);"), expect=False)
    run(as_user(buyer, f"select public.place_bid('{auction}',100);", '{"is_anonymous":true}'), expect=False)
    run(bid(owner, auction, '100'), expect=False)
    for invalid in ['NULL', '0', '-1', "'NaN'::numeric", "'Infinity'::numeric", '100000001']:
        run(bid(buyer, auction, invalid), expect=False)
    for bad_auction in [closed, expired, 'ffffffff-ffff-4fff-8fff-ffffffffffff']:
        run(bid(buyer, bad_auction, '100'), expect=False)
    run(as_user(buyer, f"insert into public.bids(auction_id,bidder_id,amount) values ('{auction}','{buyer}',999);"), expect=False)
    run('set role anon; select * from public.bids limit 1;')
    run(as_user(admin, 'select * from public.bids limit 1;'))
    run(bid(buyer, auction, '100'))  # first offer may equal starting price
    run(bid(buyer2, auction, '149'), expect=False)
    run(bid(buyer2, auction, '150'))
    assert run(f"select count(*) from public.bids where auction_id='{auction}';") == '2'

    # Two equal bids overlap: the row lock allows exactly one to commit.
    def concurrent(uid):
        command = as_user(uid, f"begin; select (public.place_bid('{race}', 100)).id; select pg_sleep(0.5); commit;")
        return subprocess.Popen(['docker', 'exec', '-i', name, 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-c', command], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    first, second = concurrent(buyer), concurrent(buyer2)
    first.communicate(timeout=20)
    second.communicate(timeout=20)
    assert sorted([first.returncode, second.returncode]) == [0, 1]
    assert run(f"select count(*) from public.bids where auction_id='{race}';") == '1'

    # A request queued before expiry must be rejected if the lock is released after expiry.
    run(f"insert into public.auctions(id,seller_id,starting_bid,current_bid,ends_at,status) values ('{late}','{owner}',100,100,clock_timestamp()+interval '1.5 seconds','active');")
    locker = subprocess.Popen(['docker', 'exec', '-i', name, 'psql', '-X', '-q', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-c', f"begin; select id from public.auctions where id='{late}' for update; select pg_sleep(2.5); commit;"], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    time.sleep(0.5)
    run(bid(buyer, late, '100'), expect=False)
    locker.communicate(timeout=10)
    assert locker.returncode == 0
    assert run(f"select count(*) from public.bids where auction_id='{late}';") == '0'

    # Stage the compatible API before applying this policy in a hosted project.
    # Sellers cannot manipulate server-owned auction state, but administrators
    # and the security-definer bid function retain their existing abilities.
    run("create function public.is_admin() returns boolean language sql security definer as $$ select coalesce((select is_admin from public.profiles where id=auth.uid()),false) $$; create policy auctions_seller_write on public.auctions for all using (((select auth.uid()) = seller_id) or is_admin()) with check (((select auth.uid()) = seller_id) or is_admin());")
    run(AUCTION_WRITES.read_text(encoding='utf-8'))
    run(as_user(owner, f"insert into public.auctions(id,seller_id,ends_at) values ('ffffffff-ffff-4fff-8fff-ffffffffffff','{owner}',now()+interval '1 hour');"), expect=False)
    assert run(as_user(owner, f"with changed as (update public.auctions set current_bid=999999, status='ended' where id='{auction}' returning 1) select count(*) from changed;")).splitlines()[-1] == '0'
    assert run(as_user(buyer, f"with changed as (delete from public.auctions where id='{race}' returning 1) select count(*) from changed;")).splitlines()[-1] == '0'
    assert run(as_user(admin, f"with changed as (update public.auctions set status='active' where id='{auction}' returning 1) select count(*) from changed;")).splitlines()[-1] == '1'
    run(bid(buyer, auction, '200'))
    run(AUCTION_WRITES.read_text(encoding='utf-8'), expect=False)
    run(AUCTION_WRITES_ROLLBACK.read_text(encoding='utf-8'))
    assert run(as_user(owner, f"with changed as (update public.auctions set status='active' where id='{auction}' returning 1) select count(*) from changed;")).splitlines()[-1] == '1'
    # Verify the explicit emergency rollback restores the old direct-insert
    # behavior. This is intentionally insecure, hence tested only in Docker.
    run(ROLLBACK.read_text(encoding='utf-8'))
    run(as_user(buyer, f"insert into public.bids(auction_id,bidder_id,amount) values ('{auction}','{buyer}',999);"))
    assert run(f"select count(*) from public.bids where auction_id='{auction}';") == '4'

    # Test the policy migration and its reversal against exact deparsed policy
    # expressions, commands and roles in a separate disposable database.
    run('create database rls_fixture;')
    run(RLS_FIXTURE.read_text(encoding='utf-8'), database='rls_fixture')
    snapshot_sql = "select json_agg(json_build_object('table',tablename,'policy',policyname,'cmd',cmd,'roles',roles::text,'qual',qual,'check',with_check) order by tablename,policyname) from pg_policies where schemaname='public';"
    before = json.loads(run(snapshot_sql, database='rls_fixture'))
    run(RLS_MIGRATION.read_text(encoding='utf-8'), database='rls_fixture')
    optimized = json.loads(run(snapshot_sql, database='rls_fixture'))
    assert len(before) == len(optimized) == 31
    for old, new in zip(before, optimized):
        for field in ('qual', 'check'):
            if new[field] is not None:
                new[field] = re.sub(r'\(\s*SELECT auth\.uid\(\) AS uid\)', 'auth.uid()', new[field], flags=re.I)
        assert old == new, (old, new)
    # Reapplying against already changed expressions must fail rather than
    # silently overwriting a divergent policy.
    run(RLS_MIGRATION.read_text(encoding='utf-8'), database='rls_fixture', expect=False)
    run(RLS_ROLLBACK.read_text(encoding='utf-8'), database='rls_fixture')
    assert json.loads(run(snapshot_sql, database='rls_fixture')) == before

    # Existing hidden data is backed up and removed without changing the
    # listing timestamp. Owner preference changes and new writes remain safe.
    run('create database privacy_fixture;')
    run(PRIVACY_FIXTURE.read_text(encoding='utf-8'), database='privacy_fixture')
    run(PRIVACY_MIGRATION.read_text(encoding='utf-8'), database='privacy_fixture')
    hidden = json.loads(run(f"select data from public.listings where id='{auction}';", database='privacy_fixture'))
    assert hidden['contact'] == {'name': 'Seller'} and hidden['dealerDetails'] == {}
    assert 'email' not in hidden and 'sellerEmail' not in hidden
    assert run(f"select updated_at = '2020-01-01T00:00:00Z' from public.listings where id='{auction}';", database='privacy_fixture') == 't'
    assert run(f"select fields->>'contact.email' from private.listing_hidden_email_fields where listing_id='{auction}';", database='privacy_fixture') == 'old@example.invalid'
    assert 'public@example.invalid' in run(f"set role anon; select data from public.listings where id='{race}';", database='privacy_fixture')
    run('set role anon; select * from private.listing_hidden_email_fields;', database='privacy_fixture', expect=False)
    run(as_user(owner, 'select * from private.listing_hidden_email_fields;'), database='privacy_fixture', expect=False)
    run(as_user(owner, f"insert into public.listings(id,owner_id,platform,data) values ('{closed}','{owner}','navtika','{{\"contact\":{{\"email\":\"new@example.invalid\"}}}}');"), database='privacy_fixture')
    assert run(f"select data #>> '{{contact,email}}' is null from public.listings where id='{closed}';", database='privacy_fixture') == 't'
    run(as_user(buyer, f"insert into public.listings(id,owner_id,platform,data) values ('{expired}','{buyer}','avto','{{\"contact\":{{\"email\":\"hidden@example.invalid\",\"showEmail\":false}}}}');"), database='privacy_fixture')
    assert run(f"select data #>> '{{contact,email}}' is null from public.listings where id='{expired}';", database='privacy_fixture') == 't'
    run(as_user(buyer, f"update public.profiles set prefs='{{\"hideEmail\":true}}' where id='{buyer}';"), database='privacy_fixture')
    assert run(f"select data #>> '{{contact,email}}' is null from public.listings where id='{race}';", database='privacy_fixture') == 't'
    assert run(f"select updated_at = '2020-01-01T00:00:00Z' from public.listings where id='{race}';", database='privacy_fixture') == 't'
    run(as_user(buyer, f"update public.profiles set prefs='{{\"hideEmail\":false}}' where id='{buyer}';"), database='privacy_fixture')
    assert run(f"select data #>> '{{contact,email}}' from public.listings where id='{race}';", database='privacy_fixture') == 'public@example.invalid'
    assert run(f"select data #>> '{{contact,email}}' is null from public.listings where id='{expired}';", database='privacy_fixture') == 't'
    assert run(f"select updated_at = '2020-01-01T00:00:00Z' from public.listings where id='{race}';", database='privacy_fixture') == 't'
    run(PRIVACY_ROLLBACK.read_text(encoding='utf-8'), database='privacy_fixture')
    assert run(f"select fields->>'contact.email' from private.listing_hidden_email_fields where listing_id='{auction}';", database='privacy_fixture') == 'old@example.invalid'
    run(PRIVACY_MIGRATION.read_text(encoding='utf-8'), database='privacy_fixture')
    print('Auction, RLS and hidden-email migration tests and rollbacks passed.')
finally:
    if container_id and all(c in '0123456789abcdef' for c in container_id):
        subprocess.run(['docker', 'rm', '-f', container_id], capture_output=True, check=False)
