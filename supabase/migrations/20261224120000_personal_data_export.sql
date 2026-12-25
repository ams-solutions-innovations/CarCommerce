-- The part of a person's own data that their account cannot read directly:
-- listing contacts, auctions, ratings, reports and publishing limits.
-- Other people are never described; a seller the person contacted or rated
-- appears only with the identifier that is public on every listing.
-- Left out: reports by other people, abuse counters, the mail queue, staff
-- invitations and the administrators' log.
create function public.my_data_export() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'listingContacts', coalesce((select jsonb_agg(x) from (
      select v.listing_id, true as shown_to_buyers, jsonb_build_object('phone', v.phone, 'email', v.email) as contact
        from public.listing_contact_vault v where v.owner_id = me.id
      union all select e.listing_id, false, e.fields from private.listing_hidden_email_fields e where e.owner_id = me.id
      union all select p.listing_id, false, p.fields from private.listing_hidden_phone_fields p where p.owner_id = me.id) x), '[]'::jsonb),
    'auctions', coalesce((select jsonb_agg(x order by x.created_at) from (
      select a.id, a.listing_id, a.platform, 'seller' as role, a.auction_type, a.status, a.starting_bid, a.reserve_price,
          a.final_price, a.buyer_premium, a.sold, a.starts_at, a.ends_at, a.ended_at, a.cancel_reason, a.created_at,
          c.name as contact_name, c.phone as contact_phone
        from public.auctions a left join private.auction_seller_contacts c on c.auction_id = a.id where a.seller_id = me.id
      union all
      select a.id, a.listing_id, a.platform, 'winner', a.auction_type, a.status, a.starting_bid, null,
          a.final_price, a.buyer_premium, a.sold, a.starts_at, a.ends_at, a.ended_at, a.cancel_reason, a.created_at, null, null
        from public.auctions a where a.winner_id = me.id) x), '[]'::jsonb),
    'bids', coalesce((select jsonb_agg(x order by x.created_at) from (
      select b.id, b.auction_id, b.amount, b.is_proxy, b.created_at from public.bids b where b.bidder_id = me.id) x), '[]'::jsonb),
    'auctionParticipation', coalesce((select jsonb_agg(x order by x.created_at) from (
      select p.auction_id, p.alias as bidder_number, p.accepted_at, p.notify_outbid, p.notify_ending, p.threshold, p.created_at
        from private.auction_participants p where p.user_id = me.id) x), '[]'::jsonb),
    'auctionSignatures', coalesce((select jsonb_agg(x order by x.signed_at) from (
      select s.auction_id, s.type, s.image, s.signed_at from private.auction_signatures s where s.user_id = me.id) x), '[]'::jsonb),
    -- buyer_id is the payer, also for the listing fee.
    'auctionPayments', coalesce((select jsonb_agg(x order by x.created_at) from (
      select y.id, y.auction_id, y.flow, y.price_amount, y.premium_amount, y.currency, y.status, y.payment_intent_id, y.paid_at, y.created_at
        from public.auction_payments y where y.buyer_id = me.id) x), '[]'::jsonb),
    'auctionAlerts', coalesce((select jsonb_agg(x) from (
      select l.platform, l.interest, l.last_digest_at, l.created_at from private.auction_alerts l where l.user_id = me.id) x), '[]'::jsonb),
    'serviceRecords', coalesce((select jsonb_agg(x order by x.created_at) from (
      select r.id, r.vin, r.data, r.created_at from public.service_records r where r.mechanic_id = me.id) x), '[]'::jsonb),
    'reports', coalesce((select jsonb_agg(x order by x.created_at) from (
      select r.id, r.platform, r.target_type, r.target_id, r.reason, r.note, r.status, r.created_at, r.decided_at
        from public.reports r where r.reporter_id = me.id) x), '[]'::jsonb),
    'sellerRatings', coalesce((select jsonb_agg(x order by x.created_at) from (
      select 'given' as direction, g.seller as seller_id, g.stars, g.created as created_at, g.removed,
          null::text as appeal, null::timestamptz as appealed_at, null::text as decision
        from private.seller_scores g where g.buyer = me.id
      union all
      select 'received', null, g.stars, g.created, g.removed, g.appeal, g.appealed_at, g.decision
        from private.seller_scores g where g.seller = me.id) x), '[]'::jsonb),
    'contactedSellers', coalesce((select jsonb_agg(x order by x.contacted_at) from (
      select c.seller as seller_id, c.contacted as contacted_at from private.contacts c where c.buyer = me.id) x), '[]'::jsonb),
    'catalogProposals', coalesce((select jsonb_agg(x order by x.created_at) from (
      select t.id, t.payload, t.status, t.created_at from public.taxonomy_proposals t where t.author_id = me.id) x), '[]'::jsonb),
    'sellerStatus', jsonb_build_object(
      'identity_verified_at', (select k.verified_at from private.seller_checks k where k.seller = me.id),
      'publishing_paused_until', (select h.expires_at from private.publication_holds h where h.seller_id = me.id)))
  from (select auth.uid() as id) me where me.id is not null;
$$;
revoke all on function public.my_data_export() from public, anon, authenticated;
grant execute on function public.my_data_export() to authenticated;
